import type {
  ConnectedDrive,
  DriveType,
  EngineSettings,
  FilePreviewResponse,
  SyncTargetConfig,
  VaultStateResponse,
  VirtualFileEntry,
} from '../types/yourbyte';

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchVaultState(): Promise<VaultStateResponse> {
  const res = await fetch('/api/vault/state');
  return parseJsonOrThrow<VaultStateResponse>(res);
}

export async function fetchConnectedDrives(): Promise<{
  drives: ConnectedDrive[];
  state: VaultStateResponse;
}> {
  const res = await fetch('/api/drives');
  return parseJsonOrThrow(res);
}

export async function rescanConnectedDrives(): Promise<{
  drives: ConnectedDrive[];
  state: VaultStateResponse;
}> {
  const res = await fetch('/api/drives/rescan', { method: 'POST' });
  return parseJsonOrThrow(res);
}

export async function attachConnectedDrive(payload: {
  vendor: string;
  model: string;
  driveType: DriveType;
  capacityGb: number;
  mountPath?: string;
}): Promise<{ drive: ConnectedDrive; state: VaultStateResponse }> {
  const res = await fetch('/api/drives/attach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function detachConnectedDrive(id: string): Promise<{ state: VaultStateResponse }> {
  const res = await fetch(`/api/drives/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return parseJsonOrThrow(res);
}

export async function benchmarkConnectedDrive(id: string): Promise<{
  benchmark: { elapsedMs: number; measuredMbps: number; compressedBytes: number; digest: string };
  state: VaultStateResponse;
}> {
  const res = await fetch(`/api/drives/${encodeURIComponent(id)}/benchmark`, { method: 'POST' });
  return parseJsonOrThrow(res);
}

export async function fetchFilePreview(vpath: string): Promise<FilePreviewResponse> {
  const res = await fetch(`/api/vault/preview?path=${encodeURIComponent(vpath)}`);
  return parseJsonOrThrow<FilePreviewResponse>(res);
}

export async function stageDownload(payload: {
  virtualPath: string;
  simulatedSizeMb: number;
  source: string;
  autoRoute: boolean;
  targetDriveId?: string;
}): Promise<{ file: VirtualFileEntry; state: VaultStateResponse }> {
  const res = await fetch('/api/vault/stage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function uploadLocalFile(
  virtualPath: string,
  file: File,
  autoRoute: boolean,
  targetDriveId?: string,
): Promise<{ file: VirtualFileEntry; state: VaultStateResponse }> {
  const buffer = await file.arrayBuffer();
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'X-Virtual-Path': virtualPath,
    'X-Auto-Route': String(autoRoute),
  };
  if (targetDriveId) {
    headers['X-Target-Drive'] = targetDriveId;
  }
  const res = await fetch('/api/vault/upload', {
    method: 'POST',
    headers,
    body: buffer,
  });
  return parseJsonOrThrow(res);
}

export async function moveVirtualFile(
  fromPath: string,
  toPath: string,
): Promise<{ file: VirtualFileEntry; state: VaultStateResponse }> {
  const res = await fetch('/api/vault/file', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromPath, toPath }),
  });
  return parseJsonOrThrow(res);
}

export async function deleteVirtualFile(vpath: string): Promise<{ state: VaultStateResponse }> {
  const res = await fetch(`/api/vault/file?path=${encodeURIComponent(vpath)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res);
}

export function getVerifiedDownloadUrl(vpath: string): string {
  return `/api/vault/download?path=${encodeURIComponent(vpath)}`;
}

export async function addRoutingRule(
  extension: string,
  targetFolder: string,
): Promise<{ state: VaultStateResponse }> {
  const res = await fetch('/api/vault/rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ extension, targetFolder }),
  });
  return parseJsonOrThrow(res);
}

export async function deleteRoutingRule(id: string): Promise<{ state: VaultStateResponse }> {
  const res = await fetch(`/api/vault/rules?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res);
}

export async function saveEngineSettings(
  settings: EngineSettings,
): Promise<{ state: VaultStateResponse }> {
  const res = await fetch('/api/vault/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  return parseJsonOrThrow(res);
}

export async function runBurstBenchmark(): Promise<{
  benchmark: { elapsedMs: number; measuredMbps: number; compressedBytes: number; digest: string };
  state: VaultStateResponse;
}> {
  const res = await fetch('/api/vault/benchmark', { method: 'POST' });
  return parseJsonOrThrow(res);
}

export async function saveSyncConfig(
  cfg: SyncTargetConfig,
): Promise<{ state: VaultStateResponse }> {
  const res = await fetch('/api/vault/sync-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cfg),
  });
  return parseJsonOrThrow(res);
}

export async function flushSyncQueue(targetDriveId?: string): Promise<{
  flushedCount: number;
  state: VaultStateResponse;
}> {
  const res = await fetch('/api/vault/sync-now', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(targetDriveId ? { targetDriveId } : {}),
  });
  return parseJsonOrThrow(res);
}
