import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  Gauge,
  Search,
  Trash2,
} from 'lucide-react';
import { VaultStageCanvas } from '../three/VaultStageCanvas';
import {
  type ActiveTransferJob,
  type ConnectedDrive,
  type FileFormatCategory,
  formatBytes,
  formatDriveTypeLabel,
} from '../types/yourbyte';
import { BrandLogo } from './BrandLogo';
import {
  Icon3DCubeStage,
  Icon3DDriveByType,
  Icon3DFileFormat,
  Icon3DFolder,
  type Icon3DProps,
  Icon3DPipelineStream,
  Icon3DVirtualDrive,
} from './Vector3DIcons';

export type AstroRoute = '/' | '/pipeline';

interface VirtualFile {
  path: string;
  folder: '/Downloads' | '/Videos' | '/Games' | '/Archives';
  name: string;
  extension?: string;
  formatCategory?: FileFormatCategory;
  logicalBytes: number;
  compressedBytes: number;
  compressionRatio: number;
  syncState: 'LocalVaultOnly' | 'QueuedForSync' | 'SyncedExternal';
  source: string;
  downloadable?: boolean;
}

interface VaultState {
  files: VirtualFile[];
  connectedDrives: ConnectedDrive[];
  activeTransfers: ActiveTransferJob[];
  vaultStats: {
    totalFiles: number;
    logicalBytes: number;
    compressedBytes: number;
    savedBytes: number;
    uniqueChunks: number;
    compressionRatio: number;
  };
  cacheTelemetry: {
    ramUsedBytes: number;
    ramCapacityBytes: number;
    ramWriteMbps: number;
    nvmeFlushMbps: number;
  };
}

interface Props {
  activeRoute?: AstroRoute;
}

const NAV_LINKS: Array<{
  href: AstroRoute;
  label: string;
  icon: React.FC<Icon3DProps>;
}> = [
  { href: '/', label: 'Virtual Drive', icon: Icon3DVirtualDrive },
  { href: '/pipeline', label: 'Pipeline & Cache', icon: Icon3DPipelineStream },
];

const FALLBACK_DRIVES: ConnectedDrive[] = [
  {
    id: 'yourbyte-virtual-drive',
    deviceId: 'YB-VFS-RAMDISK-01',
    vendor: 'Your Byte Engine',
    model: 'RAM + zstd NVMe Virtual Drive',
    driveType: 'VIRTUAL',
    interfaceBus: 'WinFsp / FUSE3 + RAM Ring Buffer',
    mountPath: 'Y:\\',
    capacityBytes: 64 * 1024 ** 3,
    usedBytes: 3_410_200_120,
    freeBytes: 60 * 1024 ** 3,
    readSpeedMbps: 5380,
    writeSpeedMbps: 4280,
    status: 'Active',
    isHostDetected: true,
    activeProgressPct: 0,
  },
  {
    id: 'host-root-ssd',
    deviceId: 'NVME-A1B2-C3D4-E5F6',
    vendor: 'Samsung / Cloud NVMe',
    model: 'Host Root NVMe SSD',
    driveType: 'SSD',
    interfaceBus: 'NVMe PCIe 4.0 x4',
    mountPath: '/',
    capacityBytes: 512 * 1024 ** 3,
    usedBytes: 128 * 1024 ** 3,
    freeBytes: 384 * 1024 ** 3,
    readSpeedMbps: 4850,
    writeSpeedMbps: 3620,
    status: 'Active',
    isHostDetected: true,
    activeProgressPct: 0,
  },
  {
    id: 'target-hdd-1',
    deviceId: 'WD-WMC4N0K91824',
    vendor: 'Western Digital',
    model: 'WD Red Plus 4TB 3.5"',
    driveType: 'HDD',
    interfaceBus: 'SATA III 6Gb/s (7200 RPM)',
    mountPath: 'D:\\ArchiveHDD',
    capacityBytes: 4 * 1024 ** 4,
    usedBytes: 1.42 * 1024 ** 4,
    freeBytes: 2.58 * 1024 ** 4,
    readSpeedMbps: 215,
    writeSpeedMbps: 192,
    status: 'Idle',
    isHostDetected: false,
    activeProgressPct: 0,
  },
  {
    id: 'target-usb-1',
    deviceId: 'USB-0781-5581-9F2C',
    vendor: 'SanDisk',
    model: 'Extreme PRO USB 3.2',
    driveType: 'USB_FLASH',
    interfaceBus: 'USB 3.2 Gen 2',
    mountPath: 'E:\\USBFlash',
    capacityBytes: 256 * 1024 ** 3,
    usedBytes: 68 * 1024 ** 3,
    freeBytes: 188 * 1024 ** 3,
    readSpeedMbps: 420,
    writeSpeedMbps: 380,
    status: 'Idle',
    isHostDetected: false,
    activeProgressPct: 0,
  },
];

export default function YourByteWorkspace({ activeRoute = '/' }: Props) {
  const [state, setState] = useState<VaultState | null>(null);
  const [folderFilter, setFolderFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [benchmarkNote, setBenchmarkNote] = useState<string | null>(null);
  const [selectedDriveId, setSelectedDriveId] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/vault/state');
      if (res.ok) {
        setState(await res.json());
        return;
      }
    } catch {
      // Standalone build fallback
    }
    setState({
      files: [
        {
          path: '/Downloads/ubuntu-24.04.2-desktop-amd64.iso',
          folder: '/Downloads',
          name: 'ubuntu-24.04.2-desktop-amd64.iso',
          extension: 'iso',
          formatCategory: 'Disk Image',
          logicalBytes: 5_912_100_864,
          compressedBytes: 3_410_200_120,
          compressionRatio: 1.73,
          syncState: 'SyncedExternal',
          source: 'Firefox · Browser Stream',
          downloadable: false,
        },
      ],
      connectedDrives: FALLBACK_DRIVES,
      activeTransfers: [],
      vaultStats: {
        totalFiles: 1,
        logicalBytes: 5_912_100_864,
        compressedBytes: 3_410_200_120,
        savedBytes: 2_501_900_744,
        uniqueChunks: 564,
        compressionRatio: 1.73,
      },
      cacheTelemetry: {
        ramUsedBytes: 201_326_592,
        ramCapacityBytes: 2_147_483_648,
        ramWriteMbps: 4280,
        nvmeFlushMbps: 1940,
      },
    });
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const hasJobs = (state?.activeTransfers.length ?? 0) > 0;
  useEffect(() => {
    const id = window.setInterval(loadState, hasJobs ? 700 : 5000);
    return () => window.clearInterval(id);
  }, [hasJobs, loadState]);

  const filtered = useMemo(() => {
    if (!state) return [];
    const q = query.trim().toLowerCase();
    return state.files.filter(
      (f) =>
        (folderFilter === 'All' || f.folder === folderFilter) &&
        (!q ||
          f.name.toLowerCase().includes(q) ||
          (f.extension ?? '').toLowerCase().includes(q) ||
          (f.formatCategory ?? '').toLowerCase().includes(q)),
    );
  }, [state, folderFilter, query]);

  const copyDownloadPath = async () => {
    await navigator.clipboard.writeText('Y:\\Downloads').catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const stageDemoFile = async () => {
    const res = await fetch('/api/vault/stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        virtualPath: `/Downloads/astro-bundle-${Date.now()}.tar.zst`,
        simulatedSizeMb: 512,
        source: 'Astro · Browser Stream',
        autoRoute: true,
      }),
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      setState(data.state);
    }
  };

  const runBenchmark = async () => {
    const res = await fetch('/api/vault/benchmark', { method: 'POST' }).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      setState(data.state);
      setBenchmarkNote(
        `4 MiB burst completed in ${data.benchmark.elapsedMs} ms (${data.benchmark.measuredMbps} MB/s).`,
      );
    }
  };

  const deleteFile = async (vpath: string) => {
    const res = await fetch(`/api/vault/file?path=${encodeURIComponent(vpath)}`, {
      method: 'DELETE',
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      setState(data.state);
    }
  };

  const ramPct = state
    ? Math.min(
        100,
        Math.round((state.cacheTelemetry.ramUsedBytes / state.cacheTelemetry.ramCapacityBytes) * 100),
      )
    : 0;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          <div className="h-14 px-5 flex items-center border-b border-slate-200">
            <a href="/" className="shrink-0">
              <BrandLogo size={26} />
            </a>
          </div>
          <nav className="p-3 space-y-1" aria-label="Astro Routes">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
                    active ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon size={20} />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={copyDownloadPath}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono rounded-md border border-slate-300 hover:bg-slate-50"
          >
            <span>{copied ? 'Copied Y:\\Downloads' : 'Copy Y:\\Downloads'}</span>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8">
          <div className="text-sm font-mono font-medium text-slate-900">
            {activeRoute === '/' ? 'Virtual Drive / Y:\\' : 'Pipeline & Cache / 3-Tier Engine'}
          </div>
          <button
            type="button"
            onClick={stageDemoFile}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Stage Download
          </button>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {state && (
            <>
              <section className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="px-1 flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Icon3DCubeStage size={28} />
                  <span>Interactive 3D Connected Drives &amp; Transfer Vision</span>
                </div>
                <VaultStageCanvas
                  drives={state.connectedDrives}
                  activeTransfers={state.activeTransfers}
                  selectedDriveId={selectedDriveId}
                  onSelectDrive={setSelectedDriveId}
                  ramUtilizationPct={ramPct}
                  ramWriteMbps={state.cacheTelemetry.ramWriteMbps}
                  compressionRatio={state.vaultStats.compressionRatio}
                  heightClassName="h-[320px]"
                />
              </section>

              {state.activeTransfers.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
                  <h2 className="text-xs font-semibold text-slate-900">
                    Active Transfer Progress ({state.activeTransfers.length})
                  </h2>
                  {state.activeTransfers.map((job) => (
                    <div key={job.id} className="space-y-1 text-xs font-mono">
                      <div className="flex justify-between">
                        <span>{job.fileName} ({job.stage})</span>
                        <span>{job.progressPct}% · {job.currentMbps} MB/s</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded overflow-hidden">
                        <div className="h-full bg-blue-600" style={{ width: `${job.progressPct}%` }} />
                      </div>
                    </div>
                  ))}
                </section>
              )}

              <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
                {state.connectedDrives.map((drive) => (
                  <div
                    key={drive.id}
                    onClick={() => setSelectedDriveId(drive.id)}
                    className={`cursor-pointer bg-white border rounded-lg p-4 space-y-2 ${
                      selectedDriveId === drive.id ? 'border-blue-600' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon3DDriveByType driveType={drive.driveType} size={36} />
                        <span className="font-mono font-semibold text-blue-700 truncate">
                          {formatDriveTypeLabel(drive.driveType)}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs font-semibold truncate">
                      {drive.vendor} · {drive.model}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{drive.deviceId}</p>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums">
                      <span>{formatBytes(drive.capacityBytes)}</span>
                      <span className="text-emerald-700">
                        {drive.readSpeedMbps}/{drive.writeSpeedMbps} MB/s
                      </span>
                    </div>
                  </div>
                ))}
              </section>
            </>
          )}

          {activeRoute === '/pipeline' && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">Pipeline Telemetry &amp; Burst Benchmark</h2>
                  <p className="text-xs text-slate-500">
                    Measures SHA-256 hashing and block compression throughput directly in the engine.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={runBenchmark}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  Run Burst Benchmark
                </button>
              </div>
              {benchmarkNote && (
                <p className="text-xs font-mono text-emerald-700">{benchmarkNote}</p>
              )}
            </section>
          )}

          {activeRoute === '/' && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                  {['All', '/Downloads', '/Videos', '/Games', '/Archives'].map((f) => {
                    const active = folderFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFolderFilter(f)}
                        className={`relative px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                          active ? 'text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="astro-folder-pill"
                            className="absolute inset-0 bg-white rounded shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{f}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter files or formats..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300"
                  />
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  <Icon3DFolder folder="/Downloads" size={40} className="mx-auto mb-2" />
                  No virtual files found in {folderFilter}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] table-fixed text-left text-xs">
                    <colgroup>
                      <col className="w-[40%]" />
                      <col className="w-[16%]" />
                      <col className="w-[12%]" />
                      <col className="w-[12%]" />
                      <col className="w-[10%]" />
                      <col className="w-[10%]" />
                    </colgroup>
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Virtual File</th>
                        <th className="py-2.5 px-3 font-medium">Format</th>
                        <th className="py-2.5 px-3 font-medium text-right">Logical</th>
                        <th className="py-2.5 px-3 font-medium text-right">Compressed</th>
                        <th className="py-2.5 px-3 font-medium text-right">Ratio</th>
                        <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <AnimatePresence initial={false}>
                        {filtered.map((f) => {
                          return (
                            <motion.tr
                              key={f.path}
                              layout
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              className="hover:bg-slate-50"
                            >
                              <td className="py-3 px-4 align-middle">
                                <div className="flex items-center gap-3 min-w-0">
                                  <Icon3DFileFormat
                                    category={f.formatCategory ?? 'Binary'}
                                    size={32}
                                  />
                                  <div className="min-w-0">
                                    <div className="font-mono font-medium truncate">{f.name}</div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      <span className="font-mono">{f.folder}</span> · {f.source}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 align-middle text-[11px]">
                                <span className="font-mono uppercase font-semibold mr-1">
                                  {f.extension ?? 'bin'}
                                </span>
                                <span className="text-slate-500">{f.formatCategory ?? 'File'}</span>
                              </td>
                              <td className="py-3 px-3 align-middle text-right font-mono tabular-nums">
                                {formatBytes(f.logicalBytes)}
                              </td>
                              <td className="py-3 px-3 align-middle text-right font-mono tabular-nums">
                                {formatBytes(f.compressedBytes)}
                              </td>
                              <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-emerald-700">
                                {f.compressionRatio}x
                              </td>
                              <td className="py-3 px-4 align-middle text-right">
                                <div className="inline-flex items-center gap-1">
                                  {f.downloadable && (
                                    <a
                                      href={`/api/vault/download?path=${encodeURIComponent(f.path)}`}
                                      className="p-1 text-slate-500 hover:text-blue-600"
                                      aria-label={`Export ${f.name}`}
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => deleteFile(f.path)}
                                    className="p-1 text-slate-400 hover:text-red-600"
                                    aria-label={`Delete ${f.name}`}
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
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
