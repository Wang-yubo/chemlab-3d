import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { Quality } from '../store/lab';
import type { Category, Reagent } from '../engine/types';
import { createGlassMaterial } from './glass';
import { labelTexture } from './textures';

/** Blender 导出的 GLB 资源（assets/blender/build_models.py 生成）。 */
/** 资源前缀：GitHub Pages 部署在 /<repo>/ 子路径下，必须使用 BASE_URL。 */
const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`;

export const MODEL_URLS = {
  beaker: asset('models/beaker.glb'),
  flask: asset('models/flask.glb'),
  testtube: asset('models/testtube.glb'),
  bottle: asset('models/bottle.glb'),
  cap: asset('models/cap.glb'),
  stir_rod: asset('models/stir_rod.glb'),
  bench: asset('models/bench.glb'),
} as const;

export type ModelKind = keyof typeof MODEL_URLS;
export type GlassKind = 'beaker' | 'flask' | 'testtube';

export function preloadLabModels(): void {
  Object.values(MODEL_URLS).forEach((url) => useGLTF.preload(url));
}

/** 玻璃材质按画质档共享，避免每个器皿各建一份。 */
const glassCache = new Map<Quality, THREE.MeshPhysicalMaterial>();
export function sharedGlassMaterial(quality: Quality): THREE.MeshPhysicalMaterial {
  let mat = glassCache.get(quality);
  if (!mat) {
    mat = createGlassMaterial(quality);
    mat.name = `runtime_glass_${quality}`;
    glassCache.set(quality, mat);
  }
  return mat;
}

const bottleGlassCache = new Map<Quality, THREE.MeshPhysicalMaterial>();
/**
 * 试剂瓶专用轻量玻璃：不开 transmission（27 个瓶子同时透射会显著拖慢帧率），
 * 用半透明 + 高光近似，小尺寸下肉眼差异很小。
 */
export function sharedBottleGlassMaterial(quality: Quality): THREE.MeshPhysicalMaterial {
  let mat = bottleGlassCache.get(quality);
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color: '#eaf3f2',
      roughness: quality === 'low' ? 0.35 : 0.07,
      metalness: 0,
      transparent: true,
      opacity: quality === 'low' ? 0.32 : 0.42,
      ior: 1.5,
      clearcoat: 0.6,
      clearcoatRoughness: 0.15,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    mat.name = `runtime_bottle_glass_${quality}`;
    bottleGlassCache.set(quality, mat);
  }
  return mat;
}

const frostedCache = new Map<Quality, THREE.MeshPhysicalMaterial>();
/** 磨砂玻璃（试管书写区）：高粗糙度、低透射清晰度。 */
export function sharedFrostedMaterial(quality: Quality): THREE.MeshPhysicalMaterial {
  let mat = frostedCache.get(quality);
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color: '#eef4f4',
      roughness: quality === 'low' ? 0.9 : 0.45,
      metalness: 0,
      transmission: quality === 'low' ? 0 : 0.85,
      thickness: 0.002,
      ior: 1.5,
      transparent: quality === 'low',
      opacity: quality === 'low' ? 0.5 : 1,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    mat.name = `runtime_frosted_${quality}`;
    frostedCache.set(quality, mat);
  }
  return mat;
}

const labelCache = new Map<string, THREE.MeshStandardMaterial>();
/** 标签材质按试剂缓存（贴图本身已有缓存）。 */
export function labelMaterialFor(reg: Reagent): THREE.MeshStandardMaterial {
  let mat = labelCache.get(reg.id);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      map: labelTexture(reg),
      roughness: 0.88,
      metalness: 0,
      side: THREE.FrontSide,
    });
    mat.name = `label_${reg.id}`;
    labelCache.set(reg.id, mat);
  }
  return mat;
}

const CAP_COLORS: Record<Category, string> = {
  acid: '#c0453e',
  base: '#3e62c0',
  salt: '#3a9a8c',
  metal: '#6a7076',
  indicator: '#8a52b8',
  oxidizer: '#c98a2e',
  organic: '#4a9a3e',
  other: '#5a80a0',
};

const capCache = new Map<Category, THREE.MeshStandardMaterial>();
export function capMaterialFor(category: Category): THREE.MeshStandardMaterial {
  let mat = capCache.get(category);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: CAP_COLORS[category],
      roughness: 0.42,
      metalness: 0,
    });
    mat.name = `cap_${category}`;
    capCache.set(category, mat);
  }
  return mat;
}

function classifyMaterial(name: string | undefined): 'glass' | 'label' | 'print' | 'other' {
  if (!name) return 'other';
  if (name.startsWith('glass')) return 'glass';
  if (name.startsWith('label')) return 'label';
  if (name.startsWith('print')) return 'print';
  return 'other';
}

/**
 * 加载器皿模型：把 GLB 内的玻璃网格替换为运行时玻璃材质，
 * 并把模型朝向调整为「壶嘴/标签朝相机」。
 * 注意：几何由 GLTF 缓存共享，不随组件卸载释放。
 */
export function useGlassModel(kind: GlassKind, quality: Quality) {
  const { scene } = useGLTF(MODEL_URLS[kind]);
  return useMemo(() => {
    const root = scene.clone(true);
    const glass = sharedGlassMaterial(quality);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const matName = (mesh.material as THREE.Material)?.name;
      if (matName === 'glass_frosted') {
        mesh.material = sharedFrostedMaterial(quality);
        mesh.renderOrder = 21;
      } else if (classifyMaterial(matName) === 'glass') {
        mesh.material = glass;
        mesh.renderOrder = 20;
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    });
    // Blender 的 +Y（打印面/壶嘴/标签）导出后指向 -Z：
    // 烧杯的嘴转到左前方（-135°），其余器皿的打印面转向相机（180°）
    root.rotation.y = kind === 'beaker' ? -Math.PI * 0.75 : Math.PI;
    return root;
  }, [scene, quality, kind]);
}

/** 试剂瓶：瓶身 + 标签 + 瓶盖（盖色按分类）。 */
export function useReagentBottleModel(reg: Reagent, quality: Quality) {
  const { scene: bottleScene } = useGLTF(MODEL_URLS.bottle);
  const { scene: capScene } = useGLTF(MODEL_URLS.cap);
  return useMemo(() => {
    const root = bottleScene.clone(true);
    const glass = sharedBottleGlassMaterial(quality);
    const labelMat = labelMaterialFor(reg);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const kind = classifyMaterial((mesh.material as THREE.Material)?.name);
      if (kind === 'glass') {
        mesh.material = glass;
        mesh.renderOrder = 20;
      } else if (kind === 'label') {
        mesh.material = labelMat;
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    });
    root.rotation.y = Math.PI;

    const cap = capScene.clone(true);
    const capMat = capMaterialFor(reg.category);
    cap.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.material = capMat;
    });
    // 瓶口高度 0.099，盖子原点在底面
    cap.position.y = 0.0985;
    root.add(cap);
    return root;
  }, [bottleScene, capScene, reg, quality]);
}

const ghostMat = new THREE.MeshPhysicalMaterial({
  color: '#ffffff',
  roughness: 0.05,
  transmission: 0.85,
  thickness: 0.02,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});
ghostMat.name = 'runtime_ghost';

/** 拖拽中的幽灵瓶：复用试剂瓶模型，玻璃替换为半透明材质。 */
export function useGhostBottleModel(reg: Reagent) {
  const { scene: bottleScene } = useGLTF(MODEL_URLS.bottle);
  const { scene: capScene } = useGLTF(MODEL_URLS.cap);
  return useMemo(() => {
    const root = bottleScene.clone(true);
    const labelMat = labelMaterialFor(reg);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const kind = classifyMaterial((mesh.material as THREE.Material)?.name);
      if (kind === 'glass') mesh.material = ghostMat;
      else if (kind === 'label') mesh.material = labelMat;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    });
    root.rotation.y = Math.PI;
    const cap = capScene.clone(true);
    const capMat = capMaterialFor(reg.category);
    cap.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) mesh.material = capMat;
    });
    cap.position.y = 0.0985;
    root.add(cap);
    return root;
  }, [bottleScene, capScene, reg]);
}

/** 操作台（台面 + 钢架 + 双层试剂架 + 挡水板 + 电源模块）。 */
export function useBenchModel() {
  const { scene } = useGLTF(MODEL_URLS.bench);
  return useMemo(() => {
    const root = scene.clone(true);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    return root;
  }, [scene]);
}

/** 玻璃棒。 */
export function useStirRodModel(quality: Quality) {
  const { scene } = useGLTF(MODEL_URLS.stir_rod);
  return useMemo(() => {
    const root = scene.clone(true);
    const glass = sharedGlassMaterial(quality);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (classifyMaterial((mesh.material as THREE.Material)?.name) === 'glass') {
        mesh.material = glass;
        mesh.renderOrder = 20;
      }
    });
    return root;
  }, [scene, quality]);
}

export type { Reagent };