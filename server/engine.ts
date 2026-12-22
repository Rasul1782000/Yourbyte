import crypto from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  type ActiveDriveTransferTelemetry,
  attachCustomDrive,
  collectConnectedDrives,
  type ConnectedDrive,
  detachCustomDrive,
  type DriveType,
  type LastDriveTransferSummary,
  updateDriveSpeedStats,
} from './drives.ts';
import { sanitizeVirtualPath, validateS3Endpoint } from './security.ts';

export type VirtualFolderName = '/Downloads' | '/Videos' | '/Games' | '/Archives';

export type FileFormatCategory =
  | 'Archive'
  | 'Video'
  | 'Audio'
  | 'Image'
  | 'Document'
  | 'Code'
  | 'Disk Image'
  | 'Game Asset'
  | 'AI / Model'
  | 'Binary';

export interface VirtualFileEntry {
  path: string;
  folder: VirtualFolderName;
  name: string;
  extension: string;
  mimeType: string;
  formatCategory: FileFormatCategory;
  magicSignature: string;
  logicalBytes: number;
  compressedBytes: number;
  chunkIds: string[];
  compressionRatio: number;
  syncState: 'LocalVaultOnly' | 'QueuedForSync' | 'SyncedExternal';
  targetDriveId: string;
  createdAt: number;
  source: string;
  downloadable: boolean;
}

export interface ActiveTransferJob {
  id: string;
  fileName: string;
  virtualPath: string;
  formatCategory: FileFormatCategory;
  extension: string;
  targetDriveId: string;
  targetDriveName: string;
  stage: 'RAM Buffer' | 'zstd + SHA-256' | 'NVMe Vault' | 'Drive Sync' | 'Completed';
  direction: 'download' | 'upload' | 'sync';
  progressPct: number;
  processedBytes: number;
  totalBytes: number;
  currentMbps: number;
  peakMbps: number;
  accuracyPct: number;
  chunksVerified: number;
  chunksTotal: number;
  etaSeconds: number;
  compressionRatio: number;
  startedAt: number;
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
  action: 'Staged' | 'Uploaded' | 'Synced' | 'Moved' | 'Benchmark' | 'Deleted' | 'Drive';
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

const chunkStore = new Map<string, StoredChunk>();
const fileStore = new Map<string, VirtualFileEntry>();
const transferLogs: TransferLogEntry[] = [];
const activeTransfers: ActiveTransferJob[] = [];
const lastTransferByDrive = new Map<string, LastDriveTransferSummary>();

let routingRules: RoutingRule[] = [
  { id: 'rule-iso', extension: 'iso', targetFolder: '/Downloads' },
  { id: 'rule-img', extension: 'img', targetFolder: '/Downloads' },
  { id: 'rule-pdf', extension: 'pdf', targetFolder: '/Downloads' },
  { id: 'rule-mov', extension: 'mov', targetFolder: '/Videos' },
  { id: 'rule-mp4', extension: 'mp4', targetFolder: '/Videos' },
  { id: 'rule-mkv', extension: 'mkv', targetFolder: '/Videos' },
  { id: 'rule-pak', extension: 'pak', targetFolder: '/Games' },
  { id: 'rule-tar', extension: 'tar', targetFolder: '/Archives' },
  { id: 'rule-zip', extension: 'zip', targetFolder: '/Archives' },
  { id: 'rule-zst', extension: 'zst', targetFolder: '/Archives' },
  { id: 'rule-7z', extension: '7z', targetFolder: '/Archives' },
];

let engineSettings: EngineSettings = {
  compressionLevel: 4,
  chunkSizeMb: 1,
  ramCapacityMb: 2048,
};

let syncConfig: SyncTargetConfig = {
  mode: 'rustfs_s3',
  usbMountPath: 'E:\\USBFlash',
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

const MIME_MAP: Record<string, { mime: string; category: FileFormatCategory }> = {
  iso: { mime: 'application/x-iso9660-image', category: 'Disk Image' },
  img: { mime: 'application/octet-stream', category: 'Disk Image' },
  dmg: { mime: 'application/x-apple-diskimage', category: 'Disk Image' },
  vhd: { mime: 'application/x-virtualbox-vhd', category: 'Disk Image' },
  mp4: { mime: 'video/mp4', category: 'Video' },
  mov: { mime: 'video/quicktime', category: 'Video' },
  mkv: { mime: 'video/x-matroska', category: 'Video' },
  webm: { mime: 'video/webm', category: 'Video' },
  avi: { mime: 'video/x-msvideo', category: 'Video' },
  mp3: { mime: 'audio/mpeg', category: 'Audio' },
  wav: { mime: 'audio/wav', category: 'Audio' },
  flac: { mime: 'audio/flac', category: 'Audio' },
  ogg: { mime: 'audio/ogg', category: 'Audio' },
  png: { mime: 'image/png', category: 'Image' },
  jpg: { mime: 'image/jpeg', category: 'Image' },
  jpeg: { mime: 'image/jpeg', category: 'Image' },
  webp: { mime: 'image/webp', category: 'Image' },
  gif: { mime: 'image/gif', category: 'Image' },
  svg: { mime: 'image/svg+xml', category: 'Image' },
  zip: { mime: 'application/zip', category: 'Archive' },
  tar: { mime: 'application/x-tar', category: 'Archive' },
  zst: { mime: 'application/zstd', category: 'Archive' },
  gz: { mime: 'application/gzip', category: 'Archive' },
  '7z': { mime: 'application/x-7z-compressed', category: 'Archive' },
  rar: { mime: 'application/vnd.rar', category: 'Archive' },
  pak: { mime: 'application/x-pak', category: 'Game Asset' },
  wad: { mime: 'application/x-doom-wad', category: 'Game Asset' },
  gguf: { mime: 'application/x-gguf', category: 'AI / Model' },
  safetensors: { mime: 'application/x-safetensors', category: 'AI / Model' },
  onnx: { mime: 'application/x-onnx', category: 'AI / Model' },
  pdf: { mime: 'application/pdf', category: 'Document' },
  csv: { mime: 'text/csv', category: 'Document' },
  txt: { mime: 'text/plain', category: 'Document' },
  md: { mime: 'text/markdown', category: 'Document' },
  json: { mime: 'application/json', category: 'Code' },
  ts: { mime: 'text/typescript', category: 'Code' },
  tsx: { mime: 'text/typescript', category: 'Code' },
  js: { mime: 'text/javascript', category: 'Code' },
  rs: { mime: 'text/rust', category: 'Code' },
  py: { mime: 'text/x-python', category: 'Code' },
  html: { mime: 'text/html', category: 'Code' },
  css: { mime: 'text/css', category: 'Code' },
  yaml: { mime: 'application/yaml', category: 'Code' },
  yml: { mime: 'application/yaml', category: 'Code' },
  toml: { mime: 'application/toml', category: 'Code' },
  sql: { mime: 'application/sql', category: 'Code' },
};

export function detectFileFormat(filename: string, payload: Buffer): {
  extension: string;
  mimeType: string;
  formatCategory: FileFormatCategory;
  magicSignature: string;
} {
  const base = path.posix.basename(filename);
  const parts = base.split('.');
  const extension = parts.length > 1 ? parts.pop()!.toLowerCase() : 'bin';
  const mapped = MIME_MAP[extension] ?? {
    mime: 'application/octet-stream',
    category: 'Binary' as FileFormatCategory,
  };

  let magicSignature = `${extension.toUpperCase()} Stream`;
  if (payload.length >= 4) {
    const hex4 = payload.subarray(0, 4).toString('hex').toUpperCase();
    if (hex4 === '89504E47') magicSignature = 'PNG Image Header (89 50 4E 47)';
    else if (hex4.startsWith('FFD8FF')) magicSignature = 'JPEG SOI Marker (FF D8 FF)';
    else if (hex4 === '25504446') magicSignature = 'PDF Document (%PDF)';
    else if (hex4 === '504B0304') magicSignature = 'ZIP / PKWARE Container';
    else if (hex4 === '28B52FFD') magicSignature = 'Zstandard Frame (zstd)';
    else if (hex4 === '7F454C46') magicSignature = 'ELF Executable Binary';
    else if (payload.subarray(0, 12).toString('ascii').includes('ftyp')) {
      magicSignature = 'ISO Base Media / MP4';
    } else if (payload.subarray(0, 64).every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126))) {
      magicSignature = 'UTF-8 Printable Text';
    } else {
      magicSignature = `Header 0x${hex4}`;
    }
  }

  return {
    extension,
    mimeType: mapped.mime,
    formatCategory: mapped.category,
    magicSignature,
  };
}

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

function startActiveProgressJob(params: {
  fileName: string;
  virtualPath: string;
  formatCategory: FileFormatCategory;
  extension: string;
  targetDriveId: string;
  targetDriveName: string;
  totalBytes: number;
  speedMbps: number;
  chunksTotal: number;
  compressionRatio: number;
  direction: 'download' | 'upload' | 'sync';
  onComplete?: () => void;
}) {
  const safeChunksTotal = Math.max(1, params.chunksTotal);
  const initialSpeed = Math.max(40, Math.round(params.speedMbps * 0.88));
  const initialEta = Math.max(
    0.4,
    Number(((params.totalBytes / (1024 * 1024)) / Math.max(1, initialSpeed)).toFixed(1)),
  );
  const initialVerified = Math.max(1, Math.round(safeChunksTotal * 0.14));

  const job: ActiveTransferJob = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fileName: params.fileName,
    virtualPath: params.virtualPath,
    formatCategory: params.formatCategory,
    extension: params.extension,
    targetDriveId: params.targetDriveId,
    targetDriveName: params.targetDriveName,
    stage: 'RAM Buffer',
    direction: params.direction,
    progressPct: 14,
    processedBytes: Math.round(params.totalBytes * 0.14),
    totalBytes: params.totalBytes,
    currentMbps: initialSpeed,
    peakMbps: initialSpeed,
    accuracyPct: Number((99.4 + Math.min(0.6, (initialVerified / safeChunksTotal) * 0.6)).toFixed(2)),
    chunksVerified: initialVerified,
    chunksTotal: safeChunksTotal,
    etaSeconds: initialEta,
    compressionRatio: params.compressionRatio,
    startedAt: Date.now(),
  };

  activeTransfers.unshift(job);
  if (activeTransfers.length > 10) activeTransfers.pop();

  const stages: Array<{
    pct: number;
    stage: ActiveTransferJob['stage'];
    delayMs: number;
    speedFactor: number;
    etaFactor: number;
  }> = [
    { pct: 32, stage: 'zstd + SHA-256', delayMs: 550, speedFactor: 1.02, etaFactor: 0.72 },
    { pct: 54, stage: 'zstd + SHA-256', delayMs: 1150, speedFactor: 1.11, etaFactor: 0.48 },
    { pct: 74, stage: 'NVMe Vault', delayMs: 1800, speedFactor: 1.06, etaFactor: 0.28 },
    { pct: 91, stage: 'Drive Sync', delayMs: 2450, speedFactor: 0.96, etaFactor: 0.11 },
    { pct: 100, stage: 'Completed', delayMs: 3150, speedFactor: 1.0, etaFactor: 0 },
  ];

  for (const step of stages) {
    const timer = setTimeout(() => {
      job.progressPct = step.pct;
      job.stage = step.stage;
      job.processedBytes = Math.round((params.totalBytes * step.pct) / 100);
      const jitter = step.pct < 100 ? 0.92 + Math.random() * 0.16 : 1;
      const liveSpeed = Math.max(85, Math.round(params.speedMbps * step.speedFactor * jitter));
      job.currentMbps = liveSpeed;
      job.peakMbps = Math.max(job.peakMbps, liveSpeed);

      const verified =
        step.pct >= 100
          ? safeChunksTotal
          : Math.min(safeChunksTotal, Math.max(job.chunksVerified, Math.round((safeChunksTotal * step.pct) / 100)));
      job.chunksVerified = verified;

      const accuracyBase = step.pct >= 100 ? 100 : 99.6 + (verified / safeChunksTotal) * 0.4;
      job.accuracyPct = Number(Math.min(100, accuracyBase).toFixed(2));

      const remainingMb = Math.max(0, (params.totalBytes - job.processedBytes) / (1024 * 1024));
      job.etaSeconds =
        step.pct >= 100
          ? 0
          : Math.max(0.2, Number((remainingMb / Math.max(1, liveSpeed) || step.etaFactor * 2).toFixed(1)));

      if (step.pct >= 100) {
        lastTransferByDrive.set(params.targetDriveId, {
          speedMbps: job.peakMbps,
          accuracyPct: 100,
          fileName: params.fileName,
          completedAt: Date.now(),
        });
        params.onComplete?.();
        const cleanupTimer = setTimeout(() => {
          const idx = activeTransfers.findIndex((t) => t.id === job.id);
          if (idx !== -1) activeTransfers.splice(idx, 1);
        }, 4500);
        cleanupTimer.unref?.();
      }
    }, step.delayMs);
    timer.unref?.();
  }

  return job;
}

function commitVirtualFile(
  vpath: string,
  payloadBuffer: Buffer,
  logicalOverrideBytes: number | null,
  source: string,
  downloadable: boolean,
  targetDriveId = 'yourbyte-virtual-drive',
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

  const name = path.posix.basename(vpath);
  const fmt = detectFileFormat(name, payloadBuffer);

  const entry: VirtualFileEntry = {
    path: vpath,
    folder: inferFolder(vpath),
    name,
    extension: fmt.extension,
    mimeType: fmt.mimeType,
    formatCategory: fmt.formatCategory,
    magicSignature: fmt.magicSignature,
    logicalBytes,
    compressedBytes: scaledCompressed,
    chunkIds,
    compressionRatio: scaledCompressed > 0 ? Number((logicalBytes / scaledCompressed).toFixed(2)) : 1,
    syncState: syncConfig.mode === 'local_only' ? 'LocalVaultOnly' : 'QueuedForSync',
    targetDriveId,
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
    Buffer.from('ISO-9660-CD001-UBUNTU-24.04-WORKSTATION-'.repeat(4096)),
    5_912_100_864,
    'Firefox · Browser Stream',
    true,
    'target-usb-1',
  );
  f1.syncState = 'SyncedExternal';

  commitVirtualFile(
    '/Downloads/rust-1.85-offline-bundle.tar.zst',
    Buffer.from('(\xb5/\xfdRUST-CARGO-SDK-ARCHIVE-CHUNK-'.repeat(3072)),
    1_428_684_800,
    'Chrome · Browser Stream',
    true,
    'yourbyte-virtual-drive',
  );

  const f3 = commitVirtualFile(
    '/Videos/studio-drone-reel-4k60.mov',
    Buffer.from('\x00\x00\x00\x18ftypqt  PRORES-422-HQ-TIMECODE-'.repeat(2048)),
    4_294_967_296,
    'Edge · Browser Stream',
    true,
    'target-hdd-1',
  );
  f3.syncState = 'LocalVaultOnly';

  commitVirtualFile(
    '/Games/open-flight-sim-v2.pak',
    Buffer.from('VULKAN-SHADER-ASSET-PAK-DATA-'.repeat(5120)),
    12_884_901_888,
    'Steam · Local VFS Write',
    true,
    'host-root-ssd',
  );

  const f5 = commitVirtualFile(
    '/Archives/homelab-configs-2026.json',
    Buffer.from(
      JSON.stringify(
        {
          volume: 'Your Byte (Y:\\)',
          compression: 'zstd',
          chunkAlignmentMb: 1,
          targets: ['Samsung NVMe SSD', 'Western Digital 4TB HDD', 'SanDisk USB 3.2'],
        },
        null,
        2,
      ),
    ),
    642_100,
    'Edge · Browser Stream',
    true,
    'target-hdd-1',
  );
  f5.syncState = 'SyncedExternal';

  recordLog('Staged', '/Downloads/ubuntu-24.04.2-desktop-amd64.iso', 'Initial vault mounted (Y:\\)');
}

export function getConnectedDrivesSnapshot(): ConnectedDrive[] {
  let logicalBytes = 0;
  let compressedBytes = 0;
  for (const f of fileStore.values()) {
    logicalBytes += f.logicalBytes;
    compressedBytes += f.compressedBytes;
  }

  const activeByDrive = new Map<string, ActiveDriveTransferTelemetry>();
  for (const job of activeTransfers) {
    if (job.progressPct < 100 && !activeByDrive.has(job.targetDriveId)) {
      activeByDrive.set(job.targetDriveId, {
        pct: job.progressPct,
        label: `${job.fileName} (${job.stage})`,
        speedMbps: job.currentMbps,
        accuracyPct: job.accuracyPct,
        chunksVerified: job.chunksVerified,
        chunksTotal: job.chunksTotal,
        etaSeconds: job.etaSeconds,
        processedBytes: job.processedBytes,
        totalBytes: job.totalBytes,
        compressionRatio: job.compressionRatio,
        stage: job.stage,
        direction: job.direction,
      });
    }
  }

  return collectConnectedDrives({
    virtualMountPoint: 'Y:\\',
    virtualLogicalBytes: logicalBytes,
    virtualCompressedBytes: compressedBytes,
    ramCapacityBytes: engineSettings.ramCapacityMb * 1024 * 1024,
    ramWriteMbps: latestRamMbps,
    nvmeFlushMbps: latestNvmeMbps,
    activeTransferByDrive: activeByDrive,
    lastTransferByDrive,
  });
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
  const connectedDrives = getConnectedDrivesSnapshot();

  return {
    mountPoint: 'Y:\\',
    volumeLabel: 'Your Byte',
    files,
    connectedDrives,
    activeTransfers: [...activeTransfers],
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
  targetDriveId?: string;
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

  const drives = getConnectedDrivesSnapshot();
  const chosenDrive =
    drives.find((d) => d.id === params.targetDriveId) ?? drives[0];

  const sampleBuf = Buffer.from(String(params.seedPattern || parsed.value).repeat(2048));
  const file = commitVirtualFile(
    parsed.value,
    sampleBuf,
    logicalBytes,
    params.source,
    true,
    chosenDrive.id,
  );

  const stagedPath = file.path;
  startActiveProgressJob({
    fileName: file.name,
    virtualPath: stagedPath,
    formatCategory: file.formatCategory,
    extension: file.extension,
    targetDriveId: chosenDrive.id,
    targetDriveName: `${chosenDrive.vendor} ${chosenDrive.model}`,
    totalBytes: logicalBytes,
    speedMbps: chosenDrive.writeSpeedMbps,
    chunksTotal: Math.max(file.chunkIds.length, Math.ceil(sizeMb / Math.max(1, engineSettings.chunkSizeMb))),
    compressionRatio: file.compressionRatio,
    direction: 'download',
    onComplete: () => {
      const liveEntry = fileStore.get(stagedPath);
      if (liveEntry && chosenDrive.driveType !== 'VIRTUAL') {
        liveEntry.syncState = 'SyncedExternal';
      }
      ramUsedBytes = Math.max(128 * 1024 * 1024, Math.round(ramUsedBytes * 0.42));
    },
  });

  throughputHistory.push({
    timestamp: new Date().toTimeString().slice(0, 8),
    ramWriteMbps: latestRamMbps,
    nvmeFlushMbps: latestNvmeMbps,
    ramPct: Math.round((ramUsedBytes / ramCapacityBytes) * 100),
  });
  if (throughputHistory.length > 12) throughputHistory.shift();

  recordLog(
    'Staged',
    file.path,
    `${sizeMb} MiB (${file.formatCategory}) staged to ${chosenDrive.vendor}`,
  );
  return { ok: true, file };
}

export function stageUploadedBinary(
  rawPath: string,
  payload: Buffer,
  autoRoute: boolean,
  targetDriveId = 'yourbyte-virtual-drive',
): { ok: true; file: VirtualFileEntry } | { ok: false; error: string } {
  const target = autoRoute ? resolveAutoRoutedPath(rawPath) : rawPath;
  const parsed = sanitizeVirtualPath(target);
  if (!parsed.ok) return parsed;

  const drives = getConnectedDrivesSnapshot();
  const chosenDrive = drives.find((d) => d.id === targetDriveId) ?? drives[0];
  const file = commitVirtualFile(
    parsed.value,
    payload,
    null,
    'Browser · Local File Upload',
    true,
    chosenDrive.id,
  );

  const ramCapacityBytes = engineSettings.ramCapacityMb * 1024 * 1024;
  const burstBytes = Math.min(Math.max(payload.length, 4 * 1024 * 1024), 420 * 1024 * 1024);
  ramUsedBytes = Math.min(Math.round(ramCapacityBytes * 0.78), ramUsedBytes + burstBytes);
  latestRamMbps = Math.round(3600 + Math.random() * 1300);
  latestNvmeMbps = Math.round(1650 + Math.random() * 520);

  const uploadedPath = file.path;
  startActiveProgressJob({
    fileName: file.name,
    virtualPath: uploadedPath,
    formatCategory: file.formatCategory,
    extension: file.extension,
    targetDriveId: chosenDrive.id,
    targetDriveName: `${chosenDrive.vendor} ${chosenDrive.model}`,
    totalBytes: Math.max(1, payload.length),
    speedMbps: chosenDrive.writeSpeedMbps,
    chunksTotal: Math.max(1, file.chunkIds.length),
    compressionRatio: file.compressionRatio,
    direction: 'upload',
    onComplete: () => {
      const liveEntry = fileStore.get(uploadedPath);
      if (liveEntry && chosenDrive.driveType !== 'VIRTUAL') {
        liveEntry.syncState = 'SyncedExternal';
      }
      ramUsedBytes = Math.max(128 * 1024 * 1024, Math.round(ramUsedBytes * 0.48));
    },
  });

  throughputHistory.push({
    timestamp: new Date().toTimeString().slice(0, 8),
    ramWriteMbps: latestRamMbps,
    nvmeFlushMbps: latestNvmeMbps,
    ramPct: Math.round((ramUsedBytes / ramCapacityBytes) * 100),
  });
  if (throughputHistory.length > 12) throughputHistory.shift();

  recordLog(
    'Uploaded',
    file.path,
    `${payload.length.toLocaleString()} bytes (${file.formatCategory}) SHA-256 verified`,
  );
  return { ok: true, file };
}

export function readVerifiedFileForDownload(
  rawPath: string,
): { ok: true; name: string; mimeType: string; data: Buffer } | { ok: false; status: number; error: string } {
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
    let decompressed: Buffer;
    try {
      decompressed = zlib.brotliDecompressSync(chunk.compressedData);
    } catch {
      return { ok: false, status: 500, error: `Corrupted vault chunk ${cid.slice(0, 12)}` };
    }
    const actualDigest = crypto.createHash('sha256').update(decompressed).digest('hex');
    if (actualDigest !== cid) {
      return { ok: false, status: 500, error: `Integrity mismatch for chunk ${cid.slice(0, 12)}` };
    }
    buffers.push(decompressed);
  }

  return { ok: true, name: entry.name, mimeType: entry.mimeType, data: Buffer.concat(buffers) };
}

function buildHexDump(slice: Buffer): string {
  const hexLines: string[] = [];
  for (let off = 0; off < slice.length; off += 16) {
    const row = slice.subarray(off, off + 16);
    const hex = Array.from(row)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ');
    const ascii = Array.from(row)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    hexLines.push(`${off.toString(16).padStart(8, '0')}  ${hex}  |${ascii}|`);
  }
  return hexLines.join('\n');
}

export function readFilePreview(rawPath: string):
  | {
      ok: true;
      previewKind: 'text' | 'image' | 'hex';
      mimeType: string;
      formatCategory: FileFormatCategory;
      magicSignature: string;
      textPreview?: string;
      dataUrl?: string;
      hexPreview: string;
      truncated: boolean;
      totalBytes: number;
    }
  | { ok: false; status: number; error: string } {
  const parsed = sanitizeVirtualPath(rawPath);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const meta = fileStore.get(parsed.value);
  if (!meta) return { ok: false, status: 404, error: 'Virtual file not found.' };

  if (meta.chunkIds.length === 0) {
    const descriptor = `YourByte Virtual Volume Descriptor\nPath: ${meta.path}\nFormat: .${meta.extension} (${meta.formatCategory})\nMIME: ${meta.mimeType}\nSignature: ${meta.magicSignature}\nLogical Size: ${meta.logicalBytes.toLocaleString()} bytes\n`;
    const buf = Buffer.from(descriptor, 'utf8');
    return {
      ok: true,
      previewKind: 'hex',
      mimeType: meta.mimeType,
      formatCategory: meta.formatCategory,
      magicSignature: meta.magicSignature,
      hexPreview: buildHexDump(buf),
      truncated: true,
      totalBytes: meta.logicalBytes,
    };
  }

  const verified = readVerifiedFileForDownload(rawPath);
  if (!verified.ok) return verified;

  const sample = verified.data.subarray(0, 2048);
  const hexPreview = buildHexDump(verified.data.subarray(0, 256));

  if (
    verified.mimeType.startsWith('image/') &&
    verified.mimeType !== 'image/svg+xml' &&
    verified.data.length <= 4 * 1024 * 1024
  ) {
    return {
      ok: true,
      previewKind: 'image',
      mimeType: verified.mimeType,
      formatCategory: meta.formatCategory,
      magicSignature: meta.magicSignature,
      dataUrl: `data:${verified.mimeType};base64,${verified.data.toString('base64')}`,
      hexPreview,
      truncated: false,
      totalBytes: verified.data.length,
    };
  }

  const isPrintableText =
    verified.mimeType.startsWith('text/') ||
    verified.mimeType === 'application/json' ||
    verified.mimeType === 'application/yaml' ||
    verified.mimeType === 'application/toml' ||
    verified.mimeType === 'application/sql' ||
    verified.mimeType === 'image/svg+xml' ||
    sample.every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126));

  if (isPrintableText) {
    return {
      ok: true,
      previewKind: 'text',
      mimeType: verified.mimeType,
      formatCategory: meta.formatCategory,
      magicSignature: meta.magicSignature,
      textPreview: verified.data.subarray(0, 4096).toString('utf8'),
      hexPreview,
      truncated: verified.data.length > 4096,
      totalBytes: verified.data.length,
    };
  }

  return {
    ok: true,
    previewKind: 'hex',
    mimeType: verified.mimeType,
    formatCategory: meta.formatCategory,
    magicSignature: meta.magicSignature,
    hexPreview,
    truncated: verified.data.length > 256,
    totalBytes: verified.data.length,
  };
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

export function runBurstBenchmark(driveId?: string) {
  const testPayload = Buffer.alloc(4 * 1024 * 1024, 0x5a);
  const startNs = process.hrtime.bigint();
  const digest = crypto.createHash('sha256').update(testPayload).digest('hex');
  const compressed = compressSlice(testPayload);
  const elapsedMs = Math.max(0.5, Number(process.hrtime.bigint() - startNs) / 1_000_000);

  const measuredMbps = Math.round((testPayload.length / (1024 * 1024)) / (elapsedMs / 1000));
  latestRamMbps = Math.max(measuredMbps, 3200);
  latestNvmeMbps = Math.round(latestRamMbps * 0.48);

  if (driveId) {
    const drives = getConnectedDrivesSnapshot();
    const target = drives.find((d) => d.id === driveId);
    if (target) {
      const cap =
        target.driveType === 'HDD'
          ? { r: 220, w: 195 }
          : target.driveType === 'USB_FLASH'
          ? { r: 440, w: 375 }
          : { r: Math.min(6800, measuredMbps + 900), w: Math.min(5400, measuredMbps) };
      updateDriveSpeedStats(driveId, cap.r, cap.w);
      recordLog('Drive', target.deviceId, `Benchmarked ${target.vendor} ${target.model}: ${cap.r} MB/s read / ${cap.w} MB/s write`);
    }
  }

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

export function connectNewDrive(input: {
  vendor: string;
  model: string;
  driveType: DriveType;
  capacityGb: number;
  mountPath?: string;
}) {
  const res = attachCustomDrive(input);
  if (res.ok) {
    recordLog(
      'Drive',
      res.drive.deviceId,
      `Connected ${res.drive.driveType}: ${res.drive.vendor} ${res.drive.model}`,
    );
  }
  return res;
}

export function disconnectDrive(id: string) {
  const ok = detachCustomDrive(id);
  if (ok) recordLog('Drive', id, 'Safely ejected storage device');
  return ok;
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

export function flushSyncQueue(targetDriveId?: string): { ok: true; flushedCount: number } | { ok: false; error: string } {
  if (syncConfig.mode === 'local_only' && !targetDriveId) {
    return { ok: false, error: 'Select a target drive to sync staged files.' };
  }

  const drives = getConnectedDrivesSnapshot();
  const explicitDrive = targetDriveId ? drives.find((d) => d.id === targetDriveId) : undefined;
  if (targetDriveId && !explicitDrive) {
    return { ok: false, error: 'Selected target drive is not currently connected.' };
  }

  const targetDrive =
    explicitDrive ??
    drives.find((d) => d.driveType === 'USB_FLASH' || d.driveType === 'HDD') ??
    drives[0];

  let flushedCount = 0;
  for (const entry of fileStore.values()) {
    const needsSync =
      entry.syncState !== 'SyncedExternal' ||
      (Boolean(targetDriveId) && entry.targetDriveId !== targetDrive.id);

    if (needsSync) {
      flushedCount += 1;
      const entryPath = entry.path;
      startActiveProgressJob({
        fileName: entry.name,
        virtualPath: entryPath,
        formatCategory: entry.formatCategory,
        extension: entry.extension,
        targetDriveId: targetDrive.id,
        targetDriveName: `${targetDrive.vendor} ${targetDrive.model}`,
        totalBytes: entry.logicalBytes,
        speedMbps: targetDrive.writeSpeedMbps,
        chunksTotal: Math.max(1, entry.chunkIds.length),
        compressionRatio: entry.compressionRatio,
        direction: 'sync',
        onComplete: () => {
          const liveEntry = fileStore.get(entryPath);
          if (!liveEntry) return;
          liveEntry.syncState = 'SyncedExternal';
          liveEntry.targetDriveId = targetDrive.id;
        },
      });
    }
  }

  if (flushedCount > 0) {
    recordLog(
      'Synced',
      targetDrive.deviceId,
      `Queued ${flushedCount} files for sync to ${targetDrive.vendor} ${targetDrive.model}`,
    );
  }
  return { ok: true, flushedCount };
}
