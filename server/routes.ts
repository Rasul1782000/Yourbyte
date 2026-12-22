import express from 'express';
import type { DriveType } from './drives.ts';
import {
  addRoutingRule,
  connectNewDrive,
  disconnectDrive,
  flushSyncQueue,
  getConnectedDrivesSnapshot,
  getVaultSummary,
  readFilePreview,
  readVerifiedFileForDownload,
  removeRoutingRule,
  removeVirtualFile,
  renameOrMoveVirtualFile,
  runBurstBenchmark,
  stageSimulatedDownload,
  stageUploadedBinary,
  updateEngineSettings,
  updateSyncConfig,
} from './engine.ts';

export const apiRouter = express.Router();
apiRouter.use(express.json({ limit: '2mb' }));

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'yourbyte-engine' });
});

apiRouter.get('/vault/state', (_req, res) => {
  res.json(getVaultSummary());
});

apiRouter.get('/drives', (_req, res) => {
  res.json({ drives: getConnectedDrivesSnapshot(), state: getVaultSummary() });
});

apiRouter.post('/drives/rescan', (_req, res) => {
  const drives = getConnectedDrivesSnapshot();
  res.json({ drives, state: getVaultSummary() });
});

apiRouter.post('/drives/attach', (req, res) => {
  const { vendor, model, driveType, capacityGb, mountPath } = req.body ?? {};
  const result = connectNewDrive({
    vendor: String(vendor ?? ''),
    model: String(model ?? ''),
    driveType: String(driveType ?? '') as DriveType,
    capacityGb: Number(capacityGb) || 512,
    mountPath: mountPath ? String(mountPath) : undefined,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json({ drive: result.drive, state: getVaultSummary() });
});

apiRouter.delete('/drives/:id', (req, res) => {
  const ok = disconnectDrive(String(req.params.id ?? ''));
  if (!ok) {
    res.status(404).json({ error: 'Only custom attached drives can be ejected.' });
    return;
  }
  res.json({ state: getVaultSummary() });
});

apiRouter.post('/drives/:id/benchmark', (req, res) => {
  const benchmark = runBurstBenchmark(String(req.params.id ?? ''));
  res.json({ benchmark, state: getVaultSummary() });
});

apiRouter.post('/vault/stage', (req, res) => {
  const { virtualPath, simulatedSizeMb, source, autoRoute, seedPattern, targetDriveId } =
    req.body ?? {};
  const result = stageSimulatedDownload({
    virtualPath: String(virtualPath ?? ''),
    simulatedSizeMb: Number(simulatedSizeMb) || 256,
    source: String(source || 'Chrome · Browser Stream'),
    autoRoute: Boolean(autoRoute),
    seedPattern: seedPattern ? String(seedPattern) : undefined,
    targetDriveId: targetDriveId ? String(targetDriveId) : undefined,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ file: result.file, state: getVaultSummary() });
});

apiRouter.post('/vault/upload', express.raw({ type: '*/*', limit: '100mb' }), (req, res) => {
  const rawPath = String(req.header('x-virtual-path') ?? '');
  const autoRoute = req.header('x-auto-route') === 'true';
  const targetDriveId = req.header('x-target-drive') || 'yourbyte-virtual-drive';
  const payload = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  const result = stageUploadedBinary(rawPath, payload, autoRoute, targetDriveId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ file: result.file, state: getVaultSummary() });
});

apiRouter.get('/vault/preview', (req, res) => {
  const rawPath = String(req.query.path ?? '');
  const result = readFilePreview(rawPath);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result);
});

apiRouter.get('/vault/download', (req, res) => {
  const rawPath = String(req.query.path ?? '');
  const result = readVerifiedFileForDownload(rawPath);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  const safeDownloadName = result.name.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
  res.setHeader('Content-Type', result.mimeType || 'application/octet-stream');
  res.send(result.data);
});

apiRouter.patch('/vault/file', (req, res) => {
  const { fromPath, toPath } = req.body ?? {};
  const result = renameOrMoveVirtualFile(String(fromPath ?? ''), String(toPath ?? ''));
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({ file: result.file, state: getVaultSummary() });
});

apiRouter.delete('/vault/file', (req, res) => {
  const rawPath = String(req.query.path ?? '');
  const result = removeVirtualFile(rawPath);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({ deleted: result.deleted, state: getVaultSummary() });
});

apiRouter.post('/vault/rules', (req, res) => {
  const { extension, targetFolder } = req.body ?? {};
  const result = addRoutingRule(String(extension ?? ''), targetFolder);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ rules: result.rules, state: getVaultSummary() });
});

apiRouter.delete('/vault/rules', (req, res) => {
  const id = String(req.query.id ?? '');
  removeRoutingRule(id);
  res.json({ state: getVaultSummary() });
});

apiRouter.post('/vault/settings', (req, res) => {
  updateEngineSettings(req.body ?? {});
  res.json({ state: getVaultSummary() });
});

apiRouter.post('/vault/benchmark', (_req, res) => {
  const benchmark = runBurstBenchmark();
  res.json({ benchmark, state: getVaultSummary() });
});

apiRouter.post('/vault/sync-config', (req, res) => {
  const result = updateSyncConfig(req.body ?? {});
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ state: getVaultSummary() });
});

apiRouter.post('/vault/sync-now', (req, res) => {
  const targetDriveId = req.body?.targetDriveId ? String(req.body.targetDriveId) : undefined;
  const result = flushSyncQueue(targetDriveId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ flushedCount: result.flushedCount, state: getVaultSummary() });
});
