import { useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Reagent } from '../engine/types';
import { useLab } from '../store/lab';
import { REAGENTS } from '../engine/resolver';
import { dragState } from '../interaction/dragState';

const ROW1 = 14;

/**
 * 第 i 个试剂瓶在架上的位置。
 * 第一排固定 14 个；第二排按剩余数量自适应间距（最宽 ±1.2m），
 * 试剂增加时不会越出架面或与立柱相撞。
 */
export function bottlePosition(i: number): [number, number, number] {
  if (i < ROW1) return [-1.2 + i * 0.185, 0.054, -0.48];
  const count = Math.max(1, REAGENTS.length - ROW1);
  const spacing = Math.min(0.185, 2.4 / Math.max(1, count - 1));
  const start = -((count - 1) * spacing) / 2;
  return [start + (i - ROW1) * spacing, 0.264, -0.66];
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
      {/* 玻璃/瓶盖/标签/液体均由 ShelfBottles 合并渲染，这里只保留交互命中体 */}
      {/* 透明命中体：保证指针可拾取 */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.037, 0.037, 0.12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* 普通液体已由 ShelfBottles 合并渲染；钠瓶的煤油单独保留 */}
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

