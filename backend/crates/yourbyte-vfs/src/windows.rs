//! Windows WinFsp filesystem implementation for drive `Y:\YourByte`.
//! Never blocks `write()` on disk I/O — writes go straight to the bounded Tier 1 RAM Ring Buffer.

#![cfg(windows)]

use crate::VfsHandle;
use std::sync::Arc;
use tokio::runtime::Handle;
use yourbyte_core::VirtualPath;

pub struct YourByteWinFs {
    handle: Arc<VfsHandle>,
    rt: Handle,
}

impl YourByteWinFs {
    pub fn new(handle: Arc<VfsHandle>, rt: Handle) -> Self {
        Self { handle, rt }
    }

    pub fn on_write(&self, raw_path: &str, data: &[u8]) -> yourbyte_core::Result<usize> {
        let vpath = VirtualPath::parse(raw_path)?;
        self.rt
            .block_on(self.handle.cache.write_chunk(&vpath, data))?;
        Ok(data.len())
    }

    pub fn on_read(&self, raw_path: &str, offset: u64, len: usize) -> yourbyte_core::Result<Vec<u8>> {
        let vpath = VirtualPath::parse(raw_path)?;
        let bytes = match self.handle.cache.read_hot(&vpath) {
            Some(hot) => hot,
            None => self.handle.vault.read_file_verified(&vpath)?,
        };
        let start = (offset as usize).min(bytes.len());
        let end = start.saturating_add(len).min(bytes.len());
        Ok(bytes[start..end].to_vec())
    }

    pub fn on_close_completed(&self, raw_path: &str) -> yourbyte_core::Result<()> {
        let vpath = VirtualPath::parse(raw_path)?;
        self.rt.block_on(self.handle.cache.finish_file(&vpath))
    }
}
