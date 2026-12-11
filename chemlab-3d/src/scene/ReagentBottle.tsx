import { useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Reagent } from '../engine/types';
import { useLab } from '../store/lab';
import { dragState } from '../interaction/dragState';
import { BottleLabel } from './ShelfBottles';

/** 第 i 个试剂瓶在架上的位置。 */
export function bottlePosition(i: number): [number, number, number] {
  if (i < 14) return [-1.2 + i * 0.185, 0.054, -0.48];
  return [-1.11 + (i - 14) * 0.185, 0.264, -0.66];
}

export function ReagentBottle({ reg, index }: { reg: Reagent; index: number }) {
  const hovered = useLab((s) => s.hoveredReagent === reg.id);
  const level = useLab((s) => s.bottleLevels[reg.id] ?? 0);
  const startDrag = useLab((s) => s.startDrag);
  const hoverReagent = useLab((s) => s.hoverReagent);
  const pos = bottlePosition(index);
  const groupRef = useRef<THREE.Group>(null);
  const frac = Math.max(0, Math.min(1, level / reg.bottleCapacity));

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    startDrag(reg.id);
    if (useLab.getState().dragging) {
      dragState.active = true;
      dragState.reagentId = reg.id;
      dragState.pos.set(pos[0], 0.34, pos[2]);
      dragState.overTarget = null;
    }
  };



  return (
    <group
      ref={groupRef}
      position={pos}
      onPointerDown={onDown}
      onPointerOver={(e) => { e.stopPropagation(); hoverReagent(reg.id); document.body.style.cursor = 'grab'; }}
      onPointerOut={() => { hoverReagent(null); document.body.style.cursor = ''; }}
    >
      {/* 玻璃/瓶盖/危险环由 ShelfBottles 静态合并渲染，这里只放标签 */}
      <BottleLabel reg={reg} />
      {/* 透明命中体：保证指针可拾取 */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.037, 0.037, 0.12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* 液体内容物（瓶身内腔 0.008~0.058） */}
      {frac > 0.01 && reg.state === 'liquid' && (
        <mesh position={[0, 0.008 + 0.046 * frac / 2, 0]}>
          <cylinderGeometry args={[0.0294, 0.0294, 0.046 * frac, 20]} />
          <meshPhysicalMaterial
            color={reg.color}
            roughness={0.12}
            transmission={0.25}
            thickness={0.02}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}
      {/* 固体试剂堆 */}
      {frac > 0.01 && reg.state === 'solid' && reg.id !== 'na' && (
        <mesh position={[0, 0.014, 0]}>
          <coneGeometry args={[0.024, 0.022 * frac + 0.006, 16]} />
          <meshStandardMaterial color={reg.color} roughness={0.85} metalness={reg.category === 'metal' ? 0.6 : 0} />
        </mesh>
      )}
      {/* 钠：煤油 + 金属块 */}
      {reg.id === 'na' && frac > 0.01 && (
        <group>
          <mesh position={[0, 0.030, 0]}>
            <cylinderGeometry args={[0.0282, 0.0282, 0.040, 20]} />
            <meshStandardMaterial color="#d8c878" roughness={0.1} transparent opacity={0.55} />
          </mesh>
          <mesh position={[0, 0.016, 0]}>
            <dodecahedronGeometry args={[0.011, 0]} />
            <meshStandardMaterial color="#ccd0d6" roughness={0.3} metalness={0.85} />
          </mesh>
        </group>
      )}

      {/* 危险提示环（瓶身上部） */}
      {reg.hazard.length > 0 && (
        <mesh position={[0, 0.011, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.0321, 0.0016, 8, 40]} />
          <meshStandardMaterial color="#d0342c" roughness={0.45} />
        </mesh>
      )}

      {/* 悬停高亮环 */}
      {hovered && (
        <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.040, 0.0028, 8, 32]} />
          <meshBasicMaterial color="#37d6e8" />
        </mesh>
      )}
    </group>
  );
}

