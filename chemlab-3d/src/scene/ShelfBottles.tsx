import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useLab } from '../store/lab';
import { REAGENTS } from '../engine/resolver';
import type { Reagent } from '../engine/types';
import { MODEL_URLS, sharedBottleGlassMaterial, capMaterialFor } from './modelAssets';
import { labelAtlas, labelTileRect } from './textures';
import { bottlePosition } from './ReagentBottle';

/**
 * 货架瓶的静态部分合并渲染。
 *
 * 27 个瓶子若各自 5~6 个网格约 145 个 draw call；按材质合并后：
 * 玻璃 1 + 瓶盖按类别 ≤8 + 标签 1（图集）+ 液体 1（顶点色）+ 危险环 1 ≈ 12。
 * 交互（拖拽/悬停）由 ReagentBottle 的透明命中体承担，瓶子不再逐个悬浮。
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
  mesh.updateMatrixWorld(false);
  const rel = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  return mesh.geometry.clone().applyMatrix4(rel);
}

function bottleMatrix(i: number): THREE.Matrix4 {
  const [x, y, z] = bottlePosition(i);
  return new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, y, z);
}

/** 复制一份几何并把 UV 重映射到图集对应的 tile。 */
function remapUvToTile(
  geometry: THREE.BufferGeometry,
  rect: { u0: number; v0: number; u1: number; v1: number },
): void {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv) return;
  for (let k = 0; k < uv.count; k++) {
    const u = uv.getX(k);
    const v = uv.getY(k);
    uv.setXY(k, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0));
  }
  uv.needsUpdate = true;
}

export function ShelfBottles() {
  const quality = useLab((s) => s.quality);
  const levels = useLab((s) => s.bottleLevels);
  const { scene: bottleScene } = useGLTF(MODEL_URLS.bottle);
  const { scene: capScene } = useGLTF(MODEL_URLS.cap);

  /** 玻璃瓶身（统一轻量玻璃材质）。 */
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

  /** 瓶盖（按试剂类别合并且着色）。 */
  const capGeos = useMemo(() => {
    const src = findMeshByMaterial(capScene, 'cap');
    if (!src) return [];
    const base = geometryInRoot(capScene, src);
    const byCategory = new Map<Reagent['category'], THREE.BufferGeometry[]>();
    REAGENTS.forEach((reg, i) => {
      const m = bottleMatrix(i).multiply(new THREE.Matrix4().makeTranslation(0, 0.0985, 0));
      const list = byCategory.get(reg.category) ?? [];
      list.push(base.clone().applyMatrix4(m));
      byCategory.set(reg.category, list);
    });
    const out: { category: Reagent['category']; geometry: THREE.BufferGeometry }[] = [];
    byCategory.forEach((geos, category) => {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (merged) out.push({ category, geometry: merged });
    });
    base.dispose();
    return out;
  }, [capScene]);

  /** 标签：一张图集 + 合并网格。 */
  const labelGeo = useMemo(() => {
    const src = findMeshByMaterial(bottleScene, 'label');
    if (!src) return null;
    const base = geometryInRoot(bottleScene, src);
    const geos = REAGENTS.map((_, i) => {
      const g = base.clone().applyMatrix4(bottleMatrix(i));
      remapUvToTile(g, labelTileRect(i, REAGENTS.length));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    base.dispose();
    return merged;
  }, [bottleScene]);

  /**
   * 液体：按液位与颜色合并为 1 个顶点色网格。
   * 只有投料时液位变化；2% 量化避免每次提交都重建。钠瓶有煤油特殊处理，单独渲染。
   */
  const liquidGeo = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    REAGENTS.forEach((reg, i) => {
      if (reg.state !== 'liquid' || reg.id === 'na') return;
      const frac = Math.max(0, Math.min(1, (levels[reg.id] ?? 0) / reg.bottleCapacity));
      const q = Math.round(frac * 50) / 50;
      if (q <= 0.02) return;
      const h = 0.046 * q;
      const [x, y, z] = bottlePosition(i);
      const g = new THREE.CylinderGeometry(0.0294, 0.0294, h, 16);
      g.translate(x, y + 0.008 + h / 2, z);
      const color = new THREE.Color(reg.color);
      const count = g.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colors[k * 3] = color.r;
        colors[k * 3 + 1] = color.g;
        colors[k * 3 + 2] = color.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geos.push(g);
    });
    if (geos.length === 0) return null;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    return merged;
  }, [levels]);

  /** 危险提示环：所有带危险标记的瓶子合并且使用同一材质。 */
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
  const labelMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: labelAtlas(REAGENTS),
        roughness: 0.88,
        metalness: 0,
      }),
    [],
  );
  const liquidMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.12,
        transmission: 0.25,
        thickness: 0.02,
        transparent: true,
        opacity: 0.92,
      }),
    [],
  );
  const ringMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#d0342c', roughness: 0.45 }),
    [],
  );

  useEffect(
    () => () => {
      glassGeo?.dispose();
      capGeos.forEach((c) => c.geometry.dispose());
      labelGeo?.dispose();
      labelMat.dispose();
      liquidGeo?.dispose();
      liquidMat.dispose();
      ringGeo?.dispose();
      ringMat.dispose();
    },
    [glassGeo, capGeos, labelGeo, labelMat, liquidGeo, liquidMat, ringGeo, ringMat],
  );

  return (
    <group>
      {glassGeo && <mesh geometry={glassGeo} material={glassMat} renderOrder={20} />}
      {capGeos.map((c) => (
        <mesh key={c.category} geometry={c.geometry} material={capMaterialFor(c.category)} />
      ))}
      {labelGeo && <mesh geometry={labelGeo} material={labelMat} renderOrder={21} />}
      {liquidGeo && <mesh geometry={liquidGeo} material={liquidMat} renderOrder={19} />}
      {ringGeo && <mesh geometry={ringGeo} material={ringMat} />}
    </group>
  );
}