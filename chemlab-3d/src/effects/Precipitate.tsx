import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { IndexPool } from './pool';
import { useLab, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';

interface Flake {
  active: boolean; x: number; y: number; z: number;
  seed: number; settleAt: number; settled: boolean; size: number;
  rx: number; ry: number;
}

const MAX = 800;

/**
 * 沉淀三阶段：浑浊（液体材质）→ 絮状/颗粒悬浮翻滚 → 缓慢沉降堆积。
 * 沉积层在反应结束后依据容器 precipitates 持久保留，直到清洗。
 */
export function Precipitate({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const quality = useLab((s) => s.quality);
  const cap = Math.floor(MAX * (quality === 'high' ? 1 : quality === 'med' ? 0.6 : 0.35));
  const flakeRef = useRef<THREE.InstancedMesh>(null);
  const sedRef = useRef<THREE.Mesh>(null);
  const sedMat = useRef<THREE.MeshStandardMaterial>(null);
  const flakeMat = useRef<THREE.MeshStandardMaterial>(null);
  const pool = useMemo<Flake[]>(
    () => Array.from({ length: MAX }, () => ({
      active: false, x: 0, y: 0, z: 0, seed: Math.random() * 100,
      settleAt: 0, settled: false, size: 1, rx: Math.random() * 3, ry: Math.random() * 3,
    })),
    [],
  );
  const free = useRef(new IndexPool(cap));
  useMemo(() => free.current.reset(cap), [cap]);
  const anim = useRef({
    until: 0, start: 0, settle: 6, style: 'granular' as string,
    color: new THREE.Color('#ffffff'), targetColor: new THREE.Color('#ffffff'),
    colorTween: null as { from: THREE.Color; to: THREE.Color; start: number; dur: number } | null,
    growth: 1, amount: 0,
  });
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') {
      anim.current.until = 0;
      pool.forEach((f) => { f.active = false; });
      free.current.reset(cap);
      // 沉积层保留：从容器状态恢复颜色
      const ps = useLab.getState()[containerId].precipitates;
      if (ps.length > 0) anim.current.color.set(ps[ps.length - 1].color);
      anim.current.growth = 1;
      return;
    }
    if (ev.containerId !== containerId) return;
    // 沉淀溶解：立即清空悬浮颗粒，沉积层随 store 中的残留移除而消失
    if (ev.effect === 'dissolve') {
      pool.forEach((f) => { f.active = false; });
      free.current.reset(cap);
      anim.current.until = 0;
      anim.current.growth = 0;
      return;
    }
    if (ev.effect === 'precipitate') {
      const p = ev.params;
      const a = anim.current;
      a.start = performance.now();
      a.until = a.start + (ev.duration || 8) * 1000;
      a.settle = (p.settle as number) ?? 5;
      a.style = (p.style as string) ?? 'granular';
      a.color.set((p.color as string) ?? '#ffffff');
      a.targetColor.copy(a.color);
      a.amount = (p.amount as number) ?? 0.5;
      a.growth = 0;
      const count = Math.min(cap, Math.floor(a.amount * 550));
      const surface = fillRatio(useLab.getState()[containerId]) * (dims.height - 0.012);
      for (let n = 0; n < count; n++) {
        const idx = free.current.take();
        if (idx === undefined) break;
        const f = pool[idx];
        f.active = true;
        f.settled = false;
        const r = Math.sqrt(Math.random()) * dims.radius * 0.88;
        const ang = Math.random() * Math.PI * 2;
        f.x = Math.cos(ang) * r;
        f.z = Math.sin(ang) * r;
        f.y = 0.01 + Math.random() * Math.max(0.01, surface - 0.015);
        f.settleAt = a.start + a.settle * 1000 * (0.35 + Math.random() * 0.65);
        f.size = a.style === 'flocculent' ? 1.6 + Math.random() * 1.4 : 0.7 + Math.random() * 0.7;
        f.seed = Math.random() * 100;
      }
    }
    if (ev.effect === 'precipitateColor') {
      const p = ev.params;
      anim.current.colorTween = {
        from: new THREE.Color((p.from as string) ?? '#ffffff'),
        to: new THREE.Color((p.to as string) ?? '#111111'),
        start: performance.now(),
        dur: (ev.duration || 3) * 1000,
      };
    }
  }), [containerId, pool, cap, dims]);

  useFrame((state, dt) => {
    const mesh = flakeRef.current;
    const sed = sedRef.current;
    if (!mesh || !sed) return;
    const s = useLab.getState();
    const c = s[containerId];
    const a = anim.current;
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const surface = (s.visual[containerId].fillOverride ?? fillRatio(c)) * (dims.height - 0.012);

    // 颜色 tween
    if (a.colorTween) {
      const k = Math.min(1, (now - a.colorTween.start) / a.colorTween.dur);
      a.color.copy(a.colorTween.from).lerp(a.colorTween.to, k);
      if (k >= 1) a.colorTween = null;
    }
    if (flakeMat.current) flakeMat.current.color.copy(a.color);
    if (sedMat.current) sedMat.current.color.copy(a.color);

    // 沉积层高度：沉淀总量 × 生长进度
    const total = c.precipitates.reduce((x, p) => x + p.amount, 0);
    if (now < a.until) {
      a.growth = Math.min(1, (now - a.start) / ((a.settle + 1.5) * 1000));
    } else if (total > 0) {
      a.growth = 1;
    }
    const sedH = Math.min(0.03, total * 0.022) * a.growth;
    sed.visible = sedH > 0.001 && !c.damaged;
    sed.scale.y = Math.max(0.001, sedH);
    sed.position.y = 0.004 + sedH / 2;

    // 粒子：悬浮翻滚 → 沉降
    let n = 0;
    const stirring = c.stirring;
    for (let i = 0; i < cap; i++) {
      const f = pool[i];
      if (!f.active) continue;
      if (!f.settled) {
        if (now >= f.settleAt && !stirring) {
          // 沉降到沉积层表面
          const targetY = 0.006 + sedH + Math.random() * 0.002;
          f.y += (targetY - f.y) * Math.min(1, dt * 1.2);
          f.x += Math.sin(t * 1.5 + f.seed) * 0.0002;
          if (Math.abs(f.y - targetY) < 0.0015) f.settled = true;
        } else {
          // 悬浮翻滚（搅拌时更剧烈）
          const sw = stirring ? 0.0012 : 0.0004;
          f.x += Math.sin(t * 2.2 + f.seed) * sw;
          f.z += Math.cos(t * 1.8 + f.seed * 1.3) * sw;
          f.y += Math.sin(t * 1.1 + f.seed * 2.1) * sw * 0.5;
          f.y = Math.max(0.008, Math.min(surface - 0.004, f.y));
          const rr = Math.hypot(f.x, f.z);
          if (rr > dims.radius * 0.9) { f.x *= 0.95; f.z *= 0.95; }
        }
        f.rx += dt * (stirring ? 2.5 : 0.8);
        f.ry += dt * 0.6;
      }
      if (now > a.until + 2500 && !f.settled) f.settled = true;
      if (f.settled && now > a.until + 4000) { f.active = false; free.current.give(i); continue; } // 并入沉积层
      dummy.position.set(f.x, f.y + 0.004, f.z);
      dummy.rotation.set(f.rx, f.ry, f.seed);
      const sc = f.size * (a.style === 'flocculent' ? 1.4 : 1);
      dummy.scale.set(sc, sc * (a.style === 'flocculent' ? 0.45 : 1), sc);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={flakeRef} args={[undefined, undefined, MAX]} frustumCulled={false} renderOrder={29}>
        <dodecahedronGeometry args={[0.0026, 0]} />
        <meshStandardMaterial ref={flakeMat} color="#ffffff" roughness={0.8} transparent opacity={0.92} />
      </instancedMesh>
      {/* 沉积层：顶面噪声起伏 */}
      <mesh ref={sedRef} visible={false}>
        <cylinderGeometry args={[dims.radius * 0.94, dims.radius * 0.96, 1, 28]} />
        <meshStandardMaterial ref={sedMat} color="#ffffff" roughness={0.95} />
      </mesh>
    </group>
  );
}
