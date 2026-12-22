import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  attachConnectedDrive,
  benchmarkConnectedDrive,
  deleteVirtualFile,
  detachConnectedDrive,
  fetchVaultState,
  flushSyncQueue,
  moveVirtualFile,
  rescanConnectedDrives,
  stageDownload,
  uploadLocalFile,
} from '../api/vaultClient';
import type {
  AppRoute,
  DriveType,
  VaultStateResponse,
  VirtualFileEntry,
  VirtualFolder,
} from '../types/yourbyte';
import { DriveExplorerView } from './DriveExplorerView';
import { PipelineView } from './PipelineView';
import { SidebarNav } from './SidebarNav';
import { StageDownloadModal } from './StageDownloadModal';
import { TelemetryStrip } from './TelemetryStrip';
import { TopHeader } from './TopHeader';

function parseRoute(pathname: string): AppRoute {
  return pathname === '/pipeline' ? '/pipeline' : '/';
}

export const YourByteWorkspace: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [darkMode, setDarkMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [state, setState] = useState<VaultStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [folderFilter, setFolderFilter] = useState<VirtualFolder>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState<VirtualFileEntry | null>(null);
  const [selectedDriveId, setSelectedDriveId] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageDefaultDriveId, setStageDefaultDriveId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextRoute: AppRoute) => {
    if (nextRoute !== route) {
      window.history.pushState({}, '', nextRoute);
      setRoute(nextRoute);
    }
    setMobileNavOpen(false);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const loadState = useCallback(async () => {
    try {
      const next = await fetchVaultState();
      setState(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Your Byte engine');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // Live progress polling while any transfer job is running
  const hasActiveJobs = (state?.activeTransfers.length ?? 0) > 0;
  useEffect(() => {
    const intervalMs = hasActiveJobs ? 450 : 6000;
    const id = window.setInterval(() => {
      loadState();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [hasActiveJobs, loadState]);

  const activeMountRoot = 'Y:\\';
  const browserDownloadPath = 'Y:\\Downloads';

  const handleCopyDownloadPath = async () => {
    try {
      await navigator.clipboard.writeText(browserDownloadPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      setCopiedPath(false);
    }
  };

  const handleStage = async (payload: {
    virtualPath: string;
    simulatedSizeMb: number;
    source: string;
    autoRoute: boolean;
    targetDriveId?: string;
  }): Promise<string | null> => {
    try {
      const res = await stageDownload(payload);
      setState(res.state);
      setSelectedFile(res.file);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Staging failed';
    }
  };

  const openStageModalForDrive = (driveId?: string) => {
    setStageDefaultDriveId(driveId ?? selectedDriveId ?? 'yourbyte-virtual-drive');
    setStageModalOpen(true);
  };

  const uploadFilesList = async (files: FileList, overrideDriveId?: string) => {
    const prefix = folderFilter === 'All' ? '/Downloads' : folderFilter;
    const targetId = overrideDriveId ?? selectedDriveId ?? undefined;
    if (overrideDriveId) setSelectedDriveId(overrideDriveId);
    for (const file of Array.from(files)) {
      try {
        const res = await uploadLocalFile(
          `${prefix}/${file.name}`,
          file,
          folderFilter === 'All',
          targetId,
        );
        setState(res.state);
        setSelectedFile(res.file);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed');
      }
    }
  };

  const handleUploadRealFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await uploadFilesList(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleMoveFile = async (fromPath: string, toPath: string): Promise<string | null> => {
    try {
      const res = await moveVirtualFile(fromPath, toPath);
      setState(res.state);
      setSelectedFile(res.file);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Move failed';
    }
  };

  const handleDeleteFile = async (vpath: string) => {
    try {
      const res = await deleteVirtualFile(vpath);
      setState(res.state);
      if (selectedFile?.path === vpath) setSelectedFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleRescanDrives = async () => {
    try {
      const res = await rescanConnectedDrives();
      setState(res.state);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rescan connected drives');
    }
  };

  const handleAttachDrive = async (payload: {
    vendor: string;
    model: string;
    driveType: DriveType;
    capacityGb: number;
    mountPath?: string;
  }): Promise<string | null> => {
    try {
      const res = await attachConnectedDrive(payload);
      setState(res.state);
      setSelectedDriveId(res.drive.id);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Failed to mount drive';
    }
  };

  const handleDetachDrive = async (id: string) => {
    try {
      const res = await detachConnectedDrive(id);
      setState(res.state);
      if (selectedDriveId === id) setSelectedDriveId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to eject drive');
    }
  };

  const handleBenchmarkDrive = async (id: string) => {
    try {
      const res = await benchmarkConnectedDrive(id);
      setState(res.state);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Drive benchmark failed');
    }
  };

  const handleSyncToDrive = async (id: string) => {
    try {
      const res = await flushSyncQueue(id);
      setState(res.state);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync files to drive');
    }
  };

  const filteredFiles = useMemo(() => {
    if (!state) return [];
    const q = searchQuery.trim().toLowerCase();
    return state.files.filter((f) => {
      const matchFolder = folderFilter === 'All' || f.folder === folderFilter;
      const matchQuery =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        f.extension.toLowerCase().includes(q) ||
        f.formatCategory.toLowerCase().includes(q) ||
        f.mimeType.toLowerCase().includes(q);
      return matchFolder && matchQuery;
    });
  }, [state, folderFilter, searchQuery]);

  const breadcrumbLabel = useMemo(() => {
    if (route === '/') {
      if (folderFilter === 'All') return activeMountRoot;
      return `Y:${folderFilter.replace('/', '\\')}`;
    }
    return 'Pipeline & Cache · Connected Devices';
  }, [route, folderFilter, activeMountRoot]);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SidebarNav
        route={route}
        onNavigate={navigate}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        mobileNavOpen={mobileNavOpen}
        onCloseMobileNav={() => setMobileNavOpen(false)}
        browserDownloadPath={browserDownloadPath}
        copiedPath={copiedPath}
        onCopyDownloadPath={handleCopyDownloadPath}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopHeader
          breadcrumbLabel={breadcrumbLabel}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          fileInputRef={fileInputRef}
          onUploadFiles={handleUploadRealFile}
          onOpenStageModal={() => openStageModalForDrive()}
        />

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {error && (
            <div className="p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadState}
                className="underline font-medium whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {loading || !state ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  />
                ))}
              </div>
              <div className="h-72 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
            </div>
          ) : (
            <>
              {route === '/' && (
                <TelemetryStrip
                  state={state}
                  activeMountRoot={activeMountRoot}
                />
              )}

              <AnimatePresence mode="wait">
                {route === '/' ? (
                  <motion.div
                    key="route-drive"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                  >
                    <DriveExplorerView
                      state={state}
                      filteredFiles={filteredFiles}
                      folderFilter={folderFilter}
                      onFolderChange={setFolderFilter}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      selectedFile={selectedFile}
                      onSelectFile={setSelectedFile}
                      selectedDriveId={selectedDriveId}
                      onSelectDrive={setSelectedDriveId}
                      activeMountRoot={activeMountRoot}
                      browserDownloadPath={browserDownloadPath}
                      onOpenStageModal={(driveId) => openStageModalForDrive(driveId)}
                      onDropFiles={uploadFilesList}
                      onDeleteFile={handleDeleteFile}
                      onMoveFile={handleMoveFile}
                      onRescanDrives={handleRescanDrives}
                      onAttachDrive={handleAttachDrive}
                      onDetachDrive={handleDetachDrive}
                      onBenchmarkDrive={handleBenchmarkDrive}
                      onSyncToDrive={handleSyncToDrive}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="route-pipeline"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                  >
                    <PipelineView
                      state={state}
                      selectedDriveId={selectedDriveId}
                      onSelectDrive={setSelectedDriveId}
                      onRescanDrives={handleRescanDrives}
                      onAttachDrive={handleAttachDrive}
                      onDetachDrive={handleDetachDrive}
                      onBenchmarkDrive={handleBenchmarkDrive}
                      onSyncToDrive={handleSyncToDrive}
                      onDropFilesToDrive={(files, driveId) => uploadFilesList(files, driveId)}
                      onStageToDrive={(driveId) => openStageModalForDrive(driveId)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </main>
      </div>

      <StageDownloadModal
        open={stageModalOpen}
        drives={state?.connectedDrives ?? []}
        defaultDriveId={stageDefaultDriveId}
        onClose={() => setStageModalOpen(false)}
        onStage={handleStage}
      />
    </div>
  );
};
