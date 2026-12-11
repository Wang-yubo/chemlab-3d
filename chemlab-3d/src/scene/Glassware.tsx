import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLab, CONTAINER_POS, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';
import { REAGENT_MAP } from '../engine/resolver';
import { createLiquidMaterial, createLiquidGeometry, createLiquidConeGeometry } from './LiquidMaterial';
import { useGlassModel } from './modelAssets';
import { ModelBoundary, FallbackGlass } from './ModelBoundary';

/**
 * 液体几何参数：
 * - 烧杯/试管用等径圆柱；
 * - 锥形瓶用截锥，底面半径与锥身内壁一致，满液位到瓶颈（clamp 0.60）。
 */
type LiquidCfg =
  | { kind: 'cyl'; radius: number; y0: number; clamp: number }
  | { kind: 'cone'; rBottom: number; rTop: number; y0: number; clamp: number };

const LIQUID: Record<ContainerId, LiquidCfg> = {
  beaker: { kind: 'cyl', radius: 0.0670, y0: 0.005, clamp: 1 },
  testtube: { kind: 'cyl', radius: 0.0162, y0: 0.004, clamp: 1 },
  flask: { kind: 'cone', rBottom: 0.046, rTop: 0.0125, y0: 0.006, clamp: 0.6875 },
};

/** 玻璃仪器（Blender GLB 模型）+ 内部液体 + 固体内容物。 */
export function Glassware({ id }: { id: ContainerId }) {
  const damaged = useLab((s) => s[id].damaged);
  const select = useLab((s) => s.select);
  const pos = CONTAINER_POS[id];
  const dims = CONTAINER_DIMS[id];

  return (
    <group position={pos}>
      {!damaged && (
        <ModelBoundary fallback={<FallbackGlass kind={id} />}>
          <GlassModel kind={id} />
        </ModelBoundary>
      )}
      <Liquid id={id} />
      <SolidBits id={id} />
      {/* 拾取：点击选中容器 */}
      <mesh
        position={[0, dims.height / 2, 0]}
        onClick={(e) => { e.stopPropagation(); select(id); }}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}
      >
        <cylinderGeometry args={[dims.radius * 1.15, dims.radius * 1.15, dims.height, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** 仅负责调用 GLB hook，便于被错误边界包裹。 */
function GlassModel({ kind }: { kind: ContainerId }) {
  const quality = useLab((s) => s.quality);
  const model = useGlassModel(kind, quality);
  return <primitive object={model} dispose={null} />;
}

/** 液体：每帧向目标颜色/浑浊度/液位平滑过渡（≥1.5s 渐变）。 */
function Liquid({ id }: { id: ContainerId }) {
  const dims = CONTAINER_DIMS[id];
  const cfg = LIQUID[id];
  const mat = useMemo(() => createLiquidMaterial(), []);
  const geo = useMemo(
    () =>
      cfg.kind === 'cone'
        ? createLiquidConeGeometry(cfg.rBottom, cfg.rTop)
        : createLiquidGeometry(cfg.radius),
    [cfg],
  );
  const ref = useRef<THREE.Mesh>(null);
  const cur = useRef({ color: new THREE.Color('#cfe4ee'), turb: 0, fill: 0 });
  const targetColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, dt) => {
    const s = useLab.getState();
    const c = s[id];
    const v = s.visual[id];
    const mesh = ref.current;
    if (!mesh) return;
    let targetFill = c.damaged ? 0 : (v.fillOverride ?? fillRatio(c));
    targetFill = Math.min(targetFill, cfg.clamp);
    const fillH = targetFill * (dims.height - 0.012);
    const k = 1 - Math.exp(-dt * 4);
    cur.current.fill += (fillH - cur.current.fill) * k;
    mesh.scale.y = Math.max(0.0001, cur.current.fill);
    mesh.visible = cur.current.fill > 0.002 && !c.damaged;
    mat.uniforms.uDepth.value = Math.max(0.004, cur.current.fill);
    targetColor.set(v.color);
    cur.current.color.lerp(targetColor, 1 - Math.exp(-dt * 1.8));
    (mat.uniforms.uColor.value as THREE.Color).copy(cur.current.color);
    cur.current.turb += (v.turbidity - cur.current.turb) * (1 - Math.exp(-dt * 1.6));
    mat.uniforms.uTurbidity.value = cur.current.turb;
    let wave = 0.22;
    if (c.stirring) wave += 1.5;
    if (c.heating && c.temperature > 60) wave += 0.7;
    mat.uniforms.uWave.value = wave;
    mat.uniforms.uTime.value = state.clock.elapsedTime;
  });

  useEffect(() => () => {
    mat.dispose();
    geo.dispose();
  }, [mat, geo]);

  return <mesh ref={ref} geometry={geo} material={mat} position={[0, cfg.y0, 0]} />;
}

/** 固体内容物（金属粒/条/钉/片、粉末）。 */
function SolidBits({ id }: { id: ContainerId }) {
  const contents = useLab((s) => s[id].contents);
  const fired = useLab((s) => s[id].fired);
  const dims = CONTAINER_DIMS[id];
  const solids = contents.filter((c) => {
    const reg = REAGENT_MAP[c.reagentId];
    if (!reg || reg.state !== 'solid') return false;
    if (c.reagentId === 'na' && fired.includes('na-water')) return false;
    if (c.reagentId === 'mg' && fired.includes('mg-ignite')) return false;
    return true;
  });
  const y = 0.008;
  return (
    <group>
      {solids.map((c, i) => {
        const reg = REAGENT_MAP[c.reagentId];
        const ox = ((i % 3) - 1) * dims.radius * 0.35;
        const oz = ((i % 2) - 0.5) * dims.radius * 0.4;
        const common = { position: [ox, y, oz] as [number, number, number] };
        switch (c.reagentId) {
          case 'zn':
            return (
              <group key={c.reagentId} {...common}>
                {[0, 1, 2, 3].map((j) => (
                  <mesh key={j} position={[(j - 1.5) * 0.008, 0.004, (j % 2) * 0.007]} castShadow>
                    <dodecahedronGeometry args={[0.006, 0]} />
                    <meshStandardMaterial color={reg.color} roughness={0.55} metalness={0.7} />
                  </mesh>
                ))}
              </group>
            );
          case 'mg':
            return (
              <mesh key={c.reagentId} {...common} rotation={[0, 0.5, 0.08]} castShadow>
                <boxGeometry args={[0.05, 0.002, 0.008]} />
                <meshStandardMaterial color={reg.color} roughness={0.4} metalness={0.8} />
              </mesh>
            );
          case 'fe':
            return (
              <mesh key={c.reagentId} {...common} rotation={[0, 0.9, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.0035, 0.002, 0.05, 8]} />
                <meshStandardMaterial color={reg.color} roughness={0.5} metalness={0.85} />
              </mesh>
            );
          case 'cu':
            return (
              <mesh key={c.reagentId} {...common} rotation={[0.1, 0.4, 0]} castShadow>
                <boxGeometry args={[0.035, 0.0015, 0.025]} />
                <meshStandardMaterial color={reg.color} roughness={0.3} metalness={0.9} />
              </mesh>
            );
          case 'na':
            return (
              <mesh key={c.reagentId} {...common} castShadow>
                <sphereGeometry args={[0.007, 12, 10]} />
                <meshStandardMaterial color="#d8dce2" roughness={0.25} metalness={0.9} />
              </mesh>
            );
          case 'mno2':
            return (
              <mesh key={c.reagentId} {...common}>
                <coneGeometry args={[0.014, 0.008, 12]} />
                <meshStandardMaterial color={reg.color} roughness={1} />
              </mesh>
            );
          default:
            return null;
        }
      })}
    </group>
  );
}