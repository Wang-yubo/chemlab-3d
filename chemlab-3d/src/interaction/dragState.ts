import * as THREE from 'three';
import type { ContainerId } from '../store/lab';

/**
 * 拖拽瞬态（不进 zustand，避免 60fps 重渲染）：
 * DragController 写入，GhostBottle / DropZone 每帧读取。
 */
export const dragState = {
  active: false,
  reagentId: null as string | null,
  pos: new THREE.Vector3(),
  overTarget: null as ContainerId | null,
};

export function resetDragState(): void {
  dragState.active = false;
  dragState.reagentId = null;
  dragState.overTarget = null;
}
