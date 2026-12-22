import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  CheckCircle2,
  Download,
  Gauge,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
} from 'lucide-react';
import {
  type ConnectedDrive,
  type DriveType,
  formatBytes,
  formatDriveTypeLabel,
} from '../types/yourbyte';
import { Icon3DDriveByType } from './Vector3DIcons';

interface ConnectedDrivesPanelProps {
  drives: ConnectedDrive[];
  selectedDriveId: string | null;
  onSelectDrive: (driveId: string) => void;
  onRescanDrives: () => Promise<void>;
  onAttachDrive: (payload: {
    vendor: string;
    model: string;
    driveType: DriveType;
    capacityGb: number;
    mountPath?: string;
  }) => Promise<string | null>;
  onDetachDrive: (id: string) => Promise<void>;
  onBenchmarkDrive: (id: string) => Promise<void>;
  onSyncToDrive: (id: string) => Promise<void>;
  onDropFilesToDrive: (files: FileList, driveId: string) => Promise<void>;
  onStageToDrive?: (driveId: string) => void;
}

function getDriveVisuals(driveType: DriveType) {
  switch (driveType) {
    case 'VIRTUAL':
      return {
        badge: 'VIRTUAL',
        text: 'text-blue-600 dark:text-blue-400',
        bar: 'bg-blue-600',
        activeBorder: 'border-blue-500 ring-2 ring-blue-500/25 shadow-[0_0_24px_-6px_rgba(37,99,235,0.45)]',
        glowDot: 'bg-blue-500',
      };
    case 'SSD':
      return {
        badge: 'SSD',
        text: 'text-emerald-600 dark:text-emerald-400',
        bar: 'bg-emerald-600',
        activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/25 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]',
        glowDot: 'bg-emerald-500',
      };
    case 'HDD':
      return {
        badge: 'HDD',
        text: 'text-amber-600 dark:text-amber-400',
        bar: 'bg-amber-500',
        activeBorder: 'border-amber-500 ring-2 ring-amber-500/25 shadow-[0_0_24px_-6px_rgba(245,158,11,0.45)]',
        glowDot: 'bg-amber-500',
      };
    case 'USB_FLASH':
      return {
        badge: 'USB FLASH',
        text: 'text-purple-600 dark:text-purple-400',
        bar: 'bg-purple-600',
        activeBorder: 'border-purple-500 ring-2 ring-purple-500/25 shadow-[0_0_24px_-6px_rgba(168,85,247,0.45)]',
        glowDot: 'bg-purple-500',
      };
  }
}

export const ConnectedDrivesPanel: React.FC<ConnectedDrivesPanelProps> = ({
  drives,
  selectedDriveId,
  onSelectDrive,
  onRescanDrives,
  onAttachDrive,
  onDetachDrive,
  onBenchmarkDrive,
  onSyncToDrive,
  onDropFilesToDrive,
  onStageToDrive,
}) => {
  const [rescanning, setRescanning] = useState(false);
  const [busyDriveId, setBusyDriveId] = useState<string | null>(null);
  const [dragDriveId, setDragDriveId] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [vendor, setVendor] = useState('Samsung');
  const [model, setModel] = useState('990 PRO 2TB');
  const [driveType, setDriveType] = useState<DriveType>('SSD');
  const [capacityGb, setCapacityGb] = useState(2048);
  const [attachError, setAttachError] = useState<string | null>(null);

  const handleRescan = async () => {
    setRescanning(true);
    try {
      await onRescanDrives();
    } finally {
      setRescanning(false);
    }
  };

  const handleAttachSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttachError(null);
    const err = await onAttachDrive({ vendor, model, driveType, capacityGb });
    if (err) {
      setAttachError(err);
    } else {
      setAttachOpen(false);
    }
  };

  const handleCardDrop = async (e: React.DragEvent, driveId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragDriveId(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onSelectDrive(driveId);
      await onDropFilesToDrive(e.dataTransfer.files, driveId);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Connected Storage Drives ({drives.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Drag &amp; drop any file directly onto a connected drive card or click download to see live speed, SHA-256 accuracy, ETA, and chunk verification animations.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRescan}
            disabled={rescanning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rescanning ? 'animate-spin' : ''}`} />
            Rescan Drives
          </button>
          <button
            type="button"
            onClick={() => setAttachOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Connect Drive
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {attachOpen && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleAttachSubmit}
            className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Drive Type
              </label>
              <select
                value={driveType}
                onChange={(e) => setDriveType(e.target.value as DriveType)}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="SSD">SSD (NVMe / SATA)</option>
                <option value="HDD">HDD (Spinning Disk)</option>
                <option value="USB_FLASH">USB Flash Drive</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Vendor Name
              </label>
              <input
                type="text"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                required
                placeholder="Seagate / Crucial / Kingston"
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Drive Model
              </label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                required
                placeholder="IronWolf 8TB / DataTraveler"
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Capacity (GB)
              </label>
              <input
                type="number"
                min={4}
                max={32768}
                value={capacityGb}
                onChange={(e) => setCapacityGb(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
              >
                Mount Drive
              </button>
              <button
                type="button"
                onClick={() => setAttachOpen(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
            {attachError && (
              <p className="sm:col-span-2 lg:col-span-5 text-xs text-red-600 dark:text-red-400">
                {attachError}
              </p>
            )}
          </motion.form>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {drives.map((drive, idx) => {
          const vis = getDriveVisuals(drive.driveType);
          const isSelected = selectedDriveId === drive.id;
          const isDragTarget = dragDriveId === drive.id;
          const isTransferring = drive.activeProgressPct > 0 || drive.status === 'Syncing';
          const usedPct =
            drive.capacityBytes > 0
              ? Math.min(100, Math.round((drive.usedBytes / drive.capacityBytes) * 100))
              : 0;

          const directionLabel =
            drive.activeDirection === 'download'
              ? 'Downloading'
              : drive.activeDirection === 'upload'
              ? 'Uploading'
              : 'Syncing';

          return (
            <motion.div
              key={drive.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              onClick={() => onSelectDrive(drive.id)}
              onDragOver={(ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                if (dragDriveId !== drive.id) setDragDriveId(drive.id);
              }}
              onDragLeave={(ev) => {
                ev.stopPropagation();
                if (ev.currentTarget.contains(ev.relatedTarget as Node)) return;
                if (dragDriveId === drive.id) setDragDriveId(null);
              }}
              onDrop={(ev) => handleCardDrop(ev, drive.id)}
              className={`relative cursor-pointer rounded-lg border p-4 flex flex-col justify-between gap-3 transition-all overflow-hidden ${
                isDragTarget
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-dashed border-2 border-blue-600 ring-4 ring-blue-500/20 scale-[1.01]'
                  : isTransferring
                  ? `bg-white dark:bg-slate-900 ${vis.activeBorder}`
                  : isSelected
                  ? 'bg-blue-50/50 dark:bg-blue-950/30 border-blue-600 ring-1 ring-blue-600/30'
                  : 'bg-slate-50/50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {/* Animated Drag & Drop Overlay */}
              <AnimatePresence>
                {isDragTarget && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-20 bg-blue-600/90 text-white flex flex-col items-center justify-center gap-2 p-4 text-center pointer-events-none"
                  >
                    <motion.div
                      animate={{ y: [0, -6, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                    >
                      <UploadCloud className="w-8 h-8" />
                    </motion.div>
                    <p className="text-xs font-semibold">
                      Drop to transfer into {drive.vendor}
                    </p>
                    <p className="text-[10px] font-mono opacity-90 truncate max-w-full">
                      {drive.model} · Live speed &amp; SHA-256 check
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Top animated activity sweep line when downloading/uploading */}
              {isTransferring && (
                <div className="absolute top-0 left-0 right-0 h-1 bg-slate-200/60 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full w-1/2 ${vis.bar} yb-transfer-shimmer`} />
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <motion.div
                      animate={isTransferring ? { scale: [1, 1.09, 1] } : { scale: 1 }}
                      transition={
                        isTransferring
                          ? { duration: 1.05, repeat: Infinity, ease: 'easeInOut' }
                          : { duration: 0.2 }
                      }
                      className="shrink-0"
                    >
                      <Icon3DDriveByType driveType={drive.driveType} size={40} />
                    </motion.div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[10px] font-mono font-semibold uppercase ${vis.text}`}>
                          {vis.badge}
                        </span>
                        {isTransferring && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-mono font-semibold uppercase text-blue-600 dark:text-blue-400">
                            <span className="relative flex h-1.5 w-1.5">
                              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${vis.glowDot} opacity-75`} />
                              <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${vis.glowDot}`} />
                            </span>
                            {directionLabel}
                          </span>
                        )}
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {drive.vendor}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {drive.model}
                      </p>
                    </div>
                  </div>
                  {!drive.isHostDetected && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onDetachDrive(drive.id);
                      }}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Eject drive"
                      aria-label={`Eject ${drive.model}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                  <div className="col-span-2">
                    <dt className="text-slate-500 dark:text-slate-400 text-[10px]">Device ID</dt>
                    <dd className="text-slate-800 dark:text-slate-200 truncate font-medium">
                      {drive.deviceId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 text-[10px]">Type / Bus</dt>
                    <dd className="text-slate-700 dark:text-slate-300 truncate">
                      {formatDriveTypeLabel(drive.driveType)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 text-[10px]">Mount</dt>
                    <dd className="text-slate-700 dark:text-slate-300 truncate">{drive.mountPath}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 text-[10px]">Read Speed</dt>
                    <dd className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {drive.readSpeedMbps.toLocaleString()} MB/s
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400 text-[10px]">Write Speed</dt>
                    <dd className="text-blue-700 dark:text-blue-400 font-semibold">
                      {drive.writeSpeedMbps.toLocaleString()} MB/s
                    </dd>
                  </div>
                </dl>

                {/* Capacity Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{formatBytes(drive.usedBytes)} used</span>
                    <span>{formatBytes(drive.capacityBytes)} total</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                    <div
                      className={`h-full ${vis.bar}`}
                      style={{ width: `${Math.max(3, usedPct)}%` }}
                    />
                  </div>
                </div>

                {/* Live Animated Transfer Telemetry inside this Connected Device */}
                <AnimatePresence initial={false}>
                  {isTransferring ? (
                    <motion.div
                      key="active-telemetry"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                      className="p-2.5 rounded-md bg-blue-50/90 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-blue-800 dark:text-blue-200">
                        <span className="truncate font-semibold flex items-center gap-1">
                          <Activity className="w-3 h-3 shrink-0 animate-pulse" />
                          {drive.activeTransferLabel || 'Streaming chunks...'}
                        </span>
                        <span className="font-bold shrink-0">{drive.activeProgressPct}%</span>
                      </div>

                      <div className="relative h-2 w-full bg-blue-200/80 dark:bg-blue-900 rounded overflow-hidden">
                        <motion.div
                          className={`relative h-full ${vis.bar} overflow-hidden`}
                          initial={{ width: 0 }}
                          animate={{ width: `${drive.activeProgressPct}%` }}
                          transition={{ duration: 0.3, ease: 'easeOut' }}
                        >
                          <div className="absolute inset-0 yb-transfer-shimmer" />
                        </motion.div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                        <div className="px-1.5 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-blue-900/60">
                          <span className="block text-[9px] text-slate-500 dark:text-slate-400">
                            Live Speed
                          </span>
                          <span className="font-bold text-blue-700 dark:text-blue-300">
                            {(drive.activeSpeedMbps ?? drive.writeSpeedMbps).toLocaleString()} MB/s
                          </span>
                        </div>
                        <div className="px-1.5 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-emerald-100 dark:border-emerald-900/60">
                          <span className="flex items-center gap-0.5 text-[9px] text-slate-500 dark:text-slate-400">
                            <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
                            Accuracy
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            {(drive.activeAccuracyPct ?? 99.8).toFixed(2)}%
                          </span>
                        </div>
                        <div className="px-1.5 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-blue-900/60">
                          <span className="block text-[9px] text-slate-500 dark:text-slate-400">
                            Chunks OK
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {drive.activeChunksVerified ?? 1}/{drive.activeChunksTotal ?? 1}
                          </span>
                        </div>
                        <div className="px-1.5 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-blue-900/60">
                          <span className="block text-[9px] text-slate-500 dark:text-slate-400">
                            ETA · Ratio
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {drive.activeEtaSeconds !== undefined ? `${drive.activeEtaSeconds}s` : '—'}
                            {drive.activeCompressionRatio ? ` · ${drive.activeCompressionRatio}x` : ''}
                          </span>
                        </div>
                      </div>

                      {drive.activeTotalBytes && drive.activeTotalBytes > 0 && (
                        <div className="flex justify-between text-[9px] font-mono tabular-nums text-blue-700/80 dark:text-blue-300/80">
                          <span>
                            {formatBytes(drive.activeProcessedBytes ?? 0)} / {formatBytes(drive.activeTotalBytes)}
                          </span>
                          <span>{drive.activeStage ?? 'Streaming'}</span>
                        </div>
                      )}
                    </motion.div>
                  ) : drive.lastTransferFile ? (
                    <motion.div
                      key="last-telemetry"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="p-2 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/70 text-[10px] font-mono tabular-nums space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-400">
                        <span className="inline-flex items-center gap-1 font-semibold truncate">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          {drive.lastTransferFile}
                        </span>
                        <span className="shrink-0 font-bold">
                          {(drive.lastTransferAccuracyPct ?? 100).toFixed(0)}% OK
                        </span>
                      </div>
                      <p className="text-[9px] text-slate-600 dark:text-slate-400">
                        Last verified · {(drive.lastTransferMbps ?? drive.writeSpeedMbps).toLocaleString()} MB/s peak · SHA-256 matched
                      </p>
                    </motion.div>
                  ) : (
                    <div className="px-2 py-1.5 rounded border border-dashed border-slate-300/80 dark:border-slate-700/80 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                      <UploadCloud className="w-3 h-3 shrink-0 text-slate-400" />
                      <span>Drop files here to stream &amp; verify</span>
                    </div>
                  )}
                </AnimatePresence>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyDriveId === drive.id}
                    onClick={async (ev) => {
                      ev.stopPropagation();
                      setBusyDriveId(drive.id);
                      try {
                        await onBenchmarkDrive(drive.id);
                      } finally {
                        setBusyDriveId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Gauge className="w-3 h-3" />
                    Bench
                  </button>
                  {onStageToDrive && (
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onSelectDrive(drive.id);
                        onStageToDrive(drive.id);
                      }}
                      title={`Download / stage file to ${drive.vendor} ${drive.model}`}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      Stage
                    </button>
                  )}
                </div>
                {drive.driveType !== 'VIRTUAL' && (
                  <button
                    type="button"
                    disabled={busyDriveId === drive.id}
                    onClick={async (ev) => {
                      ev.stopPropagation();
                      setBusyDriveId(drive.id);
                      try {
                        await onSyncToDrive(drive.id);
                      } finally {
                        setBusyDriveId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    Sync
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
};
