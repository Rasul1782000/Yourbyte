import * as THREE from 'three';
import { type ConnectedDrive, formatBytes } from '../types/yourbyte';

export interface VaultMaterialLibrary {
  chassisDark: THREE.MeshPhysicalMaterial;
  brushedTitanium: THREE.MeshPhysicalMaterial;
  matteHeatsink: THREE.MeshStandardMaterial;
  copperPipe: THREE.MeshStandardMaterial;
  goldPin: THREE.MeshStandardMaterial;
  hddPlatter: THREE.MeshPhysicalMaterial;
  usbBody: THREE.MeshPhysicalMaterial;
  glassShroud: THREE.MeshPhysicalMaterial;
  tier1Glow: THREE.MeshStandardMaterial;
  tier2Glow: THREE.MeshStandardMaterial;
  tier3Glow: THREE.MeshStandardMaterial;
  usbGlow: THREE.MeshStandardMaterial;
  packetRam: THREE.MeshStandardMaterial;
  conduitPipe: THREE.MeshStandardMaterial;
  floorDeck: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      const shade = 26 + ((y * 17) % 18);
      ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 20})`;
      ctx.fillRect(0, y, 256, 1);
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function createPlatterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 126);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.35, '#cbd5e1');
    grad.addColorStop(0.7, '#94a3b8');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    for (let r = 24; r < 122; r += 8) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.strokeStyle = r % 16 === 0 ? 'rgba(15, 23, 42, 0.28)' : 'rgba(248, 250, 252, 0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(2, 6, 23, 0.85)');
    grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.35)');
    grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawDriveOledCanvas(
  canvas: HTMLCanvasElement,
  drive: ConnectedDrive,
  selected: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent =
    drive.driveType === 'VIRTUAL'
      ? '#60a5fa'
      : drive.driveType === 'SSD'
      ? '#34d399'
      : drive.driveType === 'HDD'
      ? '#fbbf24'
      : '#c084fc';

  const typeLabel =
    drive.driveType === 'USB_FLASH'
      ? 'USB FLASH'
      : drive.driveType === 'VIRTUAL'
      ? 'VIRTUAL RAM'
      : drive.driveType;

  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, 512, 256);

  // Outer telemetry frame
  ctx.strokeStyle = selected ? accent : 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = selected ? 6 : 3;
  ctx.strokeRect(8, 8, 496, 240);

  // Header bar
  ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
  ctx.fillRect(12, 12, 488, 46);

  ctx.fillStyle = accent;
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(typeLabel, 24, 42);

  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'right';
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(drive.deviceId.slice(0, 20), 488, 41);
  ctx.textAlign = 'left';

  // Vendor & model
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${drive.vendor} · ${drive.model}`.slice(0, 32), 24, 96);

  // Capacity & Speeds
  const isTransferring = drive.activeProgressPct > 0 || drive.status === 'Syncing';
  ctx.fillStyle = isTransferring ? '#e2e8f0' : '#94a3b8';
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  if (isTransferring) {
    ctx.fillText(
      `SPD: ${(drive.activeSpeedMbps ?? drive.writeSpeedMbps).toLocaleString()} MB/s`,
      24,
      140,
    );
    ctx.fillStyle = '#34d399';
    ctx.fillText(
      `ACC: ${(drive.activeAccuracyPct ?? 99.8).toFixed(2)}% SHA-256`,
      24,
      174,
    );
  } else {
    ctx.fillText(`CAP: ${formatBytes(drive.capacityBytes)}`, 24, 140);
    ctx.fillText(`R/W: ${drive.readSpeedMbps}/${drive.writeSpeedMbps} MB/s`, 24, 174);
  }

  // Progress bar at bottom
  const barX = 24;
  const barY = 202;
  const barW = 464;
  const barH = 20;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(barX, barY, barW, barH);

  const pct =
    drive.activeProgressPct > 0
      ? drive.activeProgressPct
      : drive.capacityBytes > 0
      ? Math.round((drive.usedBytes / drive.capacityBytes) * 100)
      : 0;
  ctx.fillStyle = isTransferring ? '#38bdf8' : accent;
  ctx.fillRect(barX, barY, Math.max(8, Math.round((barW * Math.min(100, pct)) / 100)), barH);

  ctx.fillStyle = isTransferring ? '#7dd3fc' : '#f8fafc';
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    isTransferring
      ? `${drive.activeStage ?? 'ACTIVE'} ${drive.activeProgressPct}%`
      : `USED ${pct}%`,
    488,
    193,
  );
  ctx.textAlign = 'left';
}

/**
 * Generates an on-device dark OLED nameplate texture showing Drive Type, Vendor,
 * Device ID, Capacity, and R/W throughput directly on each 3D drive chassis.
 */
export function createDriveOledTexture(
  drive: ConnectedDrive,
  selected: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  drawDriveOledCanvas(canvas, drive, selected);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

export function updateDriveOledTexture(
  tex: THREE.CanvasTexture,
  drive: ConnectedDrive,
  selected: boolean,
): void {
  const canvas = tex.image as HTMLCanvasElement | undefined;
  if (!canvas) return;
  drawDriveOledCanvas(canvas, drive, selected);
  tex.needsUpdate = true;
}

export function createVaultMaterialLibrary(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): VaultMaterialLibrary {
  const metalMap = createBrushedMetalTexture(maxAnisotropy);
  const floorMap = createFloorGridTexture(maxAnisotropy);
  const shadowMap = createContactShadowTexture();
  const platterMap = createPlatterTexture(maxAnisotropy);

  const chassisDark = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    map: metalMap,
    metalness: 0.78,
    roughness: 0.34,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
  });

  const brushedTitanium = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.18,
    anisotropy: 0.75,
  });

  const matteHeatsink = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.25,
    roughness: 0.74,
  });

  const copperPipe = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.88,
    roughness: 0.22,
  });

  const goldPin = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.92,
    roughness: 0.2,
  });

  const hddPlatter = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    map: platterMap,
    metalness: 0.96,
    roughness: 0.12,
    clearcoat: 0.6,
    clearcoatRoughness: 0.12,
  });

  const usbBody = new THREE.MeshPhysicalMaterial({
    color: 0x312e81,
    metalness: 0.45,
    roughness: 0.38,
    clearcoat: 0.3,
  });

  const glassShroud = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    metalness: 0.05,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.82,
    transparent: true,
    opacity: isSoftwareGl ? 0.32 : 0.92,
    ior: 1.5,
    thickness: 0.8,
    depthWrite: false,
  });

  const tier1Glow = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x2563eb,
    emissiveIntensity: 1.25,
    metalness: 0.2,
    roughness: 0.3,
  });

  const tier2Glow = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 1.15,
    metalness: 0.2,
    roughness: 0.3,
  });

  const tier3Glow = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 1.15,
    metalness: 0.2,
    roughness: 0.3,
  });

  const usbGlow = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x9333ea,
    emissiveIntensity: 1.25,
    metalness: 0.2,
    roughness: 0.3,
  });

  const packetRam = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0x60a5fa,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.1,
  });

  const conduitPipe = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.32,
    transparent: true,
    opacity: 0.52,
  });

  const floorDeck = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    map: floorMap,
    metalness: 0.25,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });

  const materials = [
    chassisDark,
    brushedTitanium,
    matteHeatsink,
    copperPipe,
    goldPin,
    hddPlatter,
    usbBody,
    glassShroud,
    tier1Glow,
    tier2Glow,
    tier3Glow,
    usbGlow,
    packetRam,
    conduitPipe,
    floorDeck,
    contactShadow,
  ];
  const textures = [metalMap, floorMap, shadowMap, platterMap];

  return {
    chassisDark,
    brushedTitanium,
    matteHeatsink,
    copperPipe,
    goldPin,
    hddPlatter,
    usbBody,
    glassShroud,
    tier1Glow,
    tier2Glow,
    tier3Glow,
    usbGlow,
    packetRam,
    conduitPipe,
    floorDeck,
    contactShadow,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
