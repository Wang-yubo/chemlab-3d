import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { IndexPool } from './pool';
import { useLab, CONTAINER_DIMS, CONTAINER_POS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';
import { softParticleTexture } from '../scene/textures';

interface Puff {
  active: boolean; x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number; size0: number; seed: number;
}

const MAX = 200;

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (300.0 / max(0.1, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha;
    if (a < 0.012) discard;
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

/** 烟雾 / 蒸汽：软粒子 billboard，湍流上升，生命周期淡入淡出。 */
export function Smoke({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const quality = useLab((s) => s.quality);
  const cap = Math.floor(MAX * (quality === 'high' ? 1 : quality === 'med' ? 0.65 : 0.4));
  const geoRef = useRef<THREE.BufferGeometry>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const pool = useMemo<Puff[]>(
    () => Array.from({ length: MAX }, () => ({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      age: 0, life: 2, size0: 0.08, seed: Math.random() * 100,
    })),
    [],
  );
  const positions = useMemo(() => new Float32Array(MAX * 3), []);
  const sizes = useMemo(() => new Float32Array(MAX), []);
  const alphas = useMemo(() => new Float32Array(MAX), []);
  const free = useRef(new IndexPool(cap));
  useMemo(() => free.current.reset(cap), [cap]);
  const spawn = useRef({ until: 0, rate: 0, toxic: false, steam: false, acc: 0, color: new THREE.Color('#888888') });

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') {
      spawn.current.until = 0;
      pool.forEach((p) => { p.active = false; });
      free.current.reset(cap);
      return;
    }
    if (ev.containerId !== containerId) return;
    if (ev.effect === 'smoke' || ev.effect === 'steam') {
      const p = ev.params;
      const sp = spawn.current;
      sp.until = performance.now() + (ev.duration || 5) * 1000;
      sp.steam = ev.effect === 'steam';
      sp.toxic = !!p.toxic;
      sp.rate = ((p.density as number) ?? 0.5) * (sp.steam ? 34 : 26);
      sp.color.set((p.color as string) ?? (sp.steam ? '#eef4f8' : '#777777'));
      sp.acc = 0;
      if (matRef.current) (matRef.current.uniforms.uColor.value as THREE.Color).copy(sp.color);
    }
  }), [containerId, pool, cap]);

  useFrame((state, dt) => {
    const geo = geoRef.current;
    if (!geo) return;
    const s = useLab.getState();
    const c = s[containerId];
    const surface = (s.visual[containerId].fillOverride ?? fillRatio(c)) * (dims.height - 0.012);
    const sp = spawn.current;
    const now = performance.now();
    const t = state.clock.elapsedTime;

    if (now < sp.until && !c.damaged) {
      sp.acc += sp.rate * dt;
      while (sp.acc >= 1) {
        sp.acc -= 1;
        const idx = free.current.take();
        if (idx === undefined) break;
        const p = pool[idx];
        p.active = true;
        const r = Math.sqrt(Math.random()) * dims.radius * 0.8;
        const a = Math.random() * Math.PI * 2;
        p.x = Math.cos(a) * r;
        p.z = Math.sin(a) * r;
        p.y = surface + 0.01;
        p.vx = (Math.random() - 0.5) * (sp.toxic ? 0.05 : 0.02);
        p.vz = (Math.random() - 0.5) * (sp.toxic ? 0.05 : 0.02);
        p.vy = sp.steam ? 0.1 + Math.random() * 0.08 : 0.05 + Math.random() * 0.06;
        p.age = 0;
        p.life = sp.steam ? 1.2 + Math.random() * 0.9 : 2.4 + Math.random() * 1.8;
        p.size0 = sp.steam ? 0.04 + Math.random() * 0.04 : 0.06 + Math.random() * 0.07;
        p.seed = Math.random() * 100;
      }
    }

    // 相机贴近烟雾时降低不透明度，避免糊屏（PRD FR-24）
    const cp = CONTAINER_POS[containerId];
    const camDist = Math.hypot(
      state.camera.position.x - cp[0],
      state.camera.position.y - (cp[1] + surface + 0.06),
      state.camera.position.z - cp[2],
    );
    const occlusionFade = 0.2 + 0.8 * Math.min(1, Math.max(0, (camDist - 0.22) / 0.38));

    let n = 0;
    for (let i = 0; i < cap; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) { p.active = false; free.current.give(i); continue; }
      // 湍流
      p.x += (p.vx + Math.sin(t * 1.6 + p.seed) * 0.012) * dt;
      p.z += (p.vz + Math.cos(t * 1.3 + p.seed * 1.7) * 0.012) * dt;
      p.y += p.vy * dt;
      if (sp.toxic && p.age < 0.8) p.y -= p.vy * dt * 0.7; // 毒气先贴液面蔓延
      const k = p.age / p.life;
      const fadeIn = Math.min(1, k / 0.15);
      const fadeOut = k > 0.55 ? 1 - (k - 0.55) / 0.45 : 1;
      positions[n * 3] = p.x;
      positions[n * 3 + 1] = p.y + 0.004;
      positions[n * 3 + 2] = p.z;
      sizes[n] = p.size0 * (0.5 + k * 1.8);
      alphas[n] = fadeIn * fadeOut * (sp.steam ? 0.4 : 0.62) * occlusionFade;
      n++;
    }
    geo.setDrawRange(0, n);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  });

  return (
    <points frustumCulled={false} renderOrder={40}>
      <bufferGeometry ref={geoRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
        <bufferAttribute attach="attributes-aAlpha" args={[alphas, 1]} />
      </bufferGeometry>
      <shaderMaterial
        ref={matRef}
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={{
          uMap: { value: softParticleTexture() },
          uColor: { value: new THREE.Color('#888888') },
        }}
        transparent
        depthWrite={false}
      />
    </points>
  );
}
