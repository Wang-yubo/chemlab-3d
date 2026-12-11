import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLab, CONTAINER_POS, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { REAGENT_MAP } from '../engine/resolver';
import { fillRatio } from '../engine/color';
import { rackPosOf } from './DragController';
import { useReagentBottleModel } from '../scene/modelAssets';
import { ModelBoundary } from '../scene/ModelBoundary';
import { playSound } from '../audio/synth';

type Phase = 'idle' | 'move' | 'pour' | 'return';

const UP = new THREE.Vector3(0, 1, 0);
const DROP_AMOUNT = 0.05; // mL/滴
const DROP_INTERVAL = 0.45; // s/滴

/** 倾倒控制：瓶身飞位 → 倾斜倾倒（液流/颗粒）；滴管则竖直逐滴。 */
export function PourController() {
  const bottleRef = useRef<THREE.Group>(null);
  const dropperRef = useRef<THREE.Group>(null);
  const streamRef = useRef<THREE.Mesh>(null);
  const streamMat = useRef<THREE.MeshBasicMaterial>(null);
  const grainsRef = useRef<THREE.InstancedMesh>(null);
  const dropRef = useRef<THREE.Mesh>(null);
  const dropMat = useRef<THREE.MeshStandardMaterial>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpA = useMemo(() => new THREE.Vector3(), []);
  const tmpB = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);

  const st = useRef({
    phase: 'idle' as Phase,
    t: 0,
    acc: 0,
    dropT: 99,
    isDropper: false,
    reagentId: null as string | null,
    containerId: 'beaker' as ContainerId,
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
    cur: new THREE.Vector3(),
    tilt: 0,
    grainSeeds: Array.from({ length: 16 }, () => Math.random()),
  });

  useFrame((state, dt) => {
    const s = useLab.getState();
    const p = s.pouring;
    const a = st.current;
    const bottle = bottleRef.current;
    const dropper = dropperRef.current;
    const stream = streamRef.current;
    const grains = grainsRef.current;
    const drop = dropRef.current;
    if (!bottle || !dropper || !stream || !grains || !drop) return;

    if (p && a.phase === 'idle') {
      const reg = REAGENT_MAP[p.reagentId];
      a.phase = 'move';
      a.t = 0;
      a.acc = 0;
      a.dropT = 99;
      a.isDropper = reg?.dispenser === 'dropper';
      a.reagentId = p.reagentId;
      a.containerId = p.containerId;
      const cp = CONTAINER_POS[p.containerId];
      const dims = CONTAINER_DIMS[p.containerId];
      a.from.copy(bottle.position.lengthSq() > 0 ? bottle.position : new THREE.Vector3(...rackPosOf(p.reagentId)));
      if (a.isDropper) a.to.set(cp[0], cp[1] + dims.height + 0.13, cp[2]);
      else a.to.set(cp[0] - 0.1, cp[1] + dims.height + 0.1, cp[2]);
      a.cur.copy(a.from);
    }

    if (a.phase === 'move') {
      a.t = Math.min(1, a.t + dt / 0.35);
      const e = a.t * a.t * (3 - 2 * a.t);
      a.cur.lerpVectors(a.from, a.to, e);
      a.tilt = a.isDropper ? 0 : e * 2.0;
      if (a.t >= 1) a.phase = 'pour';
    } else if (a.phase === 'pour') {
      if (!p) {
        a.phase = 'return';
        a.t = 0;
        a.from.copy(a.cur);
        a.to.set(...rackPosOf(a.reagentId ?? 'water'));
      } else {
        const t = state.clock.elapsedTime;
        a.cur.copy(a.to);
        a.cur.y += Math.sin(t * 3) * 0.002;
        if (a.isDropper) {
          a.tilt = 0;
          a.acc += dt;
          a.dropT += dt;
          if (a.acc >= DROP_INTERVAL) {
            a.acc = 0;
            a.dropT = 0;
            s.commitPour(DROP_AMOUNT);
            playSound('drop');
          }
        } else {
          a.tilt = 2.0 + Math.sin(t * 2.4) * 0.03;
          a.acc += dt;
          if (a.acc >= 0.2) {
            const reg = REAGENT_MAP[p.reagentId];
            s.commitPour((reg?.pourRate ?? 20) * a.acc);
            a.acc = 0;
          }
        }
      }
    } else if (a.phase === 'return') {
      a.t = Math.min(1, a.t + dt / 0.3);
      const e = a.t * a.t * (3 - 2 * a.t);
      a.cur.lerpVectors(a.from, a.to, e);
      a.tilt = a.isDropper ? 0 : (1 - e) * 2.0;
      if (a.t >= 1) { a.phase = 'idle'; a.reagentId = null; }
    }

    const visible = a.phase !== 'idle';
    bottle.visible = visible && !a.isDropper;
    dropper.visible = visible && a.isDropper;
    bottle.position.copy(a.cur);
    bottle.rotation.set(0, 0, -a.tilt);
    dropper.position.copy(a.cur);

    const pouring = a.phase === 'pour' && !!p;
    const reg = a.reagentId ? REAGENT_MAP[a.reagentId] : null;
    const cp = CONTAINER_POS[a.containerId];
    const dims = CONTAINER_DIMS[a.containerId];
    const surface = (s.visual[a.containerId].fillOverride ?? fillRatio(s[a.containerId])) * (dims.height - 0.012);

    if (pouring && reg && a.isDropper) {
      // 逐滴：单液滴从滴管口落到液面
      stream.visible = false;
      grains.visible = false;
      const tipY = a.cur.y - 0.045;
      const targetY = cp[1] + surface + 0.006;
      const k = Math.min(1, a.dropT / 0.32);
      const ease = k * k;
      drop.visible = k < 1;
      drop.position.set(cp[0], tipY + (targetY - tipY) * ease, cp[2]);
      drop.scale.setScalar(1 - k * 0.3);
      if (dropMat.current) dropMat.current.color.set(reg.color);
    } else if (pouring && reg) {
      drop.visible = false;
      tmpA.set(a.cur.x + Math.sin(a.tilt) * 0.1, a.cur.y + Math.cos(a.tilt) * 0.1, a.cur.z);
      tmpB.set(cp[0], cp[1] + surface + 0.006, cp[2]);
      tmpDir.subVectors(tmpB, tmpA);
      const len = tmpDir.length();
      tmpDir.normalize();
      tmpQ.setFromUnitVectors(UP, tmpDir);
      const isLiquid = reg.state === 'liquid';
      stream.visible = isLiquid;
      grains.visible = !isLiquid;
      if (isLiquid) {
        stream.position.copy(tmpA).addScaledVector(tmpDir, len / 2);
        stream.quaternion.copy(tmpQ);
        stream.scale.set(1, len, 1);
        if (streamMat.current) {
          streamMat.current.color.set(reg.color);
          streamMat.current.opacity = 0.65 + Math.sin(state.clock.elapsedTime * 14) * 0.08;
        }
      } else {
        const t = state.clock.elapsedTime;
        for (let i = 0; i < 16; i++) {
          const k = ((t * 2.2) + a.grainSeeds[i]) % 1;
          const ease = k * k;
          dummy.position.lerpVectors(tmpA, tmpB, ease);
          dummy.position.x += Math.sin(a.grainSeeds[i] * 40) * 0.004;
          dummy.position.z += Math.cos(a.grainSeeds[i] * 40) * 0.004;
          dummy.scale.setScalar(0.6 + a.grainSeeds[i] * 0.5);
          dummy.updateMatrix();
          grains.setMatrixAt(i, dummy.matrix);
        }
        grains.instanceMatrix.needsUpdate = true;
        (grains.material as THREE.MeshStandardMaterial).color.set(reg.color);
      }
    } else {
      stream.visible = false;
      grains.visible = false;
      drop.visible = false;
    }
  });

  const reg = useLab((s) => (s.pouring ? REAGENT_MAP[s.pouring.reagentId] : null));
  const quality = useLab((s) => s.quality);
  const glassTrans = quality === 'low' ? 0 : 0.9;

  return (
    <group>
      {/* 倾倒瓶 */}
      <group ref={bottleRef} visible={false}>
        {reg && (
          <ModelBoundary fallback={null}>
            <PourBottle reg={reg} />
          </ModelBoundary>
        )}
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.0282, 0.0282, 0.046, 18]} />
          <meshStandardMaterial color={reg?.color ?? '#cfe4ee'} roughness={0.2} transparent opacity={0.9} />
        </mesh>
      </group>
      {/* 滴管（竖直） */}
      <group ref={dropperRef} visible={false}>
        <mesh position={[0, 0.02, 0]} renderOrder={25}>
          <cylinderGeometry args={[0.004, 0.0025, 0.09, 10]} />
          <meshPhysicalMaterial color="#ffffff" transmission={glassTrans} roughness={0.05} thickness={0.005} transparent opacity={0.55} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.012, 0]}>
          <cylinderGeometry args={[0.0022, 0.0022, 0.05, 8]} />
          <meshStandardMaterial color={reg?.color ?? '#e8e2d8'} roughness={0.2} transparent opacity={0.9} />
        </mesh>
        <mesh position={[0, 0.075, 0]}>
          <sphereGeometry args={[0.011, 12, 10]} />
          <meshStandardMaterial color="#c0453e" roughness={0.6} />
        </mesh>
      </group>
      {/* 液流 */}
      <mesh ref={streamRef} visible={false} renderOrder={26}>
        <cylinderGeometry args={[0.0035, 0.0045, 1, 6]} />
        <meshBasicMaterial ref={streamMat} color="#cfe4ee" transparent opacity={0.65} depthWrite={false} />
      </mesh>
      {/* 固体颗粒 */}
      <instancedMesh ref={grainsRef} args={[undefined, undefined, 16]} visible={false} frustumCulled={false} renderOrder={26}>
        <sphereGeometry args={[0.0028, 6, 5]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.6} />
      </instancedMesh>
      {/* 滴管单液滴 */}
      <mesh ref={dropRef} visible={false} renderOrder={26}>
        <sphereGeometry args={[0.004, 8, 6]} />
        <meshStandardMaterial ref={dropMat} color="#e8e2d8" roughness={0.15} transparent opacity={0.95} />
      </mesh>
    </group>
  );
}


/** 倾倒时的瓶身（复用 Blender 模型，随当前试剂变化）。 */
function PourBottle({ reg }: { reg: import('../engine/types').Reagent }) {
  const quality = useLab((s) => s.quality);
  const model = useReagentBottleModel(reg, quality);
  return <primitive object={model} dispose={null} />;
}
