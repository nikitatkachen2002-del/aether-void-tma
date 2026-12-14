import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getPaletteById } from '../utils/identity';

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
    float ndotv = clamp(dot(viewDir, normal), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.5);

    vec3 refrR = refract(-viewDir, normal, 1.0 / 1.12);
    vec3 refrG = refract(-viewDir, normal, 1.0 / 1.19);
    vec3 refrB = refract(-viewDir, normal, 1.0 / 1.27);

    float cR = causticField(refrR * 2.6 + vLocalPos * 0.8);
    float cG = causticField(refrG * 2.6 + vLocalPos * 0.8);
    float cB = causticField(refrB * 2.6 + vLocalPos * 0.8);

    vec3 refractedLight = vec3(cR, cG, cB) * 1.45;
    vec3 baseGlass = mix(uColorPrimary, uColorSecondary, cG * 1.2 + 0.2) * 0.42;

    // Pure math lattice without screen-space derivatives for universal mobile GPU compatibility
    vec3 g = abs(fract(vLocalPos * 2.5 - 0.5) - 0.5);
    float edgeDist = min(min(g.x, g.y), g.z);
    float lattice = (1.0 - smoothstep(0.0, 0.06, edgeDist)) * (0.18 + uShatter * 0.95);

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
    gl_FragColor = vec4((core + rim) * uIntensity, 0.92);
  }
`;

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

// Black Hole Gravitational Lensing Post-Processing Shader
const GravitationalLensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uStrength: { value: 0.0 }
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
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - uCenter;
      float dist = length(dir);
      float pull = uStrength * 0.035 / (dist + 0.08);
      vec2 distortedUv = vUv - normalize(dir + 0.0001) * min(pull, dist * 0.45);
      gl_FragColor = texture2D(tDiffuse, clamp(distortedUv, 0.0, 1.0));
    }
  `
};

export default function VoidCanvas({
  layer = 0,
  progress = 0,
  isHolding = false,
  partnerPos = { x: 0.6, y: 0, active: false },
  paletteId = 'ether',
  geometryId = 'crystal',
  entropy = 0.2,
  gyroEnabled = false,
  onTap,
  onSwipeDelta,
  onSyncPointerMove,
  onRendererReady
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ layer, progress, isHolding, partnerPos, paletteId, geometryId, entropy });
  const localPointerRef = useRef({ x: -0.6, y: 0, active: false });
  const touchStartRef = useRef({ x: 0, y: 0 });
  const gyroRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    stateRef.current = { layer, progress, isHolding, partnerPos, paletteId, geometryId, entropy };
  }, [layer, progress, isHolding, partnerPos, paletteId, geometryId, entropy]);

  useEffect(() => {
    if (!gyroEnabled) {
      gyroRef.current = { x: 0, y: 0 };
      return;
    }
    const handleOrient = (e) => {
      const gx = Math.max(-30, Math.min(30, e.gamma || 0)) / 30;
      const gy = Math.max(-30, Math.min(30, (e.beta || 0) - 45)) / 30;
      gyroRef.current = { x: gx * 1.1, y: gy * 0.8 };
    };
    window.addEventListener('deviceorientation', handleOrient);
    return () => window.removeEventListener('deviceorientation', handleOrient);
  }, [gyroEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040406);
    scene.fog = new THREE.FogExp2(0x040406, 0.042);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.z = 7;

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
    onRendererReady?.(renderer.domElement);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));

    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.82, 0.55, 0.72);
    composer.addPass(bloomPass);

    const lensPass = new ShaderPass(GravitationalLensShader);
    composer.addPass(lensPass);

    composer.addPass(new OutputPass());

    const coreGeo = new THREE.IcosahedronGeometry(1.7, 4);
    const pal = getPaletteById(stateRef.current.paletteId);
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: refractionVertexShader,
      fragmentShader: refractionFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uShatter: { value: 0 },
        uOpacity: { value: 1.0 },
        uColorPrimary: { value: new THREE.Color(pal.primary) },
        uColorSecondary: { value: new THREE.Color(pal.secondary) },
        uColorDispersion: { value: new THREE.Color(pal.dispersion) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    const orbGeo = new THREE.SphereGeometry(0.42, 32, 32);
    const myOrbMat = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x818cf8) }, uIntensity: { value: 1.15 } },
      transparent: true,
      blending: THREE.AdditiveBlending
    });
    const partnerOrbMat = new THREE.ShaderMaterial({
      vertexShader: orbVertexShader,
      fragmentShader: orbFragmentShader,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x38bdf8) }, uIntensity: { value: 1.15 } },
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
    bridgeLine.frustumCulled = false;
    bridgeLine.visible = false;
    scene.add(bridgeLine);

    // 2400 particles across 6 sacred geometries
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    const spherePositions = new Float32Array(count * 3);
    const torusPositions = new Float32Array(count * 3);
    const flowerPositions = new Float32Array(count * 3);
    const dnaPositions = new Float32Array(count * 3);
    const bhPositions = new Float32Array(count * 3);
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

      // Flower of Life (7 overlapping circles)
      const ringIdx = i % 7;
      const ang = (i / count) * Math.PI * 2 * 14;
      const cx = ringIdx === 0 ? 0 : Math.cos(((ringIdx - 1) * Math.PI) / 3) * 1.15;
      const cy = ringIdx === 0 ? 0 : Math.sin(((ringIdx - 1) * Math.PI) / 3) * 1.15;
      flowerPositions[i * 3] = cx + Math.cos(ang) * 1.15;
      flowerPositions[i * 3 + 1] = cy + Math.sin(ang) * 1.15;
      flowerPositions[i * 3 + 2] = Math.sin(ang * 2) * 0.25;

      // Double Helix DNA
      const strand = i % 2 === 0 ? 0 : Math.PI;
      const dt = (i / count) * Math.PI * 6;
      dnaPositions[i * 3] = Math.cos(dt + strand) * 1.25;
      dnaPositions[i * 3 + 1] = ((i / count) - 0.5) * 5.2;
      dnaPositions[i * 3 + 2] = Math.sin(dt + strand) * 1.25;

      // Black Hole Accretion Disk
      const bhr = 1.0 + Math.pow(Math.random(), 1.4) * 3.2;
      const bha = Math.random() * Math.PI * 2;
      bhPositions[i * 3] = Math.cos(bha) * bhr;
      bhPositions[i * 3 + 1] = (Math.random() - 0.5) * (0.45 / bhr);
      bhPositions[i * 3 + 2] = Math.sin(bha) * bhr;

      const hue = 0.58 + Math.random() * 0.16;
      const c = new THREE.Color().setHSL(hue, 0.82, 0.68);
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
      uniforms: { uPixelRatio: { value: pixelRatio }, uTime: { value: 0 }, uSizeMultiplier: { value: 1.0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    const tmpVec = new THREE.Vector3();
    const c1 = new THREE.Color();
    const c2 = new THREE.Color();
    const c3 = new THREE.Color();
    let animId;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const { layer: curLayer, progress: curProg, isHolding: holding, partnerPos: pPos, paletteId: pId, geometryId: gId, entropy: ent } = stateRef.current;

      const curPal = getPaletteById(pId);
      c1.set(curPal.primary);
      c2.set(curPal.secondary);
      c3.set(curPal.dispersion);
      coreMat.uniforms.uColorPrimary.value.lerp(c1, 0.08);
      coreMat.uniforms.uColorSecondary.value.lerp(c2, 0.08);
      coreMat.uniforms.uColorDispersion.value.lerp(c3, 0.08);

      coreMat.uniforms.uTime.value = t;
      myOrbMat.uniforms.uTime.value = t;
      partnerOrbMat.uniforms.uTime.value = t;
      particleMat.uniforms.uTime.value = t;

      // Smooth gyroscope camera parallax
      camera.position.x += (gyroRef.current.x - camera.position.x) * 0.06;
      camera.position.y += (gyroRef.current.y - camera.position.y) * 0.06;
      camera.lookAt(0, 0, 0);

      // Gravitational lensing strength
      const targetLens = gId === 'blackhole' ? 1.25 : holding ? 0.9 : curLayer === 5 ? 0.55 : 0.15;
      lensPass.uniforms.uStrength.value += (targetLens - lensPass.uniforms.uStrength.value) * 0.08;

      let targetBloom = 0.82;
      if (curLayer === 0) targetBloom = 0.78 + (curProg / 8) * 0.45;
      if (curLayer === 3 && holding) targetBloom = 1.35;
      if (curLayer === 4) targetBloom = 1.15;
      if (curLayer === 5) targetBloom = 0.95 + (curProg / 100) * 0.55;
      bloomPass.strength += (targetBloom - bloomPass.strength) * 0.08;

      if (curLayer === 0 || gId === 'crystal') {
        coreMesh.visible = curLayer !== 5;
        const shatterFactor = curLayer === 0 ? Math.min(1, curProg / 8) : ent * 0.5;
        coreMat.uniforms.uShatter.value += (shatterFactor - coreMat.uniforms.uShatter.value) * 0.12;
        coreMat.uniforms.uOpacity.value = curLayer === 0 ? Math.max(0.12, 1.0 - shatterFactor * 0.8) : 0.72;
        coreMesh.scale.setScalar(1 + shatterFactor * 0.3);
        coreMesh.rotation.x = t * 0.25;
        coreMesh.rotation.y = t * 0.35;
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
        tmpVec.set(targetMyX, targetMyY, 1.5);
        myOrb.position.lerp(tmpVec, 0.15);

        const targetPX = pPos?.active ? pPos.x * 2.5 : 1.1 - Math.sin(t) * 0.15;
        const targetPY = pPos?.active ? pPos.y * 3.5 : -Math.cos(t) * 0.15;
        tmpVec.set(targetPX, targetPY, 1.5);
        partnerOrb.position.lerp(tmpVec, 0.15);

        const dist = myOrb.position.distanceTo(partnerOrb.position);
        const proximity = Math.max(0, 1 - dist / 4.5);

        const syncScale = 1 + (curProg / 100) * 0.85 + proximity * 0.25;
        myOrb.scale.setScalar(syncScale + Math.sin(t * 6) * 0.06);
        partnerOrb.scale.setScalar(syncScale + Math.cos(t * 6) * 0.06);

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

      let targetArray = basePositions;
      if (gId === 'sphere' || curLayer === 1) targetArray = spherePositions;
      else if (gId === 'torus' || curLayer === 2 || curLayer === 3) targetArray = torusPositions;
      else if (gId === 'flower') targetArray = flowerPositions;
      else if (gId === 'dna') targetArray = dnaPositions;
      else if (gId === 'blackhole') targetArray = bhPositions;

      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        const iy = i * 3 + 1;
        const iz = i * 3 + 2;
        const jitter = ent * Math.sin(t * 2 + i) * 0.25;
        arr[ix] += (targetArray[ix] + jitter - arr[ix]) * 0.06;
        arr[iy] += (targetArray[iy] + jitter - arr[iy]) * 0.06;
        arr[iz] += (targetArray[iz] + jitter - arr[iz]) * 0.06;
      }

      posAttr.needsUpdate = true;
      particles.rotation.y = t * (gId === 'blackhole' ? 0.35 : 0.12);
      particles.rotation.z = Math.sin(t * 0.1) * 0.15;

      composer.render();
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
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

  return (
    <div
      ref={mountRef}
      className="canvas-wrapper"
      onPointerDown={(e) => {
        touchStartRef.current = { x: e.clientX, y: e.clientY };
        updateNormalizedCoords(e, true);
        onTap?.();
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 1 && e.pointerType === 'mouse') return;
        updateNormalizedCoords(e, true);
        const dx = Math.abs(e.clientX - touchStartRef.current.x);
        const dy = Math.abs(e.clientY - touchStartRef.current.y);
        if (dx > 5 || dy > 5) {
          onSwipeDelta?.((dx + dy) * 0.18);
          touchStartRef.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onPointerUp={(e) => updateNormalizedCoords(e, false)}
      onPointerCancel={(e) => updateNormalizedCoords(e, false)}
    />
  );
}
