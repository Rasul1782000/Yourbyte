import React from 'react';
import { motion } from 'motion/react';
import type { VaultStateResponse } from '../types/yourbyte';
import { formatBytes } from '../types/yourbyte';
import type { OsMountMode } from './SidebarNav';

interface TelemetryStripProps {
  state: VaultStateResponse;
  activeMountRoot: string;
  osMode: OsMountMode;
}

export const TelemetryStrip: React.FC<TelemetryStripProps> = ({
  state,
  activeMountRoot,
  osMode,
}) => {
  const ramPct = Math.min(
    100,
    Math.round((state.cacheTelemetry.ramUsedBytes / state.cacheTelemetry.ramCapacityBytes) * 100),
  );

  const cards = [
    {
      label: 'RAM Ring Buffer',
      value: `${formatBytes(state.cacheTelemetry.ramUsedBytes)} / ${formatBytes(state.cacheTelemetry.ramCapacityBytes)}`,
      sub: `${state.cacheTelemetry.ramWriteMbps.toLocaleString()} MB/s ingest · ${ramPct}% used`,
      subClass: 'text-blue-600 dark:text-blue-400',
      progressPct: ramPct,
      barClass: ramPct >= 80 ? 'bg-amber-500' : 'bg-blue-600',
    },
    {
      label: 'NVMe Vault Size (zstd)',
      value: formatBytes(state.vaultStats.compressedBytes),
      sub: `${formatBytes(state.vaultStats.logicalBytes)} logical · ${state.vaultStats.totalFiles} files`,
      subClass: 'text-slate-500 dark:text-slate-400',
    },
    {
      label: 'Compression Saved',
      value: formatBytes(state.vaultStats.savedBytes),
      valueClass: 'text-emerald-600 dark:text-emerald-400',
      sub: `${state.vaultStats.compressionRatio}x ratio · ${state.vaultStats.uniqueChunks} chunks`,
      subClass: 'text-slate-500 dark:text-slate-400',
    },
    {
      label: 'Virtual Drive Volume',
      value: activeMountRoot,
      sub: osMode === 'windows' ? 'Your Byte · WinFsp Driver' : 'Your Byte · FUSE3 Daemon',
      subClass: 'text-slate-500 dark:text-slate-400',
    },
  ];

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
      {cards.map((card, index) => (
        <motion.div
          key={card.label}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: index * 0.04 }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col justify-between"
        >
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{card.label}</p>
            <p
              className={`mt-1.5 text-lg xl:text-xl font-semibold font-mono tabular-nums truncate ${
                card.valueClass ?? 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {card.value}
            </p>
          </div>

          <div className="mt-2.5 space-y-1.5">
            {typeof card.progressPct === 'number' && (
              <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className={`h-full rounded ${card.barClass}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${card.progressPct}%` }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
              </div>
            )}
            <p className={`text-xs font-mono tabular-nums truncate ${card.subClass}`}>{card.sub}</p>
          </div>
        </motion.div>
      ))}
    </section>
  );
};
