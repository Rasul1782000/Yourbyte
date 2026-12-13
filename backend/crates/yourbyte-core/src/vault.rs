//! Tier 2: Local NVMe Vault powered by `redb` ACID transactions + `zstd` compression.
//! Stores virtual file metadata and content-addressed, deduplicated 1-4 MiB data blocks.

use crate::{Result, VirtualPath, YourByteError, MAX_CHUNK_BYTES};
use redb::{Database, ReadableTable, TableDefinition};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

const FILES_TABLE: TableDefinition<&str, &[u8]> = TableDefinition::new("files_table");
const CHUNKS_TABLE: TableDefinition<&str, &[u8]> = TableDefinition::new("chunks_table");
const REFCOUNT_TABLE: TableDefinition<&str, u64> = TableDefinition::new("chunk_refcount_table");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VirtualFileMeta {
    pub path: String,
    pub logical_size: u64,
    pub compressed_size: u64,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
    pub chunk_ids: Vec<String>,
    pub is_compressed: bool,
    pub sync_state: SyncState,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SyncState {
    LocalVaultOnly,
    QueuedForSync,
    SyncedExternal,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultStats {
    pub total_files: usize,
    pub logical_bytes: u64,
    pub compressed_bytes: u64,
    pub unique_chunks: usize,
    pub compression_ratio: f64,
}

pub struct NvmeVault {
    db: Arc<Database>,
    compression_level: i32,
}

impl NvmeVault {
    pub fn open<P: AsRef<Path>>(db_path: P, compression_level: i32) -> Result<Self> {
        let level = compression_level.clamp(1, 19);
        let db = Database::create(db_path)
            .map_err(|e| YourByteError::Vault(format!("Failed to open redb vault: {e}")))?;

        let write_txn = db
            .begin_write()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        {
            write_txn
                .open_table(FILES_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            write_txn
                .open_table(CHUNKS_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            write_txn
                .open_table(REFCOUNT_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
        }
        write_txn
            .commit()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        Ok(Self {
            db: Arc::new(db),
            compression_level: level,
        })
    }

    /// Compresses and commits a batch of raw chunks for `vpath` inside a single ACID transaction.
    /// Deduplicates identical chunks by SHA-256 content digest.
    pub fn commit_file_chunks(&self, vpath: &VirtualPath, chunks: &[&[u8]]) -> Result<VirtualFileMeta> {
        let mut chunk_ids = Vec::with_capacity(chunks.len());
        let mut prepared: Vec<(String, Vec<u8>)> = Vec::with_capacity(chunks.len());
        let mut logical_size: u64 = 0;
        let mut compressed_size: u64 = 0;

        for raw in chunks {
            if raw.len() > MAX_CHUNK_BYTES {
                return Err(YourByteError::ChunkTooLarge {
                    actual: raw.len(),
                    max: MAX_CHUNK_BYTES,
                });
            }

            logical_size = logical_size.saturating_add(raw.len() as u64);
            let digest = hex::encode(Sha256::digest(raw));
            let compressed = zstd::bulk::compress(raw, self.compression_level)
                .map_err(|e| YourByteError::Codec(format!("zstd compress failed: {e}")))?;

            compressed_size = compressed_size.saturating_add(compressed.len() as u64);
            chunk_ids.push(digest.clone());
            prepared.push((digest, compressed));
        }

        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let meta = VirtualFileMeta {
            path: vpath.as_str().to_string(),
            logical_size,
            compressed_size,
            created_at_ms: now_ms,
            updated_at_ms: now_ms,
            chunk_ids,
            is_compressed: true,
            sync_state: SyncState::LocalVaultOnly,
        };

        let meta_bytes =
            serde_json::to_vec(&meta).map_err(|e| YourByteError::Vault(e.to_string()))?;

        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        {
            let mut files = write_txn
                .open_table(FILES_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            let mut chunks_tbl = write_txn
                .open_table(CHUNKS_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            let mut refs_tbl = write_txn
                .open_table(REFCOUNT_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            // Decrement old chunk refcounts if overwriting an existing virtual file
            if let Some(existing_guard) = files
                .get(vpath.as_str())
                .map_err(|e| YourByteError::Vault(e.to_string()))?
            {
                if let Ok(old_meta) = serde_json::from_slice::<VirtualFileMeta>(existing_guard.value())
                {
                    for old_id in old_meta.chunk_ids {
                        let current = refs_tbl
                            .get(old_id.as_str())
                            .map_err(|e| YourByteError::Vault(e.to_string()))?
                            .map(|g| g.value())
                            .unwrap_or(1);
                        if current <= 1 {
                            refs_tbl
                                .remove(old_id.as_str())
                                .map_err(|e| YourByteError::Vault(e.to_string()))?;
                            chunks_tbl
                                .remove(old_id.as_str())
                                .map_err(|e| YourByteError::Vault(e.to_string()))?;
                        } else {
                            refs_tbl
                                .insert(old_id.as_str(), current - 1)
                                .map_err(|e| YourByteError::Vault(e.to_string()))?;
                        }
                    }
                }
            }

            for (digest, compressed) in &prepared {
                if chunks_tbl
                    .get(digest.as_str())
                    .map_err(|e| YourByteError::Vault(e.to_string()))?
                    .is_none()
                {
                    chunks_tbl
                        .insert(digest.as_str(), compressed.as_slice())
                        .map_err(|e| YourByteError::Vault(e.to_string()))?;
                }
                let prev = refs_tbl
                    .get(digest.as_str())
                    .map_err(|e| YourByteError::Vault(e.to_string()))?
                    .map(|g| g.value())
                    .unwrap_or(0);
                refs_tbl
                    .insert(digest.as_str(), prev + 1)
                    .map_err(|e| YourByteError::Vault(e.to_string()))?;
            }

            files
                .insert(vpath.as_str(), meta_bytes.as_slice())
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
        }
        write_txn
            .commit()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        Ok(meta)
    }

    /// Reads and verifies all chunks for `vpath`. Enforces bounded decompression to block zip bombs.
    pub fn read_file_verified(&self, vpath: &VirtualPath) -> Result<Vec<u8>> {
        let read_txn = self
            .db
            .begin_read()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let files = read_txn
            .open_table(FILES_TABLE)
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let chunks_tbl = read_txn
            .open_table(CHUNKS_TABLE)
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let meta_guard = files
            .get(vpath.as_str())
            .map_err(|e| YourByteError::Vault(e.to_string()))?
            .ok_or_else(|| YourByteError::NotFound(vpath.as_str().to_string()))?;

        let meta: VirtualFileMeta = serde_json::from_slice(meta_guard.value())
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let mut output = Vec::with_capacity(meta.logical_size as usize);
        for chunk_id in &meta.chunk_ids {
            let chunk_guard = chunks_tbl
                .get(chunk_id.as_str())
                .map_err(|e| YourByteError::Vault(e.to_string()))?
                .ok_or_else(|| YourByteError::NotFound(format!("chunk {chunk_id}")))?;

            let decompressed = zstd::bulk::decompress(chunk_guard.value(), MAX_CHUNK_BYTES)
                .map_err(|e| YourByteError::Codec(format!("zstd decompress failed: {e}")))?;

            let actual_digest = hex::encode(Sha256::digest(&decompressed));
            if &actual_digest != chunk_id {
                return Err(YourByteError::IntegrityMismatch(chunk_id.clone()));
            }
            output.extend_from_slice(&decompressed);
        }

        Ok(output)
    }

    pub fn list_prefix(&self, prefix: &VirtualPath) -> Result<Vec<VirtualFileMeta>> {
        let read_txn = self
            .db
            .begin_read()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let files = read_txn
            .open_table(FILES_TABLE)
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let mut results = Vec::new();
        let prefix_str = prefix.as_str();
        for entry in files
            .iter()
            .map_err(|e| YourByteError::Vault(e.to_string()))?
        {
            let (k, v) = entry.map_err(|e| YourByteError::Vault(e.to_string()))?;
            let path = k.value();
            if prefix_str == "/" || path == prefix_str || path.starts_with(&format!("{prefix_str}/"))
            {
                if let Ok(meta) = serde_json::from_slice::<VirtualFileMeta>(v.value()) {
                    results.push(meta);
                }
            }
        }
        Ok(results)
    }

    pub fn delete_file(&self, vpath: &VirtualPath) -> Result<bool> {
        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let removed;
        {
            let mut files = write_txn
                .open_table(FILES_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            let mut chunks_tbl = write_txn
                .open_table(CHUNKS_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            let mut refs_tbl = write_txn
                .open_table(REFCOUNT_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            let existing = files
                .remove(vpath.as_str())
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            if let Some(guard) = existing {
                removed = true;
                let meta: VirtualFileMeta = serde_json::from_slice(guard.value())
                    .map_err(|e| YourByteError::Vault(e.to_string()))?;
                for chunk_id in meta.chunk_ids {
                    let current = refs_tbl
                        .get(chunk_id.as_str())
                        .map_err(|e| YourByteError::Vault(e.to_string()))?
                        .map(|g| g.value())
                        .unwrap_or(1);
                    if current <= 1 {
                        refs_tbl
                            .remove(chunk_id.as_str())
                            .map_err(|e| YourByteError::Vault(e.to_string()))?;
                        chunks_tbl
                            .remove(chunk_id.as_str())
                            .map_err(|e| YourByteError::Vault(e.to_string()))?;
                    } else {
                        refs_tbl
                            .insert(chunk_id.as_str(), current - 1)
                            .map_err(|e| YourByteError::Vault(e.to_string()))?;
                    }
                }
            } else {
                removed = false;
            }
        }
        write_txn
            .commit()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        Ok(removed)
    }

    /// Atomically moves or renames a virtual file within `redb` without re-compressing its chunks.
    pub fn move_file(&self, from: &VirtualPath, to: &VirtualPath) -> Result<VirtualFileMeta> {
        if from == to {
            return self
                .list_prefix(from)?
                .into_iter()
                .find(|m| m.path == from.as_str())
                .ok_or_else(|| YourByteError::NotFound(from.as_str().to_string()));
        }

        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let updated_meta: VirtualFileMeta;
        {
            let mut files = write_txn
                .open_table(FILES_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            if files
                .get(to.as_str())
                .map_err(|e| YourByteError::Vault(e.to_string()))?
                .is_some()
            {
                return Err(YourByteError::InvalidPath(format!(
                    "Destination already exists: {}",
                    to.as_str()
                )));
            }

            let existing = files
                .remove(from.as_str())
                .map_err(|e| YourByteError::Vault(e.to_string()))?
                .ok_or_else(|| YourByteError::NotFound(from.as_str().to_string()))?;

            let mut meta: VirtualFileMeta = serde_json::from_slice(existing.value())
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            meta.path = to.as_str().to_string();
            meta.updated_at_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(meta.updated_at_ms);

            let meta_bytes =
                serde_json::to_vec(&meta).map_err(|e| YourByteError::Vault(e.to_string()))?;
            files
                .insert(to.as_str(), meta_bytes.as_slice())
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            updated_meta = meta;
        }
        write_txn
            .commit()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        Ok(updated_meta)
    }

    /// Updates a virtual file's Tier 3 sync status inside `redb`.
    pub fn set_sync_state(&self, vpath: &VirtualPath, sync_state: SyncState) -> Result<VirtualFileMeta> {
        let write_txn = self
            .db
            .begin_write()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let updated_meta: VirtualFileMeta;
        {
            let mut files = write_txn
                .open_table(FILES_TABLE)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            let existing_bytes = {
                let guard = files
                    .get(vpath.as_str())
                    .map_err(|e| YourByteError::Vault(e.to_string()))?
                    .ok_or_else(|| YourByteError::NotFound(vpath.as_str().to_string()))?;
                guard.value().to_vec()
            };

            let mut meta: VirtualFileMeta = serde_json::from_slice(&existing_bytes)
                .map_err(|e| YourByteError::Vault(e.to_string()))?;

            meta.sync_state = sync_state;
            meta.updated_at_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(meta.updated_at_ms);

            let meta_bytes =
                serde_json::to_vec(&meta).map_err(|e| YourByteError::Vault(e.to_string()))?;
            files
                .insert(vpath.as_str(), meta_bytes.as_slice())
                .map_err(|e| YourByteError::Vault(e.to_string()))?;
            updated_meta = meta;
        }
        write_txn
            .commit()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        Ok(updated_meta)
    }

    pub fn stats(&self) -> Result<VaultStats> {
        let read_txn = self
            .db
            .begin_read()
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let files = read_txn
            .open_table(FILES_TABLE)
            .map_err(|e| YourByteError::Vault(e.to_string()))?;
        let chunks_tbl = read_txn
            .open_table(CHUNKS_TABLE)
            .map_err(|e| YourByteError::Vault(e.to_string()))?;

        let mut total_files = 0usize;
        let mut logical_bytes = 0u64;
        let mut compressed_bytes = 0u64;

        for entry in files
            .iter()
            .map_err(|e| YourByteError::Vault(e.to_string()))?
        {
            let (_, v) = entry.map_err(|e| YourByteError::Vault(e.to_string()))?;
            if let Ok(meta) = serde_json::from_slice::<VirtualFileMeta>(v.value()) {
                total_files += 1;
                logical_bytes = logical_bytes.saturating_add(meta.logical_size);
                compressed_bytes = compressed_bytes.saturating_add(meta.compressed_size);
            }
        }

        let unique_chunks = chunks_tbl
            .len()
            .map_err(|e| YourByteError::Vault(e.to_string()))? as usize;

        let compression_ratio = if compressed_bytes > 0 {
            logical_bytes as f64 / compressed_bytes as f64
        } else {
            1.0
        };

        Ok(VaultStats {
            total_files,
            logical_bytes,
            compressed_bytes,
            unique_chunks,
            compression_ratio,
        })
    }
}
