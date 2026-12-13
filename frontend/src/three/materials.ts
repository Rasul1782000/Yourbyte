import * as THREE from 'three';

export interface VaultMaterialLibrary {
  chassisDark: THREE.MeshPhysicalMaterial;
  brushedTitanium: THREE.MeshPhysicalMaterial;
  matteHeatsink: THREE.MeshStandardMaterial;
  copperPipe: THREE.MeshStandardMaterial;
  glassShroud: THREE.MeshPhysicalMaterial;
  tier1Glow: THREE.MeshStandardMaterial;
  tier2Glow: THREE.MeshStandardMaterial;
  tier3Glow: THREE.MeshStandardMaterial;
  packetRam: THREE.MeshStandardMaterial;
  packetNvme: THREE.MeshStandardMaterial;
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
  tex.repeat.set(6, 6);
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

export function createVaultMaterialLibrary(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
): VaultMaterialLibrary {
  const metalMap = createBrushedMetalTexture(maxAnisotropy);
  const floorMap = createFloorGridTexture(maxAnisotropy);
  const shadowMap = createContactShadowTexture();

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
    emissiveIntensity: 1.2,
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
    emissiveIntensity: 1.1,
    metalness: 0.2,
    roughness: 0.3,
  });

  const packetRam = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x3b82f6,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.1,
  });

  const packetNvme = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const conduitPipe = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.72,
    roughness: 0.32,
    transparent: true,
    opacity: 0.55,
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
    glassShroud,
    tier1Glow,
    tier2Glow,
    tier3Glow,
    packetRam,
    packetNvme,
    conduitPipe,
    floorDeck,
    contactShadow,
  ];
  const textures = [metalMap, floorMap, shadowMap];

  return {
    chassisDark,
    brushedTitanium,
    matteHeatsink,
    copperPipe,
    glassShroud,
    tier1Glow,
    tier2Glow,
    tier3Glow,
    packetRam,
    packetNvme,
    conduitPipe,
    floorDeck,
    contactShadow,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
