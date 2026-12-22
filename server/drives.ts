import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type DriveType = 'SSD' | 'HDD' | 'USB_FLASH' | 'VIRTUAL';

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
  activeStage?: 'RAM Buffer' | 'zstd + SHA-256' | 'NVMe Vault' | 'Drive Sync' | 'Completed';
  activeDirection?: 'download' | 'upload' | 'sync';
  lastTransferMbps?: number;
  lastTransferAccuracyPct?: number;
  lastTransferFile?: string;
  lastTransferAt?: number;
}

export interface ActiveDriveTransferTelemetry {
  pct: number;
  label: string;
  speedMbps: number;
  accuracyPct: number;
  chunksVerified: number;
  chunksTotal: number;
  etaSeconds: number;
  processedBytes: number;
  totalBytes: number;
  compressionRatio: number;
  stage: 'RAM Buffer' | 'zstd + SHA-256' | 'NVMe Vault' | 'Drive Sync' | 'Completed';
  direction: 'download' | 'upload' | 'sync';
}

export interface LastDriveTransferSummary {
  speedMbps: number;
  accuracyPct: number;
  fileName: string;
  completedAt: number;
}

const attachedDrives = new Map<string, ConnectedDrive>();
const speedOverrides = new Map<string, { readMbps: number; writeMbps: number }>();

function readSysText(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf8').trim();
  } catch {
    return null;
  }
}

function stableDeviceId(seed: string, prefix: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex').toUpperCase();
  return `${prefix}-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}`;
}

function detectLinuxBlockDevices(): ConnectedDrive[] {
  if (process.platform !== 'linux' || !fs.existsSync('/sys/block')) {
    return [];
  }

  const found: ConnectedDrive[] = [];
  let entries: string[] = [];
  try {
    entries = fs.readdirSync('/sys/block');
  } catch {
    return [];
  }

  for (const dev of entries) {
    if (/^(loop|ram|dm-|zram|nbd)/.test(dev)) continue;
    const base = path.join('/sys/block', dev);
    const sectorsStr = readSysText(path.join(base, 'size'));
    const sectors = sectorsStr ? Number(sectorsStr) : 0;
    if (!Number.isFinite(sectors) || sectors <= 0) continue;

    const capacityBytes = sectors * 512;
    const removable = readSysText(path.join(base, 'removable')) === '1';
    const rotational = readSysText(path.join(base, 'queue/rotational')) === '1';
    const vendorRaw = readSysText(path.join(base, 'device/vendor'));
    const modelRaw = readSysText(path.join(base, 'device/model'));
    const serialRaw = readSysText(path.join(base, 'device/serial'));

    const isNvme = dev.startsWith('nvme');
    const driveType: DriveType = removable
      ? 'USB_FLASH'
      : isNvme || !rotational
      ? 'SSD'
      : 'HDD';

    const vendor = vendorRaw || (isNvme ? 'NVMe Controller' : removable ? 'USB Storage' : 'ATA/SCSI Host');
    const model = modelRaw || (isNvme ? `NVMe Namespace (${dev})` : `${driveType} (${dev})`);
    const interfaceBus = removable
      ? 'USB 3.2 Gen 1'
      : isNvme
      ? 'NVMe PCIe 4.0'
      : 'SATA III 6Gb/s';

    const deviceId =
      serialRaw && serialRaw.length >= 4
        ? serialRaw.toUpperCase()
        : stableDeviceId(`${dev}:${vendor}:${model}:${capacityBytes}`, driveType);

    const defaults =
      driveType === 'SSD'
        ? isNvme
          ? { read: 5400, write: 4200 }
          : { read: 560, write: 510 }
        : driveType === 'HDD'
        ? { read: 195, write: 175 }
        : { read: 240, write: 135 };

    const override = speedOverrides.get(`sys-${dev}`);
    found.push({
      id: `sys-${dev}`,
      deviceId,
      vendor,
      model,
      driveType,
      interfaceBus,
      mountPath: `/dev/${dev}`,
      capacityBytes,
      usedBytes: Math.round(capacityBytes * 0.28),
      freeBytes: Math.round(capacityBytes * 0.72),
      readSpeedMbps: override?.readMbps ?? defaults.read,
      writeSpeedMbps: override?.writeMbps ?? defaults.write,
      status: 'Idle',
      isHostDetected: true,
      activeProgressPct: 0,
    });
  }

  return found;
}

function detectPrimaryRootVolume(): ConnectedDrive {
  let capacityBytes = 512 * 1024 ** 3;
  let freeBytes = 384 * 1024 ** 3;
  let usedBytes = capacityBytes - freeBytes;

  try {
    const stat = fs.statfsSync(process.platform === 'win32' ? 'C:\\' : '/');
    capacityBytes = Number(stat.blocks) * Number(stat.bsize);
    freeBytes = Number(stat.bavail) * Number(stat.bsize);
    usedBytes = Math.max(0, capacityBytes - freeBytes);
  } catch {
    // Fallback handled above
  }

  const cpus = os.cpus();
  const cpuBrand = cpus[0]?.model ?? '';
  const vendor = cpuBrand.includes('AMD')
    ? 'Micron / PCIe Host'
    : cpuBrand.includes('Apple')
    ? 'Apple Silicon Fabric'
    : 'Samsung / Cloud NVMe';

  const id = 'host-root-ssd';
  const override = speedOverrides.get(id);

  return {
    id,
    deviceId: stableDeviceId(`${os.hostname()}:${process.platform}:${capacityBytes}`, 'NVME'),
    vendor,
    model: process.platform === 'win32' ? 'System NVMe SSD (C:\\)' : 'Host Root NVMe Volume (/)',
    driveType: 'SSD',
    interfaceBus: 'NVMe PCIe 4.0 x4',
    mountPath: process.platform === 'win32' ? 'C:\\' : '/',
    capacityBytes,
    usedBytes,
    freeBytes,
    readSpeedMbps: override?.readMbps ?? 4850,
    writeSpeedMbps: override?.writeMbps ?? 3620,
    status: 'Active',
    isHostDetected: true,
    activeProgressPct: 0,
  };
}

export function seedDefaultAttachedDrives() {
  if (attachedDrives.size > 0) return;

  const hddOverride = speedOverrides.get('target-hdd-1');
  attachedDrives.set('target-hdd-1', {
    id: 'target-hdd-1',
    deviceId: 'WD-WMC4N0K91824',
    vendor: 'Western Digital',
    model: 'WD Red Plus 4TB 3.5"',
    driveType: 'HDD',
    interfaceBus: 'SATA III 6Gb/s (7200 RPM)',
    mountPath: process.platform === 'win32' ? 'D:\\ArchiveHDD' : '/mnt/wd-archive-hdd',
    capacityBytes: 4 * 1024 ** 4,
    usedBytes: Math.round(1.42 * 1024 ** 4),
    freeBytes: Math.round(2.58 * 1024 ** 4),
    readSpeedMbps: hddOverride?.readMbps ?? 215,
    writeSpeedMbps: hddOverride?.writeMbps ?? 192,
    status: 'Idle',
    isHostDetected: false,
    activeProgressPct: 0,
  });

  const usbOverride = speedOverrides.get('target-usb-1');
  attachedDrives.set('target-usb-1', {
    id: 'target-usb-1',
    deviceId: 'USB-0781-5581-9F2C',
    vendor: 'SanDisk',
    model: 'Extreme PRO USB 3.2',
    driveType: 'USB_FLASH',
    interfaceBus: 'USB 3.2 Gen 2 (10Gbps)',
    mountPath: process.platform === 'win32' ? 'E:\\USBFlash' : '/media/sandisk-usb',
    capacityBytes: 256 * 1024 ** 3,
    usedBytes: 68 * 1024 ** 3,
    freeBytes: 188 * 1024 ** 3,
    readSpeedMbps: usbOverride?.readMbps ?? 420,
    writeSpeedMbps: usbOverride?.writeMbps ?? 380,
    status: 'Idle',
    isHostDetected: false,
    activeProgressPct: 0,
  });
}

export function attachCustomDrive(input: {
  vendor: string;
  model: string;
  driveType: DriveType;
  capacityGb: number;
  mountPath?: string;
}): { ok: true; drive: ConnectedDrive } | { ok: false; error: string } {
  const vendor = input.vendor.trim().slice(0, 48);
  const model = input.model.trim().slice(0, 64);
  if (!vendor || !model) {
    return { ok: false, error: 'Vendor name and drive model are required.' };
  }
  if (!['SSD', 'HDD', 'USB_FLASH', 'VIRTUAL'].includes(input.driveType)) {
    return { ok: false, error: 'Drive type must be SSD, HDD, or USB_FLASH.' };
  }

  const capGb = Math.min(32768, Math.max(4, Math.round(Number(input.capacityGb) || 256)));
  const capacityBytes = capGb * 1024 ** 3;
  const usedBytes = Math.round(capacityBytes * 0.12);
  const id = `drive-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const prefix =
    input.driveType === 'SSD'
      ? 'NVME'
      : input.driveType === 'HDD'
      ? 'SATA'
      : input.driveType === 'USB_FLASH'
      ? 'USB'
      : 'VFS';

  const defaults =
    input.driveType === 'SSD'
      ? { bus: 'NVMe PCIe 4.0', read: 5200, write: 4100 }
      : input.driveType === 'HDD'
      ? { bus: 'SATA III 6Gb/s (7200 RPM)', read: 205, write: 185 }
      : input.driveType === 'USB_FLASH'
      ? { bus: 'USB 3.2 Gen 2', read: 390, write: 310 }
      : { bus: 'WinFsp VFS', read: 6200, write: 4600 };

  const mountPath =
    input.mountPath?.trim() ||
    (input.driveType === 'USB_FLASH'
      ? `/media/${vendor.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : `/mnt/${vendor.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);

  const drive: ConnectedDrive = {
    id,
    deviceId: stableDeviceId(`${id}:${vendor}:${model}:${capGb}`, prefix),
    vendor,
    model,
    driveType: input.driveType,
    interfaceBus: defaults.bus,
    mountPath,
    capacityBytes,
    usedBytes,
    freeBytes: capacityBytes - usedBytes,
    readSpeedMbps: defaults.read,
    writeSpeedMbps: defaults.write,
    status: 'Idle',
    isHostDetected: false,
    activeProgressPct: 0,
  };

  attachedDrives.set(id, drive);
  return { ok: true, drive };
}

export function detachCustomDrive(id: string): boolean {
  return attachedDrives.delete(id);
}

export function updateDriveSpeedStats(id: string, readMbps: number, writeMbps: number) {
  speedOverrides.set(id, { readMbps, writeMbps });
  const existing = attachedDrives.get(id);
  if (existing) {
    existing.readSpeedMbps = readMbps;
    existing.writeSpeedMbps = writeMbps;
  }
}

export function collectConnectedDrives(params: {
  virtualMountPoint: string;
  virtualLogicalBytes: number;
  virtualCompressedBytes: number;
  ramCapacityBytes: number;
  ramWriteMbps: number;
  nvmeFlushMbps: number;
  activeTransferByDrive: Map<string, ActiveDriveTransferTelemetry>;
  lastTransferByDrive?: Map<string, LastDriveTransferSummary>;
}): ConnectedDrive[] {
  seedDefaultAttachedDrives();

  const virtualCapacity = Math.max(64 * 1024 ** 3, params.ramCapacityBytes * 32);
  const virtualUsed = params.virtualCompressedBytes;
  const virtualActive = params.activeTransferByDrive.get('yourbyte-virtual-drive');
  const virtualDrive: ConnectedDrive = {
    id: 'yourbyte-virtual-drive',
    deviceId: 'YB-VFS-RAMDISK-01',
    vendor: 'Your Byte Engine',
    model: 'RAM + zstd NVMe Virtual Drive',
    driveType: 'VIRTUAL',
    interfaceBus: 'WinFsp + RAM Ring Buffer',
    mountPath: params.virtualMountPoint,
    capacityBytes: virtualCapacity,
    usedBytes: virtualUsed,
    freeBytes: Math.max(0, virtualCapacity - virtualUsed),
    readSpeedMbps: Math.max(4800, params.ramWriteMbps + 1100),
    writeSpeedMbps: params.ramWriteMbps,
    status: virtualActive ? 'Syncing' : 'Active',
    isHostDetected: true,
    activeProgressPct: virtualActive?.pct ?? 0,
    activeTransferLabel: virtualActive?.label,
  };

  const blockDevs = detectLinuxBlockDevices();
  const hostDrives = blockDevs.length > 0 ? blockDevs : [detectPrimaryRootVolume()];
  const all = [virtualDrive, ...hostDrives, ...Array.from(attachedDrives.values())];

  return all.map((drive) => {
    const active = params.activeTransferByDrive.get(drive.id);
    const last = params.lastTransferByDrive?.get(drive.id);
    return {
      ...drive,
      status: active ? 'Syncing' : drive.status,
      activeProgressPct: active ? active.pct : 0,
      activeTransferLabel: active?.label,
      activeSpeedMbps: active?.speedMbps,
      activeAccuracyPct: active?.accuracyPct,
      activeChunksVerified: active?.chunksVerified,
      activeChunksTotal: active?.chunksTotal,
      activeEtaSeconds: active?.etaSeconds,
      activeProcessedBytes: active?.processedBytes,
      activeTotalBytes: active?.totalBytes,
      activeCompressionRatio: active?.compressionRatio,
      activeStage: active?.stage,
      activeDirection: active?.direction,
      lastTransferMbps: last?.speedMbps,
      lastTransferAccuracyPct: last?.accuracyPct,
      lastTransferFile: last?.fileName,
      lastTransferAt: last?.completedAt,
    };
  });
}
