import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ShieldCheck } from 'lucide-react';
import { type ActiveTransferJob, formatBytes } from '../types/yourbyte';
import { Icon3DFileFormat, Icon3DPipelineStream } from './Vector3DIcons';

interface ActiveTransfersBarProps {
  jobs: ActiveTransferJob[];
}

export const ActiveTransfersBar: React.FC<ActiveTransfersBarProps> = ({ jobs }) => {
  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <motion.div
            animate={jobs.length > 0 ? { scale: [1, 1.07, 1] } : { scale: 1 }}
            transition={
              jobs.length > 0
                ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.2 }
            }
          >
            <Icon3DPipelineStream size={32} />
          </motion.div>
          <div>
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {jobs.length > 0
                ? `Active Transfer Progress (${jobs.length} running)`
                : 'Transfer Pipeline Ready'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {jobs.length > 0
                ? 'Streaming chunks through RAM Ring Buffer → zstd + SHA-256 verification → Target Device'
                : 'Drag files onto any connected drive, stage a download, or sync to see live speed, accuracy, and chunk verification.'}
            </p>
          </div>
        </div>
        {jobs.length > 0 && (
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="font-semibold text-blue-600 dark:text-blue-400">
              {jobs.reduce((sum, j) => sum + j.currentMbps, 0).toLocaleString()} MB/s live
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              {(
                jobs.reduce((sum, j) => sum + (j.accuracyPct ?? 100), 0) / jobs.length
              ).toFixed(2)}% avg accuracy
            </span>
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {jobs.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            {jobs.map((job) => (
              <motion.div
                key={job.id}
                layout
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon3DFileFormat category={job.formatCategory} size={28} />
                    <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300 uppercase">
                      {job.extension}
                    </span>
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                      {job.fileName}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 text-[11px] truncate">
                      ({job.formatCategory})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                    <span
                      className={`font-medium ${
                        job.stage === 'Completed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {job.stage}
                    </span>
                    <span className="text-slate-600 dark:text-slate-400">
                      {job.targetDriveName}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {job.progressPct}%
                    </span>
                  </div>
                </div>

                <div className="relative h-2 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                  <motion.div
                    className={`relative h-full overflow-hidden ${
                      job.stage === 'Completed' ? 'bg-emerald-600' : 'bg-blue-600'
                    }`}
                    initial={{ width: 0 }}
                    animate={{ width: `${job.progressPct}%` }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                  >
                    {job.stage !== 'Completed' && (
                      <div className="absolute inset-0 yb-transfer-shimmer" />
                    )}
                  </motion.div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {formatBytes(job.processedBytes)} / {formatBytes(job.totalBytes)} · Chunks{' '}
                    {job.chunksVerified ?? 1}/{job.chunksTotal ?? 1}
                    {job.compressionRatio ? ` · ${job.compressionRatio}x zstd` : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      {(job.accuracyPct ?? 100).toFixed(2)}% SHA-256
                    </span>
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">
                      {job.currentMbps.toLocaleString()} MB/s
                      {job.peakMbps ? ` (peak ${job.peakMbps.toLocaleString()})` : ''}
                    </span>
                    <span>
                      {job.stage === 'Completed' ? 'Done' : `ETA ${job.etaSeconds ?? 0}s`}
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
