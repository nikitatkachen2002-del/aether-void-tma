import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { micAnalyzer } from '../utils/micAnalyzer.js';
import { quantumNetwork } from '../utils/quantumSync.js';
import { METAVERSE_WORLDS } from '../data/philosophy.js';

// ============================================================================
// 1. GLSL-ШЕЙДЕР ЦЕНТРАЛЬНОГО ЯДРА СИНГУЛЯРНОСТИ
// ============================================================================
const refractionVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uShatter;
  uniform float uAudioBass;
  uniform float uAudioMid;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;

    float wave = sin(position.x * 3.4 + uTime * 1.6) *
                 cos(position.y * 3.4 + uTime * 1.3) *
                 sin(position.z * 3.4 + uTime * 1.1);

    float audioPulse = sin(length(position) * 5.0 - uTime * 4.0) * (uAudioBass * 0.42 + uAudioMid * 0.22);
    float fracture = sin(dot(position, vec3(7.0, 11.0, 5.0)) + uTime * 3.0);
    float disp = wave * (0.04 + uShatter * 0.24) + fracture * (uShatter * 0.28) + audioPulse;

    vec3 displacedPosition = position + normal * disp;
    vec4 mvPosition = modelViewMatrix * vec4(displacedPosition, 1.0);

    vViewPosition = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const refractionFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uShatter;
  uniform float uOpacity;
  uniform float uAudioVolume;
  uniform vec3 uColorPrimary;
  uniform vec3 uColorSecondary;
  uniform vec3 uColorDispersion;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPos;

  float causticField(vec3 p) {
    vec3 i = sin(p * 2.4 + uTime * 0.85);
    vec3 j = cos(p.yzx * 3.1 - uTime * 0.65);
    return pow(abs(dot(i, j)) * 0.35, 2.2);
  }

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);

    float ndotv = clamp(dot(viewDir, normal), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.5);

    vec3 refrR = refract(-viewDir, normal, 1.0 / (1.12 + uAudioVolume * 0.06));
    vec3 refrG = refract(-viewDir, normal, 1.0 / 1.19);
    vec3 refrB = refract(-viewDir, normal, 1.0 / (1.27 + uAudioVolume * 0.08));

    float cR = causticField(refrR * 2.6 + vLocalPos * 0.8);
    float cG = causticField(refrG * 2.6 + vLocalPos * 0.8);
    float cB = causticField(refrB * 2.6 + vLocalPos * 0.8);

    vec3 refractedLight = vec3(cR, cG, cB) * (1.45 + uAudioVolume * 1.2);
    vec3 baseGlass = mix(uColorPrimary, uColorSecondary, cG * 1.2 + 0.2) * 0.42;

    vec3 grid = abs(fract(vLocalPos * 2.5 - 0.5) - 0.5);
    float dGrid = min(min(grid.x, grid.y), grid.z);
    float lattice = (1.0 - smoothstep(0.0, 0.045, dGrid)) * (0.18 + uShatter * 0.95 + uAudioVolume * 0.7);

    vec3 lightDir = normalize(vec3(0.6, 0.8, 1.0));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 48.0);

    vec3 rimGlow = mix(uColorSecondary, uColorDispersion, fresnel) * fresnel * (1.85 + uShatter * 1.4 + uAudioVolume);
    vec3 latticeGlow = uColorSecondary * lattice * 1.5;
    vec3 finalColor = baseGlass + refractedLight + rimGlow + latticeGlow + vec3(spec * 1.3);

    float alpha = clamp((0.32 + fresnel * 0.68 + lattice * 0.4) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// ============================================================================
// 2. ГРАВИТАЦИОННАЯ ЛИНЗА ЧЁРНОЙ ДЫРЫ (GRAVITATIONAL LENSING POST-FX)
// ============================================================================
const gravitationalLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uStrength: { value: 0.0 },
    uAspect: { value: 1.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uStrength;
    uniform float uAspect;

    varying vec2 vUv;

    void main() {
      if (uStrength <= 0.002) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 delta = vUv - uCenter;
      delta.x *= uAspect;
      float dist = length(delta);

      float pull = uStrength * 0.028 / max(dist, 0.045);
      pull *= smoothstep(0.62, 0.02, dist);

      vec2 dir = delta / max(dist, 0.0001);
      vec2 swirl = vec2(-dir.y, dir.x) * (uStrength * 0.05 * smoothstep(0.3, 0.0, dist));
      vec2 offset = (dir * pull + swirl);
      offset.x /= uAspect;

      vec2 warpedUv = clamp(vUv - offset, 0.001, 0.999);
      vec4 col = texture2D(tDiffuse, warpedUv);

      float ring = exp(-pow((dist - 0.095) * 28.0, 2.0)) * uStrength * 0.34;
      col.rgb += vec3(0.55, 0.68, 1.0) * ring;

      gl_FragColor = col;
    }
  `
};

// ============================================================================
// 3. GPU-ШЕЙДЕР ДЛЯ 2400 КВАНТОВЫХ ЧАСТИЦ (100% НА GPU — 0 ФРИЗОВ!)
// ============================================================================
const gpuParticleVertexShader = /* glsl */ `
  attribute vec3 aCrystal;
  attribute vec3 aSphere;
  attribute vec3 aTorus;
  attribute vec3 aFlower;
  attribute vec3 aHelix;
  attribute vec3 aBlackHole;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uAudioBass;
  uniform float uAudioTreble;
  uniform float uEntropy;
  uniform float uShock;
  uniform float uW0;
  uniform float uW1;
  uniform float uW2;
  uniform float uW3;
  uniform float uW4;
  uniform float uW5;

  varying float vSeed;
  varying float vAlpha;

  void main() {
    vSeed = aSeed;

    vec3 targetPos =
      aCrystal * uW0 +
      aSphere * uW1 +
      aTorus * uW2 +
      aFlower * uW3 +
      aHelix * uW4 +
      aBlackHole * uW5;

    float wave = sin(uTime * 1.5 + aSeed * 40.0) * (0.08 + uEntropy * 0.65);
    float pulse = 1.0 + uAudioBass * 0.32 + uShock * 0.35;
    vec3 finalPos = targetPos * pulse + vec3(wave, cos(uTime * 1.2 + aSeed * 25.0) * (0.08 + uEntropy * 0.5), wave * 0.7);

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    float dist = max(1.5, -mvPosition.z);

    float twinkle = 0.76 + 0.24 * sin(uTime * 2.4 + aSeed * 62.8);
    vAlpha = twinkle * clamp(10.5 / dist, 0.25, 1.0);

    float sizeBoost = 1.0 + uAudioTreble * 0.85;
    gl_PointSize = clamp((23.0 * sizeBoost * uPixelRatio) / dist, 1.5, 40.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const gpuParticleFragmentShader = /* glsl */ `
  uniform vec3 uColorPrimary;
  uniform vec3 uColorSecondary;

  varying float vSeed;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 24.0);
    float halo = smoothstep(0.5, 0.05, d) * 0.45;
    float intensity = core * 1.5 + halo;

    vec3 col = mix(uColorPrimary, uColorSecondary, vSeed);
    gl_FragColor = vec4(col * intensity, (core + halo) * vAlpha * 0.88);
  }
`;

const MAX_REMOTE_AVATARS = 32;
const MAX_ARENA_NODES = 12;

export default function VoidCanvas({
  screenMode = 'menu', // 'menu' | 'arena' | 'journey' | 'zen'
  activeGame = 'resonance',
  arenaFormat = 'mass',
  layer = 0,
  progress = 0,
  isHolding = false,
  geometryIdx = 0,
  palette,
  anonIdentity,
  entropy = 0.2,
  gyroEnabled = false,
  globalWaveTrigger = 0,
  onSelectWorldFrom3D,
  onTap,
  onSwipeDelta,
  onScoreChange,
  portalDomRefs,
  canvasRefOut
}) {
  const mountRef = useRef(null);

  const stateRef = useRef({
    screenMode,
    activeGame,
    arenaFormat,
    layer,
    progress,
    isHolding,
    geometryIdx,
    palette,
    anonIdentity,
    entropy,
    gyroEnabled
  });

  useEffect(() => {
    stateRef.current = {
      screenMode,
      activeGame,
      arenaFormat,
      layer,
      progress,
      isHolding,
      geometryIdx,
      palette,
      anonIdentity,
      entropy,
      gyroEnabled
    };
  }, [
    screenMode,
    activeGame,
    arenaFormat,
    layer,
    progress,
    isHolding,
    geometryIdx,
    palette,
    anonIdentity,
    entropy,
    gyroEnabled
  ]);

  const localPointerRef = useRef({ x: 0, y: 0, active: false });
  const playerPhysicsRef = useRef({ x: 0, y: -0.8, vx: 0, vy: 0, score: 0, shockwave: 0 });
  const gyroTargetRef = useRef({ x: 0, y: 0 });
  const touchStartRef = useRef({ x: 0, y: 0 });
  const waveShockRef = useRef(0);

  // Состояние объектов мини-игр (орбы, фотонный мяч, узлы созвездий)
  const gameNodesRef = useRef([]);
  const photonRef = useRef({ x: 0, y: 0, vx: 0.032, vy: 0.024 });
  const raycasterRef = useRef(new THREE.Raycaster());
  const portalMeshesRef = useRef([]);

  useEffect(() => {
    if (globalWaveTrigger > 0) {
      waveShockRef.current = 1.0;
    }
  }, [globalWaveTrigger]);

  // Сброс и генерация игровых объектов при входе в Арену
  useEffect(() => {
    if (screenMode !== 'arena') return;
    playerPhysicsRef.current = { x: 0, y: -1.1, vx: 0, vy: 0, score: 0, shockwave: 0 };
    photonRef.current = {
      x: 0,
      y: 0,
      vx: (Math.random() > 0.5 ? 1 : -1) * 0.032,
      vy: (Math.random() > 0.5 ? 1 : -1) * 0.025
    };

    const nodes = [];
    for (let i = 0; i < MAX_ARENA_NODES; i++) {
      const angle = (i / MAX_ARENA_NODES) * Math.PI * 2;
      const rad = activeGame === 'constellation' ? 1.55 : 0.8 + (i % 3) * 0.65;
      nodes.push({
        id: i,
        x: Math.cos(angle) * rad,
        y: Math.sin(angle) * rad * 1.25,
        vx: Math.cos(angle + 1.5) * 0.006,
        vy: Math.sin(angle + 1.5) * 0.006,
        active: true,
        lit: false
      });
    }
    gameNodesRef.current = nodes;
  }, [screenMode, activeGame, arenaFormat]);

  // Гироскоп устройства
  useEffect(() => {
    if (!gyroEnabled) {
      gyroTargetRef.current = { x: 0, y: 0 };
      return;
    }
    const handleOrientation = (e) => {
      if (e.gamma === null || e.beta === null) return;
      gyroTargetRef.current = {
        x: THREE.MathUtils.clamp(e.gamma / 35, -1, 1),
        y: THREE.MathUtils.clamp((e.beta - 45) / 35, -1, 1)
      };
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [gyroEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    // Оптимизация DPR до 1.75 для 100% отсутствия фризов на Retina-экранах
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040406);
    scene.fog = new THREE.FogExp2(0x040406, 0.038);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.z = 7.2;

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    if (canvasRefOut) {
      canvasRefOut.current = renderer.domElement;
    }

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);

    composer.addPass(new RenderPass(scene, camera));

    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.85, 0.55, 0.72);
    composer.addPass(bloomPass);

    const lensPass = new ShaderPass(gravitationalLensShader);
    lensPass.uniforms.uAspect.value = width / Math.max(1, height);
    composer.addPass(lensPass);

    composer.addPass(new OutputPass());

    // 1. Центральное ядро (Кристалл / Сингулярность)
    const coreGeo = new THREE.IcosahedronGeometry(1.55, 3);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: refractionVertexShader,
      fragmentShader: refractionFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uShatter: { value: 0 },
        uOpacity: { value: 0.9 },
        uAudioVolume: { value: 0 },
        uAudioBass: { value: 0 },
        uAudioMid: { value: 0 },
        uColorPrimary: { value: new THREE.Color(palette.primary) },
        uColorSecondary: { value: new THREE.Color(palette.secondary) },
        uColorDispersion: { value: new THREE.Color(palette.dispersion) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // 2. Астральные Порталы Главного Меню (3D-проекционная метавселенная)
    const portalGroup = new THREE.Group();
    scene.add(portalGroup);

    const portalGeo = new THREE.OctahedronGeometry(0.46, 1);
    const portalRingGeo = new THREE.RingGeometry(0.58, 0.63, 32);
    const portalMeshes = [];
    const portalBeamPositions = new Float32Array(METAVERSE_WORLDS.length * 6);
    const portalBeamGeo = new THREE.BufferGeometry();
    portalBeamGeo.setAttribute('position', new THREE.BufferAttribute(portalBeamPositions, 3));
    const portalBeamMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending
    });
    const portalBeams = new THREE.LineSegments(portalBeamGeo, portalBeamMat);
    portalGroup.add(portalBeams);

    METAVERSE_WORLDS.forEach((world, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(world.color),
        wireframe: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending
      });
      const mesh = new THREE.Mesh(portalGeo, mat);
      mesh.position.set(world.pos3D[0], world.pos3D[1], world.pos3D[2]);
      mesh.userData = { worldId: world.id, index: idx };

      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(world.color),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending
      });
      const ring = new THREE.Mesh(portalRingGeo, ringMat);
      mesh.add(ring);

      portalGroup.add(mesh);
      portalMeshes.push(mesh);
    });
    portalMeshesRef.current = portalMeshes;

    // 3. Собственный Анонимный Астральный Аватар в Арене + Ударная Волна
    const myAvatarGroup = new THREE.Group();
    myAvatarGroup.visible = false;
    scene.add(myAvatarGroup);

    const myAvatarMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.primary),
      wireframe: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending
    });
    const myAvatarCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), myAvatarMat);
    myAvatarGroup.add(myAvatarCore);

    const myAuraMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.secondary),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending
    });
    const myAuraRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 32), myAuraMat);
    myAvatarGroup.add(myAuraRing);

    const shockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending
    });
    const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.54, 36), shockRingMat);
    myAvatarGroup.add(shockRing);

    // 4. InstancedMesh для ВСЕХ удалённых игроков (до 32 человек за 1 Draw Call — 0 лагов!)
    const remoteCoreGeo = new THREE.OctahedronGeometry(0.3, 1);
    const remoteCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending
    });
    const remoteInstancedCores = new THREE.InstancedMesh(
      remoteCoreGeo,
      remoteCoreMat,
      MAX_REMOTE_AVATARS
    );
    remoteInstancedCores.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    remoteInstancedCores.count = 0;
    scene.add(remoteInstancedCores);

    const remoteAuraGeo = new THREE.RingGeometry(0.39, 0.44, 24);
    const remoteAuraMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending
    });
    const remoteInstancedAuras = new THREE.InstancedMesh(
      remoteAuraGeo,
      remoteAuraMat,
      MAX_REMOTE_AVATARS
    );
    remoteInstancedAuras.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    remoteInstancedAuras.count = 0;
    scene.add(remoteInstancedAuras);

    // 5. Игровые объекты Арены (InstancedMesh сфер + Фотонное ядро + Лучи созвездий)
    const nodeGeo = new THREE.IcosahedronGeometry(0.18, 1);
    const nodeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending
    });
    const arenaNodesInstanced = new THREE.InstancedMesh(nodeGeo, nodeMat, MAX_ARENA_NODES);
    arenaNodesInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    arenaNodesInstanced.count = 0;
    scene.add(arenaNodesInstanced);

    const photonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 20, 20),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending
      })
    );
    photonMesh.visible = false;
    scene.add(photonMesh);

    const constellationLinePositions = new Float32Array(MAX_ARENA_NODES * 6);
    const constellationLineGeo = new THREE.BufferGeometry();
    constellationLineGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(constellationLinePositions, 3)
    );
    const constellationLines = new THREE.LineSegments(
      constellationLineGeo,
      new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending
      })
    );
    constellationLines.visible = false;
    constellationLines.frustumCulled = false;
    scene.add(constellationLines);

    // 6. GPU-система из 2400 частиц (все 6 геометрий зашиты в вершинные атрибуты)
    const count = 2400;
    const aCrystal = new Float32Array(count * 3);
    const aSphere = new Float32Array(count * 3);
    const aTorus = new Float32Array(count * 3);
    const aFlower = new Float32Array(count * 3);
    const aHelix = new Float32Array(count * 3);
    const aBlackHole = new Float32Array(count * 3);
    const aSeed = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const ratio = i / count;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      aSeed[i] = Math.random();

      const r = 2.6 + Math.random() * 5.0;
      aCrystal[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      aCrystal[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      aCrystal[i * 3 + 2] = r * Math.cos(phi);

      const sr = 2.35;
      aSphere[i * 3] = sr * Math.sin(phi) * Math.cos(theta);
      aSphere[i * 3 + 1] = sr * Math.sin(phi) * Math.sin(theta);
      aSphere[i * 3 + 2] = sr * Math.cos(phi);

      const u = ratio * Math.PI * 2 * 3;
      const v = ((i % 60) / 60) * Math.PI * 2;
      aTorus[i * 3] = (2.25 + 0.65 * Math.cos(v)) * Math.cos(u);
      aTorus[i * 3 + 1] = (2.25 + 0.65 * Math.cos(v)) * Math.sin(u);
      aTorus[i * 3 + 2] = 0.65 * Math.sin(v);

      const ringIdx = i % 7;
      const angleF = (i / (count / 7)) * Math.PI * 2;
      const ringRadius = 1.35;
      let cx = 0;
      let cy = 0;
      if (ringIdx > 0) {
        const sector = ((ringIdx - 1) * Math.PI) / 3;
        cx = Math.cos(sector) * ringRadius;
        cy = Math.sin(sector) * ringRadius;
      }
      aFlower[i * 3] = cx + Math.cos(angleF) * ringRadius;
      aFlower[i * 3 + 1] = cy + Math.sin(angleF) * ringRadius;
      aFlower[i * 3 + 2] = Math.sin(angleF * 3 + ringIdx) * 0.28;

      const strand = i % 2 === 0 ? 0 : Math.PI;
      const yH = (ratio - 0.5) * 6.2;
      const twist = ratio * Math.PI * 6 + strand;
      aHelix[i * 3] = Math.cos(twist) * 1.45;
      aHelix[i * 3 + 1] = yH;
      aHelix[i * 3 + 2] = Math.sin(twist) * 1.45;

      const diskAngle = ratio * Math.PI * 2 * 14 + Math.random() * 0.3;
      const diskRad = 1.25 + Math.pow(Math.random(), 1.6) * 3.4;
      aBlackHole[i * 3] = Math.cos(diskAngle) * diskRad;
      aBlackHole[i * 3 + 1] = (Math.random() - 0.5) * (0.28 / (diskRad * 0.6));
      aBlackHole[i * 3 + 2] = Math.sin(diskAngle) * diskRad;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(aCrystal, 3));
    particleGeo.setAttribute('aCrystal', new THREE.BufferAttribute(aCrystal, 3));
    particleGeo.setAttribute('aSphere', new THREE.BufferAttribute(aSphere, 3));
    particleGeo.setAttribute('aTorus', new THREE.BufferAttribute(aTorus, 3));
    particleGeo.setAttribute('aFlower', new THREE.BufferAttribute(aFlower, 3));
    particleGeo.setAttribute('aHelix', new THREE.BufferAttribute(aHelix, 3));
    particleGeo.setAttribute('aBlackHole', new THREE.BufferAttribute(aBlackHole, 3));
    particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));

    const particleMat = new THREE.ShaderMaterial({
      vertexShader: gpuParticleVertexShader,
      fragmentShader: gpuParticleFragmentShader,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uTime: { value: 0 },
        uAudioBass: { value: 0 },
        uAudioTreble: { value: 0 },
        uEntropy: { value: 0.2 },
        uShock: { value: 0 },
        uW0: { value: 1 },
        uW1: { value: 0 },
        uW2: { value: 0 },
        uW3: { value: 0 },
        uW4: { value: 0 },
        uW5: { value: 0 },
        uColorPrimary: { value: new THREE.Color(palette.primary) },
        uColorSecondary: { value: new THREE.Color(palette.secondary) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Предвыделенные объекты (Zero-GC в цикле рендера!)
    const scratchDummy = new THREE.Object3D();
    const scratchColor = new THREE.Color();
    const scratchProj = new THREE.Vector3();
    const targetPrim = new THREE.Color();
    const targetSec = new THREE.Color();
    const targetDisp = new THREE.Color();
    const weights = [1, 0, 0, 0, 0, 0];
    const targetWeights = [1, 0, 0, 0, 0, 0];

    let animId;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const {
        screenMode: mode,
        activeGame: game,
        arenaFormat: fmt,
        layer: curLayer,
        progress: curProg,
        isHolding: holding,
        geometryIdx: geoIdx,
        palette: pal,
        anonIdentity: iden,
        entropy: ent
      } = stateRef.current;

      const audio = micAnalyzer.getMetrics();
      waveShockRef.current *= 0.94;

      // Плавная интерполяция цветов
      targetPrim.set(pal.primary);
      targetSec.set(pal.secondary);
      targetDisp.set(pal.dispersion);

      coreMat.uniforms.uColorPrimary.value.lerp(targetPrim, 0.08);
      coreMat.uniforms.uColorSecondary.value.lerp(targetSec, 0.08);
      coreMat.uniforms.uColorDispersion.value.lerp(targetDisp, 0.08);
      particleMat.uniforms.uColorPrimary.value.lerp(targetPrim, 0.08);
      particleMat.uniforms.uColorSecondary.value.lerp(targetSec, 0.08);
      myAvatarMat.color.lerp(targetPrim, 0.12);
      myAuraMat.color.lerp(targetSec, 0.12);

      coreMat.uniforms.uTime.value = t;
      coreMat.uniforms.uAudioVolume.value = audio.volume;
      coreMat.uniforms.uAudioBass.value = audio.bass;
      coreMat.uniforms.uAudioMid.value = audio.mid;

      particleMat.uniforms.uTime.value = t;
      particleMat.uniforms.uAudioBass.value = audio.bass;
      particleMat.uniforms.uAudioTreble.value = audio.treble;
      particleMat.uniforms.uEntropy.value = mode === 'zen' ? ent : 0.14;
      particleMat.uniforms.uShock.value = waveShockRef.current;

      // Параллакс камеры от гироскопа
      const camX = gyroTargetRef.current.x * 1.25;
      const camY = gyroTargetRef.current.y * 1.05;
      camera.position.x += (camX - camera.position.x) * 0.06;
      camera.position.y += (camY - camera.position.y) * 0.06;
      camera.lookAt(0, 0, 0);

      // Гравитационная линза
      let targetLens = 0;
      if (mode === 'zen' && geoIdx === 5) {
        targetLens = 0.95 + audio.bass * 0.55;
        lensPass.uniforms.uCenter.value.set(0.5, 0.5);
      } else if (localPointerRef.current.active && mode !== 'menu') {
        targetLens = 0.45 + audio.volume * 0.4;
        lensPass.uniforms.uCenter.value.set(
          (localPointerRef.current.x + 1) * 0.5,
          (localPointerRef.current.y + 1) * 0.5
        );
      } else if (waveShockRef.current > 0.05) {
        targetLens = waveShockRef.current * 0.75;
        lensPass.uniforms.uCenter.value.set(0.5, 0.5);
      }
      lensPass.uniforms.uStrength.value += (targetLens - lensPass.uniforms.uStrength.value) * 0.1;

      bloomPass.strength +=
        (0.84 + audio.volume * 0.5 + waveShockRef.current * 0.55 - bloomPass.strength) * 0.08;

      // Определение целевой 3D-геометрии GPU-частиц
      for (let k = 0; k < 6; k++) targetWeights[k] = 0;
      if (mode === 'menu') {
        targetWeights[3] = 1; // Цветок Жизни в главном меню метавселенной
      } else if (mode === 'zen') {
        targetWeights[geoIdx] = 1;
      } else if (mode === 'arena') {
        targetWeights[game === 'constellation' ? 3 : game === 'pulse_ball' ? 2 : 1] = 1;
      } else {
        if (curLayer === 0) targetWeights[0] = 1;
        else if (curLayer === 1) targetWeights[1] = 1;
        else if (curLayer === 2) targetWeights[2] = 1;
        else if (curLayer === 3) targetWeights[3] = 1;
        else targetWeights[1] = 1;
      }

      for (let k = 0; k < 6; k++) {
        weights[k] += (targetWeights[k] - weights[k]) * 0.065;
      }
      particleMat.uniforms.uW0.value = weights[0];
      particleMat.uniforms.uW1.value = weights[1];
      particleMat.uniforms.uW2.value = weights[2];
      particleMat.uniforms.uW3.value = weights[3];
      particleMat.uniforms.uW4.value = weights[4];
      particleMat.uniforms.uW5.value = weights[5];

      // 1. Центральный Кристалл
      const showCrystal =
        mode === 'menu' ||
        (mode === 'zen' && geoIdx === 0) ||
        (mode === 'journey' && (curLayer === 0 || curLayer === 4));
      coreMesh.visible = showCrystal;
      if (showCrystal) {
        const shatter =
          mode === 'journey' && curLayer === 0
            ? Math.min(1, curProg / 8)
            : mode === 'zen'
            ? ent * 0.45
            : 0.08;
        coreMat.uniforms.uShatter.value += (shatter - coreMat.uniforms.uShatter.value) * 0.1;
        coreMat.uniforms.uOpacity.value = mode === 'menu' ? 0.68 : 0.85;
        const baseScale = mode === 'menu' ? 0.68 : 1.0;
        coreMesh.scale.setScalar(baseScale + shatter * 0.28 + audio.bass * 0.22);
        coreMesh.rotation.x = t * 0.24;
        coreMesh.rotation.y = t * 0.34;
      }

      // 2. Астральные Порталы Главного Меню (проекция на DOM без ре-рендера React!)
      portalGroup.visible = mode === 'menu';
      if (mode === 'menu') {
        const beamArr = portalBeamGeo.attributes.position.array;
        portalMeshes.forEach((mesh, idx) => {
          const w = METAVERSE_WORLDS[idx];
          const floatY = Math.sin(t * 1.4 + idx * 1.3) * 0.14;
          const floatX = Math.cos(t * 1.1 + idx * 1.7) * 0.08;
          mesh.position.set(w.pos3D[0] + floatX, w.pos3D[1] + floatY, w.pos3D[2]);
          mesh.rotation.y = t * 0.8 + idx;
          mesh.rotation.x = t * 0.5;

          beamArr[idx * 6] = 0;
          beamArr[idx * 6 + 1] = 0;
          beamArr[idx * 6 + 2] = 0;
          beamArr[idx * 6 + 3] = mesh.position.x;
          beamArr[idx * 6 + 4] = mesh.position.y;
          beamArr[idx * 6 + 5] = mesh.position.z;

          // Проецируем 3D позицию узла на экранные координаты для плавающих бейджей
          const domEl = portalDomRefs?.current?.[w.id];
          if (domEl) {
            scratchProj.copy(mesh.position);
            scratchProj.y -= 0.62;
            scratchProj.project(camera);
            const sx = (scratchProj.x * 0.5 + 0.5) * container.clientWidth;
            const sy = (-scratchProj.y * 0.5 + 0.5) * container.clientHeight;
            domEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, 0)`;
          }
        });
        portalBeamGeo.attributes.position.needsUpdate = true;
      }

      // 3. Мультиплеерная Арена (1v1 / 2v2 / Все вместе — 60 FPS без фризов)
      const isArena = mode === 'arena';
      myAvatarGroup.visible = isArena;
      photonMesh.visible = isArena && game === 'pulse_ball';
      constellationLines.visible = isArena && game === 'constellation';

      if (isArena) {
        const me = playerPhysicsRef.current;
        const targetX = localPointerRef.current.active ? localPointerRef.current.x * 2.55 : me.x;
        const targetY = localPointerRef.current.active ? localPointerRef.current.y * 3.4 : me.y;

        me.vx = (targetX - me.x) * 0.22;
        me.vy = (targetY - me.y) * 0.22;
        me.x += me.vx;
        me.y += me.vy;

        myAvatarGroup.position.set(me.x, me.y, 1.4);
        myAvatarCore.rotation.x = t * 1.8;
        myAvatarCore.rotation.y = t * 2.2;
        myAvatarCore.scale.setScalar(1 + audio.volume * 0.5);

        // Анимация ударной волны от тапа
        if (me.shockwave > 0.02) {
          me.shockwave *= 0.88;
          const swScale = 1 + (1 - me.shockwave) * 3.8;
          shockRing.scale.setScalar(swScale);
          shockRingMat.opacity = me.shockwave * 0.85;
        } else {
          shockRingMat.opacity = 0;
        }

        // Отправка позиции в сеть (throttled 30Hz внутри quantumNetwork)
        quantumNetwork.sendPlayerState({
          x: me.x / 2.55,
          y: me.y / 3.4,
          active: localPointerRef.current.active,
          color: pal.primary,
          shapeId: iden?.shapeId || 0,
          auraId: iden?.auraId || 0,
          anonCode: iden?.anonCode || 'SOUL',
          score: me.score
        });

        // Отрисовка всех удалённых игроков через InstancedMesh (1 draw call!)
        let idx = 0;
        for (const peer of quantumNetwork.peersMap.values()) {
          if (idx >= MAX_REMOTE_AVATARS) break;
          // Плавная интерполяция координат (убирает любые сетевые рывки)
          peer.x += (peer.targetX - peer.x) * 0.22;
          peer.y += (peer.targetY - peer.y) * 0.22;

          const wx = peer.x * 2.55;
          const wy = peer.y * 3.4;

          // Отталкивание от моей ударной волны
          if (me.shockwave > 0.4) {
            const dist = Math.hypot(wx - me.x, wy - me.y);
            if (dist < 1.6 && dist > 0.01) {
              peer.x += ((wx - me.x) / dist) * 0.08;
              peer.y += ((wy - me.y) / dist) * 0.08;
            }
          }

          scratchDummy.position.set(wx, wy, 1.4);
          scratchDummy.rotation.set(t * 1.6 + idx, t * 2.0, 0);
          scratchDummy.scale.setScalar(1);
          scratchDummy.updateMatrix();
          remoteInstancedCores.setMatrixAt(idx, scratchDummy.matrix);

          scratchDummy.rotation.set(0, 0, t + idx);
          scratchDummy.updateMatrix();
          remoteInstancedAuras.setMatrixAt(idx, scratchDummy.matrix);

          const peerColorHex =
            fmt === '2v2' ? (peer.team === 0 ? '#818cf8' : '#2dd4bf') : peer.color || '#38bdf8';
          scratchColor.set(peerColorHex);
          remoteInstancedCores.setColorAt(idx, scratchColor);
          remoteInstancedAuras.setColorAt(idx, scratchColor);
          idx++;
        }
        remoteInstancedCores.count = idx;
        remoteInstancedAuras.count = idx;
        if (idx > 0) {
          remoteInstancedCores.instanceMatrix.needsUpdate = true;
          remoteInstancedAuras.instanceMatrix.needsUpdate = true;
          if (remoteInstancedCores.instanceColor) remoteInstancedCores.instanceColor.needsUpdate = true;
          if (remoteInstancedAuras.instanceColor) remoteInstancedAuras.instanceColor.needsUpdate = true;
        }

        // Логика 3 мини-игр Арены
        const nodes = gameNodesRef.current;
        let visibleNodes = 0;

        if (game === 'resonance') {
          // ИГРА 1: Резонанс Сфер
          for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            n.x += n.vx + Math.sin(t + i) * 0.003;
            n.y += n.vy + Math.cos(t * 0.9 + i) * 0.003;
            if (Math.abs(n.x) > 2.3) n.vx *= -1;
            if (Math.abs(n.y) > 3.1) n.vy *= -1;

            if (Math.hypot(n.x - me.x, n.y - me.y) < 0.55) {
              me.score += 10;
              onScoreChange?.(me.score);
              n.x = (Math.random() - 0.5) * 4.2;
              n.y = (Math.random() - 0.5) * 5.6;
              quantumNetwork.sendGameEvent({ ev: 'orb', id: n.id, x: n.x, y: n.y });
            }

            scratchDummy.position.set(n.x, n.y, 1.4);
            scratchDummy.rotation.set(t + i, t * 0.7, 0);
            scratchDummy.scale.setScalar(1 + Math.sin(t * 4 + i) * 0.15);
            scratchDummy.updateMatrix();
            arenaNodesInstanced.setMatrixAt(visibleNodes, scratchDummy.matrix);
            scratchColor.set(i % 2 === 0 ? '#38bdf8' : '#e879f9');
            arenaNodesInstanced.setColorAt(visibleNodes, scratchColor);
            visibleNodes++;
          }
        } else if (game === 'pulse_ball') {
          // ИГРА 2: Квантовый Импульс (Фотонный шар)
          const ph = photonRef.current;
          ph.x += ph.vx;
          ph.y += ph.vy;
          ph.vx *= 0.992;
          ph.vy *= 0.992;

          if (Math.abs(ph.x) > 2.35) {
            ph.vx *= -1;
            ph.x = Math.sign(ph.x) * 2.35;
          }
          if (Math.abs(ph.y) > 3.35) {
            // Засчитываем резонансный импульс при попадании в верхнюю/нижнюю границу
            me.score += 25;
            onScoreChange?.(me.score);
            ph.vy *= -0.9;
            ph.y = Math.sign(ph.y) * 3.3;
          }

          const distToPh = Math.hypot(ph.x - me.x, ph.y - me.y);
          if (distToPh < 0.65 && distToPh > 0.001) {
            const boost = me.shockwave > 0.3 ? 0.13 : 0.065;
            ph.vx = ((ph.x - me.x) / distToPh) * boost;
            ph.vy = ((ph.y - me.y) / distToPh) * boost;
            me.score += 5;
            onScoreChange?.(me.score);
            quantumNetwork.sendGameEvent({ ev: 'photon', x: ph.x, y: ph.y, vx: ph.vx, vy: ph.vy });
          }

          photonMesh.position.set(ph.x, ph.y, 1.4);
          photonMesh.scale.setScalar(1 + Math.sin(t * 10) * 0.14);
        } else if (game === 'constellation') {
          // ИГРА 3: Созвездия Эфира
          const lineArr = constellationLineGeo.attributes.position.array;
          let prevLit = null;
          let segIdx = 0;

          for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            if (!n.lit && Math.hypot(n.x - me.x, n.y - me.y) < 0.55) {
              n.lit = true;
              me.score += 15;
              onScoreChange?.(me.score);
              quantumNetwork.sendGameEvent({ ev: 'star', id: n.id });
            }

            if (n.lit) {
              if (prevLit) {
                lineArr[segIdx * 6] = prevLit.x;
                lineArr[segIdx * 6 + 1] = prevLit.y;
                lineArr[segIdx * 6 + 2] = 1.4;
                lineArr[segIdx * 6 + 3] = n.x;
                lineArr[segIdx * 6 + 4] = n.y;
                lineArr[segIdx * 6 + 5] = 1.4;
                segIdx++;
              }
              prevLit = n;
            }

            scratchDummy.position.set(n.x, n.y, 1.4);
            scratchDummy.rotation.set(0, 0, t + i);
            scratchDummy.scale.setScalar(n.lit ? 1.35 : 0.85);
            scratchDummy.updateMatrix();
            arenaNodesInstanced.setMatrixAt(visibleNodes, scratchDummy.matrix);
            scratchColor.set(n.lit ? '#fde047' : '#6366f1');
            arenaNodesInstanced.setColorAt(visibleNodes, scratchColor);
            visibleNodes++;
          }

          // Обнуляем неиспользуемые сегменты линий
          for (let s = segIdx; s < MAX_ARENA_NODES; s++) {
            lineArr[s * 6] = lineArr[s * 6 + 1] = lineArr[s * 6 + 2] = 0;
            lineArr[s * 6 + 3] = lineArr[s * 6 + 4] = lineArr[s * 6 + 5] = 0;
          }
          constellationLineGeo.attributes.position.needsUpdate = true;

          // Если все звёзды зажжены — перезапускаем новое созвездие с бонусом
          if (nodes.every((n) => n.lit)) {
            me.score += 100;
            onScoreChange?.(me.score);
            nodes.forEach((n, idx) => {
              n.lit = false;
              const a = (idx / MAX_ARENA_NODES) * Math.PI * 2 + t;
              const r = 1.1 + (idx % 3) * 0.55;
              n.x = Math.cos(a) * r;
              n.y = Math.sin(a) * r * 1.25;
            });
          }
        }

        arenaNodesInstanced.count = visibleNodes;
        if (visibleNodes > 0) {
          arenaNodesInstanced.instanceMatrix.needsUpdate = true;
          if (arenaNodesInstanced.instanceColor) {
            arenaNodesInstanced.instanceColor.needsUpdate = true;
          }
        }
      } else {
        remoteInstancedCores.count = 0;
        remoteInstancedAuras.count = 0;
        arenaNodesInstanced.count = 0;
      }

      particles.rotation.y = t * (mode === 'zen' && geoIdx === 5 ? 0.42 : 0.11);
      particles.rotation.x = mode === 'zen' && geoIdx === 5 ? 0.48 : Math.sin(t * 0.1) * 0.12;

      composer.render();
    };

    animate();

    // Подписка на синхронизацию игровых событий (сферы, фотон, звёзды)
    quantumNetwork.onGameEvent = (ev) => {
      if (ev.ev === 'orb' && gameNodesRef.current[ev.id]) {
        gameNodesRef.current[ev.id].x = ev.x;
        gameNodesRef.current[ev.id].y = ev.y;
      } else if (ev.ev === 'photon') {
        photonRef.current = { x: ev.x, y: ev.y, vx: ev.vx, vy: ev.vy };
      } else if (ev.ev === 'star' && gameNodesRef.current[ev.id]) {
        gameNodesRef.current[ev.id].lit = true;
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const pr = Math.min(window.devicePixelRatio || 1, 1.75);

      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
      lensPass.uniforms.uAspect.value = w / Math.max(1, h);
      particleMat.uniforms.uPixelRatio.value = pr;
    };

    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      coreGeo.dispose();
      coreMat.dispose();
      portalGeo.dispose();
      portalRingGeo.dispose();
      portalBeamGeo.dispose();
      portalBeamMat.dispose();
      remoteCoreGeo.dispose();
      remoteCoreMat.dispose();
      remoteAuraGeo.dispose();
      remoteAuraMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      constellationLineGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const updateNormalizedCoords = (e, active) => {
    const rect = mountRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    localPointerRef.current = { x: nx, y: ny, active };
  };

  const handlePointerDown = (e) => {
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    updateNormalizedCoords(e, true);

    // В главном меню проверяем клик по 3D-порталу в пространстве
    if (stateRef.current.screenMode === 'menu' && mountRef.current) {
      const rect = mountRef.current.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -(((e.clientY - rect.top) / rect.height) * 2 - 1)
      );
      // Приближённая проверка попадания в экранные координаты портала
      const hitWorld = METAVERSE_WORLDS.find((w) => {
        const el = portalDomRefs?.current?.[w.id];
        if (!el) return false;
        const b = el.getBoundingClientRect();
        return (
          e.clientX >= b.left - 24 &&
          e.clientX <= b.right + 24 &&
          e.clientY >= b.top - 48 &&
          e.clientY <= b.bottom + 16
        );
      });
      if (hitWorld) {
        onSelectWorldFrom3D?.(hitWorld.id);
        return;
      }
    }

    if (stateRef.current.screenMode === 'arena') {
      playerPhysicsRef.current.shockwave = 1.0;
    }

    onTap?.();
  };

  const handlePointerMove = (e) => {
    if (e.buttons !== 1 && e.pointerType === 'mouse') return;
    updateNormalizedCoords(e, true);
    const dx = Math.abs(e.clientX - touchStartRef.current.x);
    const dy = Math.abs(e.clientY - touchStartRef.current.y);
    if (dx > 5 || dy > 5) {
      onSwipeDelta?.((dx + dy) * 0.18);
      touchStartRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerUpLocal = (e) => {
    updateNormalizedCoords(e, false);
  };

  return (
    <div
      ref={mountRef}
      className="canvas-wrapper"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpLocal}
      onPointerCancel={handlePointerUpLocal}
    />
  );
}
