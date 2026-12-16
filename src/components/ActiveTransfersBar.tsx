import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
          <Icon3DPipelineStream size={32} />
          <div>
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {jobs.length > 0
                ? `Active Transfer Progress (${jobs.length} running)`
                : 'Transfer Pipeline Ready'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {jobs.length > 0
                ? 'Streaming chunks through RAM Ring Buffer → zstd + SHA-256 → NVMe Vault → Target Drive'
                : 'Stage a download, upload any file format, or sync to a connected HDD, SSD, or USB Flash drive to track live progress.'}
            </p>
          </div>
        </div>
        {jobs.length > 0 && (
          <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
            {jobs.reduce((sum, j) => sum + j.currentMbps, 0).toLocaleString()} MB/s aggregate
          </span>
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
                    <span className="text-blue-600 dark:text-blue-400 font-medium">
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

                <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                  <motion.div
                    className={`h-full ${
                      job.stage === 'Completed' ? 'bg-emerald-600' : 'bg-blue-600'
                    }`}
                    initial={{ width: 0 }}
                    animate={{ width: `${job.progressPct}%` }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {formatBytes(job.processedBytes)} / {formatBytes(job.totalBytes)}
                  </span>
                  <span>{job.currentMbps.toLocaleString()} MB/s</span>
                </div>
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
