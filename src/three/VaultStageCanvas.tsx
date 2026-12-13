import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { createVaultMaterialLibrary } from './materials';
import { buildVaultSceneObjects, type TierId } from './models';

export interface VaultStageCanvasProps {
  ramUtilizationPct: number;
  ramWriteMbps: number;
  nvmeFlushMbps: number;
  compressionRatio: number;
  totalFiles: number;
  syncMode: string;
  selectedTier: TierId | null;
  onSelectTier?: (tier: TierId) => void;
  heightClassName?: string;
}

type CameraPreset = 'overview' | TierId;

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 4.4, 9.2], target: [0, 1.0, 0] },
  ram: { pos: [-4.2, 2.8, 4.6], target: [-4.2, 1.2, 0] },
  nvme: { pos: [0, 3.1, 4.8], target: [0, 1.15, 0] },
  cold: { pos: [4.2, 2.8, 4.6], target: [4.2, 1.15, 0] },
};

// Pre-allocated math helpers for zero GC inside the render loop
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
  ramUtilizationPct,
  ramWriteMbps,
  nvmeFlushMbps,
  compressionRatio,
  totalFiles,
  syncMode,
  selectedTier,
  onSelectTier,
  heightClassName = 'h-[360px] lg:h-[420px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectTierRef = useRef(onSelectTier);
  const [preset, setPreset] = useState<CameraPreset>('overview');
  const [explodedAmount, setExplodedAmount] = useState(0);
  const [streaming, setStreaming] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    onSelectTierRef.current = onSelectTier;
  }, [onSelectTier]);

  // Live telemetry ref so React prop updates never tear down the WebGL context
  const liveRef = useRef({
    ramUtilizationPct,
    ramWriteMbps,
    nvmeFlushMbps,
    compressionRatio,
    totalFiles,
    syncMode,
    explodedTarget: explodedAmount,
    streaming,
    cameraTransitionActive: false,
    preset: 'overview' as CameraPreset,
  });

  useEffect(() => {
    liveRef.current.ramUtilizationPct = ramUtilizationPct;
    liveRef.current.ramWriteMbps = ramWriteMbps;
    liveRef.current.nvmeFlushMbps = nvmeFlushMbps;
    liveRef.current.compressionRatio = compressionRatio;
    liveRef.current.totalFiles = totalFiles;
    liveRef.current.syncMode = syncMode;
  }, [ramUtilizationPct, ramWriteMbps, nvmeFlushMbps, compressionRatio, totalFiles, syncMode]);

  useEffect(() => {
    liveRef.current.explodedTarget = explodedAmount;
  }, [explodedAmount]);

  useEffect(() => {
    liveRef.current.streaming = streaming;
  }, [streaming]);

  useEffect(() => {
    if (selectedTier && selectedTier !== liveRef.current.preset) {
      liveRef.current.preset = selectedTier;
      liveRef.current.cameraTransitionActive = true;
      setPreset(selectedTier);
    }
  }, [selectedTier]);

  const selectPreset = (next: CameraPreset) => {
    setPreset(next);
    liveRef.current.preset = next;
    liveRef.current.cameraTransitionActive = true;
    if (next !== 'overview') {
      onSelectTierRef.current?.(next);
    }
  };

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
    scene.fog = new THREE.FogExp2(0x0b1120, 0.042);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.target.set(...CAMERA_PRESETS.overview.target);

    controls.addEventListener('start', () => {
      liveRef.current.cameraTransitionActive = false;
    });

    // Studio 3-point lighting with warm key & cool fill
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-6, 4, -6);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const mats = createVaultMaterialLibrary(isSoftwareGl, maxAniso);
    const objs = buildVaultSceneObjects(mats);
    scene.add(objs.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting on dedicated proxy layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();

    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(objs.hitProxies, false);
      if (hits.length > 0) {
        const hitTier = hits[0].object.userData.tierId as TierId | undefined;
        if (hitTier) {
          liveRef.current.preset = hitTier;
          liveRef.current.cameraTransitionActive = true;
          setPreset(hitTier);
          onSelectTierRef.current?.(hitTier);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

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
    let frameId = 0;
    let explodedCurrent = 0;
    let simTime = 0;
    let lastTimeMs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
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
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      const live = liveRef.current;

      if (live.streaming) {
        simTime += delta;
      }

      // Smooth exponential damping for exploded-view separation
      explodedCurrent = THREE.MathUtils.damp(explodedCurrent, live.explodedTarget, 6, delta);
      objs.ramExpandGroup.position.y = explodedCurrent * 0.55;
      objs.nvmeArmorTop.position.y = explodedCurrent * 0.9;
      objs.coldExpandGroup.position.y = explodedCurrent * 0.45;

      // Animate Tier 1 RAM rings & core proportional to ingest speed
      const speedFactor = 0.8 + Math.min(2.5, live.ramWriteMbps / 2500);
      objs.ramOuterRing.rotation.z = simTime * 0.65 * speedFactor;
      objs.ramInnerRing.rotation.x = simTime * 1.15 * speedFactor;
      objs.ramCore.rotation.y = simTime * 1.4;
      objs.ramCore.position.y = 1.35 + Math.sin(simTime * 2.2) * 0.05;

      // Animate Tier 2 compressed chunk cubes based on file count & compression ratio
      const activeBlocks = Math.min(8, Math.max(2, live.totalFiles));
      for (let i = 0; i < objs.nvmeBlockMeshes.length; i++) {
        const block = objs.nvmeBlockMeshes[i];
        const targetScale = i < activeBlocks ? 1 : 0.45;
        const bob = i < activeBlocks ? Math.sin(simTime * 2.0 + i * 0.7) * 0.035 : 0;
        block.scale.y = THREE.MathUtils.damp(block.scale.y, targetScale, 5, delta);
        block.position.y = 1.08 + bob;
      }

      // Animate Tier 3 cold beacon
      objs.coldBeacon.rotation.y = simTime * 0.9;
      mats.tier3Glow.emissiveIntensity = live.syncMode === 'local_only' ? 0.25 : 1.15;

      // Animate instanced data packets flowing along Tier 1 -> Tier 2 -> Tier 3
      const ramPacketSpeed = 0.28 + Math.min(0.85, live.ramWriteMbps / 6000);
      const coldPacketSpeed =
        live.syncMode === 'local_only' ? 0.05 : 0.22 + Math.min(0.6, live.nvmeFlushMbps / 5000);

      for (let i = 0; i < 44; i++) {
        if (i < 24) {
          const t = (simTime * ramPacketSpeed + i / 24) % 1;
          objs.curveRamToNvme.getPointAt(t, _vec3);
          const s = 0.8 + Math.sin(t * Math.PI) * 0.45;
          _scale.set(s, s, s);
        } else {
          const idx = i - 24;
          const t = (simTime * coldPacketSpeed + idx / 20) % 1;
          objs.curveNvmeToCold.getPointAt(t, _vec3);
          const s = live.syncMode === 'local_only' ? 0.35 : 0.75 + Math.sin(t * Math.PI) * 0.35;
          _scale.set(s, s, s);
        }
        _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, simTime * 2 + i);
        _mat4.compose(_vec3, _quat, _scale);
        objs.packetMesh.setMatrixAt(i, _mat4);
      }
      objs.packetMesh.instanceMatrix.needsUpdate = true;

      // Smooth damped camera preset transitions
      if (live.cameraTransitionActive) {
        const cfg = CAMERA_PRESETS[live.preset];
        _camGoalPos.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
        _camGoalTarget.set(cfg.target[0], cfg.target[1], cfg.target[2]);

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
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      objs.dispose();
      mats.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 select-none`}
    >
      {/* Dedicated WebGL Canvas Container */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Minimal Spec Label (No decorative dots, no backdrop blur) */}
      <div className="absolute top-3 left-4 pointer-events-none">
        <p className="text-xs font-semibold text-slate-100">
          3D Virtual Storage Pipeline
        </p>
        <p className="text-[11px] font-mono tabular-nums text-slate-400">
          RAM {ramUtilizationPct}% · {ramWriteMbps.toLocaleString()} MB/s → NVMe {compressionRatio}x → {syncMode === 'local_only' ? 'Local' : 'Cold Sync'}
        </p>
      </div>

      {contextLost && (
        <div className="absolute inset-0 bg-slate-950/90 flex items-center justify-center text-xs text-slate-300">
          WebGL context paused — restoring 3D storage stage...
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero viewport center occlusion, solid rgba surface) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(780px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="px-3 py-1 rounded-t-md bg-slate-900/95 border border-b-0 border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5"
        >
          {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          {dockCollapsed ? 'Show 3D Controls' : 'Hide 3D Controls'}
        </button>

        {!dockCollapsed && (
          <div className="w-full rounded-lg bg-slate-900/95 border border-slate-700 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Camera Preset Tabs */}
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'overview', label: 'Overview' },
                  { id: 'ram', label: 'Tier 1 RAM' },
                  { id: 'nvme', label: 'Tier 2 NVMe' },
                  { id: 'cold', label: 'Tier 3 Sync' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectPreset(tab.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                    preset === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Exploded View Slider + Play/Pause + Reset */}
            <div className="flex items-center gap-3">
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
                  className="w-20 accent-blue-500"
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
                  selectPreset('overview');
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
