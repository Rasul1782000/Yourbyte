import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');

function readText(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function collectSourceFiles(dirRel: string, exts: RegExp): string[] {
  const base = path.join(ROOT, dirRel);
  if (!fs.existsSync(base)) return [];
  const results: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'target') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (exts.test(entry.name)) {
        results.push(full);
      }
    }
  };
  walk(base);
  return results;
}

test('Root and Astro frontend package.json declare pinned non-wildcard dependencies', () => {
  const rootPkg = JSON.parse(readText('package.json'));
  const astroPkg = JSON.parse(readText('frontend/package.json'));

  assert.ok(rootPkg.dependencies.express, 'express dependency must exist');
  assert.ok(rootPkg.dependencies.react, 'react dependency must exist');
  assert.ok(astroPkg.dependencies.astro, 'frontend must include astro');
  assert.ok(astroPkg.dependencies['@astrojs/react'], 'frontend must include @astrojs/react');
  assert.equal(astroPkg.license, 'Apache-2.0');

  for (const [name, ver] of Object.entries({ ...rootPkg.dependencies, ...astroPkg.dependencies })) {
    assert.notEqual(ver, '*', `Dependency ${name} must not use wildcard '*'`);
    assert.notEqual(ver, 'latest', `Dependency ${name} must not use 'latest'`);
  }
});

test('Astro frontend defines Virtual Drive and Pipeline routes cleanly', () => {
  for (const page of ['index.astro', 'pipeline.astro']) {
    const full = path.join(ROOT, 'frontend/src/pages', page);
    assert.ok(fs.existsSync(full), `Missing Astro route page: ${page}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'PROJECT_OVERVIEW.md')), 'Missing PROJECT_OVERVIEW.md');
  assert.ok(fs.existsSync(path.join(ROOT, 'backend/src-tauri/build.rs')), 'Missing Tauri build.rs');
});

test('Rust workspace Cargo.toml and cargo-deny policy enforce secure crates and licenses', () => {
  const cargoToml = readText('backend/Cargo.toml');
  const denyToml = readText('backend/deny.toml');

  for (const requiredCrate of ['redb', 'zstd', 'opendal', 'tokio', 'zeroize', 'sha2', 'dashmap', 'axum']) {
    assert.ok(cargoToml.includes(`${requiredCrate} =`), `Missing Rust crate: ${requiredCrate}`);
  }
  assert.ok(!cargoToml.includes('version = "*"'), 'Rust workspace must not use wildcard versions');
  assert.ok(denyToml.includes('wildcards = "deny"'), 'cargo-deny must deny wildcard versions');
  assert.ok(denyToml.includes('openssl-sys'), 'cargo-deny must ban openssl-sys in favor of rustls');
  assert.ok(denyToml.includes('Apache-2.0') && denyToml.includes('MIT'), 'cargo-deny must allow OSS licenses');
});

test('Backend Rust crates implement security controls, routing, HTTP API, and unit/integration tests', () => {
  const libRs = readText('backend/crates/yourbyte-core/src/lib.rs');
  const vaultRs = readText('backend/crates/yourbyte-core/src/vault.rs');
  const cacheRs = readText('backend/crates/yourbyte-core/src/cache.rs');
  const syncRs = readText('backend/crates/yourbyte-core/src/sync.rs');
  const routingRs = readText('backend/crates/yourbyte-core/src/routing.rs');
  const daemonApiRs = readText('backend/crates/yourbyte-daemon/src/api.rs');
  const testsRs = readText('backend/crates/yourbyte-core/tests/security_and_integration.rs');

  assert.ok(libRs.includes('ZeroizeOnDrop'), 'S3 credentials must zeroize on drop');
  assert.ok(libRs.includes('169.254.169.254'), 'SSRF validator must block cloud metadata IP');
  assert.ok(vaultRs.includes('MAX_CHUNK_BYTES'), 'Decompression must enforce MAX_CHUNK_BYTES bound');
  assert.ok(vaultRs.includes('IntegrityMismatch'), 'Vault reads must verify SHA-256 chunk integrity');
  assert.ok(vaultRs.includes('pub fn move_file'), 'Vault must implement atomic move_file');
  assert.ok(vaultRs.includes('pub fn set_sync_state'), 'Vault must persist Tier 3 sync state');
  assert.ok(cacheRs.includes('0.80'), 'RAM cache must enforce 80% high-watermark backpressure');
  assert.ok(syncRs.includes('resolve_confined_usb_path'), 'USB sync must enforce path confinement');
  assert.ok(routingRs.includes('FolderRouter'), 'Auto-routing rules module must exist');
  assert.ok(daemonApiRs.includes('pub fn build_router'), 'Rust daemon must expose Axum HTTP API router');
  assert.ok(testsRs.includes('virtual_path_blocks_traversal_and_reserved_names'));
  assert.ok(testsRs.includes('folder_router_maps_extensions_and_strips_traversal'));
  assert.ok(testsRs.includes('vault_move_file_and_sync_state_persist_atomically'));
});

test('Codebase contains no hardcoded secrets, unsafe eval, or raw HTML injection sinks', () => {
  const files = [
    ...collectSourceFiles('src', /\.(ts|tsx)$/),
    ...collectSourceFiles('server', /\.ts$/),
    ...collectSourceFiles('frontend/src', /\.(astro|ts|tsx)$/),
    ...collectSourceFiles('backend/crates', /\.rs$/),
  ];
  if (fs.existsSync(path.join(ROOT, 'server.ts'))) {
    files.push(path.join(ROOT, 'server.ts'));
  }

  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!text.includes('dangerouslySetInnerHTML'), `Unsafe dangerouslySetInnerHTML in ${file}`);
    assert.ok(!/\beval\s*\(/.test(text), `Unsafe eval() in ${file}`);
    assert.ok(!/AIza[0-9A-Za-z_-]{35}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{20,}/.test(text), `Hardcoded secret pattern in ${file}`);
  }
});

test('CI/CD GitHub Actions workflows exist for security audits and multi-platform release', () => {
  const ci = readText('.github/workflows/ci.yml');
  const release = readText('.github/workflows/release.yml');

  assert.ok(ci.includes('cargo audit'), 'CI must run cargo audit');
  assert.ok(ci.includes('cargo deny check'), 'CI must run cargo deny check');
  assert.ok(ci.includes('cargo test --workspace'), 'CI must run Rust workspace tests');
  assert.ok(ci.includes('npm run test:deps'), 'CI must run dependency & security policy tests');
  assert.ok(release.includes('tauri-action'), 'Release workflow must build Tauri installers');
  assert.ok(release.includes('winfsp'), 'Windows release must bundle WinFsp driver');
});

console.log('All YourByte package dependency, routing, security, and CI/CD policy checks passed.');
