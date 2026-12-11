import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useLab, CONTAINER_POS, CONTAINER_DIMS, CONTAINER_IDS, type ContainerId } from '../store/lab';
import { REAGENT_MAP, REAGENTS } from '../engine/resolver';
import { dragState, resetDragState } from './dragState';
import { useGhostBottleModel } from '../scene/modelAssets';
import { ModelBoundary } from '../scene/ModelBoundary';
import { bottlePosition } from '../scene/ReagentBottle';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 拖拽控制：指针 → 平面射线求交 → 瞬态位置；松手判定投放。 */
export function DragController() {
  const { gl, camera } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.32), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const hit = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      if (!dragState.active) return;
      const rect = el.getBoundingClientRect();
      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(plane, hit)) {
        hit.x = clamp(hit.x, -1.6, 1.6);
        hit.z = clamp(hit.z, -0.85, 0.8);
        dragState.pos.lerp(hit, 0.55);
        let over: ContainerId | null = null;
        for (const id of CONTAINER_IDS) {
          const p = CONTAINER_POS[id];
          const d = Math.hypot(hit.x - p[0], hit.z - p[2]);
          const r = id === 'beaker' ? 0.17 : id === 'flask' ? 0.14 : 0.1;
          if (d < r) over = id;
        }
        dragState.overTarget = over;
      }
    };
    const up = () => {
      if (!dragState.active) return;
      const s = useLab.getState();
      const target = dragState.overTarget;
      const id = dragState.reagentId;
      resetDragState();
      if (target && id) s.startPour(id, target);
      else s.endDrag();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        const s = useLab.getState();
        if (dragState.active) { resetDragState(); s.endDrag(); }
        else if (s.pouring) { e.preventDefault(); s.stopPour(); }
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
  }, [gl, camera, raycaster, plane, ndc, hit]);

  return null;
}

/** 拖拽中的幽灵瓶。 */
export function GhostBottle() {
  const dragging = useLab((s) => s.dragging);
  const ref = useRef<THREE.Group>(null);
  const reg = dragging ? REAGENT_MAP[dragging.reagentId] : null;

  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    const on = dragState.active && !!useLab.getState().dragging;
    g.visible = on;
    if (!on) return;
    g.position.lerp(dragState.pos, 0.4);
    const t = state.clock.elapsedTime;
    g.rotation.z = Math.sin(t * 2.2) * 0.04;
    g.rotation.x = Math.cos(t * 1.7) * 0.03;
  });

  if (!reg) return null;
  return (
    <group ref={ref} visible={false}>
      <ModelBoundary fallback={null}>
        <GhostBottleModel regId={reg.id} />
      </ModelBoundary>
      <mesh position={[0, 0.008 + 0.023, 0]}>
        <cylinderGeometry args={[0.0282, 0.0282, 0.046, 18]} />
        <meshStandardMaterial color={reg.color} roughness={0.2} transparent opacity={0.85} />
      </mesh>
      {/* 落点投影 */}
      <mesh position={[0, -0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.035, 20]} />
        <meshBasicMaterial color="#37d6e8" transparent opacity={0.25} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** 容器口投放区高亮环。 */
export function DropZones() {
  return (
    <>
      <DropZone id="beaker" />
      <DropZone id="testtube" />
      <DropZone id="flask" />
    </>
  );
}

function DropZone({ id }: { id: ContainerId }) {
  const pos = CONTAINER_POS[id];
  const dims = CONTAINER_DIMS[id];
  const ref = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((state) => {
    const m = ref.current;
    if (!m) return;
    const on = dragState.active;
    m.visible = on;
    if (!on) return;
    const over = dragState.overTarget === id;
    const t = state.clock.elapsedTime;
    const pulse = over ? 1 + Math.sin(t * 6) * 0.06 : 1;
    m.scale.setScalar(pulse);
    if (matRef.current) {
      matRef.current.color.set(over ? '#5dde9a' : '#37d6e8');
      matRef.current.opacity = over ? 0.9 : 0.4;
    }
  });

  return (
    <mesh ref={ref} visible={false} position={[pos[0], pos[1] + dims.height + 0.005, pos[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={45}>
      <torusGeometry args={[dims.radius * 1.25, 0.0035, 8, 36]} />
      <meshBasicMaterial ref={matRef} color="#37d6e8" transparent opacity={0.4} depthWrite={false} />
    </mesh>
  );
}

/** 供 PourController 使用的瓶架归位坐标。 */
export function rackPosOf(reagentId: string): [number, number, number] {
  const i = REAGENTS.findIndex((r) => r.id === reagentId);
  return bottlePosition(Math.max(0, i));
}


/** 幽灵瓶模型：单独成组件以便错误边界捕获 GLB 失败。 */
function GhostBottleModel({ regId }: { regId: string }) {
  const reg = REAGENT_MAP[regId] ?? REAGENT_MAP.water;
  const model = useGhostBottleModel(reg);
  return <primitive object={model} dispose={null} />;
}
