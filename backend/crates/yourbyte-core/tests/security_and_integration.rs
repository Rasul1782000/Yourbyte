use tempfile::tempdir;
use yourbyte_core::cache::HotRingCache;
use yourbyte_core::routing::FolderRouter;
use yourbyte_core::sync::ColdSyncWorker;
use yourbyte_core::vault::NvmeVault;
use yourbyte_core::{EngineSettings, S3TargetConfig, VirtualPath, YourByteError, MAX_CHUNK_BYTES};

#[test]
fn virtual_path_blocks_traversal_and_reserved_names() {
    assert!(VirtualPath::parse("../etc/passwd").is_err());
    assert!(VirtualPath::parse("Downloads/../../secret").is_err());
    assert!(VirtualPath::parse("Downloads/file\0name.iso").is_err());
    assert!(VirtualPath::parse("/Downloads/CON.txt").is_err());
    assert!(VirtualPath::parse("/Downloads/NUL").is_err());
    assert!(VirtualPath::parse("").is_err());

    let valid = VirtualPath::parse(r"Y:\Downloads\ubuntu-24.04.iso").unwrap();
    assert_eq!(valid.as_str(), "/Downloads/ubuntu-24.04.iso");
    assert_eq!(valid.file_name(), Some("ubuntu-24.04.iso"));
}

#[test]
fn folder_router_maps_extensions_and_strips_traversal() {
    let router = FolderRouter::default();
    let movie = router.resolve_destination(r"C:\Temp\demo_clip.mov").unwrap();
    assert_eq!(movie.as_str(), "/Videos/demo_clip.mov");

    let game = router.resolve_destination("../../assets.pak").unwrap();
    assert_eq!(game.as_str(), "/Games/assets.pak");
}

#[test]
fn engine_settings_clamps_bounds() {
    let settings = EngineSettings::sanitized(99, 32, 16);
    assert_eq!(settings.compression_level, 19);
    assert_eq!(settings.chunk_size_mb, 4);
    assert_eq!(settings.ram_capacity_mb, 256);
}

#[test]
fn s3_config_blocks_ssrf_and_metadata_endpoints() {
    let metadata = S3TargetConfig {
        endpoint: "http://169.254.169.254/latest/meta-data".into(),
        bucket: "yourbyte".into(),
        region: "us-east-1".into(),
        access_key_id: "key".into(),
        secret_access_key: "secret".into(),
        allow_private_lan: true,
    };
    assert!(matches!(
        metadata.validate(),
        Err(YourByteError::UnsafeEndpoint(_))
    ));

    let google_metadata = S3TargetConfig {
        endpoint: "http://metadata.google.internal".into(),
        bucket: "yourbyte".into(),
        region: "us-east-1".into(),
        access_key_id: "key".into(),
        secret_access_key: "secret".into(),
        allow_private_lan: true,
    };
    assert!(google_metadata.validate().is_err());

    let valid_rustfs_lan = S3TargetConfig {
        endpoint: "http://192.168.1.50:9000".into(),
        bucket: "yourbyte-vault".into(),
        region: "us-east-1".into(),
        access_key_id: "rustfs".into(),
        secret_access_key: "supersecret".into(),
        allow_private_lan: true,
    };
    assert!(valid_rustfs_lan.validate().is_ok());
}

#[test]
fn vault_compresses_deduplicates_and_verifies_sha256() {
    let dir = tempdir().unwrap();
    let vault = NvmeVault::open(dir.path().join("yourbyte.redb"), 3).unwrap();

    let chunk_a = vec![0xABu8; 1024 * 1024];
    let p1 = VirtualPath::parse("/Downloads/archive_a.bin").unwrap();
    let p2 = VirtualPath::parse("/Archives/archive_b.bin").unwrap();

    let m1 = vault.commit_file_chunks(&p1, &[&chunk_a]).unwrap();
    let m2 = vault.commit_file_chunks(&p2, &[&chunk_a]).unwrap();

    assert!(m1.compressed_size < m1.logical_size);
    assert_eq!(m1.chunk_ids, m2.chunk_ids);
    assert_eq!(vault.stats().unwrap().unique_chunks, 1);

    let restored = vault.read_file_verified(&p1).unwrap();
    assert_eq!(restored, chunk_a);

    assert!(vault.delete_file(&p1).unwrap());
    assert!(vault.read_file_verified(&p2).is_ok());
    assert!(vault.delete_file(&p2).unwrap());
    assert_eq!(vault.stats().unwrap().unique_chunks, 0);
}

#[test]
fn vault_rejects_oversized_chunk_to_prevent_zip_bombs() {
    let dir = tempdir().unwrap();
    let vault = NvmeVault::open(dir.path().join("yourbyte.redb"), 3).unwrap();
    let oversized = vec![0u8; MAX_CHUNK_BYTES + 1];
    let vpath = VirtualPath::parse("/Downloads/bomb.bin").unwrap();

    let err = vault.commit_file_chunks(&vpath, &[&oversized]).unwrap_err();
    assert!(matches!(err, YourByteError::ChunkTooLarge { .. }));
}

#[tokio::test]
async fn hot_ring_cache_streams_and_flushes_to_vault() {
    let dir = tempdir().unwrap();
    let vault = std::sync::Arc::new(NvmeVault::open(dir.path().join("yourbyte.redb"), 3).unwrap());
    let cache = HotRingCache::new(vault.clone(), 16 * 1024 * 1024);

    let vpath = VirtualPath::parse("/Games/installer.bin").unwrap();
    let payload = vec![0x55u8; 1_500_000];
    cache.write_chunk(&vpath, &payload).await.unwrap();

    assert_eq!(cache.read_hot(&vpath).unwrap().len(), payload.len());
    cache.finish_file(&vpath).await.unwrap();

    tokio::time::sleep(std::time::Duration::from_millis(120)).await;
    let restored = vault.read_file_verified(&vpath).unwrap();
    assert_eq!(restored.len(), payload.len());
}

#[test]
fn usb_path_confinement_prevents_escape() {
    let dir = tempdir().unwrap();
    let valid = VirtualPath::parse("/Videos/capture.mp4").unwrap();
    let resolved = ColdSyncWorker::resolve_confined_usb_path(dir.path(), &valid).unwrap();
    assert!(resolved.starts_with(std::fs::canonicalize(dir.path()).unwrap()));
}

#[test]
fn vault_move_file_and_sync_state_persist_atomically() {
    let dir = tempdir().unwrap();
    let vault = NvmeVault::open(dir.path().join("yourbyte.redb"), 3).unwrap();
    let src = VirtualPath::parse("/Downloads/clip.mov").unwrap();
    let dst = VirtualPath::parse("/Videos/clip.mov").unwrap();

    let payload = vec![0xCDu8; 64 * 1024];
    vault.commit_file_chunks(&src, &[&payload]).unwrap();

    let moved = vault.move_file(&src, &dst).unwrap();
    assert_eq!(moved.path, "/Videos/clip.mov");
    assert!(vault.read_file_verified(&src).is_err());
    assert_eq!(vault.read_file_verified(&dst).unwrap(), payload);

    let synced = vault
        .set_sync_state(&dst, yourbyte_core::vault::SyncState::SyncedExternal)
        .unwrap();
    assert_eq!(
        synced.sync_state,
        yourbyte_core::vault::SyncState::SyncedExternal
    );
}

#[test]
fn folder_router_adds_and_removes_rules_safely() {
    let mut router = FolderRouter::default();
    assert!(router.add_rule(".mkv", "/Videos").is_ok());
    assert_eq!(
        router.resolve_destination("movie.mkv").unwrap().as_str(),
        "/Videos/movie.mkv"
    );
    assert!(router.add_rule("../bad", "/Videos").is_err());
    router.remove_rule("rule-mkv");
    assert_eq!(
        router.resolve_destination("movie.mkv").unwrap().as_str(),
        "/Downloads/movie.mkv"
    );
}

#[test]
fn drive_classifier_distinguishes_ssd_hdd_and_usb_flash() {
    use yourbyte_core::drives::{classify_block_device, detect_file_format, generate_device_id, DriveKind};

    assert_eq!(classify_block_device("nvme0n1", false, false), DriveKind::Ssd);
    assert_eq!(classify_block_device("sda", false, true), DriveKind::Hdd);
    assert_eq!(classify_block_device("sdb", true, false), DriveKind::UsbFlash);

    let id = generate_device_id("samsung-990-pro", "NVME");
    assert!(id.starts_with("NVME-"));

    let zst = detect_file_format("archive.tar.zst", &[0x28, 0xB5, 0x2F, 0xFD]);
    assert_eq!(zst.format_category, "Archive");
    assert_eq!(zst.magic_signature, "Zstandard Frame");
}
