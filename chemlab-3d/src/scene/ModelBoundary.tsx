import { Component, type ReactNode } from 'react';
import * as THREE from 'three';
import { useLab, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { createGlassMaterial } from './glass';
import { beakerProfile, flaskProfile, testtubeProfile, bottleProfile } from './glass';
import { labelMaterialFor } from './modelAssets';
import type { Reagent } from '../engine/types';

/**
 * GLB 加载失败时的兜底边界。
 *
 * 说明：`useGLTF` 在组件体内抛出 Promise/错误，因此必须把「调用 hook 的组件」
 * 整个包进边界，而不是只包 <primitive>。捕获后渲染程序化备用模型，
 * 保证离线/资源缺失时仍可实验，而不是整页报"无法启动 3D 实验室"。
 */
export class ModelBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; label?: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    // 只在控制台保留一次明细，界面用 toast 提示，不打断实验
    console.warn('[ChemLab] 模型加载失败，已启用简化模型：', err);
    useLab.getState().toastMsg('部分模型加载失败，已切换简化模型', 'warn');
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FallbackGlassMaterial() {
  const quality = useLab((s) => s.quality);
  return <primitive object={createGlassMaterial(quality)} attach="material" />;
}

/** 器皿兜底：复用早期旋转体轮廓。 */
export function FallbackGlass({ kind }: { kind: ContainerId }) {
  const dims = CONTAINER_DIMS[kind];
  const geo = (() => {
    const pts =
      kind === 'beaker'
        ? beakerProfile(dims.radius, dims.height)
        : kind === 'flask'
          ? flaskProfile(dims.radius, dims.height)
          : testtubeProfile(dims.radius, dims.height);
    return new THREE.LatheGeometry(pts, 40);
  })();
  return (
    <mesh geometry={geo} renderOrder={20}>
      <FallbackGlassMaterial />
    </mesh>
  );
}

/** 试剂瓶兜底：瓶身 + 瓶盖 + 标签。 */
export function FallbackBottle({ reg }: { reg: Reagent }) {
  const geo = new THREE.LatheGeometry(bottleProfile(), 24);
  const labelMat = labelMaterialFor(reg);
  return (
    <group>
      <mesh geometry={geo} renderOrder={20}>
        <FallbackGlassMaterial />
      </mesh>
      <mesh position={[0, 0.099, 0]} rotation={[0, 0, 0]}>
        <cylinderGeometry args={[0.0145, 0.0145, 0.016, 16]} />
        <meshStandardMaterial color="#5a80a0" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.037, 0.0328]} material={labelMat}>
        <planeGeometry args={[0.036, 0.038]} />
      </mesh>
    </group>
  );
}

/** 操作台兜底：台面 + 四腿 + 双层架。 */
export function FallbackBench() {
  const steel = { color: '#a7afb6', roughness: 0.4, metalness: 0.9 } as const;
  const epoxy = { color: '#22262a', roughness: 0.32, metalness: 0.05 } as const;
  return (
    <group>
      <mesh position={[0, -0.0225, 0.025]} receiveShadow>
        <boxGeometry args={[3.4, 0.045, 1.65]} />
        <meshStandardMaterial {...epoxy} />
      </mesh>
      {[-1.6, 1.6].map((x) =>
        [-0.72, 0.74].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, -0.46, z]}>
            <boxGeometry args={[0.065, 0.8, 0.065]} />
            <meshStandardMaterial {...steel} />
          </mesh>
        )),
      )}
      <mesh position={[0, -0.6, 0]}>
        <boxGeometry args={[3.1, 0.018, 1.3]} />
        <meshStandardMaterial {...steel} />
      </mesh>
      {[-1.375, 1.375].map((x) =>
        [-0.735, -0.395].map((z) => (
          <mesh key={`p-${x}-${z}`} position={[x, 0.2, z]}>
            <boxGeometry args={[0.03, 0.4, 0.03]} />
            <meshStandardMaterial {...steel} />
          </mesh>
        )),
      )}
      <mesh position={[0, 0.048, -0.48]}>
        <boxGeometry args={[2.77, 0.012, 0.19]} />
        <meshStandardMaterial {...steel} />
      </mesh>
      <mesh position={[0, 0.258, -0.66]}>
        <boxGeometry args={[2.77, 0.012, 0.19]} />
        <meshStandardMaterial {...steel} />
      </mesh>
    </group>
  );
}

/** 玻璃棒兜底。 */
export function FallbackStirRod() {
  return (
    <mesh rotation={[0, 0, -0.22]} position={[0.01, 0.11, 0]}>
      <cylinderGeometry args={[0.0035, 0.0035, 0.18, 10]} />
      <FallbackGlassMaterial />
    </mesh>
  );
}