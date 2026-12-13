//! Tier 1: Bounded Hot RAM Ring Buffer & Async Background Flusher.
//! Absorbs multi-GB/s browser write bursts without blocking VFS calls on disk I/O,
//! applying 80% high-watermark backpressure so RAM never overflows.

use crate::vault::NvmeVault;
use crate::{Result, VirtualPath, YourByteError, MAX_CHUNK_BYTES, MIN_CHUNK_BYTES};
use bytes::{BufMut, BytesMut};
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tokio::sync::{mpsc, Notify};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheTelemetry {
    pub ram_used_bytes: u64,
    pub ram_capacity_bytes: u64,
    pub high_watermark_pct: u8,
    pub backpressure_active: bool,
    pub active_staging_files: usize,
    pub total_bytes_ingested: u64,
    pub total_bytes_flushed: u64,
}

struct StagingFileBuffer {
    buffer: BytesMut,
    chunks: Vec<Vec<u8>>,
}

struct FlushJob {
    path: VirtualPath,
    chunks: Vec<Vec<u8>>,
    byte_size: u64,
}

pub struct HotRingCache {
    capacity_bytes: u64,
    high_watermark_bytes: u64,
    used_bytes: Arc<AtomicU64>,
    ingested_bytes: Arc<AtomicU64>,
    flushed_bytes: Arc<AtomicU64>,
    staging: Arc<DashMap<String, StagingFileBuffer>>,
    flush_tx: mpsc::Sender<FlushJob>,
    backpressure_notify: Arc<Notify>,
}

impl HotRingCache {
    pub fn new(vault: Arc<NvmeVault>, capacity_bytes: u64) -> Self {
        let cap = capacity_bytes.max((MIN_CHUNK_BYTES * 4) as u64);
        let high_watermark_bytes = (cap as f64 * 0.80) as u64;
        let used_bytes = Arc::new(AtomicU64::new(0));
        let ingested_bytes = Arc::new(AtomicU64::new(0));
        let flushed_bytes = Arc::new(AtomicU64::new(0));
        let staging = Arc::new(DashMap::new());
        let backpressure_notify = Arc::new(Notify::new());

        let (flush_tx, mut flush_rx) = mpsc::channel::<FlushJob>(256);

        let used_clone = Arc::clone(&used_bytes);
        let flushed_clone = Arc::clone(&flushed_bytes);
        let notify_clone = Arc::clone(&backpressure_notify);

        tokio::spawn(async move {
            while let Some(job) = flush_rx.recv().await {
                let vault_ref = Arc::clone(&vault);
                let path_clone = job.path.clone();
                let chunks_owned = job.chunks;

                let res = tokio::task::spawn_blocking(move || {
                    let slices: Vec<&[u8]> = chunks_owned.iter().map(|c| c.as_slice()).collect();
                    vault_ref.commit_file_chunks(&path_clone, &slices)
                })
                .await;

                if let Ok(Ok(_meta)) = res {
                    flushed_clone.fetch_add(job.byte_size, Ordering::Relaxed);
                }
                let _ = used_clone.fetch_update(Ordering::AcqRel, Ordering::Acquire, |cur| {
                    Some(cur.saturating_sub(job.byte_size))
                });
                notify_clone.notify_waiters();
            }
        });

        Self {
            capacity_bytes: cap,
            high_watermark_bytes,
            used_bytes,
            ingested_bytes,
            flushed_bytes,
            staging,
            flush_tx,
            backpressure_notify,
        }
    }

    /// Writes incoming bytes from VFS directly into the RAM ring buffer.
    /// Waits briefly only if RAM usage hits the 80% high-watermark backpressure threshold.
    pub async fn write_chunk(&self, vpath: &VirtualPath, data: &[u8]) -> Result<()> {
        let add_len = data.len() as u64;
        while self.used_bytes.load(Ordering::Acquire).saturating_add(add_len)
            > self.high_watermark_bytes
        {
            tokio::time::timeout(
                std::time::Duration::from_secs(5),
                self.backpressure_notify.notified(),
            )
            .await
            .map_err(|_| YourByteError::BackpressureTimeout)?;
        }

        self.used_bytes.fetch_add(add_len, Ordering::AcqRel);
        self.ingested_bytes.fetch_add(add_len, Ordering::Relaxed);

        let mut entry = self
            .staging
            .entry(vpath.as_str().to_string())
            .or_insert_with(|| StagingFileBuffer {
                buffer: BytesMut::with_capacity(MIN_CHUNK_BYTES),
                chunks: Vec::new(),
            });

        let mut offset = 0;
        while offset < data.len() {
            let remaining_in_chunk = MAX_CHUNK_BYTES - entry.buffer.len();
            let take = (data.len() - offset).min(remaining_in_chunk);
            entry.buffer.put_slice(&data[offset..offset + take]);
            offset += take;

            if entry.buffer.len() >= MIN_CHUNK_BYTES {
                let completed = entry.buffer.split().freeze().to_vec();
                entry.chunks.push(completed);
            }
        }

        Ok(())
    }

    /// Reads uncommitted bytes if still hot in RAM, avoiding roundtrip decompression.
    pub fn read_hot(&self, vpath: &VirtualPath) -> Option<Vec<u8>> {
        let entry = self.staging.get(vpath.as_str())?;
        let total: usize =
            entry.chunks.iter().map(|c| c.len()).sum::<usize>() + entry.buffer.len();
        let mut out = Vec::with_capacity(total);
        for chunk in &entry.chunks {
            out.extend_from_slice(chunk);
        }
        out.extend_from_slice(&entry.buffer);
        Some(out)
    }

    /// Marks file stream complete and dispatches async flush to Tier 2 NVMe Vault.
    pub async fn finish_file(&self, vpath: &VirtualPath) -> Result<()> {
        let Some((_, mut entry)) = self.staging.remove(vpath.as_str()) else {
            return Ok(());
        };

        if !entry.buffer.is_empty() {
            entry.chunks.push(entry.buffer.split().freeze().to_vec());
        }

        let byte_size: u64 = entry.chunks.iter().map(|c| c.len() as u64).sum();
        self.flush_tx
            .send(FlushJob {
                path: vpath.clone(),
                chunks: entry.chunks,
                byte_size,
            })
            .await
            .map_err(|_| YourByteError::Vault("Background flusher channel closed".into()))?;

        Ok(())
    }

    pub fn telemetry(&self) -> CacheTelemetry {
        let used = self.used_bytes.load(Ordering::Relaxed);
        CacheTelemetry {
            ram_used_bytes: used,
            ram_capacity_bytes: self.capacity_bytes,
            high_watermark_pct: 80,
            backpressure_active: used >= self.high_watermark_bytes,
            active_staging_files: self.staging.len(),
            total_bytes_ingested: self.ingested_bytes.load(Ordering::Relaxed),
            total_bytes_flushed: self.flushed_bytes.load(Ordering::Relaxed),
        }
    }
}
