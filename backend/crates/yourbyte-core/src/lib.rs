//! YourByte Core Storage & Staging Engine
//!
//! Coordinates the 3-tier virtual drive pipeline:
//! - Tier 1 (`cache`):   Bounded RAM ring buffer absorbing burst write streams
//! - Tier 2 (`vault`):   ACID `redb` store with `zstd` block compression & SHA-256 deduplication
//! - Tier 3 (`sync`):    Asynchronous background replication via Apache OpenDAL (USB / S3)
//! - Routing (`routing`): Extension-based folder placement for browser downloads

pub mod cache;
pub mod drives;
pub mod routing;
pub mod sync;
pub mod vault;

use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use thiserror::Error;
use url::Url;
use zeroize::ZeroizeOnDrop;

/// Minimum chunk alignment (1 MiB) to avoid small-block NVMe write amplification.
pub const MIN_CHUNK_BYTES: usize = 1024 * 1024;
/// Maximum allowed chunk size (4 MiB) to bound memory and prevent decompression bombs.
pub const MAX_CHUNK_BYTES: usize = 4 * 1024 * 1024;
/// Maximum virtual path length accepted across OS filesystem bridges.
pub const MAX_VIRTUAL_PATH_LEN: usize = 4096;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineSettings {
    pub compression_level: i32,
    pub chunk_size_mb: usize,
    pub ram_capacity_mb: u64,
}

impl EngineSettings {
    pub fn sanitized(compression_level: i32, chunk_size_mb: usize, ram_capacity_mb: u64) -> Self {
        Self {
            compression_level: compression_level.clamp(1, 19),
            chunk_size_mb: chunk_size_mb.clamp(1, 4),
            ram_capacity_mb: ram_capacity_mb.clamp(256, 32_768),
        }
    }
}

#[derive(Debug, Error)]
pub enum YourByteError {
    #[error("Invalid virtual path: {0}")]
    InvalidPath(String),

    #[error("File not found in virtual drive: {0}")]
    NotFound(String),

    #[error("Chunk integrity verification failed for digest {0}")]
    IntegrityMismatch(String),

    #[error("Chunk exceeds maximum permitted size ({actual} > {max} bytes)")]
    ChunkTooLarge { actual: usize, max: usize },

    #[error("Unsafe or disallowed sync target endpoint: {0}")]
    UnsafeEndpoint(String),

    #[error("RAM ring buffer backpressure limit exceeded")]
    BackpressureTimeout,

    #[error("Vault database error: {0}")]
    Vault(String),

    #[error("Compression codec error: {0}")]
    Codec(String),

    #[error("Sync backend error: {0}")]
    Sync(String),
}

pub type Result<T> = std::result::Result<T, YourByteError>;

/// Validated, canonical virtual path confined strictly inside the YourByte root (`/`).
/// Blocks `..` traversal, null/control bytes, and Windows reserved device names.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct VirtualPath(String);

impl VirtualPath {
    const WINDOWS_RESERVED: [&'static str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];

    pub fn parse(raw: &str) -> Result<Self> {
        if raw.is_empty() || raw.len() > MAX_VIRTUAL_PATH_LEN {
            return Err(YourByteError::InvalidPath(
                "Path must be between 1 and 4096 bytes".into(),
            ));
        }
        if raw.bytes().any(|b| b == 0 || b < 0x20) {
            return Err(YourByteError::InvalidPath(
                "Path contains null or control bytes".into(),
            ));
        }

        let normalized = raw.replace('\\', "/");
        let stripped = normalized
            .strip_prefix("Y:/")
            .or_else(|| normalized.strip_prefix("y:/"))
            .unwrap_or(&normalized);

        let mut segments = Vec::new();
        for seg in stripped.split('/') {
            if seg.is_empty() || seg == "." {
                continue;
            }
            if seg == ".." {
                return Err(YourByteError::InvalidPath(
                    "Parent directory traversal ('..') is forbidden".into(),
                ));
            }
            if [':', '*', '?', '"', '<', '>', '|'].iter().any(|c| seg.contains(*c)) {
                return Err(YourByteError::InvalidPath(format!(
                    "Segment '{seg}' contains forbidden filename characters"
                )));
            }
            let stem = seg.split('.').next().unwrap_or(seg).to_ascii_uppercase();
            if Self::WINDOWS_RESERVED.contains(&stem.as_str()) {
                return Err(YourByteError::InvalidPath(format!(
                    "Segment '{seg}' uses a reserved OS device name"
                )));
            }
            segments.push(seg);
        }

        if segments.is_empty() {
            return Ok(Self("/".to_string()));
        }
        Ok(Self(format!("/{}", segments.join("/"))))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn file_name(&self) -> Option<&str> {
        if self.0 == "/" {
            None
        } else {
            self.0.rsplit('/').next()
        }
    }
}

/// Secret-safe S3 configuration for Tier 3 RustFS / Garage targets.
/// Credentials are zeroized from RAM automatically when dropped.
#[derive(Clone, ZeroizeOnDrop)]
pub struct S3TargetConfig {
    #[zeroize(skip)]
    pub endpoint: String,
    #[zeroize(skip)]
    pub bucket: String,
    #[zeroize(skip)]
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    #[zeroize(skip)]
    pub allow_private_lan: bool,
}

impl std::fmt::Debug for S3TargetConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("S3TargetConfig")
            .field("endpoint", &self.endpoint)
            .field("bucket", &self.bucket)
            .field("region", &self.region)
            .field("access_key_id", &"[REDACTED]")
            .field("secret_access_key", &"[REDACTED]")
            .field("allow_private_lan", &self.allow_private_lan)
            .finish()
    }
}

impl S3TargetConfig {
    /// Validates S3 endpoint against SSRF, cloud metadata IPs, and unsafe schemes.
    pub fn validate(&self) -> Result<()> {
        if self.bucket.trim().is_empty()
            || self.bucket.contains('/')
            || self.bucket.contains("..")
        {
            return Err(YourByteError::UnsafeEndpoint(
                "Invalid S3 bucket name".into(),
            ));
        }

        let parsed = Url::parse(&self.endpoint)
            .map_err(|e| YourByteError::UnsafeEndpoint(format!("Malformed endpoint URL: {e}")))?;

        let scheme = parsed.scheme();
        if scheme != "https" && !(scheme == "http" && self.allow_private_lan) {
            return Err(YourByteError::UnsafeEndpoint(
                "Remote S3 endpoints must use HTTPS".into(),
            ));
        }

        let host = parsed
            .host_str()
            .ok_or_else(|| YourByteError::UnsafeEndpoint("Endpoint missing host".into()))?;

        let lower_host = host.to_ascii_lowercase();
        if lower_host == "metadata.google.internal"
            || lower_host == "169.254.169.254"
            || lower_host.ends_with(".internal")
        {
            return Err(YourByteError::UnsafeEndpoint(
                "Metadata service hosts are strictly blocked".into(),
            ));
        }

        if let Ok(ip) = host.parse::<IpAddr>() {
            let is_link_local = match ip {
                IpAddr::V4(v4) => v4.is_link_local() || v4.is_unspecified(),
                IpAddr::V6(v6) => v6.is_unspecified() || (v6.segments()[0] & 0xffc0) == 0xfe80,
            };
            if is_link_local {
                return Err(YourByteError::UnsafeEndpoint(
                    "Link-local or unspecified IP addresses are blocked".into(),
                ));
            }

            let is_private_or_loopback = match ip {
                IpAddr::V4(v4) => v4.is_loopback() || v4.is_private(),
                IpAddr::V6(v6) => v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00,
            };
            if is_private_or_loopback && !self.allow_private_lan {
                return Err(YourByteError::UnsafeEndpoint(
                    "Private/loopback IP rejected unless allow_private_lan is explicitly enabled"
                        .into(),
                ));
            }
        } else if (lower_host == "localhost" || lower_host.ends_with(".local"))
            && !self.allow_private_lan
        {
            return Err(YourByteError::UnsafeEndpoint(
                "Localhost endpoint rejected unless allow_private_lan is explicitly enabled".into(),
            ));
        }

        Ok(())
    }
}
