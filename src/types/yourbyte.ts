export type AppRoute = '/' | '/pipeline';

export type VirtualFolder = 'All' | '/Downloads' | '/Videos' | '/Games' | '/Archives';

export type DriveType = 'SSD' | 'HDD' | 'USB_FLASH' | 'VIRTUAL';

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

export interface ConnectedDrive {
  id: string;
  deviceId: string;
  vendor: string;
  model: string;
  driveType: DriveType;
  interfaceBus: string;
  mountPath: string;
  capacityBytes: number;
  usedBytes: number;
  freeBytes: number;
  readSpeedMbps: number;
  writeSpeedMbps: number;
  status: 'Active' | 'Idle' | 'Syncing';
  isHostDetected: boolean;
  activeProgressPct: number;
  activeTransferLabel?: string;
  activeSpeedMbps?: number;
  activeAccuracyPct?: number;
  activeChunksVerified?: number;
  activeChunksTotal?: number;
  activeEtaSeconds?: number;
  activeProcessedBytes?: number;
  activeTotalBytes?: number;
  activeCompressionRatio?: number;
  activeStage?: ActiveTransferJob['stage'];
  activeDirection?: ActiveTransferJob['direction'];
  lastTransferMbps?: number;
  lastTransferAccuracyPct?: number;
  lastTransferFile?: string;
  lastTransferAt?: number;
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

export interface VirtualFileEntry {
  path: string;
  folder: '/Downloads' | '/Videos' | '/Games' | '/Archives';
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

export interface FilePreviewResponse {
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

export interface RoutingRule {
  id: string;
  extension: string;
  targetFolder: '/Downloads' | '/Videos' | '/Games' | '/Archives';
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

export interface VaultStateResponse {
  mountPoint: string;
  volumeLabel: string;
  files: VirtualFileEntry[];
  connectedDrives: ConnectedDrive[];
  activeTransfers: ActiveTransferJob[];
  vaultStats: {
    totalFiles: number;
    logicalBytes: number;
    compressedBytes: number;
    savedBytes: number;
    uniqueChunks: number;
    compressionRatio: number;
  };
  cacheTelemetry: {
    ramUsedBytes: number;
    ramCapacityBytes: number;
    highWatermarkPct: number;
    backpressureActive: boolean;
    ramWriteMbps: number;
    nvmeFlushMbps: number;
    totalIngestedBytes: number;
    totalFlushedBytes: number;
  };
  syncConfig: SyncTargetConfig;
  engineSettings: EngineSettings;
  routingRules: RoutingRule[];
  transferLogs: TransferLogEntry[];
  throughputHistory: ThroughputPoint[];
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(2)} ${units[idx]}`;
}

export function formatSyncLabel(state: VirtualFileEntry['syncState']): string {
  switch (state) {
    case 'SyncedExternal':
      return 'Synced to Target';
    case 'QueuedForSync':
      return 'Queued for Sync';
    case 'LocalVaultOnly':
      return 'Local Vault Only';
  }
}

export function formatDriveTypeLabel(driveType: DriveType): string {
  switch (driveType) {
    case 'SSD':
      return 'NVMe / SATA SSD';
    case 'HDD':
      return 'Hard Disk (HDD)';
    case 'USB_FLASH':
      return 'USB Flash Drive';
    case 'VIRTUAL':
      return 'Virtual RAM Drive';
  }
}
