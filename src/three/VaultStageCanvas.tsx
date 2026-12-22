import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import {
  type ActiveTransferJob,
  type ConnectedDrive,
  formatBytes,
  formatDriveTypeLabel,
} from '../types/yourbyte';
import { createVaultMaterialLibrary, type VaultMaterialLibrary } from './materials';
import { buildVaultSceneObjects, type VaultSceneObjects } from './models';

export interface VaultStageCanvasProps {
  drives: ConnectedDrive[];
  activeTransfers: ActiveTransferJob[];
  selectedDriveId: string | null;
  onSelectDrive?: (driveId: string | null) => void;
  ramUtilizationPct: number;
  ramWriteMbps: number;
  compressionRatio: number;
  heightClassName?: string;
}

const OVERVIEW_POS = new THREE.Vector3(0, 5.4, 10.6);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.85, 0.2);

// Pre-allocated math helpers for zero GC inside render loop
const _vec3 = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _mat4 = new THREE.Matrix4();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const VaultStageCanvas: React.FC<VaultStageCanvasProps> = ({
  drives,
  activeTransfers,
  selectedDriveId,
  onSelectDrive,
  ramUtilizationPct,
  ramWriteMbps,
  compressionRatio,
  heightClassName = 'h-[360px] lg:h-[420px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectDriveRef = useRef(onSelectDrive);
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [streaming, setStreaming] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Refs for persistent Three.js context + hot-swappable drive topology
  const threeRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    mats: VaultMaterialLibrary;
    objs: VaultSceneObjects;
    maxAniso: number;
    isSoftwareGl: boolean;
  } | null>(null);

  useEffect(() => {
    onSelectDriveRef.current = onSelectDrive;
  }, [onSelectDrive]);

  const drivesRef = useRef(drives);
  const selectedDriveIdRef = useRef(selectedDriveId);

  const liveRef = useRef({
    ramUtilizationPct,
    ramWriteMbps,
    activeTransfers,
    selectedDriveId,
    explodedTarget: explodedAmount,
    streaming,
    cameraTransitionActive: false,
  });

  useEffect(() => {
    drivesRef.current = drives;
    liveRef.current.ramUtilizationPct = ramUtilizationPct;
    liveRef.current.ramWriteMbps = ramWriteMbps;
    liveRef.current.activeTransfers = activeTransfers;
  }, [drives, ramUtilizationPct, ramWriteMbps, activeTransfers]);

  useEffect(() => {
    liveRef.current.explodedTarget = explodedAmount;
  }, [explodedAmount]);

  useEffect(() => {
    liveRef.current.streaming = streaming;
  }, [streaming]);

  useEffect(() => {
    selectedDriveIdRef.current = selectedDriveId;
    liveRef.current.selectedDriveId = selectedDriveId;
    liveRef.current.cameraTransitionActive = true;
  }, [selectedDriveId]);

  // Structural signature: rebuild 3D geometry only when drives are added, removed, or renamed
  const topologySignature = useMemo(
    () =>
      drives
        .map(
          (d) =>
            `${d.id}:${d.deviceId}:${d.driveType}:${d.vendor}:${d.model}:${d.capacityBytes}`,
        )
        .join('|'),
    [drives],
  );

  // Initial WebGLRenderer setup (mounted once)
  useEffect(() => {
    const mountEl = containerRef.current;
    if (!mountEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, mountEl.clientWidth);
    const height = Math.max(240, mountEl.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1120);
    scene.fog = new THREE.FogExp2(0x0b1120, 0.036);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.copy(OVERVIEW_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.target.copy(OVERVIEW_TARGET);

    controls.addEventListener('start', () => {
      liveRef.current.cameraTransitionActive = false;
    });

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.8);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(5, 9, 7);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const mats = createVaultMaterialLibrary(isSoftwareGl, maxAniso);
    const objs = buildVaultSceneObjects(mats, drives, selectedDriveId, maxAniso);
    scene.add(objs.root);

    threeRef.current = { scene, renderer, camera, mats, objs, maxAniso, isSoftwareGl };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY) >= 6) {
        return;
      }
      const ctx = threeRef.current;
      if (!ctx) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(ctx.objs.hitProxies, false);
      if (hits.length > 0) {
        const hitDriveId = hits[0].object.userData.driveId as string | undefined;
        if (hitDriveId) {
          liveRef.current.selectedDriveId = hitDriveId;
          liveRef.current.cameraTransitionActive = true;
          onSelectDriveRef.current?.(hitDriveId);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, entry.contentRect.width);
        const h = Math.max(240, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mountEl);

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let explodedCurrent = 0;
    let simTime = 0;
    let lastTimeMs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const ctx = threeRef.current;
      if (!ctx) return;

      const nowMs = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      const live = liveRef.current;
      const activeJobs = live.activeTransfers;

      if (live.streaming) {
        simTime += delta;
      }

      explodedCurrent = THREE.MathUtils.damp(explodedCurrent, live.explodedTarget, 6, delta);
      const speedFactor = 0.8 + Math.min(2.5, live.ramWriteMbps / 2500);

      for (const node of ctx.objs.driveNodes) {
        node.expandGroup.position.y = explodedCurrent * 0.52;
        const hasJob = activeJobs.some((j) => j.targetDriveId === node.drive.id);
        const boost = hasJob ? 2.8 : 1.0;

        if (node.ramOuterRing && node.ramInnerRing && node.ramCore) {
          node.ramOuterRing.rotation.z = simTime * 0.65 * speedFactor * boost;
          node.ramInnerRing.rotation.x = simTime * 1.15 * speedFactor * boost;
          node.ramCore.rotation.y = simTime * 1.45 * boost;
          node.ramCore.position.y = 1.32 + Math.sin(simTime * 2.2) * 0.05;
        }

        if (node.nvmeBlocks) {
          for (let i = 0; i < node.nvmeBlocks.length; i++) {
            const blk = node.nvmeBlocks[i];
            const bob = Math.sin(simTime * (hasJob ? 6.0 : 2.2) + i * 0.7) * 0.04;
            blk.position.y = 0.96 + bob;
          }
        }

        if (node.hddPlatter && node.hddArm) {
          const rpmRate = hasJob ? 9.5 : 2.6;
          node.hddPlatter.rotation.y = simTime * rpmRate;
          node.hddArm.rotation.y = Math.sin(simTime * (hasJob ? 6.5 : 1.4)) * 0.24;
        }

        if (node.usbBeacon) {
          node.usbBeacon.rotation.x = simTime * (hasJob ? 4.2 : 1.1);
        }
      }

      // Animate instanced data packets across conduits
      const conduits = ctx.objs.conduits;
      if (conduits.length > 0) {
        const packetsPerConduit = 10;
        for (let cIdx = 0; cIdx < conduits.length; cIdx++) {
          const conduit = conduits[cIdx];
          const jobActive = activeJobs.some((j) => j.targetDriveId === conduit.driveId);
          const pSpeed = conduit.speedScale * (jobActive ? 1.8 : 0.45);
          for (let k = 0; k < packetsPerConduit; k++) {
            const instIdx = cIdx * packetsPerConduit + k;
            const t = (simTime * pSpeed + k / packetsPerConduit) % 1;
            conduit.curve.getPointAt(t, _vec3);
            const s = (jobActive ? 1.15 : 0.72) + Math.sin(t * Math.PI) * 0.35;
            _scale.set(s, s, s);
            _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, simTime * 2.4 + instIdx);
            _mat4.compose(_vec3, _quat, _scale);
            ctx.objs.packetMesh.setMatrixAt(instIdx, _mat4);
          }
        }
        ctx.objs.packetMesh.instanceMatrix.needsUpdate = true;
      }

      // Smooth damped camera transition to selected drive or overview
      if (live.cameraTransitionActive) {
        const targetNode = live.selectedDriveId
          ? ctx.objs.driveNodes.find((n) => n.drive.id === live.selectedDriveId)
          : undefined;
        if (targetNode) {
          _camGoalTarget.set(targetNode.position.x, 0.9, targetNode.position.z);
          _camGoalPos.set(targetNode.position.x, 2.9, targetNode.position.z + 4.3);
        } else {
          _camGoalTarget.copy(OVERVIEW_TARGET);
          _camGoalPos.copy(OVERVIEW_POS);
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 5.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 5.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 5.5, delta);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 5.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 5.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 5.5, delta);

        if (camera.position.distanceTo(_camGoalPos) < 0.04) {
          live.cameraTransitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else rafId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      threeRef.current?.objs.dispose();
      mats.dispose();
      envTex.dispose();
      renderer.dispose();
      threeRef.current = null;
    };
  }, []);

  // Rebuild 3D drive geometry only when structural drive list changes
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;

    const prevObjs = ctx.objs;
    const nextObjs = buildVaultSceneObjects(
      ctx.mats,
      drivesRef.current,
      selectedDriveIdRef.current,
      ctx.maxAniso,
    );
    ctx.scene.remove(prevObjs.root);
    prevObjs.dispose();
    ctx.scene.add(nextObjs.root);
    ctx.objs = nextObjs;
  }, [topologySignature]);

  // Update OLED telemetry, active transfer progress, and selection highlight in-place
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx) return;
    ctx.objs.updateTelemetry(drives, selectedDriveId);
  }, [drives, selectedDriveId]);

  const activeDrive = useMemo(
    () => drives.find((d) => d.id === selectedDriveId) ?? null,
    [drives, selectedDriveId],
  );

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 select-none`}
    >
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Summary Label (Zero backdrop blur) */}
      <div className="absolute top-3 left-4 pointer-events-none">
        <p className="text-xs font-semibold text-slate-100">
          3D Connected Drives &amp; Transfer Vision ({drives.length} Mounted)
        </p>
        <p className="text-[11px] font-mono tabular-nums text-slate-400">
          RAM {ramUtilizationPct}% · {ramWriteMbps.toLocaleString()} MB/s · {compressionRatio}x zstd · Click any 3D drive to inspect
        </p>
      </div>

      {/* Top-Right Selected Drive Hardware Spec Card (Solid dark slate, zero backdrop blur) */}
      {activeDrive && (
        <div className="hidden sm:block absolute top-3 right-3 w-72 rounded-lg bg-slate-900/95 border border-slate-700 p-3 text-xs shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="px-1.5 py-0.5 rounded bg-blue-600/20 text-blue-300 font-mono text-[10px] font-semibold">
              {formatDriveTypeLabel(activeDrive.driveType)}
            </span>
            <button
              type="button"
              onClick={() => onSelectDrive?.(null)}
              className="text-[11px] text-slate-400 hover:text-white"
            >
              Overview
            </button>
          </div>
          <p className="mt-1.5 font-semibold text-slate-100 truncate">
            {activeDrive.vendor} · {activeDrive.model}
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums">
            <div>
              <dt className="text-slate-500">Device ID</dt>
              <dd className="text-slate-200 truncate">{activeDrive.deviceId}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Capacity</dt>
              <dd className="text-slate-200">{formatBytes(activeDrive.capacityBytes)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Read / Write</dt>
              <dd className="text-emerald-400">
                {activeDrive.readSpeedMbps}/{activeDrive.writeSpeedMbps} MB/s
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Activity</dt>
              <dd className={activeDrive.activeProgressPct > 0 ? 'text-sky-300 font-semibold' : 'text-amber-300'}>
                {activeDrive.activeProgressPct > 0
                  ? `${activeDrive.activeProgressPct}% · ${activeDrive.activeStage ?? 'Active'}`
                  : activeDrive.status}
              </dd>
            </div>
          </dl>
          {activeDrive.activeProgressPct > 0 && (
            <div className="mt-2.5 pt-2 border-t border-slate-700/80 space-y-1.5 text-[10px] font-mono tabular-nums">
              <div className="flex justify-between text-sky-300">
                <span>{(activeDrive.activeSpeedMbps ?? activeDrive.writeSpeedMbps).toLocaleString()} MB/s live</span>
                <span className="text-emerald-400">
                  {(activeDrive.activeAccuracyPct ?? 99.8).toFixed(2)}% SHA-256
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded overflow-hidden">
                <div
                  className="relative h-full bg-sky-500 overflow-hidden transition-all duration-300"
                  style={{ width: `${activeDrive.activeProgressPct}%` }}
                >
                  <div className="absolute inset-0 yb-transfer-shimmer" />
                </div>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Chunks {activeDrive.activeChunksVerified ?? 1}/{activeDrive.activeChunksTotal ?? 1}</span>
                <span>ETA {activeDrive.activeEtaSeconds ?? 0}s</span>
              </div>
            </div>
          )}
        </div>
      )}

      {contextLost && (
        <div className="absolute inset-0 bg-slate-950/90 flex items-center justify-center text-xs text-slate-300">
          WebGL context paused — restoring 3D storage stage...
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(860px,95%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="px-3 py-1 rounded-t-md bg-slate-900/95 border border-b-0 border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {dockCollapsed ? 'Show 3D Controls' : 'Hide 3D Controls'}
        </button>

        {!dockCollapsed && (
          <div className="w-full rounded-lg bg-slate-900/95 border border-slate-700 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5">
              <button
                type="button"
                onClick={() => onSelectDrive?.(null)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  selectedDriveId === null
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                All Drives
              </button>
              {drives.map((d) => {
                const active = selectedDriveId === d.id;
                const badge =
                  d.driveType === 'USB_FLASH'
                    ? 'USB'
                    : d.driveType === 'VIRTUAL'
                    ? 'Virtual'
                    : d.driveType;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDrive?.(d.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                      active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {badge} · {d.vendor.split(' ')[0]}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 whitespace-nowrap">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span>Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodedAmount}
                  onChange={(e) => setExplodedAmount(Number(e.target.value))}
                  className="w-16 accent-blue-500"
                />
              </label>

              <button
                type="button"
                onClick={() => setStreaming((s) => !s)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                {streaming ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {streaming ? 'Pause' : 'Stream'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setExplodedAmount(0);
                  onSelectDrive?.(null);
                  liveRef.current.cameraTransitionActive = true;
                }}
                className="p-1.5 rounded border border-slate-700 text-slate-300 hover:bg-slate-800"
                title="Reset camera & layers"
                aria-label="Reset 3D camera"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
