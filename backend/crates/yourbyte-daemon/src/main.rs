//! Your Byte Background Daemon (`yourbyte-daemon`)
//! Coordinates Tier 1 RAM Cache, Tier 2 NVMe Vault (`redb` + `zstd`), Tier 3 OpenDAL Sync,
//! the native VFS mount (`Y:\` / `~/Your-Byte`), and the Rust Axum HTTP API server.

mod api;

use anyhow::Result;
use api::{build_router, DaemonState};
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use tracing::info;
use yourbyte_core::cache::HotRingCache;
use yourbyte_core::vault::NvmeVault;
use yourbyte_vfs::{MountConfig, VfsHandle};

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter("yourbyte=info")
        .init();

    let vault_path = std::env::var("YOURBYTE_VAULT_PATH")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("./yourbyte.redb"));

    let ram_budget_mb: u64 = std::env::var("YOURBYTE_RAM_BUDGET_MB")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(2048);

    let port: u16 = std::env::var("YOURBYTE_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3001);

    let vault = Arc::new(NvmeVault::open(&vault_path, 3)?);
    let cache = Arc::new(HotRingCache::new(
        Arc::clone(&vault),
        ram_budget_mb * 1024 * 1024,
    ));
    let vfs = Arc::new(VfsHandle::new(
        MountConfig::default(),
        Arc::clone(&vault),
        Arc::clone(&cache),
    ));

    let daemon_state = Arc::new(DaemonState::new(
        Arc::clone(&vault),
        Arc::clone(&cache),
        Arc::clone(&vfs),
    ));
    let app = build_router(daemon_state);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;

    info!(
        mount_point = %vfs.config.mount_point,
        volume_label = %vfs.config.volume_label,
        ram_budget_mb = ram_budget_mb,
        api_addr = %addr,
        "Your Byte Rust daemon initialized"
    );

    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
            info!("Your Byte Rust daemon shutting down gracefully");
        })
        .await?;

    Ok(())
}
