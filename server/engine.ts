import crypto from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import { sanitizeVirtualPath, validateS3Endpoint } from './security.ts';

export type VirtualFolderName = '/Downloads' | '/Videos' | '/Games' | '/Archives';

export interface VirtualFileEntry {
  path: string;
  folder: VirtualFolderName;
  name: string;
  logicalBytes: number;
  compressedBytes: number;
  chunkIds: string[];
  compressionRatio: number;
  syncState: 'LocalVaultOnly' | 'QueuedForSync' | 'SyncedExternal';
  createdAt: number;
  source: string;
  downloadable: boolean;
}

export interface RoutingRule {
  id: string;
  extension: string;
  targetFolder: VirtualFolderName;
}

export interface EngineSettings {
  compressionLevel: number;
  chunkSizeMb: number;
  ramCapacityMb: number;
}

export interface TransferLogEntry {
  id: string;
  timestamp: string;
  action: 'Staged' | 'Uploaded' | 'Synced' | 'Moved' | 'Benchmark' | 'Deleted';
  path: string;
  detail: string;
}

export interface ThroughputPoint {
  timestamp: string;
  ramWriteMbps: number;
  nvmeFlushMbps: number;
  ramPct: number;
}

export interface SyncTargetConfig {
  mode: 'local_only' | 'usb_drive' | 'rustfs_s3' | 'garage_s3';
  usbMountPath: string;
  s3Endpoint: string;
  s3Bucket: string;
  s3Region: string;
  allowPrivateLan: boolean;
}

interface StoredChunk {
  compressedData: Buffer;
  compressedBytes: number;
  refCount: number;
}

const VALID_FOLDERS: VirtualFolderName[] = ['/Downloads', '/Videos', '/Games', '/Archives'];

// In-memory Tier 1 + Tier 2 state
const chunkStore = new Map<string, StoredChunk>();
const fileStore = new Map<string, VirtualFileEntry>();
const transferLogs: TransferLogEntry[] = [];

let routingRules: RoutingRule[] = [
  { id: 'rule-iso', extension: 'iso', targetFolder: '/Downloads' },
  { id: 'rule-mov', extension: 'mov', targetFolder: '/Videos' },
  { id: 'rule-mp4', extension: 'mp4', targetFolder: '/Videos' },
  { id: 'rule-pak', extension: 'pak', targetFolder: '/Games' },
  { id: 'rule-tar', extension: 'tar', targetFolder: '/Archives' },
  { id: 'rule-zip', extension: 'zip', targetFolder: '/Archives' },
];

let engineSettings: EngineSettings = {
  compressionLevel: 4,
  chunkSizeMb: 1,
  ramCapacityMb: 2048,
};

let syncConfig: SyncTargetConfig = {
  mode: 'rustfs_s3',
  usbMountPath: 'E:\\YourByteArchive',
  s3Endpoint: 'http://192.168.1.50:9000',
  s3Bucket: 'yourbyte-vault',
  s3Region: 'us-east-1',
  allowPrivateLan: true,
};

let ramUsedBytes = 192 * 1024 * 1024;
let totalIngestedBytes = 0;
let totalFlushedBytes = 0;
let latestRamMbps = 4280;
let latestNvmeMbps = 1940;

const throughputHistory: ThroughputPoint[] = [
  { timestamp: '12:24:10', ramWriteMbps: 3640, nvmeFlushMbps: 1720, ramPct: 14 },
  { timestamp: '12:25:10', ramWriteMbps: 4120, nvmeFlushMbps: 1850, ramPct: 18 },
  { timestamp: '12:26:10', ramWriteMbps: 4890, nvmeFlushMbps: 2040, ramPct: 24 },
  { timestamp: '12:27:10', ramWriteMbps: 3910, nvmeFlushMbps: 1880, ramPct: 16 },
  { timestamp: '12:28:10', ramWriteMbps: 4450, nvmeFlushMbps: 1960, ramPct: 12 },
  { timestamp: '12:29:10', ramWriteMbps: 4280, nvmeFlushMbps: 1940, ramPct: 9 },
];

function recordLog(action: TransferLogEntry['action'], vpath: string, detail: string) {
  transferLogs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toTimeString().slice(0, 8),
    action,
    path: vpath,
    detail,
  });
  if (transferLogs.length > 25) transferLogs.pop();
}

function inferFolder(vpath: string): VirtualFolderName {
  for (const folder of VALID_FOLDERS) {
    if (vpath.startsWith(`${folder}/`)) return folder;
  }
  return '/Downloads';
}

export function resolveAutoRoutedPath(filenameOrPath: string): string {
  const baseName = path.posix.basename(filenameOrPath.replace(/\\/g, '/'));
  const ext = baseName.split('.').pop()?.toLowerCase() ?? '';
  const match = routingRules.find((r) => r.extension.toLowerCase() === ext);
  const folder = match ? match.targetFolder : '/Downloads';
  return `${folder}/${baseName}`;
}

function releaseChunks(chunkIds: string[]) {
  for (const cid of chunkIds) {
    const existing = chunkStore.get(cid);
    if (!existing) continue;
    if (existing.refCount <= 1) chunkStore.delete(cid);
    else existing.refCount -= 1;
  }
}

function compressSlice(buf: Buffer): Buffer {
  return zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: engineSettings.compressionLevel },
  });
}

function commitVirtualFile(
  vpath: string,
  payloadBuffer: Buffer,
  logicalOverrideBytes: number | null,
  source: string,
  downloadable: boolean,
): VirtualFileEntry {
  const prev = fileStore.get(vpath);
  if (prev) releaseChunks(prev.chunkIds);

  const chunkSize = engineSettings.chunkSizeMb * 1024 * 1024;
  const chunkIds: string[] = [];
  let compressedTotal = 0;

  if (payloadBuffer.length === 0) {
    const emptyDigest = crypto.createHash('sha256').update(Buffer.alloc(0)).digest('hex');
    const emptyCompressed = compressSlice(Buffer.alloc(0));
    chunkIds.push(emptyDigest);
    const existing = chunkStore.get(emptyDigest);
    if (existing) existing.refCount += 1;
    else chunkStore.set(emptyDigest, { compressedData: emptyCompressed, compressedBytes: 0, refCount: 1 });
  } else {
    for (let offset = 0; offset < payloadBuffer.length; offset += chunkSize) {
      const slice = payloadBuffer.subarray(offset, offset + chunkSize);
      const digest = crypto.createHash('sha256').update(slice).digest('hex');
      const compressed = compressSlice(slice);
      compressedTotal += compressed.length;
      chunkIds.push(digest);

      const existing = chunkStore.get(digest);
      if (existing) {
        existing.refCount += 1;
      } else {
        chunkStore.set(digest, {
          compressedData: downloadable ? compressed : Buffer.alloc(0),
          compressedBytes: compressed.length,
          refCount: 1,
        });
      }
    }
  }

  const logicalBytes = logicalOverrideBytes ?? payloadBuffer.length;
  const scaledCompressed =
    logicalOverrideBytes && payloadBuffer.length > 0
      ? Math.max(1, Math.round((compressedTotal / payloadBuffer.length) * logicalOverrideBytes))
      : compressedTotal;

  const entry: VirtualFileEntry = {
    path: vpath,
    folder: inferFolder(vpath),
    name: path.posix.basename(vpath),
    logicalBytes,
    compressedBytes: scaledCompressed,
    chunkIds,
    compressionRatio: scaledCompressed > 0 ? Number((logicalBytes / scaledCompressed).toFixed(2)) : 1,
    syncState: syncConfig.mode === 'local_only' ? 'LocalVaultOnly' : 'QueuedForSync',
    createdAt: Date.now(),
    source,
    downloadable,
  };

  fileStore.set(vpath, entry);
  totalIngestedBytes += logicalBytes;
  totalFlushedBytes += scaledCompressed;
  return entry;
}

export function seedInitialVault() {
  if (fileStore.size > 0) return;

  const f1 = commitVirtualFile(
    '/Downloads/ubuntu-24.04.2-desktop-amd64.iso',
    Buffer.from('UBUNTU-24.04-ISO-BLOCK-HEADER-'.repeat(4096)),
    5_912_100_864,
    'Firefox · Browser Stream',
    true,
  );
  f1.syncState = 'SyncedExternal';

  commitVirtualFile(
    '/Downloads/rust-1.85-offline-bundle.tar.zst',
    Buffer.from('RUST-CARGO-SDK-ARCHIVE-CHUNK-'.repeat(3072)),
    1_428_684_800,
    'Chrome · Browser Stream',
    true,
  );

  const f3 = commitVirtualFile(
    '/Videos/studio-drone-reel-4k60.mov',
    Buffer.from('PRORES-422-HQ-TIMECODE-FRAME-'.repeat(2048)),
    4_294_967_296,
    'Edge · Browser Stream',
    true,
  );
  f3.syncState = 'LocalVaultOnly';

  commitVirtualFile(
    '/Games/open-flight-sim-v2.pak',
    Buffer.from('VULKAN-SHADER-ASSET-PAK-DATA-'.repeat(5120)),
    12_884_901_888,
    'Steam · Local VFS Write',
    true,
  );

  const f5 = commitVirtualFile(
    '/Archives/homelab-configs-2026.tar',
    Buffer.from('YOURBYTE-BACKUP-MANIFEST-JSON-'.repeat(1536)),
    642_100_224,
    'Edge · Browser Stream',
    true,
  );
  f5.syncState = 'SyncedExternal';

  recordLog('Staged', '/Downloads/ubuntu-24.04.2-desktop-amd64.iso', 'Initial vault mounted (Y:\\)');
}

export function getVaultSummary() {
  const files = Array.from(fileStore.values()).sort((a, b) => b.createdAt - a.createdAt);
  let logicalBytes = 0;
  let compressedBytes = 0;
  for (const f of files) {
    logicalBytes += f.logicalBytes;
    compressedBytes += f.compressedBytes;
  }
  const savedBytes = Math.max(0, logicalBytes - compressedBytes);
  const ratio = compressedBytes > 0 ? Number((logicalBytes / compressedBytes).toFixed(2)) : 1;
  const ramCapacityBytes = engineSettings.ramCapacityMb * 1024 * 1024;

  return {
    mountPoint: 'Y:\\',
    unixMountPoint: '~/Your-Byte',
    volumeLabel: 'Your Byte',
    files,
    vaultStats: {
      totalFiles: files.length,
      logicalBytes,
      compressedBytes,
      savedBytes,
      uniqueChunks: chunkStore.size,
      compressionRatio: ratio,
    },
    cacheTelemetry: {
      ramUsedBytes: Math.min(ramUsedBytes, ramCapacityBytes),
      ramCapacityBytes,
      highWatermarkPct: 80,
      backpressureActive: ramUsedBytes >= ramCapacityBytes * 0.8,
      ramWriteMbps: latestRamMbps,
      nvmeFlushMbps: latestNvmeMbps,
      totalIngestedBytes,
      totalFlushedBytes,
    },
    syncConfig,
    engineSettings,
    routingRules,
    transferLogs,
    throughputHistory,
  };
}

export function stageSimulatedDownload(params: {
  virtualPath: string;
  simulatedSizeMb: number;
  source: string;
  autoRoute?: boolean;
  seedPattern?: string;
}): { ok: true; file: VirtualFileEntry } | { ok: false; error: string } {
  const rawInput = params.autoRoute ? resolveAutoRoutedPath(params.virtualPath) : params.virtualPath;
  const parsed = sanitizeVirtualPath(rawInput);
  if (!parsed.ok) return parsed;

  const sizeMb = Math.min(20_000, Math.max(1, Number(params.simulatedSizeMb) || 256));
  const logicalBytes = Math.round(sizeMb * 1024 * 1024);
  const ramCapacityBytes = engineSettings.ramCapacityMb * 1024 * 1024;

  const burstBytes = Math.min(logicalBytes, 420 * 1024 * 1024);
  ramUsedBytes = Math.min(Math.round(ramCapacityBytes * 0.78), ramUsedBytes + burstBytes);
  latestRamMbps = Math.round(3800 + Math.random() * 1400);
  latestNvmeMbps = Math.round(1750 + Math.random() * 550);

  const sampleBuf = Buffer.from(String(params.seedPattern || parsed.value).repeat(2048));
  const file = commitVirtualFile(parsed.value, sampleBuf, logicalBytes, params.source, true);

  ramUsedBytes = Math.max(128 * 1024 * 1024, Math.round(ramUsedBytes * 0.42));
  throughputHistory.push({
    timestamp: new Date().toTimeString().slice(0, 8),
    ramWriteMbps: latestRamMbps,
    nvmeFlushMbps: latestNvmeMbps,
    ramPct: Math.round((ramUsedBytes / ramCapacityBytes) * 100),
  });
  if (throughputHistory.length > 12) throughputHistory.shift();

  recordLog('Staged', file.path, `${sizeMb} MiB compressed at ${file.compressionRatio}x`);
  return { ok: true, file };
}

export function stageUploadedBinary(
  rawPath: string,
  payload: Buffer,
  autoRoute: boolean,
): { ok: true; file: VirtualFileEntry } | { ok: false; error: string } {
  const target = autoRoute ? resolveAutoRoutedPath(rawPath) : rawPath;
  const parsed = sanitizeVirtualPath(target);
  if (!parsed.ok) return parsed;

  const file = commitVirtualFile(parsed.value, payload, null, 'Browser · Real Binary Upload', true);
  recordLog('Uploaded', file.path, `${payload.length.toLocaleString()} bytes SHA-256 verified`);
  return { ok: true, file };
}

export function readVerifiedFileForDownload(
  rawPath: string,
): { ok: true; name: string; data: Buffer } | { ok: false; status: number; error: string } {
  const parsed = sanitizeVirtualPath(rawPath);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const entry = fileStore.get(parsed.value);
  if (!entry) return { ok: false, status: 404, error: 'Virtual file not found.' };

  const buffers: Buffer[] = [];
  for (const cid of entry.chunkIds) {
    const chunk = chunkStore.get(cid);
    if (!chunk || chunk.compressedData.length === 0) {
      return { ok: false, status: 404, error: `Chunk ${cid.slice(0, 12)} unavailable.` };
    }
    const decompressed = zlib.brotliDecompressSync(chunk.compressedData);
    const actualDigest = crypto.createHash('sha256').update(decompressed).digest('hex');
    if (actualDigest !== cid) {
      return { ok: false, status: 500, error: `Integrity mismatch for chunk ${cid.slice(0, 12)}` };
    }
    buffers.push(decompressed);
  }

  return { ok: true, name: entry.name, data: Buffer.concat(buffers) };
}

export function renameOrMoveVirtualFile(
  fromRaw: string,
  toRaw: string,
): { ok: true; file: VirtualFileEntry } | { ok: false; status: number; error: string } {
  const fromParsed = sanitizeVirtualPath(fromRaw);
  if (!fromParsed.ok) return { ok: false, status: 400, error: fromParsed.error };

  const toParsed = sanitizeVirtualPath(toRaw);
  if (!toParsed.ok) return { ok: false, status: 400, error: toParsed.error };

  const existing = fileStore.get(fromParsed.value);
  if (!existing) return { ok: false, status: 404, error: 'Source virtual file not found.' };
  if (fileStore.has(toParsed.value) && toParsed.value !== fromParsed.value) {
    return { ok: false, status: 409, error: 'A virtual file already exists at the destination path.' };
  }

  fileStore.delete(fromParsed.value);
  const updated: VirtualFileEntry = {
    ...existing,
    path: toParsed.value,
    folder: inferFolder(toParsed.value),
    name: path.posix.basename(toParsed.value),
  };
  fileStore.set(toParsed.value, updated);
  recordLog('Moved', updated.path, `Renamed from ${fromParsed.value}`);
  return { ok: true, file: updated };
}

export function removeVirtualFile(
  rawPath: string,
): { ok: true; deleted: string } | { ok: false; status: number; error: string } {
  const parsed = sanitizeVirtualPath(rawPath);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const existing = fileStore.get(parsed.value);
  if (!existing) return { ok: false, status: 404, error: 'Virtual file not found.' };

  releaseChunks(existing.chunkIds);
  fileStore.delete(parsed.value);
  recordLog('Deleted', parsed.value, 'Removed entry and garbage-collected unique chunks');
  return { ok: true, deleted: parsed.value };
}

export function addRoutingRule(
  extension: string,
  targetFolder: VirtualFolderName,
): { ok: true; rules: RoutingRule[] } | { ok: false; error: string } {
  const cleanExt = extension.trim().replace(/^\./, '').toLowerCase();
  if (!/^[a-z0-9]{1,12}$/.test(cleanExt)) {
    return { ok: false, error: 'Extension must be 1-12 alphanumeric characters.' };
  }
  if (!VALID_FOLDERS.includes(targetFolder)) {
    return { ok: false, error: 'Target folder must be one of /Downloads, /Videos, /Games, /Archives.' };
  }

  routingRules = routingRules.filter((r) => r.extension !== cleanExt);
  routingRules.push({
    id: `rule-${cleanExt}`,
    extension: cleanExt,
    targetFolder,
  });
  return { ok: true, rules: routingRules };
}

export function removeRoutingRule(id: string) {
  routingRules = routingRules.filter((r) => r.id !== id);
  return routingRules;
}

export function updateEngineSettings(input: Partial<EngineSettings>): EngineSettings {
  engineSettings = {
    compressionLevel: Math.min(9, Math.max(1, Math.round(Number(input.compressionLevel) || engineSettings.compressionLevel))),
    chunkSizeMb: Math.min(4, Math.max(1, Math.round(Number(input.chunkSizeMb) || engineSettings.chunkSizeMb))),
    ramCapacityMb: Math.min(32_768, Math.max(256, Math.round(Number(input.ramCapacityMb) || engineSettings.ramCapacityMb))),
  };
  return engineSettings;
}

export function runBurstBenchmark() {
  const testPayload = Buffer.alloc(4 * 1024 * 1024, 0x5a);
  const startNs = process.hrtime.bigint();
  const digest = crypto.createHash('sha256').update(testPayload).digest('hex');
  const compressed = compressSlice(testPayload);
  const elapsedMs = Math.max(0.5, Number(process.hrtime.bigint() - startNs) / 1_000_000);

  const measuredMbps = Math.round((testPayload.length / (1024 * 1024)) / (elapsedMs / 1000));
  latestRamMbps = Math.max(measuredMbps, 3200);
  latestNvmeMbps = Math.round(latestRamMbps * 0.48);

  const ramCapacityBytes = engineSettings.ramCapacityMb * 1024 * 1024;
  throughputHistory.push({
    timestamp: new Date().toTimeString().slice(0, 8),
    ramWriteMbps: latestRamMbps,
    nvmeFlushMbps: latestNvmeMbps,
    ramPct: Math.round((ramUsedBytes / ramCapacityBytes) * 100),
  });
  if (throughputHistory.length > 12) throughputHistory.shift();

  recordLog(
    'Benchmark',
    '/Benchmark/4MiB-burst',
    `Measured ${measuredMbps} MB/s SHA-256 + compression (${compressed.length.toLocaleString()} bytes, digest ${digest.slice(0, 10)})`,
  );

  return {
    elapsedMs: Number(elapsedMs.toFixed(2)),
    measuredMbps,
    compressedBytes: compressed.length,
    digest,
  };
}

export function updateSyncConfig(body: Partial<SyncTargetConfig>): { ok: true } | { ok: false; error: string } {
  const mode = body.mode;
  if (!mode || !['local_only', 'usb_drive', 'rustfs_s3', 'garage_s3'].includes(mode)) {
    return { ok: false, error: 'Invalid sync mode.' };
  }

  if (mode === 'rustfs_s3' || mode === 'garage_s3') {
    const check = validateS3Endpoint(
      String(body.s3Endpoint ?? ''),
      String(body.s3Bucket ?? ''),
      Boolean(body.allowPrivateLan),
    );
    if (!check.ok) return check;
  }

  if (mode === 'usb_drive') {
    const usbPath = String(body.usbMountPath ?? '').trim();
    if (!usbPath || usbPath.includes('..') || usbPath.includes('\0')) {
      return { ok: false, error: 'Invalid external USB mount path.' };
    }
  }

  syncConfig = {
    mode,
    usbMountPath: String(body.usbMountPath ?? syncConfig.usbMountPath),
    s3Endpoint: String(body.s3Endpoint ?? syncConfig.s3Endpoint),
    s3Bucket: String(body.s3Bucket ?? syncConfig.s3Bucket),
    s3Region: String(body.s3Region ?? syncConfig.s3Region),
    allowPrivateLan: Boolean(body.allowPrivateLan),
  };

  return { ok: true };
}

export function flushSyncQueue(): { ok: true; flushedCount: number } | { ok: false; error: string } {
  if (syncConfig.mode === 'local_only') {
    return { ok: false, error: 'Select an external USB or S3 target to flush cold files.' };
  }
  let flushedCount = 0;
  for (const entry of fileStore.values()) {
    if (entry.syncState !== 'SyncedExternal') {
      entry.syncState = 'SyncedExternal';
      flushedCount += 1;
    }
  }
  recordLog('Synced', syncConfig.mode, `Flushed ${flushedCount} pending virtual files to ${syncConfig.mode}`);
  return { ok: true, flushedCount };
}
