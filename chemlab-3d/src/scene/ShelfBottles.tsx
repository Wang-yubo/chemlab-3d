import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useLab } from '../store/lab';
import { REAGENTS } from '../engine/resolver';
import type { Reagent } from '../engine/types';
import { MODEL_URLS, sharedBottleGlassMaterial, capMaterialFor, labelMaterialFor } from './modelAssets';
import { bottlePosition } from './ReagentBottle';

/**
 * 货架瓶的静态部分（玻璃 + 瓶盖 + 危险环）合并渲染。
 *
 * 27 个瓶子若各自 5~6 个网格，约 145 个 draw call；这里按材质合并后：
 * 玻璃 1 + 瓶盖 ≤8（按类别）+ 危险环 1 ≈ 10，交互部分（标签/液体/高亮）仍按瓶。
 * 瓶子不再逐个悬浮动画，以避免与静态玻璃错位。
 */

function findMeshByMaterial(root: THREE.Object3D, prefix: string): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh) {
      const name = (m.material as THREE.Material)?.name ?? '';
      if (name.startsWith(prefix)) found = m;
    }
  });
  return found;
}

/** 取网格在 glTF 根节点坐标系下的几何（含节点自身变换）。 */
function geometryInRoot(root: THREE.Object3D, mesh: THREE.Mesh): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  mesh.updateWorldMatrix(true, false);
  const rel = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  return mesh.geometry.clone().applyMatrix4(rel);
}

const BOTTLE_ROT = new THREE.Matrix4().makeRotationY(Math.PI);

function bottleMatrix(i: number): THREE.Matrix4 {
  const [x, y, z] = bottlePosition(i);
  return new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, y, z);
}

export function ShelfBottles() {
  const quality = useLab((s) => s.quality);
  const { scene: bottleScene } = useGLTF(MODEL_URLS.bottle);
  const { scene: capScene } = useGLTF(MODEL_URLS.cap);

  const glassGeo = useMemo(() => {
    const src = findMeshByMaterial(bottleScene, 'glass');
    if (!src) return null;
    const base = geometryInRoot(bottleScene, src);
    const geos = REAGENTS.map((_, i) => base.clone().applyMatrix4(bottleMatrix(i)));
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    base.dispose();
    return merged;
  }, [bottleScene]);

  const capGeos = useMemo(() => {
    const src = findMeshByMaterial(capScene, 'cap');
    if (!src) return [];
    const base = geometryInRoot(capScene, src);
    const byCategory = new Map<string, THREE.BufferGeometry[]>();
    REAGENTS.forEach((reg, i) => {
      const m = bottleMatrix(i).multiply(new THREE.Matrix4().makeTranslation(0, 0.0985, 0));
      const list = byCategory.get(reg.category) ?? [];
      list.push(base.clone().applyMatrix4(m));
      byCategory.set(reg.category, list);
    });
    const out = [...byCategory.entries()].map(([category, geos]) => {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      return { category: category as Reagent['category'], geometry: merged };
    });
    base.dispose();
    return out;
  }, [capScene]);

  const ringGeo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    REAGENTS.forEach((reg, i) => {
      if (reg.hazard.length === 0) return;
      const [x, y, z] = bottlePosition(i);
      const g = new THREE.TorusGeometry(0.0321, 0.0016, 6, 28);
      g.rotateX(Math.PI / 2);
      g.translate(x, y + 0.011, z);
      geos.push(g);
    });
    if (geos.length === 0) return null;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    return merged;
  }, []);

  const glassMat = sharedBottleGlassMaterial(quality);
  const ringMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#d0342c', roughness: 0.45 }),
    [],
  );

  useEffect(
    () => () => {
      glassGeo?.dispose();
      capGeos.forEach((c) => c.geometry.dispose());
      ringGeo?.dispose();
      ringMat.dispose();
    },
    [glassGeo, capGeos, ringGeo, ringMat],
  );

  return (
    <group>
      {glassGeo && <mesh geometry={glassGeo} material={glassMat} renderOrder={20} />}
      {capGeos.map((c) => (
        <mesh key={c.category} geometry={c.geometry} material={capMaterialFor(c.category)} />
      ))}
      {ringGeo && <mesh geometry={ringGeo} material={ringMat} />}
    </group>
  );
}

/** 单瓶标签：几何来自 GLB，材质按试剂运行时贴图。 */
export function BottleLabel({ reg }: { reg: Reagent }) {
  const { scene } = useGLTF(MODEL_URLS.bottle);
  const geo = useMemo(() => {
    const src = findMeshByMaterial(scene, 'label');
    return src ? geometryInRoot(scene, src).applyMatrix4(BOTTLE_ROT) : null;
  }, [scene]);
  const mat = useMemo(() => labelMaterialFor(reg), [reg]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} />;
}
