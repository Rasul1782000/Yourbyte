import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Gauge,
  HardDrive,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { VaultStageCanvas } from '../three/VaultStageCanvas';
import type {
  EngineSettings,
  SyncTargetConfig,
  VaultStateResponse,
} from '../types/yourbyte';
import { formatBytes } from '../types/yourbyte';
import { ActiveTransfersBar } from './ActiveTransfersBar';
import {
  Icon3DPipelineStream,
  Icon3DSsdDrive,
  Icon3DUsbFlash,
  Icon3DVirtualDrive,
} from './Vector3DIcons';

interface PipelineViewProps {
  state: VaultStateResponse;
  onUpdateSyncConfig: (cfg: SyncTargetConfig) => Promise<string | null>;
  onSyncNow: () => Promise<string | null>;
  onRunBenchmark: () => Promise<{ measuredMbps: number; elapsedMs: number } | null>;
  onSaveSettings: (settings: EngineSettings) => Promise<void>;
  onAddRule: (extension: string, targetFolder: string) => Promise<string | null>;
  onDeleteRule: (id: string) => Promise<void>;
}

export const PipelineView: React.FC<PipelineViewProps> = ({
  state,
  onUpdateSyncConfig,
  onSyncNow,
  onRunBenchmark,
  onSaveSettings,
  onAddRule,
  onDeleteRule,
}) => {
  const [selectedDriveId, setSelectedDriveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SyncTargetConfig>(state.syncConfig);
  const [settingsDraft, setSettingsDraft] = useState<EngineSettings>(state.engineSettings);
  const [newExt, setNewExt] = useState('');
  const [newFolder, setNewFolder] = useState<'/Downloads' | '/Videos' | '/Games' | '/Archives'>('/Archives');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [benchmarkNote, setBenchmarkNote] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const ramPct = Math.min(
    100,
    Math.round((state.cacheTelemetry.ramUsedBytes / state.cacheTelemetry.ramCapacityBytes) * 100),
  );

  const maxSpeed = Math.max(
    5500,
    ...state.throughputHistory.map((p) => Math.max(p.ramWriteMbps, p.nvmeFlushMbps)),
  );

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const err = await onUpdateSyncConfig(draft);
    setSaving(false);
    setFeedback(
      err
        ? { type: 'err', text: err }
        : { type: 'ok', text: 'Tier 3 sync configuration validated and applied.' },
    );
  };

  const handleFlush = async () => {
    setSyncing(true);
    setFeedback(null);
    const err = await onSyncNow();
    setSyncing(false);
    setFeedback(
      err
        ? { type: 'err', text: err }
        : { type: 'ok', text: 'Completed virtual files flushed to Tier 3 target.' },
    );
  };

  const handleBenchmark = async () => {
    setBenchmarking(true);
    setBenchmarkNote(null);
    const res = await onRunBenchmark();
    setBenchmarking(false);
    if (res) {
      setBenchmarkNote(
        `4 MiB SHA-256 + compression burst completed in ${res.elapsedMs} ms (${res.measuredMbps} MB/s).`,
      );
    }
  };

  const handleSaveEngineSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(settingsDraft);
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 1800);
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setRuleError(null);
    const err = await onAddRule(newExt, newFolder);
    if (err) setRuleError(err);
    else setNewExt('');
  };

  return (
    <div className="space-y-6">
      {/* Interactive Three.js 3D Storage Pipeline */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24 }}
      >
        <VaultStageCanvas
          drives={state.connectedDrives}
          activeTransfers={state.activeTransfers}
          selectedDriveId={selectedDriveId}
          onSelectDrive={setSelectedDriveId}
          ramUtilizationPct={ramPct}
          ramWriteMbps={state.cacheTelemetry.ramWriteMbps}
          compressionRatio={state.vaultStats.compressionRatio}
          heightClassName="h-[340px] lg:h-[400px]"
        />
      </motion.section>

      <ActiveTransfersBar jobs={state.activeTransfers} />

      {/* Tier 1 / Tier 2 / Tier 3 Interactive Telemetry Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <motion.div
          whileHover={{ y: -2 }}
          onClick={() => setSelectedDriveId('yourbyte-virtual-drive')}
          className={`cursor-pointer bg-white dark:bg-slate-900 border rounded-lg p-5 transition-colors flex flex-col justify-between ${
            selectedDriveId === 'yourbyte-virtual-drive'
              ? 'border-blue-600 ring-1 ring-blue-600/30'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon3DVirtualDrive size={28} />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Tier 1 · Hot RAM Ring Buffer
                </span>
              </div>
              <span
                className={`text-xs font-medium shrink-0 ${
                  state.cacheTelemetry.backpressureActive
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {state.cacheTelemetry.backpressureActive ? 'Backpressure Active' : 'Nominal'}
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(state.cacheTelemetry.ramUsedBytes)}
              </p>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                of {formatBytes(state.cacheTelemetry.ramCapacityBytes)} ({ramPct}%)
              </span>
            </div>
            <div className="mt-3 h-2 w-full bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
              <motion.div
                className={`h-full ${ramPct >= 80 ? 'bg-amber-600' : 'bg-blue-600'}`}
                initial={{ width: 0 }}
                animate={{ width: `${ramPct}%` }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
            80% high-watermark backpressure prevents OOM during multi-GB bursts.
          </p>
        </motion.div>

        <motion.div
          whileHover={{ y: -2 }}
          onClick={() => {
            const ssd = state.connectedDrives.find((d) => d.driveType === 'SSD');
            if (ssd) setSelectedDriveId(ssd.id);
          }}
          className="cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg p-5 transition-colors flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon3DSsdDrive size={28} />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Tier 2 · NVMe Vault (redb + zstd)
                </span>
              </div>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 font-mono tabular-nums shrink-0">
                {state.vaultStats.compressionRatio}x Ratio
              </span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(state.vaultStats.compressedBytes)}
              </p>
              <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatBytes(state.vaultStats.savedBytes)} saved
              </span>
            </div>
            <div className="mt-3 h-2 w-full bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
              <motion.div
                className="h-full bg-emerald-600"
                initial={{ width: 0 }}
                animate={{
                  width: `${
                    state.vaultStats.logicalBytes > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (state.vaultStats.compressedBytes / state.vaultStats.logicalBytes) * 100,
                          ),
                        )
                      : 0
                  }%`,
                }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {state.vaultStats.uniqueChunks} deduplicated SHA-256 blocks ({state.engineSettings.chunkSizeMb} MiB aligned)
          </p>
        </motion.div>

        <motion.div
          whileHover={{ y: -2 }}
          onClick={() => {
            const ext = state.connectedDrives.find(
              (d) => d.driveType === 'USB_FLASH' || d.driveType === 'HDD',
            );
            if (ext) setSelectedDriveId(ext.id);
          }}
          className="cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg p-5 transition-colors flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon3DUsbFlash size={28} />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Tier 3 · Asynchronous Cold Target
                </span>
              </div>
              <span className="text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0">
                OpenDAL Worker
              </span>
            </div>
            <div className="mt-3">
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {state.syncConfig.mode === 'local_only' && 'Local Vault Only'}
                {state.syncConfig.mode === 'usb_drive' && `USB · ${state.syncConfig.usbMountPath}`}
                {state.syncConfig.mode === 'rustfs_s3' && `RustFS · ${state.syncConfig.s3Bucket}`}
                {state.syncConfig.mode === 'garage_s3' && `Garage · ${state.syncConfig.s3Bucket}`}
              </p>
              <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {state.syncConfig.mode === 'rustfs_s3' || state.syncConfig.mode === 'garage_s3'
                  ? state.syncConfig.s3Endpoint
                  : state.syncConfig.mode === 'usb_drive'
                  ? state.syncConfig.usbMountPath
                  : 'Off-device replication disabled'}
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFlush();
              }}
              disabled={syncing || state.syncConfig.mode === 'local_only'}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Flush Queued Files
            </button>
          </div>
        </motion.div>
      </section>

      {/* Throughput Telemetry & Tier 3 Sync Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Icon3DPipelineStream size={28} />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Write Stream &amp; NVMe Flush Throughput
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Run a live 4 MiB burst benchmark to measure real compression and SHA-256 throughput.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleBenchmark}
              disabled={benchmarking}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Gauge className="w-3.5 h-3.5" />
              {benchmarking ? 'Running Burst...' : 'Run Burst Benchmark'}
            </button>
          </div>

          {benchmarkNote && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3 text-xs font-mono text-emerald-700 dark:text-emerald-400"
            >
              {benchmarkNote}
            </motion.p>
          )}

          <div className="mt-5 space-y-3">
            {state.throughputHistory.map((pt, idx) => (
              <div key={`${pt.timestamp}-${idx}`} className="grid grid-cols-12 items-center gap-3 text-xs">
                <span className="col-span-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {pt.timestamp}
                </span>
                <div className="col-span-7 space-y-1.5">
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
                    <motion.div
                      className="h-full bg-blue-600 rounded"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.round((pt.ramWriteMbps / maxSpeed) * 100)}%` }}
                      transition={{ duration: 0.35, ease: 'easeOut' }}
                    />
                  </div>
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
                    <motion.div
                      className="h-full bg-emerald-600 rounded"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.round((pt.nvmeFlushMbps / maxSpeed) * 100)}%` }}
                      transition={{ duration: 0.35, ease: 'easeOut' }}
                    />
                  </div>
                </div>
                <span className="col-span-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {pt.ramWriteMbps} / {pt.nvmeFlushMbps} MB/s
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Tier 3 Sync Target Configuration */}
        <form
          onSubmit={handleSaveTarget}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Tier 3 Sync Target Configuration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enforces SSRF metadata blocking, HTTPS for remote endpoints, and USB mount confinement.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'local_only', label: 'Local Vault Only', icon: HardDrive },
                { id: 'usb_drive', label: 'External USB', icon: ArrowRight },
                { id: 'rustfs_s3', label: 'RustFS S3', icon: Server },
                { id: 'garage_s3', label: 'Garage S3', icon: Server },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = draft.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, mode: opt.id })}
                  className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {draft.mode === 'usb_drive' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                External USB Mount Root
              </label>
              <input
                type="text"
                value={draft.usbMountPath}
                onChange={(e) => setDraft({ ...draft, usbMountPath: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          {(draft.mode === 'rustfs_s3' || draft.mode === 'garage_s3') && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  S3 Endpoint URL
                </label>
                <input
                  type="text"
                  value={draft.s3Endpoint}
                  onChange={(e) => setDraft({ ...draft, s3Endpoint: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bucket Name
                  </label>
                  <input
                    type="text"
                    value={draft.s3Bucket}
                    onChange={(e) => setDraft({ ...draft, s3Bucket: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Region
                  </label>
                  <input
                    type="text"
                    value={draft.s3Region}
                    onChange={(e) => setDraft({ ...draft, s3Region: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={draft.allowPrivateLan}
                  onChange={(e) => setDraft({ ...draft, allowPrivateLan: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Allow private LAN HTTP for self-hosted RustFS / Garage
              </label>
            </div>
          )}

          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex items-start gap-2 p-3 rounded-md text-xs border ${
                feedback.type === 'err'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {feedback.type === 'err' ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </motion.div>
          )}

          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  mode: 'rustfs_s3',
                  s3Endpoint: 'http://169.254.169.254/latest/meta-data',
                })
              }
              className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Test SSRF Block
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? 'Validating...' : 'Save Target'}
            </button>
          </div>
        </form>
      </section>

      {/* Engine Tuning, Auto-Routing Rules, and Transfer Activity Log */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveEngineSettings}
          className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Sliders className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Engine Tuning &amp; Memory Budget
            </h2>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 dark:text-slate-400">Compression Level</span>
              <span className="font-mono tabular-nums font-medium">{settingsDraft.compressionLevel}</span>
            </div>
            <input
              type="range"
              min={1}
              max={9}
              value={settingsDraft.compressionLevel}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, compressionLevel: Number(e.target.value) })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 dark:text-slate-400">Chunk Alignment</span>
              <span className="font-mono tabular-nums font-medium">{settingsDraft.chunkSizeMb} MiB</span>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              value={settingsDraft.chunkSizeMb}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, chunkSizeMb: Number(e.target.value) })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
              RAM Ring Buffer Budget (MiB)
            </label>
            <input
              type="number"
              min={256}
              max={32768}
              step={256}
              value={settingsDraft.ramCapacityMb}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, ramCapacityMb: Number(e.target.value) })
              }
              className="w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <button
            type="submit"
            className="w-full px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {settingsSaved ? 'Settings Applied' : 'Apply Engine Parameters'}
          </button>
        </form>

        {/* Auto-Routing Rules */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Auto-Routing Extension Rules
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automatically places incoming downloads into matching virtual folders.
            </p>
          </div>

          <form onSubmit={handleCreateRule} className="flex items-center gap-2">
            <input
              type="text"
              value={newExt}
              onChange={(e) => setNewExt(e.target.value)}
              placeholder="mkv"
              className="w-20 px-2.5 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={newFolder}
              onChange={(e) =>
                setNewFolder(e.target.value as '/Downloads' | '/Videos' | '/Games' | '/Archives')
              }
              className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="/Downloads">/Downloads</option>
              <option value="/Videos">/Videos</option>
              <option value="/Games">/Games</option>
              <option value="/Archives">/Archives</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>
          {ruleError && <p className="text-xs text-red-600 dark:text-red-400">{ruleError}</p>}

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-44 overflow-y-auto">
            <AnimatePresence initial={false}>
              {state.routingRules.map((rule) => (
                <motion.div
                  key={rule.id}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="py-2 flex items-center justify-between text-xs"
                >
                  <div className="font-mono">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      *.{rule.extension}
                    </span>
                    <span className="text-slate-400 mx-2">→</span>
                    <span className="text-blue-600 dark:text-blue-400">{rule.targetFolder}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRule(rule.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label={`Remove rule for ${rule.extension}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>

        {/* Recent Transfer Activity */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Engine Activity
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {state.transferLogs.map((log) => (
              <div key={log.id} className="py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {log.action} · <span className="font-mono">{log.path}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    {log.timestamp}
                  </span>
                </div>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">{log.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
