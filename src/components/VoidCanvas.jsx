import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { micAnalyzer } from '../utils/micAnalyzer.js';

// ============================================================================
// 1. КАСТОМНЫЙ GLSL-ШЕЙДЕР ПРЕЛОМЛЕНИЯ, ХРОМАТИЧЕСКОЙ ДИСПЕРСИИ И АУДИО-МОРФИНГА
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

    // Хроматическая дисперсия R / G / B
    vec3 refrR = refract(-viewDir, normal, 1.0 / (1.12 + uAudioVolume * 0.06));
    vec3 refrG = refract(-viewDir, normal, 1.0 / 1.19);
    vec3 refrB = refract(-viewDir, normal, 1.0 / (1.27 + uAudioVolume * 0.08));

    float cR = causticField(refrR * 2.6 + vLocalPos * 0.8);
    float cG = causticField(refrG * 2.6 + vLocalPos * 0.8);
    float cB = causticField(refrB * 2.6 + vLocalPos * 0.8);

    vec3 refractedLight = vec3(cR, cG, cB) * (1.45 + uAudioVolume * 1.2);
    vec3 baseGlass = mix(uColorPrimary, uColorSecondary, cG * 1.2 + 0.2) * 0.42;

    // Внутренняя кристаллическая решетка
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
// 2. ПОСТ-ОБРАБОТКА: ГРАВИТАЦИОННАЯ ЛИНЗА ЧЁРНОЙ ДЫРЫ (GRAVITATIONAL LENSING)
// ============================================================================
const gravitationalLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uStrength: { value: 0.0 },
    uAspect: { value: 1.0 },
    uTime: { value: 0.0 }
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
    uniform float uTime;

    varying vec2 vUv;

    void main() {
      if (uStrength <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 delta = vUv - uCenter;
      delta.x *= uAspect;
      float dist = length(delta);

      // Гравитационное искривление пространства (кольцо Эйнштейна)
      float radius = 0.24;
      float pull = uStrength * 0.032 / max(dist, 0.045);
      pull *= smoothstep(0.65, 0.02, dist);

      vec2 dir = delta / max(dist, 0.0001);
      // Лёгкое закручивание горизонта событий
      vec2 swirl = vec2(-dir.y, dir.x) * (uStrength * 0.06 * smoothstep(0.32, 0.0, dist));
      vec2 offset = (dir * pull + swirl);
      offset.x /= uAspect;

      vec2 warpedUv = clamp(vUv - offset, 0.001, 0.999);
      vec4 col = texture2D(tDiffuse, warpedUv);

      // Тонкое фотонное кольцо вокруг сингулярности
      float ring = exp(-pow((dist - radius * 0.42) * 28.0, 2.0)) * uStrength * 0.35;
      col.rgb += vec3(0.55, 0.68, 1.0) * ring;

      gl_FragColor = col;
    }
  `
};

// ============================================================================
// 3. ШЕЙДЕРЫ ДЛЯ СФЕР УЧАСТНИКОВ В КОМНАТАХ (1-НА-1 И ДО 5 ЧЕЛОВЕК)
// ============================================================================
const orbVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vPos;

  void main() {
    vPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const orbFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uIntensity;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vPos;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float fresnel = pow(1.0 - clamp(dot(viewDir, normal), 0.0, 1.0), 2.0);

    float plasma = sin(vPos.x * 6.0 + uTime * 3.0) * cos(vPos.y * 6.0 - uTime * 2.5) * 0.5 + 0.5;
    vec3 core = uColor * (0.65 + plasma * 0.65);
    vec3 rim = vec3(1.0, 0.98, 1.0) * fresnel * 1.8;

    vec3 color = (core + rim) * uIntensity;
    gl_FragColor = vec4(color, 0.94);
  }
`;

// ============================================================================
// 4. HDR-ШЕЙДЕР ДЛЯ 2400 КВАНТОВЫХ ЧАСТИЦ
// ============================================================================
const particleVertexShader = /* glsl */ `
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uSizeMultiplier;
  uniform float uAudioTreble;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPosition.z);

    float twinkle = 0.78 + 0.22 * sin(uTime * 2.2 + position.x * 4.0 + position.y * 3.0);
    vAlpha = twinkle * clamp(10.0 / dist, 0.25, 1.0);

    float sizeBoost = 1.0 + uAudioTreble * 0.85;
    gl_PointSize = clamp((24.0 * uSizeMultiplier * sizeBoost * uPixelRatio) / dist, 1.5, 42.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const particleFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 24.0);
    float halo = smoothstep(0.5, 0.05, d) * 0.45;
    float intensity = core * 1.55 + halo;

    gl_FragColor = vec4(vColor * intensity, (core + halo) * vAlpha * 0.9);
  }
`;

export default function VoidCanvas({
  layer,
  progress,
  isHolding,
  zenMode = false,
  geometryIdx = 0,
  palette,
  entropy = 0.2,
  gyroEnabled = false,
  globalWaveTrigger = 0,
  roomPeers = [],
  onTap,
  onSwipeDelta,
  onSyncPointerMove,
  canvasRefOut
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({
    layer,
    progress,
    isHolding,
    zenMode,
    geometryIdx,
    palette,
    entropy,
    gyroEnabled,
    roomPeers
  });

  const localPointerRef = useRef({ x: 0, y: 0, active: false });
  const gyroTargetRef = useRef({ x: 0, y: 0 });
  const touchStartRef = useRef({ x: 0, y: 0 });
  const waveShockRef = useRef(0);

  useEffect(() => {
    stateRef.current = {
      layer,
      progress,
      isHolding,
      zenMode,
      geometryIdx,
      palette,
      entropy,
      gyroEnabled,
      roomPeers
    };
  }, [layer, progress, isHolding, zenMode, geometryIdx, palette, entropy, gyroEnabled, roomPeers]);

  useEffect(() => {
    if (globalWaveTrigger > 0) {
      waveShockRef.current = 1.0;
    }
  }, [globalWaveTrigger]);

  // Слушатель гироскопа / акселерометра устройства
  useEffect(() => {
    if (!gyroEnabled) {
      gyroTargetRef.current = { x: 0, y: 0 };
      return;
    }

    const handleOrientation = (e) => {
      if (e.gamma === null || e.beta === null) return;
      const nx = THREE.MathUtils.clamp(e.gamma / 35, -1, 1);
      const ny = THREE.MathUtils.clamp((e.beta - 45) / 35, -1, 1);
      gyroTargetRef.current = { x: nx, y: ny };
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [gyroEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040406);
    scene.fog = new THREE.FogExp2(0x040406, 0.04);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.z = 7;

    // preserveDrawingBuffer: true нужен для генерации PNG-карточек в соцсети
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

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.85,
      0.55,
      0.72
    );
    composer.addPass(bloomPass);

    // Гравитационная линза чёрной дыры
    const lensPass = new ShaderPass(gravitationalLensShader);
    lensPass.uniforms.uAspect.value = width / Math.max(1, height);
    composer.addPass(lensPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    // 1. Центральный Кристалл Преломления
    const coreGeo = new THREE.IcosahedronGeometry(1.75, 4);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: refractionVertexShader,
      fragmentShader: refractionFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uShatter: { value: 0 },
        uOpacity: { value: 1.0 },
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

    // 2. Сферы для Комнаты (Своя сфера + до 4 партнеров = 5 человек)
    const orbGeo = new THREE.SphereGeometry(0.42, 32, 32);
    const myOrbMat = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(palette.primary) },
        uIntensity: { value: 1.2 }
      },
      transparent: true,
      blending: THREE.AdditiveBlending
    });
    const myOrb = new THREE.Mesh(orbGeo, myOrbMat);
    myOrb.visible = false;
    scene.add(myOrb);

    const remoteOrbs = [];
    const bridgeLines = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: orbVertexShader,
        fragmentShader: orbFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color('#38bdf8') },
          uIntensity: { value: 1.2 }
        },
        transparent: true,
        blending: THREE.AdditiveBlending
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      remoteOrbs.push(mesh);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 1.5),
        new THREE.Vector3(0, 0, 1.5)
      ]);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xc4b5fd,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      bridgeLines.push(line);
    }

    // 3. Предрасчёт 6 сакральных и космических геометрий для 2400 частиц
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const chaosPos = new Float32Array(count * 3);     // Хаос / Кристалл
    const spherePos = new Float32Array(count * 3);    // 1. Сфера
    const torusPos = new Float32Array(count * 3);     // 2. Тор Бесконечности
    const flowerPos = new Float32Array(count * 3);    // 3. Цветок Жизни (Мандала)
    const helixPos = new Float32Array(count * 3);     // 4. Двойная спираль ДНК
    const blackHolePos = new Float32Array(count * 3); // 5. Аккреционный диск Чёрной дыры
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const ratio = i / count;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      // 0. Облако вокруг кристалла
      const r = 2.6 + Math.random() * 5.0;
      positions[i * 3] = chaosPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = chaosPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = chaosPos[i * 3 + 2] = r * Math.cos(phi);

      // 1. Идеальная Сфера
      const sr = 2.35;
      spherePos[i * 3] = sr * Math.sin(phi) * Math.cos(theta);
      spherePos[i * 3 + 1] = sr * Math.sin(phi) * Math.sin(theta);
      spherePos[i * 3 + 2] = sr * Math.cos(phi);

      // 2. Тор Бесконечности
      const u = ratio * Math.PI * 2 * 3;
      const v = ((i % 60) / 60) * Math.PI * 2;
      const R = 2.25;
      const tr = 0.65;
      torusPos[i * 3] = (R + tr * Math.cos(v)) * Math.cos(u);
      torusPos[i * 3 + 1] = (R + tr * Math.cos(v)) * Math.sin(u);
      torusPos[i * 3 + 2] = tr * Math.sin(v);

      // 3. Цветок Жизни (7 пересекающихся колец сакральной геометрии)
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
      flowerPos[i * 3] = cx + Math.cos(angleF) * ringRadius;
      flowerPos[i * 3 + 1] = cy + Math.sin(angleF) * ringRadius;
      flowerPos[i * 3 + 2] = Math.sin(angleF * 3 + ringIdx) * 0.28;

      // 4. Двойная спираль ДНК
      const strand = i % 2 === 0 ? 0 : Math.PI;
      const yH = (ratio - 0.5) * 6.2;
      const twist = ratio * Math.PI * 6 + strand;
      const radH = 1.45;
      helixPos[i * 3] = Math.cos(twist) * radH;
      helixPos[i * 3 + 1] = yH;
      helixPos[i * 3 + 2] = Math.sin(twist) * radH;

      // 5. Аккреционный диск Чёрной дыры
      const diskAngle = ratio * Math.PI * 2 * 14 + Math.random() * 0.3;
      const diskRad = 1.25 + Math.pow(Math.random(), 1.6) * 3.4;
      blackHolePos[i * 3] = Math.cos(diskAngle) * diskRad;
      blackHolePos[i * 3 + 1] = (Math.random() - 0.5) * (0.28 / (diskRad * 0.6));
      blackHolePos[i * 3 + 2] = Math.sin(diskAngle) * diskRad;

      const c = new THREE.Color().setHSL(0.62 + Math.random() * 0.14, 0.82, 0.7);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.ShaderMaterial({
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uTime: { value: 0 },
        uSizeMultiplier: { value: 1.0 },
        uAudioTreble: { value: 0 }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    let animId;
    const clock = new THREE.Clock();
    const currentPrimary = new THREE.Color(palette.primary);
    const currentSecondary = new THREE.Color(palette.secondary);
    const currentDispersion = new THREE.Color(palette.dispersion);

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const {
        layer: curLayer,
        progress: curProg,
        isHolding: holding,
        zenMode: isZen,
        geometryIdx: geoIdx,
        palette: pal,
        entropy: ent,
        roomPeers: peers
      } = stateRef.current;

      // Чтение метрик микрофона (соло-реактивность без звука)
      const audio = micAnalyzer.getMetrics();
      waveShockRef.current *= 0.94;

      // Плавное обновление палитры фрактала
      currentPrimary.lerp(new THREE.Color(pal.primary), 0.08);
      currentSecondary.lerp(new THREE.Color(pal.secondary), 0.08);
      currentDispersion.lerp(new THREE.Color(pal.dispersion), 0.08);

      coreMat.uniforms.uColorPrimary.value.copy(currentPrimary);
      coreMat.uniforms.uColorSecondary.value.copy(currentSecondary);
      coreMat.uniforms.uColorDispersion.value.copy(currentDispersion);
      myOrbMat.uniforms.uColor.value.copy(currentPrimary);

      coreMat.uniforms.uTime.value = t;
      coreMat.uniforms.uAudioVolume.value = audio.volume;
      coreMat.uniforms.uAudioBass.value = audio.bass;
      coreMat.uniforms.uAudioMid.value = audio.mid;
      particleMat.uniforms.uTime.value = t;
      particleMat.uniforms.uAudioTreble.value = audio.treble;
      lensPass.uniforms.uTime.value = t;

      // Параллакс камеры от гироскопа / касания
      const targetCamX = gyroTargetRef.current.x * 1.45 + (localPointerRef.current.active ? localPointerRef.current.x * 0.45 : 0);
      const targetCamY = gyroTargetRef.current.y * 1.25 + (localPointerRef.current.active ? localPointerRef.current.y * 0.45 : 0);
      camera.position.x += (targetCamX - camera.position.x) * 0.06;
      camera.position.y += (targetCamY - camera.position.y) * 0.06;
      camera.lookAt(0, 0, 0);

      // Управление гравитационной линзой Чёрной дыры
      const isBlackHoleGeo = isZen && geoIdx === 5;
      let targetLensStrength = 0.0;
      if (isBlackHoleGeo) {
        targetLensStrength = 0.95 + audio.bass * 0.6;
        lensPass.uniforms.uCenter.value.set(0.5, 0.5);
      } else if (localPointerRef.current.active && curLayer !== 5) {
        targetLensStrength = 0.55 + audio.volume * 0.5;
        lensPass.uniforms.uCenter.value.set(
          (localPointerRef.current.x + 1) * 0.5,
          (localPointerRef.current.y + 1) * 0.5
        );
      } else if (waveShockRef.current > 0.05) {
        targetLensStrength = waveShockRef.current * 0.8;
        lensPass.uniforms.uCenter.value.set(0.5, 0.5);
      }
      lensPass.uniforms.uStrength.value += (targetLensStrength - lensPass.uniforms.uStrength.value) * 0.1;

      // Динамический UnrealBloomPass
      let targetBloom = 0.84 + audio.volume * 0.55 + waveShockRef.current * 0.6;
      if (curLayer === 3 && holding) targetBloom = 1.38;
      if (curLayer === 5) targetBloom = 1.0 + (curProg / 100) * 0.5;
      bloomPass.strength += (targetBloom - bloomPass.strength) * 0.08;

      // Отображение центрального кристалла
      const showCrystal = isZen ? geoIdx === 0 : curLayer === 0 || curLayer === 4;
      if (showCrystal) {
        coreMesh.visible = true;
        const shatterFactor = !isZen && curLayer === 0 ? Math.min(1, curProg / 8) : isZen ? ent * 0.45 : 0.06;
        coreMat.uniforms.uShatter.value += (shatterFactor - coreMat.uniforms.uShatter.value) * 0.12;
        coreMat.uniforms.uOpacity.value = !isZen && curLayer === 0 ? Math.max(0.1, 1.0 - shatterFactor * 0.85) : 0.82;
        coreMesh.scale.setScalar(1 + shatterFactor * 0.32 + audio.bass * 0.25);
        coreMesh.rotation.x = t * (0.22 + shatterFactor * 1.1);
        coreMesh.rotation.y = t * (0.32 + shatterFactor * 1.3);
      } else {
        coreMesh.visible = false;
      }

      // Сферы Комнаты (Слой 6: 1-на-1 или до 5 человек)
      if (!isZen && curLayer === 5) {
        myOrb.visible = true;
        myOrbMat.uniforms.uTime.value = t;

        const targetMyX = localPointerRef.current.active ? localPointerRef.current.x * 2.4 : -0.95 + Math.sin(t) * 0.15;
        const targetMyY = localPointerRef.current.active ? localPointerRef.current.y * 3.2 : Math.cos(t) * 0.15;
        myOrb.position.lerp(new THREE.Vector3(targetMyX, targetMyY, 1.5), 0.15);

        const myScale = 1 + (curProg / 100) * 0.7 + audio.volume * 0.65;
        myOrb.scale.setScalar(myScale + Math.sin(t * 6) * 0.05);

        for (let i = 0; i < 4; i++) {
          const peer = peers[i];
          const rOrb = remoteOrbs[i];
          const bLine = bridgeLines[i];

          if (peer) {
            rOrb.visible = true;
            bLine.visible = true;
            rOrb.material.uniforms.uTime.value = t;
            rOrb.material.uniforms.uColor.value.lerp(new THREE.Color(peer.color || '#38bdf8'), 0.12);

            const angleOffset = (i * Math.PI) / 2;
            const px = peer.active ? peer.x * 2.4 : Math.cos(t * 0.8 + angleOffset) * 1.25;
            const py = peer.active ? peer.y * 3.2 : Math.sin(t * 0.8 + angleOffset) * 1.25;
            rOrb.position.lerp(new THREE.Vector3(px, py, 1.5), 0.15);

            const pScale = 1 + (curProg / 100) * 0.7 + (peer.voiceLevel || 0) * 0.7;
            rOrb.scale.setScalar(pScale);

            const arrL = bLine.geometry.attributes.position.array;
            arrL[0] = myOrb.position.x;
            arrL[1] = myOrb.position.y;
            arrL[2] = myOrb.position.z;
            arrL[3] = rOrb.position.x;
            arrL[4] = rOrb.position.y;
            arrL[5] = rOrb.position.z;
            bLine.geometry.attributes.position.needsUpdate = true;
          } else {
            rOrb.visible = false;
            bLine.visible = false;
          }
        }
      } else {
        myOrb.visible = false;
        remoteOrbs.forEach((o) => (o.visible = false));
        bridgeLines.forEach((l) => (l.visible = false));
      }

      // Морфинг 2400 частиц между 6 геометриями + реакция на микрофон и энтропию
      const posAttr = particleGeo.attributes.position;
      const colAttr = particleGeo.attributes.color;
      const arr = posAttr.array;
      const cArr = colAttr.array;

      const targetHue = pal.hue;
      const baseCol = new THREE.Color().setHSL(targetHue, 0.85, 0.68);

      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        const iy = i * 3 + 1;
        const iz = i * 3 + 2;

        // Плавный сдвиг оттенка частиц под выбранный цвет фрактала
        cArr[ix] += (baseCol.r - cArr[ix]) * 0.04;
        cArr[iy] += (baseCol.g - cArr[iy]) * 0.04;
        cArr[iz] += (baseCol.b - cArr[iz]) * 0.04;

        let tx = chaosPos[ix];
        let ty = chaosPos[iy];
        let tz = chaosPos[iz];

        if (isZen) {
          const sourceArr =
            geoIdx === 1
              ? spherePos
              : geoIdx === 2
              ? torusPos
              : geoIdx === 3
              ? flowerPos
              : geoIdx === 4
              ? helixPos
              : geoIdx === 5
              ? blackHolePos
              : chaosPos;

          const noise = Math.sin(t * 1.4 + i * 0.05) * (ent * 0.9 + audio.mid * 0.6);
          const scaleAudio = 1 + audio.bass * 0.35 + waveShockRef.current * 0.35;
          tx = sourceArr[ix] * scaleAudio + noise;
          ty = sourceArr[iy] * scaleAudio + Math.cos(t + i * 0.03) * ent * 0.7;
          tz = sourceArr[iz] * scaleAudio + noise;
        } else {
          if (curLayer === 0) {
            const expand = 1 + (curProg / 8) * 0.42 + audio.bass * 0.25;
            tx = chaosPos[ix] * expand;
            ty = chaosPos[iy] * expand;
            tz = chaosPos[iz] * expand;
          } else if (curLayer === 1) {
            const calm = Math.min(1, curProg / 8);
            tx = THREE.MathUtils.lerp(chaosPos[ix] * 1.3, spherePos[ix], calm);
            ty = THREE.MathUtils.lerp(chaosPos[iy] * 1.3, spherePos[iy], calm);
            tz = THREE.MathUtils.lerp(chaosPos[iz] * 1.3, spherePos[iz], calm);
          } else if (curLayer === 2) {
            const morph = Math.min(1, curProg / 100);
            tx = THREE.MathUtils.lerp(spherePos[ix], torusPos[ix], morph);
            ty = THREE.MathUtils.lerp(spherePos[iy], torusPos[iy], morph);
            tz = THREE.MathUtils.lerp(spherePos[iz], torusPos[iz], morph);
          } else if (curLayer === 3) {
            const pulse =
              (holding ? 1.32 + Math.sin(t * 8) * 0.12 : 1 + Math.sin(t * 1.5 + i * 0.01) * 0.08) +
              waveShockRef.current * 0.45 +
              audio.bass * 0.25;
            tx = flowerPos[ix] * pulse;
            ty = flowerPos[iy] * pulse;
            tz = flowerPos[iz] * pulse;
          } else if (curLayer === 4) {
            const wave = Math.sin(t * 1.2 + i * 0.02) * 0.22 + audio.bass * 0.25;
            tx = spherePos[ix] * (0.95 + wave);
            ty = spherePos[iy] * (0.95 + wave);
            tz = spherePos[iz] * (0.95 + wave);
          } else if (curLayer === 5) {
            const mergeFactor = 1 + (curProg / 100) * 0.55 + audio.bass * 0.2;
            tx = torusPos[ix] * mergeFactor;
            ty = torusPos[iy] * mergeFactor;
            tz = torusPos[iz] * mergeFactor;
          }
        }

        arr[ix] += (tx - arr[ix]) * 0.065;
        arr[iy] += (ty - arr[iy]) * 0.065;
        arr[iz] += (tz - arr[iz]) * 0.065;
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      const rotSpeed = isZen && geoIdx === 5 ? 0.45 : 0.13;
      particles.rotation.y = t * rotSpeed;
      particles.rotation.x = isZen && geoIdx === 5 ? 0.48 : Math.sin(t * 0.1) * 0.15;

      composer.render();
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const pr = Math.min(window.devicePixelRatio || 1, 2);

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
      orbGeo.dispose();
      myOrbMat.dispose();
      remoteOrbs.forEach((o) => o.material.dispose());
      bridgeLines.forEach((l) => {
        l.geometry.dispose();
        l.material.dispose();
      });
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
    const audio = micAnalyzer.getMetrics();
    onSyncPointerMove?.({ x: nx, y: ny, active, voiceLevel: audio.volume });
  };

  const handlePointerDown = (e) => {
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    updateNormalizedCoords(e, true);
    onTap();
  };

  const handlePointerMove = (e) => {
    if (e.buttons !== 1 && e.pointerType === 'mouse') return;
    updateNormalizedCoords(e, true);
    const dx = Math.abs(e.clientX - touchStartRef.current.x);
    const dy = Math.abs(e.clientY - touchStartRef.current.y);
    if (dx > 5 || dy > 5) {
      onSwipeDelta((dx + dy) * 0.18);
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
