//! Tier 3: Asynchronous Cold Sync Worker via Apache OpenDAL.
//! Supports local external USB drives (`fs`) and self-hosted RustFS / Garage (`s3`).

use crate::vault::{NvmeVault, SyncState};
use crate::{Result, S3TargetConfig, VirtualPath, YourByteError};
use opendal::services::{Fs, S3};
use opendal::Operator;
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[derive(Debug, Clone)]
pub enum SyncDestination {
    LocalOnly,
    ExternalUsb { mount_root: PathBuf },
    SelfHostedS3(S3TargetConfig),
}

pub struct ColdSyncWorker {
    vault: Arc<NvmeVault>,
    destination: SyncDestination,
}

impl ColdSyncWorker {
    pub fn new(vault: Arc<NvmeVault>, destination: SyncDestination) -> Result<Self> {
        if let SyncDestination::SelfHostedS3(cfg) = &destination {
            cfg.validate()?;
        }
        Ok(Self { vault, destination })
    }

    /// Confines virtual paths inside an external USB directory to prevent traversal outside mount_root.
    pub fn resolve_confined_usb_path(mount_root: &Path, vpath: &VirtualPath) -> Result<PathBuf> {
        let canonical_root = std::fs::canonicalize(mount_root).map_err(|e| {
            YourByteError::InvalidPath(format!("External mount root unavailable: {e}"))
        })?;
        let rel = vpath.as_str().trim_start_matches('/');
        let candidate = canonical_root.join(rel);

        // Verify normalized lexical prefix strictly stays under canonical_root
        let mut normalized = PathBuf::new();
        for comp in candidate.components() {
            match comp {
                std::path::Component::ParentDir => {
                    return Err(YourByteError::InvalidPath(
                        "Traversal outside USB mount root blocked".into(),
                    ))
                }
                _ => normalized.push(comp),
            }
        }
        if !normalized.starts_with(&canonical_root) {
            return Err(YourByteError::InvalidPath(
                "Resolved path escapes external mount root".into(),
            ));
        }
        Ok(normalized)
    }

    pub fn build_operator(&self) -> Result<Option<Operator>> {
        match &self.destination {
            SyncDestination::LocalOnly => Ok(None),
            SyncDestination::ExternalUsb { mount_root } => {
                let root_str = mount_root.to_str().ok_or_else(|| {
                    YourByteError::InvalidPath("Non-UTF8 external USB mount path".into())
                })?;
                let builder = Fs::default().root(root_str);
                let op = Operator::new(builder)
                    .map_err(|e| YourByteError::Sync(e.to_string()))?
                    .finish();
                Ok(Some(op))
            }
            SyncDestination::SelfHostedS3(cfg) => {
                cfg.validate()?;
                let builder = S3::default()
                    .endpoint(&cfg.endpoint)
                    .bucket(&cfg.bucket)
                    .region(&cfg.region)
                    .access_key_id(&cfg.access_key_id)
                    .secret_access_key(&cfg.secret_access_key);
                let op = Operator::new(builder)
                    .map_err(|e| YourByteError::Sync(e.to_string()))?
                    .finish();
                Ok(Some(op))
            }
        }
    }

    /// Flushes a single verified virtual file asynchronously to the configured Tier 3 target.
    pub async fn sync_file(&self, vpath: &VirtualPath) -> Result<()> {
        let Some(op) = self.build_operator()? else {
            return Ok(());
        };

        let data = self.vault.read_file_verified(vpath)?;
        let remote_key = vpath.as_str().trim_start_matches('/');
        op.write(remote_key, data)
            .await
            .map_err(|e| YourByteError::Sync(format!("OpenDAL write failed: {e}")))?;
        self.vault
            .set_sync_state(vpath, SyncState::SyncedExternal)?;
        Ok(())
    }
}
