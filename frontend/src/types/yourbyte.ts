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
  progressPct: number;
  processedBytes: number;
  totalBytes: number;
  currentMbps: number;
  startedAt: number;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(2)} ${units[idx]}`;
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
