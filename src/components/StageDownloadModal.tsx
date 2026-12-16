import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import type { ConnectedDrive } from '../types/yourbyte';

interface StageDownloadModalProps {
  open: boolean;
  drives: ConnectedDrive[];
  onClose: () => void;
  onStage: (payload: {
    virtualPath: string;
    simulatedSizeMb: number;
    source: string;
    autoRoute: boolean;
    targetDriveId?: string;
  }) => Promise<string | null>;
}

const STAGE_PRESETS = [
  {
    label: 'Fedora 41 ISO',
    virtualPath: '/Downloads/Fedora-Workstation-Live-x86_64-41.iso',
    sizeMb: 2450,
    source: 'Firefox · Browser Stream',
  },
  {
    label: 'Unreal 5.5 (.tar.zst)',
    virtualPath: '/Games/unreal-engine-5.5-linux.tar.zst',
    sizeMb: 4800,
    source: 'Chrome · Browser Stream',
  },
  {
    label: '6K Video (.mov)',
    virtualPath: '/Videos/aerial-coastline-6k.mov',
    sizeMb: 1840,
    source: 'Edge · Browser Stream',
  },
  {
    label: 'Telemetry Spec (.json)',
    virtualPath: '/Downloads/cluster-telemetry.json',
    sizeMb: 4,
    source: 'API · Stream',
  },
  {
    label: 'AI Weights (.gguf)',
    virtualPath: '/Archives/llama-3.2-quant.gguf',
    sizeMb: 1200,
    source: 'HuggingFace · Stream',
  },
  {
    label: 'Design Asset (.svg)',
    virtualPath: '/Downloads/system-topology.svg',
    sizeMb: 2,
    source: 'Browser · Stream',
  },
];

export const StageDownloadModal: React.FC<StageDownloadModalProps> = ({
  open,
  drives,
  onClose,
  onStage,
}) => {
  const [virtualPath, setVirtualPath] = useState('/Downloads/debian-12.9-amd64-netinst.iso');
  const [sizeMb, setSizeMb] = useState(640);
  const [source, setSource] = useState('Chrome · Browser Stream');
  const [autoRoute, setAutoRoute] = useState(false);
  const [targetDriveId, setTargetDriveId] = useState('yourbyte-virtual-drive');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onStage({
      virtualPath,
      simulatedSizeMb: sizeMb,
      source,
      autoRoute,
      targetDriveId,
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Stage File or Download Stream (Any Format)
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Multi-Format Quick Presets
              </p>
              <div className="flex flex-wrap gap-2">
                {STAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.virtualPath}
                    type="button"
                    onClick={() => {
                      setVirtualPath(preset.virtualPath);
                      setSizeMb(preset.sizeMb);
                      setSource(preset.source);
                      setError(null);
                    }}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Virtual Path or Any Extension
                </label>
                <input
                  type="text"
                  value={virtualPath}
                  onChange={(e) => setVirtualPath(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Supports all formats (.iso, .mp4, .json, .png, .svg, .gguf, .pak, .zip, binaries).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Destination Connected Drive
                </label>
                <select
                  value={targetDriveId}
                  onChange={(e) => setTargetDriveId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {drives.map((d) => (
                    <option key={d.id} value={d.id}>
                      [{d.driveType}] {d.vendor} · {d.model} ({d.deviceId})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoRoute}
                  onChange={(e) => setAutoRoute(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Auto-route to folder by file extension rule
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stream Size (MiB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20000}
                    value={sizeMb}
                    onChange={(e) => setSizeMb(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Browser / Process
                  </label>
                  <input
                    type="text"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAutoRoute(false);
                    setVirtualPath('../../etc/passwd');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline underline-offset-2 whitespace-nowrap"
                >
                  Test Path Traversal Block
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    {busy ? 'Streaming...' : 'Start Staging'}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
