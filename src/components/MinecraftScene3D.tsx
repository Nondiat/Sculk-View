import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AcousticRipple,
  BotPlayer,
  CompassSettings,
  ComputedMarker,
  PlayerPosition,
} from '../types/compass';
import {
  computeBearingAndDistance,
  computeFocusEffectiveFov,
  getEffectiveFov,
  shortestSignedAngle,
} from '../utils/compassMath';
import { createMinecraftWorldTextures, createPlayerFaceTexture } from '../utils/sculkTextures';
import { getGroundHeightAt } from '../utils/terrainHeight';

interface MinecraftScene3DProps {
  selfPos: PlayerPosition;
  cameraYaw: number;
  cameraPitch: number;
  thirdPerson: boolean;
  bots: BotPlayer[];
  markers: ComputedMarker[];
  ripples: AcousticRipple[];
  settings: CompassSettings;
  botsMoving: boolean;
  focusProgress?: number;
}

interface ProjectedTag {
  id: string;
  xPct: number;
  yPct: number;
  name: string;
  color: string;
  distance: number;
  tracked: boolean;
  inFovOcclusion: boolean;
  scale: number;
}

interface PlayerRig {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  faceTex: THREE.CanvasTexture;
  phase: number;
}

// Pre-allocated math helpers (Zero GC in render loop)
const _projVec = new THREE.Vector3();
const _dummyMatrix = new THREE.Matrix4();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookOffset = new THREE.Vector3();

function createPlayerRig(skinColor: string, hairColor: string): PlayerRig {
  const group = new THREE.Group();
  const faceTex = createPlayerFaceTexture(skinColor, hairColor);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72, metalness: 0.05 });
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.65, metalness: 0.05 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.85, metalness: 0.04 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.6, metalness: 0.12 });
  const limbMat = new THREE.MeshStandardMaterial({ color: '#14222D', roughness: 0.78, metalness: 0.08 });

  const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const headMaterials = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
  const head = new THREE.Mesh(headGeo, headMaterials);
  head.position.set(0, 1.55, 0);
  head.castShadow = true;
  group.add(head);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.75, 0.26), torsoMat);
  torso.position.set(0, 0.95, 0);
  torso.castShadow = true;
  group.add(torso);

  const armGeo = new THREE.BoxGeometry(0.22, 0.72, 0.22);
  armGeo.translate(0, -0.32, 0);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.37, 1.28, 0);
  leftArm.castShadow = true;
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.37, 1.28, 0);
  rightArm.castShadow = true;
  group.add(rightArm);

  const legGeo = new THREE.BoxGeometry(0.24, 0.58, 0.24);
  legGeo.translate(0, -0.29, 0);
  const leftLeg = new THREE.Mesh(legGeo, limbMat);
  leftLeg.position.set(-0.13, 0.58, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, limbMat);
  rightLeg.position.set(0.13, 0.58, 0);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  return { group, leftArm, rightArm, leftLeg, rightLeg, faceTex, phase: Math.random() * Math.PI * 2 };
}

export const MinecraftScene3D: React.FC<MinecraftScene3DProps> = ({
  selfPos,
  cameraYaw,
  cameraPitch,
  thirdPerson,
  bots,
  markers,
  ripples,
  settings,
  botsMoving,
  focusProgress = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);

  // Mutable live refs so React updates never rebuild the WebGL scene
  const liveRef = useRef({
    selfPos,
    cameraYaw,
    cameraPitch,
    thirdPerson,
    bots,
    markers,
    ripples,
    settings,
    botsMoving,
    focusProgress,
  });
  liveRef.current = {
    selfPos,
    cameraYaw,
    cameraPitch,
    thirdPerson,
    bots,
    markers,
    ripples,
    settings,
    botsMoving,
    focusProgress,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060d14);
    scene.fog = new THREE.FogExp2(0x060d14, 0.012);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(getEffectiveFov(liveRef.current.settings), width / height, 0.15, 220);

    // 3-point Deep Dark + Moonlight lighting rig
    const hemiLight = new THREE.HemisphereLight(0x28556e, 0x071018, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xcbe8f7, 1.35);
    keyLight.position.set(26, 48, 22);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 120;
      const d = 48;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x14b8a6, 0.55);
    rimLight.position.set(-30, 18, -32);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createMinecraftWorldTextures(maxAniso);

    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const deepslateMat = new THREE.MeshStandardMaterial({
      map: textures.deepslate,
      roughness: 0.88,
      metalness: 0.08,
    });
    const sculkMat = new THREE.MeshStandardMaterial({
      map: textures.sculkTop,
      roughness: 0.58,
      metalness: 0.18,
      emissive: new THREE.Color(0x064e5b),
      emissiveIntensity: 0.35,
    });
    const brickMat = new THREE.MeshStandardMaterial({
      map: textures.deepslateBrick,
      roughness: 0.78,
      metalness: 0.12,
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      map: textures.lanternGlow,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      map: textures.sculkCrystal,
      emissive: new THREE.Color(0x14b8a6),
      emissiveIntensity: 0.7,
      roughness: 0.28,
      metalness: 0.2,
    });

    const deepslatePositions: THREE.Vector3[] = [];
    const sculkPositions: THREE.Vector3[] = [];
    const brickPositions: THREE.Vector3[] = [];
    const lanternPositions: THREE.Vector3[] = [];
    const crystalPositions: THREE.Vector3[] = [];

    for (let x = -56; x <= 56; x += 2) {
      for (let z = -56; z <= 56; z += 2) {
        const dist = Math.hypot(x, z);
        if (dist > 58) continue;
        const h = getGroundHeightAt(x, z);

        const patchSeed = Math.abs(Math.sin(x * 13.7 + z * 29.3));
        const isSculk = dist > 5 && (patchSeed > 0.72 || Math.abs(dist - 18) < 2.2 || Math.abs(dist - 44) < 1.5);
        const pos = new THREE.Vector3(x, h - 0.5, z);
        if (isSculk) {
          sculkPositions.push(pos);
        } else {
          deepslatePositions.push(pos);
        }

        if (patchSeed > 0.94 && dist > 10 && dist < 44) {
          crystalPositions.push(new THREE.Vector3(x, h + 0.35, z));
        }
      }
    }

    const pillarCoords: [number, number, number][] = [
      [-14, -14, 6],
      [14, -14, 6],
      [-14, 14, 5],
      [14, 14, 5],
      [0, -24, 8],
      [-26, 4, 7],
      [26, -6, 7],
      [6, 28, 6],
      [-32, -24, 9],
      [32, 24, 9],
      [0, 42, 7],
      [-38, 12, 8],
    ];

    for (const [px, pz, tall] of pillarCoords) {
      const baseH = getGroundHeightAt(px, pz);
      for (let y = 0; y < tall; y++) {
        brickPositions.push(new THREE.Vector3(px, baseH + 0.5 + y, pz));
      }
      lanternPositions.push(new THREE.Vector3(px, baseH + 0.5 + tall, pz));
    }

    for (let bx = -12; bx <= 12; bx += 2) {
      brickPositions.push(new THREE.Vector3(bx, 6.5, -14));
      if (Math.abs(bx) % 6 === 0) {
        lanternPositions.push(new THREE.Vector3(bx, 7.5, -14));
      }
    }

    const ceilingSpireCoords: [number, number][] = [
      [-20, -28],
      [22, -26],
      [-24, 24],
      [24, 22],
      [0, 0],
      [-8, -36],
      [12, 36],
    ];
    for (const [sx, sz] of ceilingSpireCoords) {
      for (let sy = 18; sy <= 23; sy++) {
        brickPositions.push(new THREE.Vector3(sx, sy, sz));
      }
      lanternPositions.push(new THREE.Vector3(sx, 17, sz));
    }

    const patchGeo = new THREE.BoxGeometry(2, 1.6, 2);
    const deepslateMesh = new THREE.InstancedMesh(patchGeo, deepslateMat, deepslatePositions.length);
    deepslateMesh.receiveShadow = !isSoftwareGl;
    deepslatePositions.forEach((p, idx) => {
      _dummyMatrix.makeTranslation(p.x, p.y - 0.3, p.z);
      deepslateMesh.setMatrixAt(idx, _dummyMatrix);
    });
    deepslateMesh.instanceMatrix.needsUpdate = true;
    deepslateMesh.computeBoundingSphere();
    scene.add(deepslateMesh);

    const sculkMesh = new THREE.InstancedMesh(patchGeo, sculkMat, sculkPositions.length);
    sculkMesh.receiveShadow = !isSoftwareGl;
    sculkPositions.forEach((p, idx) => {
      _dummyMatrix.makeTranslation(p.x, p.y - 0.28, p.z);
      sculkMesh.setMatrixAt(idx, _dummyMatrix);
    });
    sculkMesh.instanceMatrix.needsUpdate = true;
    sculkMesh.computeBoundingSphere();
    scene.add(sculkMesh);

    const pillarGeo = new THREE.BoxGeometry(1.5, 1, 1.5);
    const brickMesh = new THREE.InstancedMesh(pillarGeo, brickMat, brickPositions.length);
    brickMesh.castShadow = !isSoftwareGl;
    brickMesh.receiveShadow = !isSoftwareGl;
    brickPositions.forEach((p, idx) => {
      _dummyMatrix.makeTranslation(p.x, p.y, p.z);
      brickMesh.setMatrixAt(idx, _dummyMatrix);
    });
    brickMesh.instanceMatrix.needsUpdate = true;
    brickMesh.computeBoundingSphere();
    scene.add(brickMesh);

    const lanternGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
    const lanternMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternPositions.length);
    lanternPositions.forEach((p, idx) => {
      _dummyMatrix.makeTranslation(p.x, p.y, p.z);
      lanternMesh.setMatrixAt(idx, _dummyMatrix);
    });
    lanternMesh.instanceMatrix.needsUpdate = true;
    lanternMesh.computeBoundingSphere();
    scene.add(lanternMesh);

    const crystalGeo = new THREE.BoxGeometry(0.45, 0.9, 0.45);
    const crystalMesh = new THREE.InstancedMesh(crystalGeo, crystalMat, Math.max(1, crystalPositions.length));
    crystalPositions.forEach((p, idx) => {
      _dummyMatrix.makeTranslation(p.x, p.y, p.z);
      crystalMesh.setMatrixAt(idx, _dummyMatrix);
    });
    crystalMesh.count = crystalPositions.length;
    crystalMesh.instanceMatrix.needsUpdate = true;
    crystalMesh.computeBoundingSphere();
    scene.add(crystalMesh);

    // Subtle ground ring showing current hearing radius around observer
    const ring44Geo = new THREE.RingGeometry(43.8, 44.12, 72);
    ring44Geo.rotateX(-Math.PI / 2);
    const ring44Mat = new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const ring44 = new THREE.Mesh(ring44Geo, ring44Mat);
    ring44.position.y = 0.08;
    scene.add(ring44);

    // Deep-dark ambient spores overhead
    const sporeCount = 120;
    const sporePositions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      sporePositions[i * 3] = (Math.random() - 0.5) * 90;
      sporePositions[i * 3 + 1] = 2 + Math.random() * 24;
      sporePositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePositions, 3));
    const sporeMat = new THREE.PointsMaterial({
      color: 0x67e8f9,
      size: 0.28,
      transparent: true,
      opacity: 0.65,
    });
    const spores = new THREE.Points(sporeGeo, sporeMat);
    scene.add(spores);

    const selfRig = createPlayerRig('#22D3EE', '#0E7490');
    scene.add(selfRig.group);
    let prevSelfX = liveRef.current.selfPos.x;
    let prevSelfZ = liveRef.current.selfPos.z;

    const botRigs = new Map<string, PlayerRig>();
    const prevBotPos = new Map<string, { x: number; z: number }>();

    const rippleMeshes = new Map<string, THREE.Mesh>();
    const sharedRippleGeo = new THREE.RingGeometry(0.7, 1.0, 40);
    sharedRippleGeo.rotateX(-Math.PI / 2);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let disposed = false;
    let frameId = 0;
    let lastTickMs = performance.now();
    let lastOverlayPushMs = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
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

      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTickMs) / 1000);
      lastTickMs = now;

      const state = liveRef.current;
      const { x: sx, y: sy, z: sz } = state.selfPos;
      const focusP = state.focusProgress ?? 0;

      const desiredFov = computeFocusEffectiveFov(state.settings, focusP);
      const verticalFov = THREE.MathUtils.clamp(desiredFov * 0.72, 26, 92);
      if (Math.abs(camera.fov - verticalFov) > 0.05) {
        camera.fov = verticalFov;
        camera.updateProjectionMatrix();
      }

      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = 0.012 - 0.004 * focusP;
      }

      const hrMult = 1 + 2 * focusP;
      const hrScale = (state.settings.hearingRadius * hrMult) / 44;
      ring44.scale.set(hrScale, 1, hrScale);
      ring44.position.set(sx, sy + 0.08, sz);
      ring44Mat.opacity = 0.22 + 0.2 * focusP;

      const yawRad = THREE.MathUtils.degToRad(-state.cameraYaw);
      const pitchRad = THREE.MathUtils.degToRad(-state.cameraPitch);

      // Animate self F5 rig
      const selfStep = Math.hypot(sx - prevSelfX, sz - prevSelfZ);
      prevSelfX = sx;
      prevSelfZ = sz;
      selfRig.group.position.set(sx, sy, sz);
      selfRig.group.rotation.y = THREE.MathUtils.degToRad(-state.cameraYaw + 180);

      if (selfStep > 0.002) {
        selfRig.phase += selfStep * 3.8;
        const swing = Math.sin(selfRig.phase) * 0.68;
        selfRig.leftArm.rotation.x = swing;
        selfRig.rightArm.rotation.x = -swing;
        selfRig.leftLeg.rotation.x = -swing * 0.85;
        selfRig.rightLeg.rotation.x = swing * 0.85;
      } else {
        selfRig.leftArm.rotation.x *= 0.84;
        selfRig.rightArm.rotation.x *= 0.84;
        selfRig.leftLeg.rotation.x *= 0.84;
        selfRig.rightLeg.rotation.x *= 0.84;
      }

      if (state.thirdPerson) {
        selfRig.group.visible = true;
        _camEuler.set(pitchRad, yawRad, 0, 'YXZ');
        _lookOffset.set(0, 0, 5.2).applyEuler(_camEuler);
        const camY = Math.max(sy + 0.35, sy + 1.7 + _lookOffset.y);
        camera.position.set(sx + _lookOffset.x, camY, sz + _lookOffset.z);
        camera.lookAt(sx, sy + 1.35, sz);
      } else {
        selfRig.group.visible = false;
        camera.position.set(sx, sy + 1.65, sz);
        camera.rotation.set(pitchRad, yawRad, 0, 'YXZ');
      }

      camera.updateMatrixWorld();

      spores.rotation.y += dt * 0.015;

      // Sync bot 3D rigs
      const activeIds = new Set<string>();
      for (const bot of state.bots) {
        activeIds.add(bot.id);
        let rig = botRigs.get(bot.id);
        if (!rig) {
          rig = createPlayerRig(bot.color, bot.hairColor);
          scene.add(rig.group);
          botRigs.set(bot.id, rig);
        }

        const gy = getGroundHeightAt(bot.x, bot.z);
        rig.group.position.set(bot.x, gy, bot.z);

        const prev = prevBotPos.get(bot.id);
        if (prev) {
          const dx = bot.x - prev.x;
          const dz = bot.z - prev.z;
          const stepDist = Math.hypot(dx, dz);
          if (stepDist > 0.002) {
            const targetRot = Math.atan2(dx, dz);
            rig.group.rotation.y = targetRot;
            rig.phase += stepDist * 3.8;
            const swing = Math.sin(rig.phase) * 0.62;
            rig.leftArm.rotation.x = swing;
            rig.rightArm.rotation.x = -swing;
            rig.leftLeg.rotation.x = -swing * 0.85;
            rig.rightLeg.rotation.x = swing * 0.85;
          } else {
            rig.leftArm.rotation.x *= 0.85;
            rig.rightArm.rotation.x *= 0.85;
            rig.leftLeg.rotation.x *= 0.85;
            rig.rightLeg.rotation.x *= 0.85;
          }
        }
        prevBotPos.set(bot.id, { x: bot.x, z: bot.z });
      }

      for (const [id, rig] of botRigs.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(rig.group);
          rig.faceTex.dispose();
          botRigs.delete(id);
        }
      }

      // Sync 3D acoustic ground ripples
      const activeRippleIds = new Set<string>();
      for (const ripple of state.ripples) {
        activeRippleIds.add(ripple.id);
        let rMesh = rippleMeshes.get(ripple.id);
        if (!rMesh) {
          const rMat = new THREE.MeshBasicMaterial({
            color: ripple.heard ? ripple.color : '#F59E0B',
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
          });
          rMesh = new THREE.Mesh(sharedRippleGeo, rMat);
          const gy = getGroundHeightAt(ripple.x, ripple.z);
          rMesh.position.set(ripple.x, gy + 0.14, ripple.z);
          rMesh.userData.bornAt = now;
          scene.add(rMesh);
          rippleMeshes.set(ripple.id, rMesh);
        }
        const age = Math.min(1, (now - (rMesh.userData.bornAt as number)) / 950);
        const s = 0.6 + age * 4.5;
        rMesh.scale.set(s, 1, s);
        (rMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - age) * 0.85);
      }

      for (const [id, mesh] of rippleMeshes.entries()) {
        if (!activeRippleIds.has(id)) {
          scene.remove(mesh);
          (mesh.material as THREE.Material).dispose();
          rippleMeshes.delete(id);
        }
      }

      renderer.render(scene, camera);

      if (now - lastOverlayPushMs > 32) {
        lastOverlayPushMs = now;
        const markerMap = new Map(state.markers.map((m) => [m.bot.id, m]));
        const halfFov = desiredFov / 2;

        const nextTags: ProjectedTag[] = [];
        for (const bot of state.bots) {
          const gy = getGroundHeightAt(bot.x, bot.z);
          _projVec.set(bot.x, gy + 2.35, bot.z);
          _projVec.project(camera);

          if (_projVec.z >= 1 || _projVec.z < -1) continue;
          const xPct = (_projVec.x * 0.5 + 0.5) * 100;
          const yPct = (-_projVec.y * 0.5 + 0.5) * 100;
          if (xPct < -12 || xPct > 112 || yPct < -12 || yPct > 112) continue;

          const { bearing, distance } = computeBearingAndDistance(bot.x, bot.z, sx, sz);
          const deltaYaw = shortestSignedAngle(bearing, state.cameraYaw);
          const inFovOcclusion = state.settings.fovOcclusionEnabled && Math.abs(deltaYaw) <= halfFov;
          const isDistantIps =
            distance >= state.settings.resetDistance && (markerMap.has(bot.id) || focusP > 0.1);

          nextTags.push({
            id: bot.id,
            xPct,
            yPct,
            name: isDistantIps ? 'ИПС' : bot.name,
            color: isDistantIps ? '#67E8F9' : bot.color,
            distance,
            tracked: markerMap.has(bot.id),
            inFovOcclusion,
            scale: Math.max(0.68, Math.min(1.08, 22 / Math.max(8, distance))),
          });
        }
        setProjectedTags(nextTags);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();

      blockGeo.dispose();
      patchGeo.dispose();
      pillarGeo.dispose();
      lanternGeo.dispose();
      crystalGeo.dispose();
      ring44Geo.dispose();
      sporeGeo.dispose();
      sharedRippleGeo.dispose();

      deepslateMat.dispose();
      sculkMat.dispose();
      brickMat.dispose();
      lanternMat.dispose();
      crystalMat.dispose();
      ring44Mat.dispose();
      sporeMat.dispose();

      textures.deepslate.dispose();
      textures.sculkTop.dispose();
      textures.deepslateBrick.dispose();
      textures.lanternGlow.dispose();
      textures.sculkCrystal.dispose();
      textures.skyBackdrop.dispose();

      selfRig.faceTex.dispose();
      for (const rig of botRigs.values()) {
        rig.faceTex.dispose();
      }
      for (const m of rippleMeshes.values()) {
        (m.material as THREE.Material).dispose();
      }

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Projected 3D player nametags only (no floating world cardinal arrows) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {projectedTags.map((tag) => (
          <div
            key={tag.id}
            className="absolute -translate-x-1/2 -translate-y-full px-2 py-0.5 rounded bg-[#05090E]/85 border border-[#22D3EE]/25 text-center whitespace-nowrap"
            style={{
              left: `${tag.xPct}%`,
              top: `${tag.yPct}%`,
              transform: `translate(-50%, -100%) scale(${tag.scale})`,
            }}
          >
            <div className="font-mono text-[11px] font-semibold" style={{ color: tag.color }}>
              {tag.name} · {Math.round(tag.distance)}м
            </div>
            <div className="text-[9px] text-[#8DAAB6]">
              {tag.tracked
                ? tag.inFovOcclusion
                  ? 'В FOV — скрыт с компаса'
                  : 'Отслеживается компасом'
                : 'Игрок в мире (без звука)'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
