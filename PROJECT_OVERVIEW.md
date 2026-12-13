# YourByte — Project Overview, Domain & Target Sectors

## 1. What This Project Is About
**YourByte** is a high-speed **Virtual Drive & Download Staging Engine** that mounts an OS-native virtual disk (`Y:\YourByte` on Windows via WinFsp, or `~/YourByte` on macOS/Linux via FUSE).

When browsers, game launchers, or creative tools write large files into `Y:\Downloads`, YourByte intercepts the write stream at memory speed:
1. **Tier 1 — Hot RAM Ring Buffer**: Absorbs multi-gigabyte-per-second bursts in a bounded lock-free memory pool with 80% high-watermark backpressure so downloads never stall or overflow system memory.
2. **Tier 2 — Compressed NVMe Vault (`redb` + `zstd`)**: Background workers align incoming data into 1–4 MiB blocks, deduplicate identical blocks by SHA-256 digest, compress them with `zstd`, and commit them atomically to an embedded ACID vault.
3. **Tier 3 — Asynchronous Cold Sync (USB / Self-Hosted S3)**: Completed files can stay locally compressed or replicate asynchronously in the background via Apache OpenDAL to external USB drives or private S3-compatible servers (`RustFS` / `Garage`) without throttling the active foreground download.

---

## 2. Project Classification & Kind
- **Category**: Cross-Platform Desktop Systems Software & Storage Middleware
- **Core Capabilities**: Virtual File System (VFS), Tiered Caching Engine, Content-Addressed Compression Vault, Asynchronous Object/Device Replication
- **Architecture**:
  - **Backend Engine (`backend/`)**: Memory-safe Rust workspace (`yourbyte-core`, `yourbyte-vfs`, `yourbyte-daemon`, `src-tauri`)
  - **Desktop & Web Console (`frontend/` & `src/`)**: Astro + React + Tailwind CSS dashboard for managing virtual folders, compression ratios, RAM cache telemetry, auto-routing rules, and sync targets

---

## 3. Target Domains & Market Sectors

### A. PC Gaming & Digital Distribution
- **Target Audience**: Enthusiast PC gamers, modding communities, game QA testers, and LAN gaming cafés.
- **Problem Solved**: Game installers, multi-gigabyte patch archives, and mod packs saturate slow secondary HDDs or external USB SSDs during extraction.
- **YourByte Value**: Stages downloads and mod archives into RAM + compressed NVMe blocks at full gigabit/multi-gigabit line speed, saving 30–60% disk footprint while offloading cold archives to external USB drives automatically.

### B. Video Production, VFX & Media Post-Processing
- **Target Audience**: Video editors, colorists, independent studios, and live streamers.
- **Problem Solved**: Downloading large 4K/6K/8K B-roll reels, ProRes/CinemaDNG clips, and asset packs directly to NAS or external USB drives throttles browser transfers and fragments storage.
- **YourByte Value**: Extension-based auto-routing (`*.mov`, `*.mp4` → `/Videos`) stages footage in high-speed NVMe storage first and replicates completed clips to NAS/S3 (`RustFS` / `Garage`) in the background.

### C. Software Engineering, DevOps & Virtualization
- **Target Audience**: Systems engineers, DevOps teams, security researchers, and Linux/container developers.
- **Problem Solved**: Repeatedly downloading OS ISOs, container tarballs, toolchain bundles, and SDKs wastes bandwidth and SSD wear.
- **YourByte Value**: Content-addressed SHA-256 chunk deduplication ensures identical blocks across multiple SDK bundles or VM images are stored once on NVMe.

### D. Homelab & Self-Hosted Private Cloud Storage
- **Target Audience**: Self-hosters, privacy-conscious power users, and NAS builders running MinIO/RustFS/Garage.
- **Problem Solved**: Users want seamless local drive UX (`Y:\`) backed by self-hosted S3 storage without paying cloud egress fees or fighting flaky network-mapped SMB shares.
- **YourByte Value**: Gives applications a native local drive mount backed by fast local `redb` + `zstd` caching and resilient OpenDAL S3 replication.

### E. Enterprise Endpoint & Remote Workstation Acceleration
- **Target Audience**: Engineering consultancies, remote CAD/BIM teams, and field-service laptops.
- **Problem Solved**: Remote workers downloading large project packages over corporate VPNs suffer from local disk bottlenecks and limited laptop SSD capacity.
- **YourByte Value**: Real-time `zstd` compression stretches constrained laptop NVMe drives while keeping transfer integrity verifiable via per-chunk SHA-256 digests.
