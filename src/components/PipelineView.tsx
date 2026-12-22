import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { VaultStageCanvas } from '../three/VaultStageCanvas';
import type { DriveType, VaultStateResponse } from '../types/yourbyte';
import { ActiveTransfersBar } from './ActiveTransfersBar';
import { ConnectedDrivesPanel } from './ConnectedDrivesPanel';
import { Icon3DCubeStage } from './Vector3DIcons';

interface PipelineViewProps {
  state: VaultStateResponse;
  selectedDriveId: string | null;
  onSelectDrive: (driveId: string | null) => void;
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
  onStageToDrive: (driveId: string) => void;
}

export const PipelineView: React.FC<PipelineViewProps> = ({
  state,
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
  const [show3DStage, setShow3DStage] = useState(true);

  const ramPct = Math.min(
    100,
    Math.round((state.cacheTelemetry.ramUsedBytes / state.cacheTelemetry.ramCapacityBytes) * 100),
  );

  return (
    <div className="space-y-6">
      {/* Interactive Three.js 3D Connected Drives & Hardware Vision */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon3DCubeStage size={32} />
            <div className="min-w-0">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                Interactive 3D Connected Drives &amp; Hardware Vision
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Inspect each SSD, HDD, USB Flash, and Virtual Drive with Device ID, Vendor, Capacity, R/W Speed, and live packet flow
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShow3DStage((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
          >
            {show3DStage ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Collapse 3D View
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Open 3D View
              </>
            )}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {show3DStage && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="p-3 bg-slate-50/70 dark:bg-slate-950/50"
            >
              <VaultStageCanvas
                drives={state.connectedDrives}
                activeTransfers={state.activeTransfers}
                selectedDriveId={selectedDriveId}
                onSelectDrive={onSelectDrive}
                ramUtilizationPct={ramPct}
                ramWriteMbps={state.cacheTelemetry.ramWriteMbps}
                compressionRatio={state.vaultStats.compressionRatio}
                heightClassName="h-[310px] sm:h-[360px]"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Live Active Progress Tracker */}
      <ActiveTransfersBar jobs={state.activeTransfers} />

      {/* Connected Drives Inventory (SSD, HDD, USB Flash, Virtual) */}
      <ConnectedDrivesPanel
        drives={state.connectedDrives}
        selectedDriveId={selectedDriveId}
        onSelectDrive={(id) => onSelectDrive(id)}
        onRescanDrives={onRescanDrives}
        onAttachDrive={onAttachDrive}
        onDetachDrive={onDetachDrive}
        onBenchmarkDrive={onBenchmarkDrive}
        onSyncToDrive={onSyncToDrive}
        onDropFilesToDrive={onDropFilesToDrive}
        onStageToDrive={onStageToDrive}
      />
    </div>
  );
};
