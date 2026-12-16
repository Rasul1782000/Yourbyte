import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Gauge,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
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
}

function getDriveVisuals(driveType: DriveType) {
  switch (driveType) {
    case 'VIRTUAL':
      return {
        badge: 'VIRTUAL',
        text: 'text-blue-600 dark:text-blue-400',
        bar: 'bg-blue-600',
      };
    case 'SSD':
      return {
        badge: 'SSD',
        text: 'text-emerald-600 dark:text-emerald-400',
        bar: 'bg-emerald-600',
      };
    case 'HDD':
      return {
        badge: 'HDD',
        text: 'text-amber-600 dark:text-amber-400',
        bar: 'bg-amber-500',
      };
    case 'USB_FLASH':
      return {
        badge: 'USB FLASH',
        text: 'text-purple-600 dark:text-purple-400',
        bar: 'bg-purple-600',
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
}) => {
  const [rescanning, setRescanning] = useState(false);
  const [busyDriveId, setBusyDriveId] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [vendor, setVendor] = useState('Samsung');
  const [model, setModel] = useState('990 PRO 2TB');
  const [driveType, setDriveType] = useState<DriveType>('SSD');
  const [capacityGb, setCapacityGb] = useState(2048);
  const [attachError, setAttachError] = useState<string | null>(null);

  const handleRescan = async () => {
    setRescanning(true);
    await onRescanDrives();
    setRescanning(false);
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

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Connected Storage Drives ({drives.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Detected host and external drives with Device ID, Vendor, Type (SSD / HDD / USB Flash / Virtual), Capacity, and live R/W Speed.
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
          const usedPct =
            drive.capacityBytes > 0
              ? Math.min(100, Math.round((drive.usedBytes / drive.capacityBytes) * 100))
              : 0;

          return (
            <motion.div
              key={drive.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              onClick={() => onSelectDrive(drive.id)}
              className={`cursor-pointer rounded-lg border p-4 flex flex-col justify-between gap-3 transition-colors ${
                isSelected
                  ? 'bg-blue-50/50 dark:bg-blue-950/30 border-blue-600 ring-1 ring-blue-600/30'
                  : 'bg-slate-50/50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon3DDriveByType driveType={drive.driveType} size={40} />
                    <div className="min-w-0">
                      <span className={`text-[10px] font-mono font-semibold uppercase ${vis.text}`}>
                        {vis.badge}
                      </span>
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

                {drive.activeProgressPct > 0 && (
                  <div className="p-2 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 space-y-1">
                    <div className="flex justify-between text-[10px] font-mono tabular-nums text-blue-700 dark:text-blue-300">
                      <span className="truncate">{drive.activeTransferLabel || 'Syncing...'}</span>
                      <span>{drive.activeProgressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-blue-200 dark:bg-blue-900 rounded overflow-hidden">
                      <motion.div
                        className="h-full bg-blue-600"
                        animate={{ width: `${drive.activeProgressPct}%` }}
                        transition={{ duration: 0.2 }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={busyDriveId === drive.id}
                  onClick={async (ev) => {
                    ev.stopPropagation();
                    setBusyDriveId(drive.id);
                    await onBenchmarkDrive(drive.id);
                    setBusyDriveId(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Gauge className="w-3 h-3" />
                  Bench
                </button>
                {drive.driveType !== 'VIRTUAL' && (
                  <button
                    type="button"
                    disabled={busyDriveId === drive.id}
                    onClick={async (ev) => {
                      ev.stopPropagation();
                      setBusyDriveId(drive.id);
                      await onSyncToDrive(drive.id);
                      setBusyDriveId(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    Sync Files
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
