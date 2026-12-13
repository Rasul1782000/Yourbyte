import express from 'express';
import {
  addRoutingRule,
  flushSyncQueue,
  getVaultSummary,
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

apiRouter.post('/vault/stage', (req, res) => {
  const { virtualPath, simulatedSizeMb, source, autoRoute, seedPattern } = req.body ?? {};
  const result = stageSimulatedDownload({
    virtualPath: String(virtualPath ?? ''),
    simulatedSizeMb: Number(simulatedSizeMb) || 256,
    source: String(source || 'Chrome · Browser Stream'),
    autoRoute: Boolean(autoRoute),
    seedPattern: seedPattern ? String(seedPattern) : undefined,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ file: result.file, state: getVaultSummary() });
});

apiRouter.post('/vault/upload', express.raw({ type: '*/*', limit: '25mb' }), (req, res) => {
  const rawPath = String(req.header('x-virtual-path') ?? '');
  const autoRoute = req.header('x-auto-route') === 'true';
  const payload = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  const result = stageUploadedBinary(rawPath, payload, autoRoute);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ file: result.file, state: getVaultSummary() });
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
  res.setHeader('Content-Type', 'application/octet-stream');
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

apiRouter.post('/vault/sync-now', (_req, res) => {
  const result = flushSyncQueue();
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ flushedCount: result.flushedCount, state: getVaultSummary() });
});
