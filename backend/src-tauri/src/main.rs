#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Arc;
use tauri::State;
use yourbyte_core::cache::{CacheTelemetry, HotRingCache};
use yourbyte_core::vault::{NvmeVault, VaultStats, VirtualFileMeta};
use yourbyte_core::VirtualPath;

struct AppState {
    vault: Arc<NvmeVault>,
    cache: Arc<HotRingCache>,
}

#[tauri::command]
fn list_virtual_folder(state: State<'_, AppState>, prefix: String) -> Result<Vec<VirtualFileMeta>, String> {
    let vpath = VirtualPath::parse(&prefix).map_err(|e| e.to_string())?;
    state.vault.list_prefix(&vpath).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_vault_telemetry(state: State<'_, AppState>) -> Result<(VaultStats, CacheTelemetry), String> {
    let stats = state.vault.stats().map_err(|e| e.to_string())?;
    let cache = state.cache.telemetry();
    Ok((stats, cache))
}

#[tauri::command]
fn delete_virtual_file(state: State<'_, AppState>, path: String) -> Result<bool, String> {
    let vpath = VirtualPath::parse(&path).map_err(|e| e.to_string())?;
    state.vault.delete_file(&vpath).map_err(|e| e.to_string())
}

fn main() {
    let vault = Arc::new(
        NvmeVault::open("./yourbyte.redb", 3).expect("Failed to open YourByte NVMe vault"),
    );
    let cache = Arc::new(HotRingCache::new(Arc::clone(&vault), 2048 * 1024 * 1024));

    tauri::Builder::default()
        .manage(AppState { vault, cache })
        .invoke_handler(tauri::generate_handler![
            list_virtual_folder,
            get_vault_telemetry,
            delete_virtual_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running YourByte desktop application");
}
