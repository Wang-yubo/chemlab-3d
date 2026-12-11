import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { useLab, CONTAINER_POS, type ContainerId } from '../store/lab';

/** 相机指令（UI 按钮 → CameraRig，瞬态不进 store）。 */
export const cameraCmd = { preset: 'default' as 'default' | 'close' | 'rack', seq: 0 };
export function setCameraPreset(p: 'default' | 'close' | 'rack'): void {
  cameraCmd.preset = p;
  cameraCmd.seq++;
}

const PRESETS: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  default: { pos: [0, 0.62, 1.28], target: [0, 0.12, 0.02] },
  close: { pos: [0.14, 0.3, 0.66], target: [0, 0.1, 0.25] },
  rack: { pos: [0, 0.45, 0.5], target: [0, 0.2, -0.57] },
};

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const dragging = useLab((s) => s.dragging !== null || s.pouring !== null);
  const { camera } = useThree();
  const trans = useRef<{ t: number; fromP: THREE.Vector3; toP: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3 } | null>(null);
  const lastCmd = useRef(0);
  const lastPush = useRef<[number, number, number] | null>(null);
  const shakePrev = useRef(new THREE.Vector3());

  useEffect(() => {
    camera.position.set(...PRESETS.default.pos);
  }, [camera]);

  useFrame((_, dt) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const s = useLab.getState();

    // 预设机位切换
    if (cameraCmd.seq !== lastCmd.current) {
      lastCmd.current = cameraCmd.seq;
      const p = PRESETS[cameraCmd.preset];
      trans.current = {
        t: 0,
        fromP: camera.position.clone(), toP: new THREE.Vector3(...p.pos),
        fromT: controls.target.clone(), toT: new THREE.Vector3(...p.target),
      };
    }
    // 反应高潮推近
    if (s.pushTarget && s.pushTarget !== lastPush.current) {
      lastPush.current = s.pushTarget;
      const [x, y, z] = s.pushTarget;
      trans.current = {
        t: 0,
        fromP: camera.position.clone(), toP: new THREE.Vector3(x + 0.12, y + 0.24, z + 0.42),
        fromT: controls.target.clone(), toT: new THREE.Vector3(x, y + 0.08, z),
      };
    }
    if (!s.pushTarget) lastPush.current = null;

    if (trans.current) {
      const tr = trans.current;
      tr.t = Math.min(1, tr.t + dt / 0.9);
      const e = tr.t * tr.t * (3 - 2 * tr.t);
      camera.position.lerpVectors(tr.fromP, tr.toP, e);
      controls.target.lerpVectors(tr.fromT, tr.toT, e);
      if (tr.t >= 1) trans.current = null;
    }

    controls.enabled = !dragging && !trans.current;
    controls.update();

    // 相机震动（柔和模式关闭）
    camera.position.sub(shakePrev.current);
    shakePrev.current.set(0, 0, 0);
    if (s.shake && !s.gentle && performance.now() < s.shake.until) {
      const k = s.shake.intensity * 0.02;
      shakePrev.current.set(
        (Math.random() - 0.5) * k,
        (Math.random() - 0.5) * k,
        (Math.random() - 0.5) * k * 0.5,
      );
      camera.position.add(shakePrev.current);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      minDistance={0.6}
      maxDistance={2.5}
      minPolarAngle={0.26}
      maxPolarAngle={1.4}
      target={PRESETS.default.target}
      enableDamping
      dampingFactor={0.08}
    />
  );
}

/** 供时间线使用的推近目标。 */
export function pushTargetFor(id: ContainerId): [number, number, number] {
  return CONTAINER_POS[id];
}
