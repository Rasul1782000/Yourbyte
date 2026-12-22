import * as THREE from 'three';
import type { ConnectedDrive } from '../types/yourbyte';
import {
  createDriveOledTexture,
  updateDriveOledTexture,
  type VaultMaterialLibrary,
} from './materials';

export interface DriveNodeAnimationRef {
  drive: ConnectedDrive;
  position: THREE.Vector3;
  expandGroup: THREE.Group;
  oledTex: THREE.CanvasTexture;
  lastOledSig: string;
  ramOuterRing?: THREE.Mesh;
  ramInnerRing?: THREE.Mesh;
  ramCore?: THREE.Mesh;
  nvmeBlocks?: THREE.Mesh[];
  hddPlatter?: THREE.Mesh;
  hddArm?: THREE.Group;
  usbBeacon?: THREE.Mesh;
}

export interface ConduitLink {
  driveId: string;
  curve: THREE.CatmullRomCurve3;
  speedScale: number;
  color: THREE.Color;
}

export interface VaultSceneObjects {
  root: THREE.Group;
  driveNodes: DriveNodeAnimationRef[];
  conduits: ConduitLink[];
  packetMesh: THREE.InstancedMesh;
  packetCount: number;
  hitProxies: THREE.Mesh[];
  updateTelemetry: (nextDrives: ConnectedDrive[], nextSelectedDriveId: string | null) => void;
  dispose: () => void;
}

function createRoundedPlinthGeometry(
  width: number,
  depth: number,
  height: number,
  radius: number,
): THREE.ExtrudeGeometry {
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

function oledSignature(drive: ConnectedDrive, selected: boolean): string {
  return `${selected ? 1 : 0}:${drive.activeProgressPct}:${drive.usedBytes}:${drive.readSpeedMbps}:${drive.writeSpeedMbps}:${drive.status}`;
}

function mountOledScreen(
  parent: THREE.Group,
  drive: ConnectedDrive,
  selected: boolean,
  maxAnisotropy: number,
  geometries: THREE.BufferGeometry[],
  localDisposables: Array<{ dispose: () => void }>,
  zOffset: number,
  yOffset: number,
): THREE.CanvasTexture {
  const tex = createDriveOledTexture(drive, selected, maxAnisotropy);
  const screenGeo = new THREE.PlaneGeometry(2.05, 1.02);
  const screenMat = new THREE.MeshBasicMaterial({ map: tex });
  geometries.push(screenGeo);
  localDisposables.push(tex, screenMat);

  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.position.set(0, yOffset, zOffset);
  screen.rotation.x = -0.38;
  parent.add(screen);
  return tex;
}

export function buildVaultSceneObjects(
  mats: VaultMaterialLibrary,
  drives: ConnectedDrive[],
  selectedDriveId: string | null,
  maxAnisotropy: number,
): VaultSceneObjects {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const localDisposables: Array<{ dispose: () => void }> = [];
  const hitProxies: THREE.Mesh[] = [];
  const driveNodes: DriveNodeAnimationRef[] = [];

  // Stage Floor Deck
  const stageGeo = new THREE.CylinderGeometry(13.5, 13.8, 0.16, 64);
  geometries.push(stageGeo);
  const stageMesh = new THREE.Mesh(stageGeo, mats.floorDeck);
  stageMesh.position.y = -0.09;
  stageMesh.receiveShadow = true;
  root.add(stageMesh);

  const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  shadowGeo.rotateX(-Math.PI / 2);
  geometries.push(shadowGeo);

  const virtualDrive = drives.find((d) => d.driveType === 'VIRTUAL') ?? drives[0];
  const physicalDrives = drives.filter((d) => d.id !== virtualDrive?.id);

  const positions = new Map<string, THREE.Vector3>();
  if (virtualDrive) {
    positions.set(virtualDrive.id, new THREE.Vector3(0, 0, -1.65));
  }

  const count = physicalDrives.length;
  const spread = Math.min(13.2, Math.max(7.6, count * 3.4));
  physicalDrives.forEach((d, idx) => {
    const x = count === 1 ? 0 : -spread / 2 + (idx / Math.max(1, count - 1)) * spread;
    const z = 1.65 + (idx % 2 === 0 ? 0 : 0.45);
    positions.set(d.id, new THREE.Vector3(x, 0, z));
  });

  // Shared hardware sub-geometries
  const plinthGeo = createRoundedPlinthGeometry(2.55, 2.35, 0.34, 0.24);
  const hitGeo = new THREE.BoxGeometry(2.7, 2.5, 2.7);
  geometries.push(plinthGeo, hitGeo);

  for (const drive of drives) {
    const pos = positions.get(drive.id) ?? new THREE.Vector3(0, 0, 0);
    const selected = drive.id === selectedDriveId;

    const group = new THREE.Group();
    group.position.copy(pos);

    const shadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
    shadow.position.y = 0.004;
    group.add(shadow);

    const plinth = new THREE.Mesh(plinthGeo, mats.chassisDark);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const expandGroup = new THREE.Group();
    group.add(expandGroup);

    const isUsb = drive.driveType === 'USB_FLASH';
    const oledTex = mountOledScreen(
      group,
      drive,
      selected,
      maxAnisotropy,
      geometries,
      localDisposables,
      drive.driveType === 'VIRTUAL' ? 1.32 : 1.28,
      drive.driveType === 'VIRTUAL' ? 0.65 : isUsb ? 0.62 : 0.62,
    );

    const nodeRef: DriveNodeAnimationRef = {
      drive,
      position: pos.clone(),
      expandGroup,
      oledTex,
      lastOledSig: oledSignature(drive, selected),
    };

    if (drive.driveType === 'VIRTUAL') {
      // Gyroscopic RAM + NVMe Virtual Core
      const collarGeo = new THREE.CylinderGeometry(0.88, 0.98, 0.22, 32);
      const outerGeo = new THREE.TorusGeometry(0.86, 0.075, 16, 48);
      const innerGeo = new THREE.TorusGeometry(0.62, 0.05, 16, 48);
      const coreGeo = new THREE.OctahedronGeometry(0.35, 1);
      const shroudGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.38, 32, 1, true);
      geometries.push(collarGeo, outerGeo, innerGeo, coreGeo, shroudGeo);

      const collar = new THREE.Mesh(collarGeo, mats.brushedTitanium);
      collar.position.y = 0.5;
      collar.castShadow = true;
      group.add(collar);

      const ramOuterRing = new THREE.Mesh(outerGeo, mats.brushedTitanium);
      ramOuterRing.position.y = 1.32;
      ramOuterRing.rotation.x = Math.PI * 0.18;
      ramOuterRing.castShadow = true;
      expandGroup.add(ramOuterRing);

      const ramInnerRing = new THREE.Mesh(innerGeo, mats.tier1Glow);
      ramInnerRing.position.y = 1.32;
      ramInnerRing.rotation.y = Math.PI * 0.35;
      expandGroup.add(ramInnerRing);

      const ramCore = new THREE.Mesh(coreGeo, mats.tier1Glow);
      ramCore.position.y = 1.32;
      expandGroup.add(ramCore);

      const shroud = new THREE.Mesh(shroudGeo, mats.glassShroud);
      shroud.position.y = 1.32;
      shroud.renderOrder = 4;
      expandGroup.add(shroud);

      nodeRef.ramOuterRing = ramOuterRing;
      nodeRef.ramInnerRing = ramInnerRing;
      nodeRef.ramCore = ramCore;
    } else if (drive.driveType === 'SSD') {
      // Dual-Heatpipe NVMe / SATA SSD Module
      const sledGeo = new THREE.BoxGeometry(2.15, 0.15, 0.72);
      const pipeGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.25, 12);
      pipeGeo.rotateZ(Math.PI / 2);
      const blockGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
      const hoodGeo = createRoundedPlinthGeometry(2.25, 1.85, 0.18, 0.16);
      const finGeo = new THREE.BoxGeometry(1.9, 0.18, 0.07);
      geometries.push(sledGeo, pipeGeo, blockGeo, hoodGeo, finGeo);

      for (const zOff of [-0.46, 0.46]) {
        const sled = new THREE.Mesh(sledGeo, mats.matteHeatsink);
        sled.position.set(0, 0.54, zOff);
        sled.castShadow = true;
        group.add(sled);

        const pipe = new THREE.Mesh(pipeGeo, mats.copperPipe);
        pipe.position.set(0, 0.65, zOff);
        group.add(pipe);
      }

      const nvmeBlocks: THREE.Mesh[] = [];
      for (let ix = 0; ix < 4; ix++) {
        for (let iz = 0; iz < 2; iz++) {
          const blk = new THREE.Mesh(blockGeo, mats.tier2Glow);
          blk.position.set(-0.75 + ix * 0.5, 0.96, -0.3 + iz * 0.6);
          blk.castShadow = true;
          group.add(blk);
          nvmeBlocks.push(blk);
        }
      }

      const hood = new THREE.Mesh(hoodGeo, mats.brushedTitanium);
      hood.position.y = 1.32;
      hood.castShadow = true;
      expandGroup.add(hood);

      for (let f = -2; f <= 2; f++) {
        const fin = new THREE.Mesh(finGeo, mats.matteHeatsink);
        fin.position.set(0, 1.62, f * 0.25);
        fin.castShadow = true;
        expandGroup.add(fin);
      }

      nodeRef.nvmeBlocks = nvmeBlocks;
    } else if (drive.driveType === 'HDD') {
      // 3.5" Spinning Magnetic Platter HDD + Actuator Arm
      const bayGeo = new THREE.BoxGeometry(2.15, 0.26, 1.95);
      const platterGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.06, 48);
      const hubGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.14, 24);
      const armGeo = new THREE.BoxGeometry(0.72, 0.06, 0.1);
      const lidRimGeo = createRoundedPlinthGeometry(2.25, 1.95, 0.1, 0.18);
      const ledGeo = new THREE.BoxGeometry(1.1, 0.06, 0.06);
      geometries.push(bayGeo, platterGeo, hubGeo, armGeo, lidRimGeo, ledGeo);

      const bay = new THREE.Mesh(bayGeo, mats.matteHeatsink);
      bay.position.y = 0.52;
      bay.castShadow = true;
      group.add(bay);

      const platter = new THREE.Mesh(platterGeo, mats.hddPlatter);
      platter.position.set(-0.12, 0.72, 0);
      platter.castShadow = true;
      group.add(platter);

      const hub = new THREE.Mesh(hubGeo, mats.brushedTitanium);
      hub.position.set(-0.12, 0.76, 0);
      group.add(hub);

      const armPivot = new THREE.Group();
      armPivot.position.set(0.72, 0.8, 0.56);
      const arm = new THREE.Mesh(armGeo, mats.copperPipe);
      arm.position.set(-0.34, 0, -0.18);
      arm.rotation.y = 0.45;
      armPivot.add(arm);
      group.add(armPivot);

      const lidRim = new THREE.Mesh(lidRimGeo, mats.glassShroud);
      lidRim.position.y = 1.05;
      expandGroup.add(lidRim);

      const led = new THREE.Mesh(ledGeo, mats.tier3Glow);
      led.position.set(0, 0.62, 0.99);
      group.add(led);

      nodeRef.hddPlatter = platter;
      nodeRef.hddArm = armPivot;
    } else {
      // USB Flash Drive Hardware Module
      const plugGeo = new THREE.BoxGeometry(0.56, 0.22, 0.64);
      const pinGeo = new THREE.BoxGeometry(0.42, 0.06, 0.46);
      const bodyGeo = new THREE.BoxGeometry(1.65, 0.46, 0.86);
      const ringGeo = new THREE.TorusGeometry(0.28, 0.06, 12, 32);
      geometries.push(plugGeo, pinGeo, bodyGeo, ringGeo);

      const plug = new THREE.Mesh(plugGeo, mats.brushedTitanium);
      plug.position.set(-0.92, 0.76, 0);
      plug.castShadow = true;
      expandGroup.add(plug);

      const pins = new THREE.Mesh(pinGeo, mats.goldPin);
      pins.position.set(-0.98, 0.76, 0);
      expandGroup.add(pins);

      const usbBody = new THREE.Mesh(bodyGeo, mats.usbBody);
      usbBody.position.set(0.16, 0.78, 0);
      usbBody.castShadow = true;
      expandGroup.add(usbBody);

      const beacon = new THREE.Mesh(ringGeo, mats.usbGlow);
      beacon.position.set(1.06, 0.78, 0);
      beacon.rotation.y = Math.PI / 2;
      expandGroup.add(beacon);

      nodeRef.usbBeacon = beacon;
    }

    // Layer-1 Invisible Hit Proxy
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    localDisposables.push(proxyMat);
    const proxy = new THREE.Mesh(hitGeo, proxyMat);
    proxy.position.set(pos.x, 1.15, pos.z);
    proxy.layers.set(1);
    proxy.userData.driveId = drive.id;
    hitProxies.push(proxy);

    root.add(group, proxy);
    driveNodes.push(nodeRef);
  }

  // Conduits from Virtual RAM/NVMe Drive to every Physical Drive
  const conduits: ConduitLink[] = [];
  const vPos = virtualDrive ? positions.get(virtualDrive.id) : undefined;
  if (vPos) {
    for (const d of physicalDrives) {
      const pPos = positions.get(d.id);
      if (!pPos) continue;
      const mid = new THREE.Vector3(
        (vPos.x + pPos.x) * 0.5,
        1.15 + Math.abs(pPos.x) * 0.05,
        (vPos.z + pPos.z) * 0.5,
      );
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(vPos.x, 0.72, vPos.z + 0.55),
        mid,
        new THREE.Vector3(pPos.x, 0.68, pPos.z - 0.55),
      ]);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.065, 10, false);
      geometries.push(tubeGeo);
      const tube = new THREE.Mesh(tubeGeo, mats.conduitPipe);
      root.add(tube);

      const colorHex =
        d.driveType === 'SSD' ? 0x34d399 : d.driveType === 'HDD' ? 0xfbbf24 : 0xc084fc;
      conduits.push({
        driveId: d.id,
        curve,
        speedScale: Math.max(0.2, Math.min(1.6, d.writeSpeedMbps / 2200)),
        color: new THREE.Color(colorHex),
      });
    }
  }

  const packetsPerConduit = 10;
  const packetCount = Math.max(1, conduits.length * packetsPerConduit);
  const packetGeo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
  geometries.push(packetGeo);
  const packetMesh = new THREE.InstancedMesh(packetGeo, mats.packetRam, packetCount);
  packetMesh.frustumCulled = false;

  conduits.forEach((c, cIdx) => {
    for (let k = 0; k < packetsPerConduit; k++) {
      packetMesh.setColorAt(cIdx * packetsPerConduit + k, c.color);
    }
  });
  if (packetMesh.instanceColor) packetMesh.instanceColor.needsUpdate = true;
  if (conduits.length > 0) {
    root.add(packetMesh);
  }

  return {
    root,
    driveNodes,
    conduits,
    packetMesh,
    packetCount,
    hitProxies,
    updateTelemetry: (nextDrives: ConnectedDrive[], nextSelectedDriveId: string | null) => {
      const byId = new Map(nextDrives.map((d) => [d.id, d]));
      for (const node of driveNodes) {
        const nextDrive = byId.get(node.drive.id);
        if (!nextDrive) continue;
        node.drive = nextDrive;
        const isSelected = nextDrive.id === nextSelectedDriveId;
        const nextSig = oledSignature(nextDrive, isSelected);
        if (nextSig !== node.lastOledSig) {
          node.lastOledSig = nextSig;
          updateDriveOledTexture(node.oledTex, nextDrive, isSelected);
        }
      }
      for (const conduit of conduits) {
        const nextDrive = byId.get(conduit.driveId);
        if (nextDrive) {
          conduit.speedScale = Math.max(0.2, Math.min(1.6, nextDrive.writeSpeedMbps / 2200));
        }
      }
    },
    dispose: () => {
      packetMesh.dispose();
      geometries.forEach((g) => g.dispose());
      localDisposables.forEach((d) => d.dispose());
    },
  };
}
