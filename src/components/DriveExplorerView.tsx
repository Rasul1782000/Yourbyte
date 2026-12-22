import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { fetchFilePreview, getVerifiedDownloadUrl } from '../api/vaultClient';
import { VaultStageCanvas } from '../three/VaultStageCanvas';
import type {
  DriveType,
  FilePreviewResponse,
  VaultStateResponse,
  VirtualFileEntry,
  VirtualFolder,
} from '../types/yourbyte';
import { formatBytes, formatSyncLabel } from '../types/yourbyte';
import { ActiveTransfersBar } from './ActiveTransfersBar';
import { ConnectedDrivesPanel } from './ConnectedDrivesPanel';
import { Icon3DCubeStage, Icon3DFileFormat, Icon3DFolder } from './Vector3DIcons';

interface DriveExplorerViewProps {
  state: VaultStateResponse;
  filteredFiles: VirtualFileEntry[];
  folderFilter: VirtualFolder;
  onFolderChange: (folder: VirtualFolder) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedFile: VirtualFileEntry | null;
  onSelectFile: (file: VirtualFileEntry | null) => void;
  selectedDriveId: string | null;
  onSelectDrive: (driveId: string | null) => void;
  activeMountRoot: string;
  browserDownloadPath: string;
  onOpenStageModal: (driveId?: string) => void;
  onDropFiles: (files: FileList, driveId?: string) => Promise<void>;
  onDeleteFile: (vpath: string) => Promise<void>;
  onMoveFile: (fromPath: string, toPath: string) => Promise<string | null>;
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

const FOLDERS: VirtualFolder[] = ['All', '/Downloads', '/Videos', '/Games', '/Archives'];

const FOLDER_CARDS: Array<{
  folder: '/Downloads' | '/Videos' | '/Games' | '/Archives';
  label: string;
}> = [
  { folder: '/Downloads', label: 'Downloads' },
  { folder: '/Videos', label: 'Videos' },
  { folder: '/Games', label: 'Games' },
  { folder: '/Archives', label: 'Archives' },
];

export const DriveExplorerView: React.FC<DriveExplorerViewProps> = ({
  state,
  filteredFiles,
  folderFilter,
  onFolderChange,
  searchQuery,
  onSearchChange,
  selectedFile,
  onSelectFile,
  selectedDriveId,
  onSelectDrive,
  activeMountRoot,
  browserDownloadPath,
  onOpenStageModal,
  onDropFiles,
  onDeleteFile,
  onMoveFile,
  onRescanDrives,
  onAttachDrive,
  onDetachDrive,
  onBenchmarkDrive,
  onSyncToDrive,
}) => {
  const [moveDraft, setMoveDraft] = useState('');
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [copiedBrowserPath, setCopiedBrowserPath] = useState(false);
  const [show3DStage, setShow3DStage] = useState(true);
  const [preview, setPreview] = useState<FilePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    if (!selectedFile) {
      setPreview(null);
      return;
    }
    setMoveDraft(selectedFile.path);
    setMoveError(null);

    let cancelled = false;
    setPreviewLoading(true);
    fetchFilePreview(selectedFile.path)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile]);

  const folderSummaries = useMemo(() => {
    return FOLDER_CARDS.map((card) => {
      const items = state.files.filter((f) => f.folder === card.folder);
      const totalLogical = items.reduce((sum, f) => sum + f.logicalBytes, 0);
      const totalCompressed = items.reduce((sum, f) => sum + f.compressedBytes, 0);
      return {
        ...card,
        count: items.length,
        totalLogical,
        totalCompressed,
      };
    });
  }, [state.files]);

  const { logicalBytes, compressedBytes, savedBytes, compressionRatio } = state.vaultStats;
  const compressedPct =
    logicalBytes > 0 ? Math.min(100, Math.round((compressedBytes / logicalBytes) * 100)) : 0;
  const savedPct = Math.max(0, 100 - compressedPct);

  const ramPct = Math.min(
    100,
    Math.round((state.cacheTelemetry.ramUsedBytes / state.cacheTelemetry.ramCapacityBytes) * 100),
  );

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setMoving(true);
    setMoveError(null);
    const err = await onMoveFile(selectedFile.path, moveDraft);
    setMoving(false);
    if (err) setMoveError(err);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onDropFiles(e.dataTransfer.files);
    }
  };

  const handleCopyBrowserSetup = async () => {
    try {
      await navigator.clipboard.writeText(browserDownloadPath);
      setCopiedBrowserPath(true);
      setTimeout(() => setCopiedBrowserPath(false), 1800);
    } catch {
      setCopiedBrowserPath(false);
    }
  };

  const selectedDriveLabel = useMemo(() => {
    if (!selectedFile) return 'Your Byte Virtual Drive';
    const d = state.connectedDrives.find((drv) => drv.id === selectedFile.targetDriveId);
    return d ? `${d.vendor} ${d.model} (${d.deviceId})` : selectedFile.targetDriveId;
  }, [selectedFile, state.connectedDrives]);

  return (
    <div className="space-y-6">
      {/* Interactive Three.js 3D Connected Drives & Storage Vision */}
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
                compressionRatio={compressionRatio}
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
        onDropFilesToDrive={(files, driveId) => onDropFiles(files, driveId)}
        onStageToDrive={(driveId) => onOpenStageModal(driveId)}
      />

      {/* Equal-Height Aligned Virtual Folder Jump Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {folderSummaries.map((card, idx) => {
          const active = folderFilter === card.folder;
          return (
            <motion.button
              key={card.folder}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => onFolderChange(active ? 'All' : card.folder)}
              className={`h-full text-left p-4 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                active
                  ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon3DFolder folder={card.folder} size={38} />
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {card.label}
                    </span>
                    <span className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {card.folder}
                    </span>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  {card.count} {card.count === 1 ? 'file' : 'files'}
                </span>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-baseline justify-between gap-2 text-xs font-mono tabular-nums w-full">
                <span className="text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {formatBytes(card.totalCompressed)} stored
                </span>
                <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {formatBytes(card.totalLogical)} logical
                </span>
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* Browser Download Setup & Storage Efficiency Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              NVMe Vault Storage Efficiency
            </span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {savedPct}% space reclaimed ({formatBytes(savedBytes)} saved)
            </span>
          </div>
          <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded overflow-hidden flex">
            <motion.div
              className="h-full bg-blue-600"
              initial={{ width: 0 }}
              animate={{ width: `${compressedPct}%` }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            />
            <motion.div
              className="h-full bg-emerald-500/30"
              initial={{ width: 0 }}
              animate={{ width: `${savedPct}%` }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              Vault On-Disk: {formatBytes(compressedBytes)} ({compressedPct}%)
            </span>
            <span>Logical Capacity Presented: {formatBytes(logicalBytes)}</span>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
              Browser Download Destination
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Point Chrome, Firefox, or Edge downloads to{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {browserDownloadPath}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyBrowserSetup}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
          >
            {copiedBrowserPath ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                Copy Path
              </>
            )}
          </button>
        </div>
      </section>

      {/* Drag & Drop Any File Format + File Explorer & Format Inspector */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`${
            selectedFile ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-white dark:bg-slate-900 border rounded-lg overflow-hidden transition-colors ${
            dragActive
              ? 'border-blue-600 ring-2 ring-blue-600/20'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md overflow-x-auto">
              {FOLDERS.map((folder) => {
                const active = folderFilter === folder;
                return (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => onFolderChange(folder)}
                    className={`relative px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="drive-folder-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded bg-white dark:bg-slate-900 shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{folder}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Filter files or formats (iso, mp4, json)..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {dragActive && (
            <div className="px-4 py-3 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300">
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>
                Drop any file or format here (video, image, code, archive, binary, AI model) to stage inside {activeMountRoot}
              </span>
            </div>
          )}

          {filteredFiles.length === 0 ? (
            <div className="p-12 text-center">
              <Icon3DFolder folder="/Downloads" size={44} className="mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No virtual files matching filter
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Drag and drop any file format or stage a download into {activeMountRoot}.
              </p>
              <button
                type="button"
                onClick={() => onOpenStageModal(selectedDriveId ?? undefined)}
                className="mt-4 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
              >
                Stage First Download
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] table-fixed text-left text-xs">
                <colgroup>
                  <col className="w-[36%]" />
                  <col className="w-[14%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[8%]" />
                  <col className="w-[10%]" />
                  <col className="w-[8%]" />
                </colgroup>
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Virtual File</th>
                    <th className="py-2.5 px-3 font-medium">Format</th>
                    <th className="py-2.5 px-3 font-medium text-right">Logical</th>
                    <th className="py-2.5 px-3 font-medium text-right">Vault</th>
                    <th className="py-2.5 px-3 font-medium text-right">Ratio</th>
                    <th className="py-2.5 px-3 font-medium">Sync</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <AnimatePresence initial={false}>
                    {filteredFiles.map((file) => {
                      const isSelected = selectedFile?.path === file.path;
                      return (
                        <motion.tr
                          key={file.path}
                          layout
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -12 }}
                          transition={{ duration: 0.18 }}
                          onClick={() => onSelectFile(file)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-3 px-4 align-middle">
                            <div className="flex items-center gap-3 min-w-0">
                              <Icon3DFileFormat category={file.formatCategory} size={34} />
                              <div className="min-w-0">
                                <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {file.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  <span className="font-mono">{file.folder}</span> · {file.source}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 align-middle">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-semibold uppercase text-slate-700 dark:text-slate-300 mr-1.5">
                              {file.extension}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {file.formatCategory}
                            </span>
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatBytes(file.logicalBytes)}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatBytes(file.compressedBytes)}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {file.compressionRatio}x
                          </td>
                          <td className="py-3 px-3 align-middle whitespace-nowrap text-[11px]">
                            <span
                              className={`font-medium ${
                                file.syncState === 'SyncedExternal'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : file.syncState === 'QueuedForSync'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {formatSyncLabel(file.syncState)}
                            </span>
                          </td>
                          <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              {file.downloadable && (
                                <a
                                  href={getVerifiedDownloadUrl(file.path)}
                                  onClick={(ev) => ev.stopPropagation()}
                                  className="p-1.5 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                  aria-label={`Export ${file.name}`}
                                  title="Verify SHA-256 and download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  onDeleteFile(file.path);
                                }}
                                className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                                aria-label={`Delete ${file.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </motion.tr>
                      );
                    })}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}
        </div>

        <AnimatePresence>
          {selectedFile && (
            <motion.aside
              key={selectedFile.path}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <Icon3DFileFormat category={selectedFile.formatCategory} size={36} />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {selectedFile.name}
                    </h3>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {`Y:${selectedFile.path.replace(/\//g, '\\')}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectFile(null)}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Close file inspector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Format &amp; Category</dt>
                  <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    .{selectedFile.extension} · {selectedFile.formatCategory}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">MIME Type</dt>
                  <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate mt-0.5">
                    {selectedFile.mimeType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Magic Signature</dt>
                  <dd className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate mt-0.5">
                    {selectedFile.magicSignature}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Target Drive</dt>
                  <dd className="text-[11px] text-slate-800 dark:text-slate-200 truncate mt-0.5">
                    {selectedDriveLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Logical Size</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatBytes(selectedFile.logicalBytes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Compressed Vault</dt>
                  <dd className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatBytes(selectedFile.compressedBytes)} ({selectedFile.compressionRatio}x)
                  </dd>
                </div>
              </dl>

              {/* Universal Format Preview */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Universal Format Preview
                  </span>
                  {preview && (
                    <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      {preview.previewKind} mode
                    </span>
                  )}
                </div>

                {previewLoading ? (
                  <div className="p-4 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    Decoding compressed chunks...
                  </div>
                ) : preview ? (
                  preview.previewKind === 'image' && preview.dataUrl ? (
                    <div className="p-2 rounded bg-slate-950 border border-slate-800 flex items-center justify-center">
                      <img
                        src={preview.dataUrl}
                        alt={selectedFile.name}
                        className="max-h-48 rounded object-contain"
                      />
                    </div>
                  ) : preview.previewKind === 'text' && preview.textPreview !== undefined ? (
                    <pre className="p-3 rounded bg-slate-950 text-slate-200 border border-slate-800 font-mono text-[11px] leading-relaxed max-h-44 overflow-auto whitespace-pre-wrap break-all">
                      {preview.textPreview}
                    </pre>
                  ) : (
                    <pre className="p-3 rounded bg-slate-950 text-emerald-300 border border-slate-800 font-mono text-[11px] leading-relaxed max-h-44 overflow-auto">
                      {preview.hexPreview || 'Binary header empty'}
                    </pre>
                  )
                ) : (
                  <p className="text-xs text-slate-500">Preview unavailable.</p>
                )}
              </div>

              <form
                onSubmit={handleMoveSubmit}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2"
              >
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Rename or Move Virtual Path
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={moveDraft}
                    onChange={(e) => setMoveDraft(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={moving || moveDraft === selectedFile.path}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Move
                  </button>
                </div>
                {moveError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{moveError}</p>
                )}
              </form>

              {selectedFile.downloadable && (
                <div className="pt-1">
                  <a
                    href={getVerifiedDownloadUrl(selectedFile.path)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Verify SHA-256 &amp; Export File
                  </a>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Content-Addressed SHA-256 Blocks ({selectedFile.chunkIds.length})
                </p>
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {selectedFile.chunkIds.map((cid, idx) => (
                    <div
                      key={`${cid}-${idx}`}
                      className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate"
                    >
                      #{idx + 1} · {cid}
                    </div>
                  ))}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
};
