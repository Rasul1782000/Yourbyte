import * as THREE from 'three';
import type { VaultMaterialLibrary } from './materials';

export type TierId = 'ram' | 'nvme' | 'cold';

export interface VaultSceneObjects {
  root: THREE.Group;
  ramOuterRing: THREE.Mesh;
  ramInnerRing: THREE.Mesh;
  ramCore: THREE.Mesh;
  ramExpandGroup: THREE.Group;
  nvmeArmorTop: THREE.Group;
  nvmeBlockMeshes: THREE.Mesh[];
  coldBeacon: THREE.Mesh;
  coldExpandGroup: THREE.Group;
  packetMesh: THREE.InstancedMesh;
  curveRamToNvme: THREE.CatmullRomCurve3;
  curveNvmeToCold: THREE.CatmullRomCurve3;
  hitProxies: THREE.Mesh[];
  dispose: () => void;
}

function createRoundedPlinthGeometry(width: number, depth: number, height: number, radius: number): THREE.ExtrudeGeometry {
  const hw = width / 2 - radius;
  const hd = depth / 2 - radius;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -depth / 2);
  shape.lineTo(hw, -depth / 2);
  shape.quadraticCurveTo(width / 2, -depth / 2, width / 2, -hd);
  shape.lineTo(width / 2, hd);
  shape.quadraticCurveTo(width / 2, depth / 2, hw, depth / 2);
  shape.lineTo(-hw, depth / 2);
  shape.quadraticCurveTo(-width / 2, depth / 2, -width / 2, hd);
  shape.lineTo(-width / 2, -hd);
  shape.quadraticCurveTo(-width / 2, -depth / 2, -hw, -depth / 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.04, 0);
  geo.computeVertexNormals();
  return geo;
}

function createHitProxy(
  tierId: TierId,
  size: [number, number, number],
  pos: [number, number, number],
  disposables: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  disposables.push(geo);
  const mat = new THREE.MeshBasicMaterial({ visible: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.layers.set(1);
  mesh.userData.tierId = tierId;
  return mesh;
}

export function buildVaultSceneObjects(mats: VaultMaterialLibrary): VaultSceneObjects {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const hitProxies: THREE.Mesh[] = [];

  // 1. Studio Ground Stage + Contact Shadows
  const stageGeo = new THREE.CylinderGeometry(11.5, 11.8, 0.16, 64);
  geometries.push(stageGeo);
  const stageMesh = new THREE.Mesh(stageGeo, mats.floorDeck);
  stageMesh.position.y = -0.09;
  stageMesh.receiveShadow = true;
  root.add(stageMesh);

  const shadowGeo = new THREE.PlaneGeometry(3.4, 3.4);
  shadowGeo.rotateX(-Math.PI / 2);
  geometries.push(shadowGeo);

  // =========================================================================
  // TIER 1: HOT RAM RING BUFFER NODE (x = -4.2)
  // =========================================================================
  const ramGroup = new THREE.Group();
  ramGroup.position.set(-4.2, 0, 0);

  const ramShadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
  ramShadow.position.y = 0.004;
  ramGroup.add(ramShadow);

  const ramPlinthGeo = createRoundedPlinthGeometry(2.4, 2.4, 0.34, 0.28);
  geometries.push(ramPlinthGeo);
  const ramPlinth = new THREE.Mesh(ramPlinthGeo, mats.chassisDark);
  ramPlinth.castShadow = true;
  ramPlinth.receiveShadow = true;
  ramGroup.add(ramPlinth);

  const collarGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.22, 32);
  geometries.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, mats.brushedTitanium);
  collar.position.y = 0.52;
  collar.castShadow = true;
  ramGroup.add(collar);

  const ramExpandGroup = new THREE.Group();
  ramGroup.add(ramExpandGroup);

  const outerRingGeo = new THREE.TorusGeometry(0.92, 0.08, 16, 48);
  geometries.push(outerRingGeo);
  const ramOuterRing = new THREE.Mesh(outerRingGeo, mats.brushedTitanium);
  ramOuterRing.position.y = 1.35;
  ramOuterRing.rotation.x = Math.PI * 0.18;
  ramOuterRing.castShadow = true;
  ramExpandGroup.add(ramOuterRing);

  const innerRingGeo = new THREE.TorusGeometry(0.68, 0.055, 16, 48);
  geometries.push(innerRingGeo);
  const ramInnerRing = new THREE.Mesh(innerRingGeo, mats.tier1Glow);
  ramInnerRing.position.y = 1.35;
  ramInnerRing.rotation.y = Math.PI * 0.35;
  ramExpandGroup.add(ramInnerRing);

  const coreGeo = new THREE.OctahedronGeometry(0.38, 1);
  geometries.push(coreGeo);
  const ramCore = new THREE.Mesh(coreGeo, mats.tier1Glow);
  ramCore.position.y = 1.35;
  ramExpandGroup.add(ramCore);

  const shroudGeo = new THREE.CylinderGeometry(1.06, 1.06, 1.45, 32, 1, true);
  geometries.push(shroudGeo);
  const ramShroud = new THREE.Mesh(shroudGeo, mats.glassShroud);
  ramShroud.position.y = 1.35;
  ramShroud.renderOrder = 4;
  ramExpandGroup.add(ramShroud);

  const ramProxy = createHitProxy('ram', [2.6, 2.5, 2.6], [-4.2, 1.25, 0], geometries);
  hitProxies.push(ramProxy);
  root.add(ramGroup, ramProxy);

  // =========================================================================
  // TIER 2: NVMe VAULT NODE (redb + zstd) (x = 0)
  // =========================================================================
  const nvmeGroup = new THREE.Group();
  nvmeGroup.position.set(0, 0, 0);

  const nvmeShadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
  nvmeShadow.scale.set(1.25, 1, 1.25);
  nvmeShadow.position.y = 0.004;
  nvmeGroup.add(nvmeShadow);

  const nvmeBaseGeo = createRoundedPlinthGeometry(3.1, 2.6, 0.42, 0.25);
  geometries.push(nvmeBaseGeo);
  const nvmeBase = new THREE.Mesh(nvmeBaseGeo, mats.chassisDark);
  nvmeBase.castShadow = true;
  nvmeBase.receiveShadow = true;
  nvmeGroup.add(nvmeBase);

  // Dual M.2 NVMe sled rails + copper heatpipes
  const sledGeo = new THREE.BoxGeometry(2.4, 0.16, 0.85);
  const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.55, 12);
  pipeGeo.rotateZ(Math.PI / 2);
  geometries.push(sledGeo, pipeGeo);

  for (const zOff of [-0.55, 0.55]) {
    const sled = new THREE.Mesh(sledGeo, mats.matteHeatsink);
    sled.position.set(0, 0.58, zOff);
    sled.castShadow = true;
    nvmeGroup.add(sled);

    const pipe = new THREE.Mesh(pipeGeo, mats.copperPipe);
    pipe.position.set(0, 0.7, zOff);
    nvmeGroup.add(pipe);
  }

  // Compressed Vault Data Block Matrix (4x2 glowing cubes representing deduplicated zstd chunks)
  const blockGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  geometries.push(blockGeo);
  const nvmeBlockMeshes: THREE.Mesh[] = [];
  for (let ix = 0; ix < 4; ix++) {
    for (let iz = 0; iz < 2; iz++) {
      const block = new THREE.Mesh(blockGeo, mats.tier2Glow);
      block.position.set(-0.9 + ix * 0.6, 1.08, -0.35 + iz * 0.7);
      block.castShadow = true;
      nvmeGroup.add(block);
      nvmeBlockMeshes.push(block);
    }
  }

  // Explodable Top Armor Hood with Heatsink Fins
  const nvmeArmorTop = new THREE.Group();
  const hoodGeo = createRoundedPlinthGeometry(2.9, 2.3, 0.22, 0.2);
  geometries.push(hoodGeo);
  const hoodMesh = new THREE.Mesh(hoodGeo, mats.brushedTitanium);
  hoodMesh.position.y = 1.56;
  hoodMesh.castShadow = true;
  nvmeArmorTop.add(hoodMesh);

  const finGeo = new THREE.BoxGeometry(2.45, 0.22, 0.08);
  geometries.push(finGeo);
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(finGeo, mats.matteHeatsink);
    fin.position.set(0, 1.94, f * 0.26);
    fin.castShadow = true;
    nvmeArmorTop.add(fin);
  }

  const nvmeTrimGeo = new THREE.BoxGeometry(2.6, 0.06, 0.06);
  geometries.push(nvmeTrimGeo);
  const nvmeTrim = new THREE.Mesh(nvmeTrimGeo, mats.tier2Glow);
  nvmeTrim.position.set(0, 1.72, 1.16);
  nvmeArmorTop.add(nvmeTrim);
  nvmeGroup.add(nvmeArmorTop);

  const nvmeProxy = createHitProxy('nvme', [3.2, 2.4, 2.8], [0, 1.2, 0], geometries);
  hitProxies.push(nvmeProxy);
  root.add(nvmeGroup, nvmeProxy);

  // =========================================================================
  // TIER 3: EXTERNAL USB / RUSTFS S3 TARGET NODE (x = +4.2)
  // =========================================================================
  const coldGroup = new THREE.Group();
  coldGroup.position.set(4.2, 0, 0);

  const coldShadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
  coldShadow.position.y = 0.004;
  coldGroup.add(coldShadow);

  const coldBaseGeo = createRoundedPlinthGeometry(2.3, 2.3, 0.34, 0.24);
  geometries.push(coldBaseGeo);
  const coldBase = new THREE.Mesh(coldBaseGeo, mats.chassisDark);
  coldBase.castShadow = true;
  coldBase.receiveShadow = true;
  coldGroup.add(coldBase);

  const coldExpandGroup = new THREE.Group();
  coldGroup.add(coldExpandGroup);

  const bayGeo = new THREE.BoxGeometry(1.75, 0.32, 1.75);
  const bayLedGeo = new THREE.BoxGeometry(1.4, 0.05, 0.05);
  geometries.push(bayGeo, bayLedGeo);

  for (let level = 0; level < 3; level++) {
    const bay = new THREE.Mesh(bayGeo, level % 2 === 0 ? mats.matteHeatsink : mats.brushedTitanium);
    bay.position.y = 0.62 + level * 0.42;
    bay.castShadow = true;
    coldExpandGroup.add(bay);

    const led = new THREE.Mesh(bayLedGeo, mats.tier3Glow);
    led.position.set(0, 0.62 + level * 0.42, 0.89);
    coldExpandGroup.add(led);
  }

  const beaconGeo = new THREE.CylinderGeometry(0.22, 0.36, 0.32, 24);
  geometries.push(beaconGeo);
  const coldBeacon = new THREE.Mesh(beaconGeo, mats.tier3Glow);
  coldBeacon.position.y = 1.98;
  coldExpandGroup.add(coldBeacon);

  const coldProxy = createHitProxy('cold', [2.5, 2.4, 2.5], [4.2, 1.2, 0], geometries);
  hitProxies.push(coldProxy);
  root.add(coldGroup, coldProxy);

  // =========================================================================
  // DATA CONDUITS & INSTANCED STREAM PACKETS
  // =========================================================================
  const curveRamToNvme = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.1, 1.15, 0),
    new THREE.Vector3(-2.1, 1.45, 0.25),
    new THREE.Vector3(-1.35, 1.05, 0),
  ]);
  const curveNvmeToCold = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.45, 1.05, 0),
    new THREE.Vector3(2.35, 1.38, -0.22),
    new THREE.Vector3(3.15, 1.1, 0),
  ]);

  const tube1Geo = new THREE.TubeGeometry(curveRamToNvme, 28, 0.09, 12, false);
  const tube2Geo = new THREE.TubeGeometry(curveNvmeToCold, 28, 0.09, 12, false);
  geometries.push(tube1Geo, tube2Geo);

  const tube1 = new THREE.Mesh(tube1Geo, mats.conduitPipe);
  const tube2 = new THREE.Mesh(tube2Geo, mats.conduitPipe);
  root.add(tube1, tube2);

  const packetCount = 44;
  const packetGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  geometries.push(packetGeo);
  const packetMesh = new THREE.InstancedMesh(packetGeo, mats.packetRam, packetCount);
  packetMesh.frustumCulled = false;

  const colorRam = new THREE.Color(0x60a5fa);
  const colorNvme = new THREE.Color(0x34d399);
  const colorCold = new THREE.Color(0xfbbf24);
  for (let i = 0; i < packetCount; i++) {
    if (i < 24) packetMesh.setColorAt(i, i % 3 === 0 ? colorNvme : colorRam);
    else packetMesh.setColorAt(i, colorCold);
  }
  if (packetMesh.instanceColor) packetMesh.instanceColor.needsUpdate = true;
  root.add(packetMesh);

  return {
    root,
    ramOuterRing,
    ramInnerRing,
    ramCore,
    ramExpandGroup,
    nvmeArmorTop,
    nvmeBlockMeshes,
    coldBeacon,
    coldExpandGroup,
    packetMesh,
    curveRamToNvme,
    curveNvmeToCold,
    hitProxies,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      hitProxies.forEach((p) => {
        if (!Array.isArray(p.material)) p.material.dispose();
      });
    },
  };
}
