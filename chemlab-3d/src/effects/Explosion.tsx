import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { useLab, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { softParticleTexture } from '../scene/textures';
import { playSound } from '../audio/synth';

const SHARDS = 42;
const FIRE = 60;

interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; spin: number }
interface FireP { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number }

/**
 * 爆炸分镜：白闪 + 冲击波环 + 玻璃碎片抛射 + 火球 + 浓烟。
 * 碎片使用预烘焙初速 + 重力积分（无需物理引擎）。
 */
export function Explosion({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const quality = useLab((s) => s.quality);
  const shardRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const fireGeoRef = useRef<THREE.BufferGeometry>(null);
  const fireMatRef = useRef<THREE.PointsMaterial>(null);
  const anim = useRef({ start: -1, shake: 0.8 });
  const shards = useMemo<Shard[]>(() => Array.from({ length: SHARDS }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, spin: 0,
  })), []);
  const fire = useMemo<FireP[]>(() => Array.from({ length: FIRE }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0.05,
  })), []);
  const firePos = useMemo(() => new Float32Array(FIRE * 3), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { anim.current.start = -1; return; }
    if (ev.effect !== 'explosion' || ev.containerId !== containerId) return;
    const s = useLab.getState();
    anim.current.start = performance.now();
    anim.current.shake = (ev.params.shake as number) ?? 0.8;
    // 白闪（柔和模式降级为暗橙弱闪）
    s.setFlash(s.gentle ? 0.22 : 0.9);
    if (!s.gentle) s.setShake(anim.current.shake, 700);
    playSound('explosion');
    playSound('glass');
    // 碎片初速（半球向上抛射）
    for (const sh of shards) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * dims.radius;
      sh.x = Math.cos(a) * r;
      sh.z = Math.sin(a) * r;
      sh.y = 0.02 + Math.random() * dims.height;
      const sp = 0.5 + Math.random() * 1.1;
      sh.vx = Math.cos(a) * sp * 0.7;
      sh.vz = Math.sin(a) * sp * 0.7;
      sh.vy = 0.8 + Math.random() * 1.4;
      sh.rx = Math.random() * 3; sh.ry = Math.random() * 3;
      sh.spin = (Math.random() - 0.5) * 12;
    }
    // 火球粒子
    for (const p of fire) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * 0.03;
      p.x = Math.cos(a) * rr; p.z = Math.sin(a) * rr;
      p.y = dims.height * 0.5 + Math.random() * 0.04;
      const sp = 0.25 + Math.random() * 0.5;
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp;
      p.vy = 0.4 + Math.random() * 0.7;
      p.age = 0; p.life = 0.5 + Math.random() * 0.7;
      p.size = 0.05 + Math.random() * 0.08;
    }
  }), [containerId, shards, fire, dims]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const a = anim.current;
    const shardMesh = shardRef.current;
    const ring = ringRef.current;
    const core = coreRef.current;
    const fgeo = fireGeoRef.current;
    if (!shardMesh || !ring || !core || !fgeo) return;
    if (a.start < 0) {
      shardMesh.count = 0; ring.visible = false; core.visible = false; fgeo.setDrawRange(0, 0);
      return;
    }
    const t = (performance.now() - a.start) / 1000;
    if (t > 3.2) {
      a.start = -1;
      shardMesh.count = 0; ring.visible = false; core.visible = false; fgeo.setDrawRange(0, 0);
      return;
    }
    // 冲击波环（0~0.45s）
    if (t < 0.45) {
      ring.visible = true;
      const k = t / 0.45;
      ring.scale.setScalar(0.2 + k * 7);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k);
    } else ring.visible = false;
    // 火球核心（0~0.35s）
    if (t < 0.35) {
      core.visible = true;
      const k = t / 0.35;
      core.scale.setScalar(0.4 + k * 2.6);
      (core.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    } else core.visible = false;
    // 碎片
    const fade = t > 2.4 ? Math.max(0, 1 - (t - 2.4) / 0.8) : 1;
    let n = 0;
    for (const sh of shards) {
      sh.vy -= 3.2 * dt;
      sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.z += sh.vz * dt;
      if (sh.y < 0.003) { sh.y = 0.003; sh.vy = Math.abs(sh.vy) * 0.25; sh.vx *= 0.7; sh.vz *= 0.7; }
      sh.rx += sh.spin * dt; sh.ry += sh.spin * 0.7 * dt;
      dummy.position.set(sh.x, sh.y, sh.z);
      dummy.rotation.set(sh.rx, sh.ry, 0);
      dummy.scale.setScalar(fade);
      dummy.updateMatrix();
      shardMesh.setMatrixAt(n++, dummy.matrix);
    }
    shardMesh.count = n;
    shardMesh.instanceMatrix.needsUpdate = true;
    // 火球粒子
    let fn = 0;
    for (const p of fire) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy -= 0.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      firePos[fn * 3] = p.x; firePos[fn * 3 + 1] = p.y; firePos[fn * 3 + 2] = p.z;
      fn++;
    }
    fgeo.setDrawRange(0, fn);
    (fgeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (fireMatRef.current) {
      const k = Math.min(1, t / 0.6);
      fireMatRef.current.color.setRGB(1, 0.55 - k * 0.3, 0.15);
      fireMatRef.current.opacity = Math.max(0, 0.9 - t * 0.45);
      fireMatRef.current.size = 0.09 + t * 0.1;
    }
  });

  return (
    <group>
      <instancedMesh ref={shardRef} args={[undefined, undefined, SHARDS]} frustumCulled={false} renderOrder={35}>
        <tetrahedronGeometry args={[0.009, 0]} />
        <meshPhysicalMaterial color="#dfeef2" roughness={0.05} metalness={0} transparent opacity={0.75} transmission={quality === 'low' ? 0 : 0.4} thickness={0.005} />
      </instancedMesh>
      <mesh ref={ringRef} visible={false} position={[0, dims.height * 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={42}>
        <ringGeometry args={[0.028, 0.036, 40]} />
        <meshBasicMaterial color="#ffe8c0" transparent opacity={0.7} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={coreRef} visible={false} position={[0, dims.height * 0.55, 0]} renderOrder={42}>
        <sphereGeometry args={[0.05, 16, 12]} />
        <meshBasicMaterial color="#ffb040" transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <points frustumCulled={false} renderOrder={43}>
        <bufferGeometry ref={fireGeoRef}>
          <bufferAttribute attach="attributes-position" args={[firePos, 3]} />
        </bufferGeometry>
        <pointsMaterial
          ref={fireMatRef}
          map={softParticleTexture()}
          color="#ff8830"
          size={0.09}
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}
