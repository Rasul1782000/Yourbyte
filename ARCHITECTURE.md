# YourByte — High-Speed Virtual Drive & Download Staging Engine

## Repository Layout
- `backend/` — Rust workspace (`yourbyte-core`, `yourbyte-vfs`, `yourbyte-daemon`, `src-tauri`, `deny.toml`)
- `frontend/` — Astro + React desktop & web UI (`astro`, `@astrojs/react`, Tailwind CSS v4)
- `src/` & `server.ts` — Interactive web workstation & live staging API server running on port 3000
- `tests/` — Automated package dependency, license compliance, and security invariant test suite
- `.github/workflows/` — CI security audits (`cargo audit`, `cargo deny`, `npm audit`) and multi-platform Tauri release pipeline

## Security Controls Enforced
1. **Path Traversal & OS Reserved Name Defense**: `VirtualPath::parse()` in `yourbyte-core` normalizes separators, blocks `..`, null/control bytes, and Windows device names (`CON`, `PRN`, `NUL`, etc.). USB sync resolves canonical prefixes inside the target mount root.
2. **Decompression Bomb Bounds**: `zstd::bulk::decompress` strictly caps uncompressed output at `MAX_CHUNK_BYTES` (4 MiB) and verifies SHA-256 content digests on read.
3. **SSRF & Secret Memory Safety**: `S3TargetConfig::validate()` blocks cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`), link-local ranges, and plain HTTP on remote hosts. Credentials derive `ZeroizeOnDrop`.
4. **Memory Backpressure**: `HotRingCache` enforces an 80% RAM high-watermark so sustained multi-GB downloads never exhaust system memory.
5. **Supply Chain & Dependency Governance**: `backend/deny.toml` enforces approved OSS licenses, bans `openssl-sys` in favor of `rustls`, and CI validates RustSec + npm advisories.
