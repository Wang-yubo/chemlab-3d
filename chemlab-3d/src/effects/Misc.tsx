import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { useLab, CONTAINER_POS, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';
import { crackTexture, softParticleTexture } from '../scene/textures';
import { playSound } from '../audio/synth';

/** 溢出：液流沿杯壁 + 台面液渍（渍迹持久到清洗/重置）。 */
export function Overflow({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const pos = CONTAINER_POS[containerId];
  const streamRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const anim = useRef({ until: 0, color: '#cfe4ee' });

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { anim.current.until = 0; return; }
    if (ev.effect !== 'overflow' || ev.containerId !== containerId) return;
    anim.current.until = performance.now() + (ev.duration || 2.5) * 1000;
    anim.current.color = (ev.params.color as string) ?? '#cfe4ee';
    useLab.setState({
      stain: { color: anim.current.color, x: pos[0] + 0.11, z: pos[2] + 0.07 },
    });
    if (matRef.current) matRef.current.color.set(anim.current.color);
  }), [containerId, pos]);

  useFrame(() => {
    const m = streamRef.current;
    if (!m) return;
    const on = performance.now() < anim.current.until;
    m.visible = on;
    if (on && matRef.current) {
      matRef.current.opacity = 0.55 + Math.sin(performance.now() * 0.02) * 0.1;
    }
  });

  const h = dims.height;
  return (
    <mesh
      ref={streamRef}
      visible={false}
      position={[dims.radius + 0.004, h * 0.45, 0.01]}
      rotation={[0, 0, -0.12]}
      renderOrder={31}
    >
      <cylinderGeometry args={[0.0035, 0.005, h * 0.95, 6]} />
      <meshBasicMaterial ref={matRef} color="#cfe4ee" transparent opacity={0.6} depthWrite={false} />
    </mesh>
  );
}

/** 干烧开裂：裂纹贴图闪现 → 容器损毁（store 已置 damaged）。 */
export function Crack({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const ref = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const anim = useRef({ until: 0 });

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { anim.current.until = 0; return; }
    if (ev.effect !== 'crack' || ev.containerId !== containerId) return;
    anim.current.until = performance.now() + 1100;
  }), [containerId]);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const left = anim.current.until - performance.now();
    m.visible = left > 0;
    if (left > 0 && matRef.current) {
      const k = 1 - left / 1100;
      matRef.current.opacity = k < 0.7 ? 0.9 : 0.9 * (1 - (k - 0.7) / 0.3);
      m.scale.setScalar(1 + k * 0.03);
    }
  });

  return (
    <mesh ref={ref} visible={false} position={[0, dims.height * 0.5, 0]} renderOrder={32}>
      <cylinderGeometry args={[dims.radius + 0.001, dims.radius + 0.001, dims.height * 0.9, 24, 1, true]} />
      <meshBasicMaterial ref={matRef} map={crackTexture()} transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** 结晶：杯壁蓝色晶簇生长，保留到清洗。 */
export function Crystal({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const ref = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const anim = useRef({ start: -1, dur: 7, visible: false });
  const N = 30;
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => {
    // 前半圈壁生晶簇，后半底部堆积晶体
    const onWall = i < 18;
    return {
      onWall,
      a: (i / N) * Math.PI * 2 + Math.random() * 0.5,
      y: onWall ? 0.008 + Math.random() * 0.05 : 0.006 + Math.random() * 0.006,
      s: (onWall ? 0.55 : 0.35) + Math.random() * 0.75,
      delay: Math.random() * 0.55,
      rot: Math.random() * Math.PI,
      tint: Math.random(),
    };
  }), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') {
      // 清洗/重置时清除；反应开始或打断时若容器洁净则隐藏
      const c = useLab.getState()[containerId];
      if (c.clean) anim.current.visible = false;
      return;
    }
    if (ev.effect !== 'crystal' || ev.containerId !== containerId) return;
    anim.current.start = performance.now();
    anim.current.dur = (ev.duration || 7) * 1000;
    anim.current.visible = true;
    if (matRef.current && ev.params.color) matRef.current.color.set(ev.params.color as string);
    // 结晶完成音效
    window.setTimeout(() => playSound('crystal'), (ev.duration || 7) * 1000 * 0.6);
  }), [containerId]);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const a = anim.current;
    m.visible = a.visible;
    if (!a.visible) return;
    const t = a.start < 0 ? 1 : Math.min(1, (performance.now() - a.start) / a.dur);
    seeds.forEach((sd, i) => {
      const k = Math.max(0, Math.min(1, (t - sd.delay) / (1 - sd.delay)));
      const e = k * k * (3 - 2 * k);
      const r = dims.radius * (sd.onWall ? 0.88 : 0.45) * (sd.onWall ? 1 : Math.sqrt(sd.tint));
      dummy.position.set(Math.cos(sd.a) * r, sd.y + 0.004, Math.sin(sd.a) * r);
      dummy.rotation.set(sd.rot, sd.a, sd.rot * 0.5);
      // 壁生晶簇拉长，底部晶体更矮胖
      if (sd.onWall) dummy.scale.set(sd.s * e * 0.75, sd.s * e * 1.5, sd.s * e * 0.75);
      else dummy.scale.set(sd.s * e * 1.2, sd.s * e * 0.9, sd.s * e * 1.2);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false} visible={false} renderOrder={28}>
      <octahedronGeometry args={[0.008, 0]} />
      <meshPhysicalMaterial
        ref={matRef}
        color="#2196f3"
        roughness={0.1}
        metalness={0}
        transmission={0.3}
        thickness={0.012}
        ior={1.6}
        emissive="#0a3a6a"
        emissiveIntensity={0.35}
        clearcoat={1}
        clearcoatRoughness={0.15}
      />
    </instancedMesh>
  );
}

/**
 * 金属置换沉积：活泼金属表面析出另一种金属（析铜 / 银树）。
 * 以金属块所在位置为中心，晶粒逐渐生长并包裹住原金属。
 */
export function Deposit({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const ref = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const N = 46;
  const anim = useRef({ start: -1, dur: 6, visible: false });
  const seeds = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => {
        // 围绕金属块聚集，越靠中心越密
        const a = (i / N) * Math.PI * 2 * 3;
        const r = Math.pow(Math.random(), 0.6) * dims.radius * 0.55;
        return {
          a,
          r,
          y: Math.random() * 0.016,
          s: 0.5 + Math.random() * 1.1,
          delay: Math.random() * 0.55,
          rot: Math.random() * Math.PI,
        };
      }),
    [dims],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(
    () =>
      effectBus.on((ev) => {
        if (ev.effect === 'stop-all') {
          const c = useLab.getState()[containerId];
          if (c.clean) anim.current.visible = false;
          return;
        }
        if (ev.effect !== 'deposit' || ev.containerId !== containerId) return;
        anim.current.start = performance.now();
        anim.current.dur = (ev.duration || 6) * 1000;
        anim.current.visible = true;
        if (matRef.current && ev.params.color) {
          matRef.current.color.set(ev.params.color as string);
        }
      }),
    [containerId],
  );

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const a = anim.current;
    m.visible = a.visible;
    if (!a.visible) return;
    const t = a.start < 0 ? 1 : Math.min(1, (performance.now() - a.start) / a.dur);
    for (let i = 0; i < N; i++) {
      const sd = seeds[i];
      const k = Math.max(0, Math.min(1, (t - sd.delay) / (1 - sd.delay)));
      const e = k * k * (3 - 2 * k);
      const rad = sd.r * (0.55 + e * 0.45);
      dummy.position.set(Math.cos(sd.a) * rad, sd.y + 0.004 + e * 0.004, Math.sin(sd.a) * rad);
      dummy.rotation.set(sd.rot, sd.a, sd.rot * 0.6);
      dummy.scale.setScalar(sd.s * e);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false} visible={false} renderOrder={28}>
      <octahedronGeometry args={[0.0045, 0]} />
      <meshStandardMaterial ref={matRef} color="#b87333" roughness={0.32} metalness={0.9} />
    </instancedMesh>
  );
}

/** 入水色丝扩散：新液体落入时的云雾状晕开。 */
export function Diffusion({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const geoRef = useRef<THREE.BufferGeometry>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const N = 22;
  const pos = useMemo(() => new Float32Array(N * 3), []);
  const parts = useMemo(() => Array.from({ length: N }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1,
  })), []);
  const anim = useRef({ until: 0, start: 0 });

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { anim.current.until = 0; return; }
    if (ev.effect !== 'diffusion' || ev.containerId !== containerId) return;
    const s = useLab.getState();
    const surface = (s.visual[containerId].fillOverride ?? fillRatio(s[containerId])) * (dims.height - 0.012);
    anim.current.start = performance.now();
    anim.current.until = anim.current.start + (ev.duration || 2) * 1000;
    if (matRef.current) matRef.current.color.set((ev.params.color as string) ?? '#ffffff');
    for (const p of parts) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * dims.radius * 0.25;
      p.x = Math.cos(a) * r; p.z = Math.sin(a) * r;
      p.y = surface * (0.55 + Math.random() * 0.35);
      p.vx = Math.cos(a) * 0.012; p.vz = Math.sin(a) * 0.012;
      p.vy = -0.008 - Math.random() * 0.01;
      p.age = 0; p.life = (ev.duration || 2) * (0.6 + Math.random() * 0.4);
    }
  }), [containerId, parts, dims]);

  useFrame((_, dt) => {
    const geo = geoRef.current;
    if (!geo) return;
    const on = performance.now() < anim.current.until;
    let n = 0;
    if (on) {
      for (const p of parts) {
        p.age += dt;
        if (p.age >= p.life) continue;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vx *= 0.985; p.vz *= 0.985;
        pos[n * 3] = p.x; pos[n * 3 + 1] = p.y + 0.004; pos[n * 3 + 2] = p.z;
        n++;
      }
    }
    geo.setDrawRange(0, n);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (matRef.current) {
      const k = (performance.now() - anim.current.start) / Math.max(1, anim.current.until - anim.current.start);
      matRef.current.opacity = on ? 0.5 * (1 - k) : 0;
    }
  });

  return (
    <points frustumCulled={false} renderOrder={27}>
      <bufferGeometry ref={geoRef}>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
      </bufferGeometry>
      <pointsMaterial ref={matRef} map={softParticleTexture()} size={0.03} transparent opacity={0} depthWrite={false} sizeAttenuation />
    </points>
  );
}

/** 反应发光（镁燃烧等）。 */
export function Glow({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const ref = useRef<THREE.PointLight>(null);
  const anim = useRef({ until: 0, start: 0, intensity: 2 });

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { anim.current.until = 0; return; }
    if (ev.effect !== 'glow' || ev.containerId !== containerId) return;
    anim.current.start = performance.now();
    anim.current.until = anim.current.start + (ev.duration || 3) * 1000;
    anim.current.intensity = (ev.params.intensity as number) ?? 2;
  }), [containerId]);

  useFrame(() => {
    const l = ref.current;
    if (!l) return;
    const left = anim.current.until - performance.now();
    if (left <= 0) { l.intensity = 0; return; }
    const k = left / Math.max(1, anim.current.until - anim.current.start);
    const gentle = useLab.getState().gentle;
    l.intensity = anim.current.intensity * k * (gentle ? 0.4 : 1) * (0.85 + Math.random() * 0.3);
  });

  return <pointLight ref={ref} position={[0, dims.height * 0.6, 0]} intensity={0} distance={1.4} decay={2} color="#fff6e0" />;
}
