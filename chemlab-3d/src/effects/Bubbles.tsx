import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { IndexPool } from './pool';
import { useLab, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';

interface Bubble {
  active: boolean; x: number; y: number; z: number;
  vy: number; size: number; seed: number;
}

const MAX = 600;

/** 气泡：成核 → 上升摆动 → 液面破裂。instanced，零每帧分配。 */
export function Bubbles({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const quality = useLab((s) => s.quality);
  const cap = Math.floor(MAX * (quality === 'high' ? 1 : quality === 'med' ? 0.6 : 0.35));
  const ref = useRef<THREE.InstancedMesh>(null);
  const pool = useMemo<Bubble[]>(
    () => Array.from({ length: MAX }, () => ({ active: false, x: 0, y: 0, z: 0, vy: 0, size: 1, seed: Math.random() * 100 })),
    [],
  );
  const free = useRef(new IndexPool(cap));
  useMemo(() => free.current.reset(cap), [cap]);
  const spawn = useRef({ until: 0, rate: 0, size: 1, violent: false, nucleation: 'bottom', acc: 0 });
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') {
      spawn.current.until = 0;
      pool.forEach((b) => { b.active = false; });
      free.current.reset(cap);
      return;
    }
    if (ev.effect !== 'bubbles' || ev.containerId !== containerId) return;
    const p = ev.params;
    spawn.current = {
      until: performance.now() + (ev.duration || 6) * 1000,
      rate: (p.rate as number) ?? 100,
      size: (p.size as number) ?? 1,
      violent: !!p.violent,
      nucleation: (p.nucleation as string) ?? 'bottom',
      acc: 0,
    };
  }), [containerId, pool, cap]);

  useFrame((state, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const s = useLab.getState();
    const c = s[containerId];
    const v = s.visual[containerId];
    const surface = (v.fillOverride ?? fillRatio(c)) * (dims.height - 0.012);
    const now = performance.now();
    const sp = spawn.current;

    if (now < sp.until && surface > 0.01 && !c.damaged) {
      sp.acc += sp.rate * dt;
      while (sp.acc >= 1) {
        sp.acc -= 1;
        const idx = free.current.take();
        if (idx === undefined) break;
        const b = pool[idx];
        b.active = true;
        // 成核：底部随机点或固体表面（中心聚集）
        const r = sp.nucleation === 'solid'
          ? Math.random() * dims.radius * 0.3
          : Math.sqrt(Math.random()) * dims.radius * 0.85;
        const a = Math.random() * Math.PI * 2;
        b.x = Math.cos(a) * r;
        b.z = Math.sin(a) * r;
        b.y = 0.006 + Math.random() * 0.004;
        b.vy = (0.045 + Math.random() * 0.05) * (sp.violent ? 2 : 1);
        b.size = sp.size * (0.6 + Math.random() * 0.8);
        b.seed = Math.random() * 100;
      }
    }

    let n = 0;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < cap; i++) {
      const b = pool[i];
      if (!b.active) continue;
      b.y += b.vy * dt;
      b.x += Math.sin(t * 4 + b.seed) * 0.00035;
      b.z += Math.cos(t * 3.4 + b.seed) * 0.00035;
      if (b.y >= surface - 0.003) { b.active = false; free.current.give(i); continue; } // 液面破裂
      const grow = b.size * (0.7 + (b.y / Math.max(surface, 0.01)) * 0.5);
      dummy.position.set(b.x, b.y + 0.004, b.z);
      dummy.scale.setScalar(grow);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false} renderOrder={30}>
      <sphereGeometry args={[0.0022, 8, 6]} />
      <meshBasicMaterial color="#dff2ff" transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}
