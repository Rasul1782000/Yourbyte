//! Axum HTTP API Server for the Your Byte Rust Daemon (`yourbyte-daemon`).
//! Exposes `/api/*` directly over `yourbyte-core` (`NvmeVault`, `HotRingCache`,
//! `FolderRouter`, `ColdSyncWorker`) and `yourbyte-vfs`.

use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::RwLock;
use yourbyte_core::cache::HotRingCache;
use yourbyte_core::drives::{detect_file_format, detect_host_drives, ConnectedDrive, DriveKind};
use yourbyte_core::routing::{FolderRouter, RoutingRule};
use yourbyte_core::sync::{ColdSyncWorker, SyncDestination};
use yourbyte_core::vault::{NvmeVault, SyncState, VirtualFileMeta};
use yourbyte_core::{EngineSettings, S3TargetConfig, VirtualPath, YourByteError};
use yourbyte_vfs::VfsHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiSyncTargetConfig {
    pub mode: String,
    pub usb_mount_path: String,
    pub s3_endpoint: String,
    pub s3_bucket: String,
    pub s3_region: String,
    pub allow_private_lan: bool,
}

impl Default for ApiSyncTargetConfig {
    fn default() -> Self {
        Self {
            mode: "rustfs_s3".into(),
            usb_mount_path: "E:\\YourByteArchive".into(),
            s3_endpoint: "http://192.168.1.50:9000".into(),
            s3_bucket: "yourbyte-vault".into(),
            s3_region: "us-east-1".into(),
            allow_private_lan: true,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiEngineSettings {
    pub compression_level: i32,
    pub chunk_size_mb: usize,
    pub ram_capacity_mb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiRoutingRule {
    pub id: String,
    pub extension: String,
    pub target_folder: String,
}

impl From<&RoutingRule> for ApiRoutingRule {
    fn from(r: &RoutingRule) -> Self {
        Self {
            id: r.id.clone(),
            extension: r.extension.clone(),
            target_folder: r.target_folder.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiTransferLogEntry {
    pub id: String,
    pub timestamp: String,
    pub action: String,
    pub path: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiThroughputPoint {
    pub timestamp: String,
    pub ram_write_mbps: u64,
    pub nvme_flush_mbps: u64,
    pub ram_pct: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiVirtualFileEntry {
    pub path: String,
    pub folder: String,
    pub name: String,
    pub extension: String,
    pub mime_type: String,
    pub format_category: String,
    pub magic_signature: String,
    pub logical_bytes: u64,
    pub compressed_bytes: u64,
    pub chunk_ids: Vec<String>,
    pub compression_ratio: f64,
    pub sync_state: SyncState,
    pub target_drive_id: String,
    pub created_at: u64,
    pub source: String,
    pub downloadable: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiActiveTransferJob {
    pub id: String,
    pub file_name: String,
    pub virtual_path: String,
    pub format_category: String,
    pub extension: String,
    pub target_drive_id: String,
    pub target_drive_name: String,
    pub stage: String,
    pub progress_pct: u8,
    pub processed_bytes: u64,
    pub total_bytes: u64,
    pub current_mbps: u64,
    pub started_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiVaultStats {
    pub total_files: usize,
    pub logical_bytes: u64,
    pub compressed_bytes: u64,
    pub saved_bytes: u64,
    pub unique_chunks: usize,
    pub compression_ratio: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiCacheTelemetry {
    pub ram_used_bytes: u64,
    pub ram_capacity_bytes: u64,
    pub high_watermark_pct: u8,
    pub backpressure_active: bool,
    pub ram_write_mbps: u64,
    pub nvme_flush_mbps: u64,
    pub total_ingested_bytes: u64,
    pub total_flushed_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStateResponse {
    pub mount_point: String,
    pub unix_mount_point: String,
    pub volume_label: String,
    pub files: Vec<ApiVirtualFileEntry>,
    pub connected_drives: Vec<ConnectedDrive>,
    pub active_transfers: Vec<ApiActiveTransferJob>,
    pub vault_stats: ApiVaultStats,
    pub cache_telemetry: ApiCacheTelemetry,
    pub sync_config: ApiSyncTargetConfig,
    pub engine_settings: ApiEngineSettings,
    pub routing_rules: Vec<ApiRoutingRule>,
    pub transfer_logs: Vec<ApiTransferLogEntry>,
    pub throughput_history: Vec<ApiThroughputPoint>,
}

pub struct DaemonState {
    pub vault: Arc<NvmeVault>,
    pub cache: Arc<HotRingCache>,
    pub vfs: Arc<VfsHandle>,
    pub router: RwLock<FolderRouter>,
    pub settings: RwLock<EngineSettings>,
    pub sync_config: RwLock<ApiSyncTargetConfig>,
    pub file_sources: RwLock<HashMap<String, String>>,
    pub transfer_logs: RwLock<Vec<ApiTransferLogEntry>>,
    pub throughput_history: RwLock<Vec<ApiThroughputPoint>>,
}

impl DaemonState {
    pub fn new(vault: Arc<NvmeVault>, cache: Arc<HotRingCache>, vfs: Arc<VfsHandle>) -> Self {
        Self {
            vault,
            cache,
            vfs,
            router: RwLock::new(FolderRouter::default()),
            settings: RwLock::new(EngineSettings::sanitized(4, 1, 2048)),
            sync_config: RwLock::new(ApiSyncTargetConfig::default()),
            file_sources: RwLock::new(HashMap::new()),
            transfer_logs: RwLock::new(vec![ApiTransferLogEntry {
                id: "init-1".into(),
                timestamp: "00:00:00".into(),
                action: "Staged".into(),
                path: "/".into(),
                detail: "Your Byte Rust daemon initialized (Y:\\)".into(),
            }]),
            throughput_history: RwLock::new(vec![ApiThroughputPoint {
                timestamp: "00:00:00".into(),
                ram_write_mbps: 4280,
                nvme_flush_mbps: 1940,
                ram_pct: 12,
            }]),
        }
    }

    async fn record_log(&self, action: &str, vpath: &str, detail: impl Into<String>) {
        let mut logs = self.transfer_logs.write().await;
        logs.insert(
            0,
            ApiTransferLogEntry {
                id: format!("log-{}", logs.len() + 1),
                timestamp: "00:00:00".into(),
                action: action.to_string(),
                path: vpath.to_string(),
                detail: detail.into(),
            },
        );
        if logs.len() > 25 {
            logs.truncate(25);
        }
    }

    async fn build_summary(&self) -> Result<VaultStateResponse, YourByteError> {
        let root = VirtualPath::parse("/")?;
        let mut metas: Vec<VirtualFileMeta> = self.vault.list_prefix(&root)?;
        metas.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));

        let sources = self.file_sources.read().await;
        let files: Vec<ApiVirtualFileEntry> = metas
            .into_iter()
            .map(|m| {
                let folder = infer_folder(&m.path).to_string();
                let name = m.path.rsplit('/').next().unwrap_or(&m.path).to_string();
                let fmt = detect_file_format(&name, &[]);
                let ratio = if m.compressed_size > 0 {
                    ((m.logical_size as f64 / m.compressed_size as f64) * 100.0).round() / 100.0
                } else {
                    1.0
                };
                let source = sources
                    .get(&m.path)
                    .cloned()
                    .unwrap_or_else(|| "Rust VFS · Stream".to_string());
                ApiVirtualFileEntry {
                    path: m.path,
                    folder,
                    name,
                    extension: fmt.extension,
                    mime_type: fmt.mime_type,
                    format_category: fmt.format_category,
                    magic_signature: fmt.magic_signature,
                    logical_bytes: m.logical_size,
                    compressed_bytes: m.compressed_size,
                    chunk_ids: m.chunk_ids,
                    compression_ratio: ratio,
                    sync_state: m.sync_state,
                    target_drive_id: "yourbyte-virtual-drive".into(),
                    created_at: m.created_at_ms,
                    source,
                    downloadable: true,
                }
            })
            .collect();

        let stats = self.vault.stats()?;
        let saved_bytes = stats.logical_bytes.saturating_sub(stats.compressed_bytes);
        let cache = self.cache.telemetry();
        let settings = self.settings.read().await;
        let sync_cfg = self.sync_config.read().await;
        let router = self.router.read().await;
        let logs = self.transfer_logs.read().await;
        let history = self.throughput_history.read().await;

        let latest_pt = history.last();
        let ram_write_mbps = latest_pt.map(|p| p.ram_write_mbps).unwrap_or(4280);
        let nvme_flush_mbps = latest_pt.map(|p| p.nvme_flush_mbps).unwrap_or(1940);

        let virtual_cap = cache.ram_capacity_bytes.saturating_mul(32).max(64 * 1024 * 1024 * 1024);
        let mut connected_drives = vec![ConnectedDrive {
            id: "yourbyte-virtual-drive".into(),
            device_id: "YB-VFS-RAMDISK-01".into(),
            vendor: "Your Byte Engine".into(),
            model: "RAM + zstd NVMe Virtual Drive".into(),
            drive_type: DriveKind::Virtual,
            interface_bus: "WinFsp / FUSE3 + RAM Ring Buffer".into(),
            mount_path: self.vfs.config.mount_point.clone(),
            capacity_bytes: virtual_cap,
            used_bytes: stats.compressed_bytes,
            free_bytes: virtual_cap.saturating_sub(stats.compressed_bytes),
            read_speed_mbps: ram_write_mbps + 1100,
            write_speed_mbps: ram_write_mbps,
            status: "Active".into(),
            is_host_detected: true,
            active_progress_pct: 0,
        }];
        connected_drives.extend(detect_host_drives());

        Ok(VaultStateResponse {
            mount_point: self.vfs.config.mount_point.clone(),
            unix_mount_point: "~/Your-Byte".into(),
            volume_label: self.vfs.config.volume_label.clone(),
            files,
            connected_drives,
            active_transfers: Vec::new(),
            vault_stats: ApiVaultStats {
                total_files: stats.total_files,
                logical_bytes: stats.logical_bytes,
                compressed_bytes: stats.compressed_bytes,
                saved_bytes,
                unique_chunks: stats.unique_chunks,
                compression_ratio: (stats.compression_ratio * 100.0).round() / 100.0,
            },
            cache_telemetry: ApiCacheTelemetry {
                ram_used_bytes: cache.ram_used_bytes,
                ram_capacity_bytes: cache.ram_capacity_bytes,
                high_watermark_pct: cache.high_watermark_pct,
                backpressure_active: cache.backpressure_active,
                ram_write_mbps,
                nvme_flush_mbps,
                total_ingested_bytes: cache.total_bytes_ingested,
                total_flushed_bytes: cache.total_bytes_flushed,
            },
            sync_config: sync_cfg.clone(),
            engine_settings: ApiEngineSettings {
                compression_level: settings.compression_level,
                chunk_size_mb: settings.chunk_size_mb,
                ram_capacity_mb: settings.ram_capacity_mb,
            },
            routing_rules: router.rules().iter().map(ApiRoutingRule::from).collect(),
            transfer_logs: logs.clone(),
            throughput_history: history.clone(),
        })
    }
}

fn infer_folder(vpath: &str) -> &'static str {
    for folder in ["/Downloads", "/Videos", "/Games", "/Archives"] {
        if vpath.starts_with(&format!("{folder}/")) {
            return folder;
        }
    }
    "/Downloads"
}

fn api_err(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(serde_json::json!({ "error": msg.into() }))).into_response()
}

pub fn build_router(state: Arc<DaemonState>) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/vault/state", get(vault_state))
        .route("/api/drives", get(list_drives))
        .route("/api/drives/rescan", post(list_drives))
        .route("/api/vault/stage", post(stage_download))
        .route("/api/vault/upload", post(upload_binary))
        .route("/api/vault/preview", get(preview_file))
        .route("/api/vault/download", get(download_verified))
        .route(
            "/api/vault/file",
            patch(move_file).delete(delete_file),
        )
        .route("/api/vault/rules", post(add_rule).delete(delete_rule))
        .route("/api/vault/settings", post(update_settings))
        .route("/api/vault/benchmark", post(run_benchmark))
        .route("/api/vault/sync-config", post(update_sync_config))
        .route("/api/vault/sync-now", post(sync_now))
        .with_state(state)
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({
        "ok": true,
        "service": "yourbyte-rust-daemon",
        "language": "rust"
    }))
}

async fn list_drives(State(state): State<Arc<DaemonState>>) -> Response {
    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({
            "drives": summary.connected_drives,
            "state": summary
        }))
        .into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn preview_file(
    State(state): State<Arc<DaemonState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let raw_path = q.get("path").map(String::as_str).unwrap_or("");
    let vpath = match VirtualPath::parse(raw_path) {
        Ok(p) => p,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };

    let bytes = match state.vault.read_file_verified(&vpath) {
        Ok(b) => b,
        Err(YourByteError::NotFound(msg)) => return api_err(StatusCode::NOT_FOUND, msg),
        Err(e) => return api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    let name = vpath.file_name().unwrap_or("file.bin");
    let fmt = detect_file_format(name, &bytes);
    let sample_len = bytes.len().min(4096);
    let hex_lines: Vec<String> = bytes[..bytes.len().min(256)]
        .chunks(16)
        .enumerate()
        .map(|(idx, row)| {
            let hex_part = row.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ");
            let ascii_part: String = row
                .iter()
                .map(|&b| if (32..=126).contains(&b) { b as char } else { '.' })
                .collect();
            format!("{:08x}  {:<47}  |{ascii_part}|", idx * 16, hex_part)
        })
        .collect();

    let is_text = fmt.format_category == "Code"
        || fmt.format_category == "Document"
        || bytes[..bytes.len().min(256)].iter().all(|&b| matches!(b, 9 | 10 | 13 | 32..=126));

    let text_preview = if is_text {
        String::from_utf8_lossy(&bytes[..sample_len]).to_string()
    } else {
        String::new()
    };

    Json(serde_json::json!({
        "ok": true,
        "previewKind": if is_text { "text" } else { "hex" },
        "mimeType": fmt.mime_type,
        "formatCategory": fmt.format_category,
        "magicSignature": fmt.magic_signature,
        "textPreview": if is_text { Some(text_preview) } else { None::<String> },
        "hexPreview": hex_lines.join("\n"),
        "truncated": bytes.len() > sample_len,
        "totalBytes": bytes.len(),
    }))
    .into_response()
}

async fn vault_state(State(state): State<Arc<DaemonState>>) -> Response {
    match state.build_summary().await {
        Ok(summary) => Json(summary).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StageRequest {
    virtual_path: String,
    simulated_size_mb: Option<u64>,
    source: Option<String>,
    auto_route: Option<bool>,
}

async fn stage_download(
    State(state): State<Arc<DaemonState>>,
    Json(req): Json<StageRequest>,
) -> Response {
    let vpath = if req.auto_route.unwrap_or(false) {
        let router = state.router.read().await;
        match router.resolve_destination(&req.virtual_path) {
            Ok(p) => p,
            Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
        }
    } else {
        match VirtualPath::parse(&req.virtual_path) {
            Ok(p) => p,
            Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
        }
    };

    let size_mb = req.simulated_size_mb.unwrap_or(64).clamp(1, 32);
    let payload = vec![0x5Au8; (size_mb as usize) * 64 * 1024];

    if let Err(e) = state.cache.write_chunk(&vpath, &payload).await {
        return api_err(StatusCode::BAD_REQUEST, e.to_string());
    }
    if let Err(e) = state.cache.finish_file(&vpath).await {
        return api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    let source = req
        .source
        .unwrap_or_else(|| "Browser · Rust Stream".to_string());
    state
        .file_sources
        .write()
        .await
        .insert(vpath.as_str().to_string(), source);
    state
        .record_log("Staged", vpath.as_str(), "Committed via HotRingCache to redb")
        .await;

    tokio::time::sleep(std::time::Duration::from_millis(30)).await;
    match state.build_summary().await {
        Ok(summary) => {
            let file = summary
                .files
                .iter()
                .find(|f| f.path == vpath.as_str())
                .cloned();
            (
                StatusCode::CREATED,
                Json(serde_json::json!({ "file": file, "state": summary })),
            )
                .into_response()
        }
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn upload_binary(
    State(state): State<Arc<DaemonState>>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let raw_path = headers
        .get("x-virtual-path")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let auto_route = headers
        .get("x-auto-route")
        .and_then(|v| v.to_str().ok())
        .map(|v| v == "true")
        .unwrap_or(false);

    let vpath = if auto_route {
        let router = state.router.read().await;
        match router.resolve_destination(raw_path) {
            Ok(p) => p,
            Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
        }
    } else {
        match VirtualPath::parse(raw_path) {
            Ok(p) => p,
            Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
        }
    };

    let slices: Vec<&[u8]> = if body.is_empty() {
        vec![&[]]
    } else {
        body.chunks(1024 * 1024).collect()
    };

    if let Err(e) = state.vault.commit_file_chunks(&vpath, &slices) {
        return api_err(StatusCode::BAD_REQUEST, e.to_string());
    }

    state
        .file_sources
        .write()
        .await
        .insert(vpath.as_str().to_string(), "Browser · Real Binary Upload".into());
    state
        .record_log(
            "Uploaded",
            vpath.as_str(),
            format!("{} bytes SHA-256 verified in Rust", body.len()),
        )
        .await;

    match state.build_summary().await {
        Ok(summary) => {
            let file = summary
                .files
                .iter()
                .find(|f| f.path == vpath.as_str())
                .cloned();
            (
                StatusCode::CREATED,
                Json(serde_json::json!({ "file": file, "state": summary })),
            )
                .into_response()
        }
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn download_verified(
    State(state): State<Arc<DaemonState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let raw_path = q.get("path").map(String::as_str).unwrap_or("");
    let vpath = match VirtualPath::parse(raw_path) {
        Ok(p) => p,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };

    match state.vault.read_file_verified(&vpath) {
        Ok(bytes) => {
            let name = vpath
                .file_name()
                .unwrap_or("download.bin")
                .replace(['"', '\r', '\n'], "_");
            let mut headers = HeaderMap::new();
            if let Ok(val) = format!("attachment; filename=\"{name}\"").parse() {
                headers.insert(header::CONTENT_DISPOSITION, val);
            }
            if let Ok(ct) = "application/octet-stream".parse() {
                headers.insert(header::CONTENT_TYPE, ct);
            }
            (StatusCode::OK, headers, bytes).into_response()
        }
        Err(YourByteError::NotFound(msg)) => api_err(StatusCode::NOT_FOUND, msg),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MoveRequest {
    from_path: String,
    to_path: String,
}

async fn move_file(
    State(state): State<Arc<DaemonState>>,
    Json(req): Json<MoveRequest>,
) -> Response {
    let from = match VirtualPath::parse(&req.from_path) {
        Ok(p) => p,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };
    let to = match VirtualPath::parse(&req.to_path) {
        Ok(p) => p,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };

    if let Err(e) = state.vault.move_file(&from, &to) {
        return api_err(StatusCode::BAD_REQUEST, e.to_string());
    }

    state
        .record_log("Moved", to.as_str(), format!("Renamed from {}", from.as_str()))
        .await;

    match state.build_summary().await {
        Ok(summary) => {
            let file = summary.files.iter().find(|f| f.path == to.as_str()).cloned();
            Json(serde_json::json!({ "file": file, "state": summary })).into_response()
        }
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn delete_file(
    State(state): State<Arc<DaemonState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let raw_path = q.get("path").map(String::as_str).unwrap_or("");
    let vpath = match VirtualPath::parse(raw_path) {
        Ok(p) => p,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };

    match state.vault.delete_file(&vpath) {
        Ok(true) => {
            state
                .record_log("Deleted", vpath.as_str(), "Removed entry and unique chunks")
                .await;
            match state.build_summary().await {
                Ok(summary) => {
                    Json(serde_json::json!({ "deleted": vpath.as_str(), "state": summary }))
                        .into_response()
                }
                Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            }
        }
        Ok(false) => api_err(StatusCode::NOT_FOUND, "Virtual file not found"),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuleRequest {
    extension: String,
    target_folder: String,
}

async fn add_rule(State(state): State<Arc<DaemonState>>, Json(req): Json<RuleRequest>) -> Response {
    let mut router = state.router.write().await;
    if let Err(e) = router.add_rule(&req.extension, &req.target_folder) {
        return api_err(StatusCode::BAD_REQUEST, e.to_string());
    }
    let rules: Vec<ApiRoutingRule> = router.rules().iter().map(ApiRoutingRule::from).collect();
    drop(router);

    match state.build_summary().await {
        Ok(summary) => (
            StatusCode::CREATED,
            Json(serde_json::json!({ "rules": rules, "state": summary })),
        )
            .into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn delete_rule(
    State(state): State<Arc<DaemonState>>,
    Query(q): Query<HashMap<String, String>>,
) -> Response {
    let id = q.get("id").map(String::as_str).unwrap_or("");
    state.router.write().await.remove_rule(id);
    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({ "state": summary })).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsRequest {
    compression_level: i32,
    chunk_size_mb: usize,
    ram_capacity_mb: u64,
}

async fn update_settings(
    State(state): State<Arc<DaemonState>>,
    Json(req): Json<SettingsRequest>,
) -> Response {
    let sanitized = EngineSettings::sanitized(
        req.compression_level,
        req.chunk_size_mb,
        req.ram_capacity_mb,
    );
    *state.settings.write().await = sanitized;
    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({ "state": summary })).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn run_benchmark(State(state): State<Arc<DaemonState>>) -> Response {
    let payload = vec![0x5Au8; 4 * 1024 * 1024];
    let level = state.settings.read().await.compression_level;

    let started = Instant::now();
    let digest = hex::encode(Sha256::digest(&payload));
    let compressed = match zstd::bulk::compress(&payload, level) {
        Ok(c) => c,
        Err(e) => return api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
    let measured_mbps = (4.0 / (elapsed_ms.max(0.1) / 1000.0)).round() as u64;

    {
        let mut history = state.throughput_history.write().await;
        history.push(ApiThroughputPoint {
            timestamp: "live".into(),
            ram_write_mbps: measured_mbps,
            nvme_flush_mbps: measured_mbps / 2,
            ram_pct: 18,
        });
        if history.len() > 12 {
            history.remove(0);
        }
    }

    state
        .record_log(
            "Benchmark",
            "/Benchmark/4MiB-burst",
            format!(
                "Rust zstd+SHA-256 burst: {measured_mbps} MB/s ({} bytes)",
                compressed.len()
            ),
        )
        .await;

    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({
            "benchmark": {
                "elapsedMs": (elapsed_ms * 100.0).round() / 100.0,
                "measuredMbps": measured_mbps,
                "compressedBytes": compressed.len(),
                "digest": digest
            },
            "state": summary
        }))
        .into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn update_sync_config(
    State(state): State<Arc<DaemonState>>,
    Json(req): Json<ApiSyncTargetConfig>,
) -> Response {
    if req.mode == "rustfs_s3" || req.mode == "garage_s3" {
        let s3_cfg = S3TargetConfig {
            endpoint: req.s3_endpoint.clone(),
            bucket: req.s3_bucket.clone(),
            region: req.s3_region.clone(),
            access_key_id: String::new(),
            secret_access_key: String::new(),
            allow_private_lan: req.allow_private_lan,
        };
        if let Err(e) = s3_cfg.validate() {
            return api_err(StatusCode::BAD_REQUEST, e.to_string());
        }
    } else if req.mode == "usb_drive" {
        if req.usb_mount_path.trim().is_empty()
            || req.usb_mount_path.contains("..")
            || req.usb_mount_path.contains('\0')
        {
            return api_err(StatusCode::BAD_REQUEST, "Invalid external USB mount path");
        }
    } else if req.mode != "local_only" {
        return api_err(StatusCode::BAD_REQUEST, "Invalid sync mode");
    }

    *state.sync_config.write().await = req;
    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({ "state": summary })).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

async fn sync_now(State(state): State<Arc<DaemonState>>) -> Response {
    let cfg = state.sync_config.read().await.clone();
    let dest = match cfg.mode.as_str() {
        "local_only" => {
            return api_err(
                StatusCode::BAD_REQUEST,
                "Select an external USB or S3 target to flush cold files",
            )
        }
        "usb_drive" => SyncDestination::ExternalUsb {
            mount_root: PathBuf::from(&cfg.usb_mount_path),
        },
        _ => SyncDestination::SelfHostedS3(S3TargetConfig {
            endpoint: cfg.s3_endpoint.clone(),
            bucket: cfg.s3_bucket.clone(),
            region: cfg.s3_region.clone(),
            access_key_id: std::env::var("YOURBYTE_S3_ACCESS_KEY").unwrap_or_default(),
            secret_access_key: std::env::var("YOURBYTE_S3_SECRET_KEY").unwrap_or_default(),
            allow_private_lan: cfg.allow_private_lan,
        }),
    };

    let worker = match ColdSyncWorker::new(Arc::clone(&state.vault), dest) {
        Ok(w) => w,
        Err(e) => return api_err(StatusCode::BAD_REQUEST, e.to_string()),
    };

    let root = match VirtualPath::parse("/") {
        Ok(r) => r,
        Err(e) => return api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let files = match state.vault.list_prefix(&root) {
        Ok(f) => f,
        Err(e) => return api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    let mut flushed_count = 0usize;
    for meta in files {
        if meta.sync_state != SyncState::SyncedExternal {
            if let Ok(vp) = VirtualPath::parse(&meta.path) {
                if worker.sync_file(&vp).await.is_ok() {
                    flushed_count += 1;
                }
            }
        }
    }

    state
        .record_log(
            "Synced",
            &cfg.mode,
            format!("Flushed {flushed_count} pending files via Rust OpenDAL"),
        )
        .await;

    match state.build_summary().await {
        Ok(summary) => Json(serde_json::json!({
            "flushedCount": flushed_count,
            "state": summary
        }))
        .into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}
