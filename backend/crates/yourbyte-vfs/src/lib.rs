//! YourByte Virtual File System Bridge (`yourbyte-vfs`)
//! Exposes the 3-tier RAM/NVMe engine as a native drive (`Y:\YourByte` on Windows, `~/YourByte` on Unix).

#[cfg(unix)]
pub mod unix;
#[cfg(windows)]
pub mod windows;

use std::sync::Arc;
use yourbyte_core::cache::HotRingCache;
use yourbyte_core::vault::NvmeVault;

#[derive(Debug, Clone)]
pub struct MountConfig {
    pub mount_point: String,
    pub volume_label: String,
}

impl Default for MountConfig {
    fn default() -> Self {
        #[cfg(windows)]
        let mount_point = "Y:\\".to_string();
        #[cfg(not(windows))]
        let mount_point = "~/Your-Byte".to_string();

        Self {
            mount_point,
            volume_label: "Your Byte".to_string(),
        }
    }
}

pub struct VfsHandle {
    pub config: MountConfig,
    pub vault: Arc<NvmeVault>,
    pub cache: Arc<HotRingCache>,
}

impl VfsHandle {
    pub fn new(config: MountConfig, vault: Arc<NvmeVault>, cache: Arc<HotRingCache>) -> Self {
        Self {
            config,
            vault,
            cache,
        }
    }
}
