import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// ============================================================================
// 1. КАСТОМНЫЙ GLSL-ШЕЙДЕР ПРЕЛОМЛЕНИЯ СВЕТА И ХРОМАТИЧЕСКОЙ ДИСПЕРСИИ
// ============================================================================
const refractionVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uShatter;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;

    float wave = sin(position.x * 3.2 + uTime * 1.6) *
                 cos(position.y * 3.2 + uTime * 1.3) *
                 sin(position.z * 3.2 + uTime * 1.1);

    float fracture = sin(dot(position, vec3(7.0, 11.0, 5.0)) + uTime * 3.0);
    float disp = wave * (0.04 + uShatter * 0.22) + fracture * (uShatter * 0.28);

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

    // Эффект Френеля на скользящих углах
    float ndotv = clamp(dot(viewDir, normal), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);

    // Хроматическая дисперсия (разные углы преломления для R, G, B)
    vec3 refrR = refract(-viewDir, normal, 1.0 / 1.12);
    vec3 refrG = refract(-viewDir, normal, 1.0 / 1.19);
    vec3 refrB = refract(-viewDir, normal, 1.0 / 1.27);

    float cR = causticField(refrR * 2.6 + vLocalPos * 0.8);
    float cG = causticField(refrG * 2.6 + vLocalPos * 0.8);
    float cB = causticField(refrB * 2.6 + vLocalPos * 0.8);

    vec3 refractedLight = vec3(cR, cG, cB) * 1.45;
    vec3 baseGlass = mix(uColorPrimary, uColorSecondary, cG * 1.2 + 0.2) * 0.42;

    // Внутренняя кристаллическая решетка (без зависимости от WebGL-расширений)
    vec3 grid = abs(fract(vLocalPos * 2.5 - 0.5) - 0.5);
    float dGrid = min(min(grid.x, grid.y), grid.z);
    float lattice = (1.0 - smoothstep(0.0, 0.045, dGrid)) * (0.18 + uShatter * 0.95);

    // Зеркальный блик
    vec3 lightDir = normalize(vec3(0.6, 0.8, 1.0));
    vec3 halfVec = normalize(lightDir + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 48.0);

    vec3 rimGlow = mix(uColorSecondary, uColorDispersion, fresnel) * fresnel * (1.85 + uShatter * 1.4);
    vec3 latticeGlow = uColorSecondary * lattice * 1.5;
    vec3 finalColor = baseGlass + refractedLight + rimGlow + latticeGlow + vec3(spec * 1.3);

    float alpha = clamp((0.32 + fresnel * 0.68 + lattice * 0.4) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// ============================================================================
// 2. КАСТОМНЫЙ GLSL-ШЕЙДЕР ДЛЯ КВАНТОВЫХ СФЕР (СЛОЙ VI)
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
    gl_FragColor = vec4(color, 0.92);
  }
`;

// ============================================================================
// 3. КАСТОМНЫЙ HDR-ШЕЙДЕР ДЛЯ 2400 КВАНТОВЫХ ЧАСТИЦ
// ============================================================================
const particleVertexShader = /* glsl */ `
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uSizeMultiplier;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPosition.z);

    float twinkle = 0.78 + 0.22 * sin(uTime * 2.2 + position.x * 4.0 + position.y * 3.0);
    vAlpha = twinkle * clamp(10.0 / dist, 0.25, 1.0);

    gl_PointSize = clamp((24.0 * uSizeMultiplier * uPixelRatio) / dist, 1.5, 36.0);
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
  partnerPos = { x: 0.6, y: 0, active: false },
  onTap,
  onSwipeDelta,
  onSyncPointerMove
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ layer, progress, isHolding, partnerPos });
  const localPointerRef = useRef({ x: -0.6, y: 0, active: false });
  const touchStartRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    stateRef.current = { layer, progress, isHolding, partnerPos };
  }, [layer, progress, isHolding, partnerPos]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040406);
    scene.fog = new THREE.FogExp2(0x040406, 0.042);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.z = 7;

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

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

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    // 1. Центральный Кристалл Преломления (Слой 1 и Слой 5)
    const coreGeo = new THREE.IcosahedronGeometry(1.75, 4);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: refractionVertexShader,
      fragmentShader: refractionFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uShatter: { value: 0 },
        uOpacity: { value: 1.0 },
        uColorPrimary: { value: new THREE.Color(0x6366f1) },
        uColorSecondary: { value: new THREE.Color(0x38bdf8) },
        uColorDispersion: { value: new THREE.Color(0xe879f9) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // 2. Две преломляющие сферы для СЛОЯ 6 + энергетический мост
    const orbGeo = new THREE.SphereGeometry(0.42, 32, 32);
    const myOrbMat = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x818cf8) },
        uIntensity: { value: 1.15 }
      },
      transparent: true,
      blending: THREE.AdditiveBlending
    });

    const partnerOrbMat = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x38bdf8) },
        uIntensity: { value: 1.15 }
      },
      transparent: true,
      blending: THREE.AdditiveBlending
    });

    const myOrb = new THREE.Mesh(orbGeo, myOrbMat);
    const partnerOrb = new THREE.Mesh(orbGeo, partnerOrbMat);
    myOrb.visible = false;
    partnerOrb.visible = false;
    scene.add(myOrb);
    scene.add(partnerOrb);

    const bridgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1, 0, 1.5),
      new THREE.Vector3(1, 0, 1.5)
    ]);
    const bridgeMat = new THREE.LineBasicMaterial({
      color: 0xc4b5fd,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending
    });
    const bridgeLine = new THREE.Line(bridgeGeo, bridgeMat);
    bridgeLine.visible = false;
    bridgeLine.frustumCulled = false;
    scene.add(bridgeLine);

    // 3. Система из 2400 HDR квантовых частиц
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    const spherePositions = new Float32Array(count * 3);
    const torusPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const r = 2.5 + Math.random() * 5.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);

      positions[i * 3] = basePositions[i * 3] = x;
      positions[i * 3 + 1] = basePositions[i * 3 + 1] = y;
      positions[i * 3 + 2] = basePositions[i * 3 + 2] = z;

      const sr = 2.35;
      spherePositions[i * 3] = sr * Math.sin(phi) * Math.cos(theta);
      spherePositions[i * 3 + 1] = sr * Math.sin(phi) * Math.sin(theta);
      spherePositions[i * 3 + 2] = sr * Math.cos(phi);

      const u = (i / count) * Math.PI * 2 * 3;
      const v = ((i % 60) / 60) * Math.PI * 2;
      const R = 2.25;
      const tr = 0.65;
      torusPositions[i * 3] = (R + tr * Math.cos(v)) * Math.cos(u);
      torusPositions[i * 3 + 1] = (R + tr * Math.cos(v)) * Math.sin(u);
      torusPositions[i * 3 + 2] = tr * Math.sin(v);

      const hue = 0.58 + Math.random() * 0.16;
      const lightness = 0.62 + Math.random() * 0.25;
      const c = new THREE.Color().setHSL(hue, 0.82, lightness);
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
        uSizeMultiplier: { value: 1.0 }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    let animId;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const { layer: curLayer, progress: curProg, isHolding: holding, partnerPos: pPos } = stateRef.current;

      coreMat.uniforms.uTime.value = t;
      myOrbMat.uniforms.uTime.value = t;
      partnerOrbMat.uniforms.uTime.value = t;
      particleMat.uniforms.uTime.value = t;

      let targetBloom = 0.82;
      if (curLayer === 0) targetBloom = 0.78 + (curProg / 8) * 0.45;
      if (curLayer === 3 && holding) targetBloom = 1.35;
      if (curLayer === 4) targetBloom = 1.15;
      if (curLayer === 5) targetBloom = 0.95 + (curProg / 100) * 0.55;
      bloomPass.strength += (targetBloom - bloomPass.strength) * 0.08;

      if (curLayer === 0) {
        coreMesh.visible = true;
        const shatterFactor = Math.min(1, curProg / 8);
        coreMat.uniforms.uShatter.value += (shatterFactor - coreMat.uniforms.uShatter.value) * 0.12;
        coreMat.uniforms.uOpacity.value = Math.max(0.08, 1.0 - shatterFactor * 0.85);
        coreMesh.scale.setScalar(1 + shatterFactor * 0.35);
        coreMesh.rotation.x = t * (0.25 + shatterFactor * 1.2);
        coreMesh.rotation.y = t * (0.35 + shatterFactor * 1.4);
      } else if (curLayer === 4) {
        coreMesh.visible = true;
        coreMat.uniforms.uShatter.value += (0.05 - coreMat.uniforms.uShatter.value) * 0.05;
        coreMat.uniforms.uOpacity.value += (0.65 - coreMat.uniforms.uOpacity.value) * 0.05;
        coreMesh.scale.setScalar(0.85 + Math.sin(t * 1.2) * 0.05);
        coreMesh.rotation.x = t * 0.15;
        coreMesh.rotation.y = t * 0.2;
      } else {
        coreMesh.visible = false;
      }

      if (curLayer === 5) {
        myOrb.visible = true;
        partnerOrb.visible = true;
        bridgeLine.visible = true;

        const targetMyX = localPointerRef.current.active ? localPointerRef.current.x * 2.5 : -1.1 + Math.sin(t) * 0.15;
        const targetMyY = localPointerRef.current.active ? localPointerRef.current.y * 3.5 : Math.cos(t) * 0.15;
        myOrb.position.lerp(new THREE.Vector3(targetMyX, targetMyY, 1.5), 0.15);

        const targetPX = pPos?.active ? pPos.x * 2.5 : 1.1 - Math.sin(t) * 0.15;
        const targetPY = pPos?.active ? pPos.y * 3.5 : -Math.cos(t) * 0.15;
        partnerOrb.position.lerp(new THREE.Vector3(targetPX, targetPY, 1.5), 0.15);

        const dist = myOrb.position.distanceTo(partnerOrb.position);
        const proximity = Math.max(0, 1 - dist / 4.5);

        const syncScale = 1 + (curProg / 100) * 0.85 + proximity * 0.25;
        myOrb.scale.setScalar(syncScale + Math.sin(t * 6) * 0.06);
        partnerOrb.scale.setScalar(syncScale + Math.cos(t * 6) * 0.06);

        myOrbMat.uniforms.uIntensity.value = 1.1 + proximity * 1.2;
        partnerOrbMat.uniforms.uIntensity.value = 1.1 + proximity * 1.2;

        const linePos = bridgeGeo.attributes.position.array;
        linePos[0] = myOrb.position.x;
        linePos[1] = myOrb.position.y;
        linePos[2] = myOrb.position.z;
        linePos[3] = partnerOrb.position.x;
        linePos[4] = partnerOrb.position.y;
        linePos[5] = partnerOrb.position.z;
        bridgeGeo.attributes.position.needsUpdate = true;
        bridgeMat.opacity = 0.15 + proximity * 0.75;
      } else {
        myOrb.visible = false;
        partnerOrb.visible = false;
        bridgeLine.visible = false;
      }

      const posAttr = particleGeo.attributes.position;
      const arr = posAttr.array;

      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        const iy = i * 3 + 1;
        const iz = i * 3 + 2;

        let tx = basePositions[ix];
        let ty = basePositions[iy];
        let tz = basePositions[iz];

        if (curLayer === 0) {
          const expand = 1 + (curProg / 8) * 0.42;
          tx = basePositions[ix] * expand;
          ty = basePositions[iy] * expand;
          tz = basePositions[iz] * expand;
        } else if (curLayer === 1) {
          const calm = Math.min(1, curProg / 8);
          tx = THREE.MathUtils.lerp(basePositions[ix] * 1.3, spherePositions[ix], calm);
          ty = THREE.MathUtils.lerp(basePositions[iy] * 1.3, spherePositions[iy], calm);
          tz = THREE.MathUtils.lerp(basePositions[iz] * 1.3, spherePositions[iz], calm);
        } else if (curLayer === 2) {
          const morph = Math.min(1, curProg / 100);
          tx = THREE.MathUtils.lerp(spherePositions[ix], torusPositions[ix], morph);
          ty = THREE.MathUtils.lerp(spherePositions[iy], torusPositions[iy], morph);
          tz = THREE.MathUtils.lerp(spherePositions[iz], torusPositions[iz], morph);
        } else if (curLayer === 3) {
          const pulse = holding ? 1.35 + Math.sin(t * 8) * 0.15 : 1 + Math.sin(t * 1.5 + i * 0.01) * 0.08;
          tx = torusPositions[ix] * pulse;
          ty = torusPositions[iy] * pulse;
          tz = torusPositions[iz] * pulse;
        } else if (curLayer === 4) {
          const wave = Math.sin(t * 1.2 + i * 0.02) * 0.22;
          tx = spherePositions[ix] * (0.95 + wave);
          ty = spherePositions[iy] * (0.95 + wave);
          tz = spherePositions[iz] * (0.95 + wave);
        } else if (curLayer === 5) {
          const mergeFactor = 1 + (curProg / 100) * 0.6;
          const swirl = t * 0.5 + (curProg / 100) * 2;
          tx = torusPositions[ix] * mergeFactor * Math.cos(swirl * 0.2);
          ty = torusPositions[iy] * mergeFactor;
          tz = torusPositions[iz] * mergeFactor;
        }

        arr[ix] += (tx - arr[ix]) * 0.06;
        arr[iy] += (ty - arr[iy]) * 0.06;
        arr[iz] += (tz - arr[iz]) * 0.06;
      }

      posAttr.needsUpdate = true;
      particles.rotation.y = t * 0.12;
      particles.rotation.z = Math.sin(t * 0.1) * 0.15;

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
      partnerOrbMat.dispose();
      bridgeGeo.dispose();
      bridgeMat.dispose();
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
    onSyncPointerMove?.({ x: nx, y: ny, active });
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
