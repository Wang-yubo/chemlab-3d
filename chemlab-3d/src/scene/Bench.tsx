import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLab, CONTAINER_POS } from '../store/lab';
import { tileTexture, scorchTexture, stainTexture } from './textures';
import { createGlassMaterial } from './glass';
import { useStirRodModel, useBenchModel } from './modelAssets';
import { ModelBoundary, FallbackBench, FallbackStirRod } from './ModelBoundary';

/**
 * 场景环境：操作台（Blender GLB）+ 地面/瓷砖墙/墙面置物架 +
 * 加热板/温度计/废液缸等台面道具 + 焦痕/液渍贴花。
 */
export function Bench() {
  const quality = useLab((s) => s.quality);
  const scorch = useLab((s) => s.scorch);
  const stain = useLab((s) => s.stain);

  const tileMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: tileTexture(), roughness: 0.85,
  }), []);
  const rackMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b9c2c9', roughness: 0.5, metalness: 0.4 }), []);
  const glassMat = useMemo(() => createGlassMaterial(quality), [quality]);

  return (
    <group>
      {/* 操作台（台面上表面 y=0，含双层试剂架与挡水板） */}
      <ModelBoundary fallback={<FallbackBench />}>
        <BenchModel />
      </ModelBoundary>

      {/* 地面 */}
      <mesh position={[0, -0.88, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[12, 12]} />
        <meshStandardMaterial color="#141a20" roughness={0.9} />
      </mesh>
      {/* 瓷砖墙 */}
      <mesh position={[0, 1.0, -1.02]} material={tileMat}>
        <planeGeometry args={[4.6, 2.6]} />
      </mesh>
      {/* 墙上置物架与剪影瓶 */}
      <mesh position={[-1.5, 1.05, -0.94]} material={rackMat}>
        <boxGeometry args={[1.1, 0.025, 0.18]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[-1.9 + i * 0.2, 1.15, -0.94]}>
          <cylinderGeometry args={[0.035, 0.04, 0.17, 10]} />
          <meshStandardMaterial color={['#3a4a55', '#4a4438', '#39504a', '#4d3d4a', '#3d4a5c'][i]} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[1.55, 1.25, -0.94]} material={rackMat}>
        <boxGeometry args={[1.0, 0.025, 0.18]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[1.3 + i * 0.24, 1.36, -0.94]}>
          <boxGeometry args={[0.14, 0.2, 0.1]} />
          <meshStandardMaterial color={['#44505a', '#50483c', '#3e5248'][i]} roughness={0.7} />
        </mesh>
      ))}

      {/* 加热板 */}
      <HeaterPlate />
      {/* 温度计 */}
      <Thermometer />
      {/* 废液缸 */}
      <group position={[0.88, 0, 0.45]}>
        <mesh material={glassMat} renderOrder={20}>
          <latheGeometry args={[
            [
              new THREE.Vector2(0.0001, 0), new THREE.Vector2(0.065, 0),
              new THREE.Vector2(0.07, 0.01), new THREE.Vector2(0.07, 0.12),
              new THREE.Vector2(0.075, 0.13), new THREE.Vector2(0.066, 0.128),
              new THREE.Vector2(0.066, 0.006), new THREE.Vector2(0.0001, 0.005),
            ], 32,
          ]} />
        </mesh>
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.064, 0.064, 0.05, 24]} />
          <meshStandardMaterial color="#3d4a3a" roughness={0.3} />
        </mesh>
      </group>
      {/* 玻璃棒与架 */}
      <group position={[-0.32, 0, 0.42]}>
        <mesh position={[0, 0.02, 0]} material={rackMat}>
          <cylinderGeometry args={[0.03, 0.035, 0.04, 16]} />
        </mesh>
        <ModelBoundary fallback={<FallbackStirRod />}>
          <StirRod />
        </ModelBoundary>
      </group>
      {/* 试管架 */}
      <group position={[0.55, 0, 0.1]}>
        <mesh position={[0, 0.012, 0]} receiveShadow>
          <boxGeometry args={[0.1, 0.024, 0.08]} />
          <meshStandardMaterial color="#8a6f52" roughness={0.8} />
        </mesh>
        {/* 试管插孔 */}
        <mesh position={[0, 0.0245, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.019, 0.024, 20]} />
          <meshStandardMaterial color="#6f5638" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* 焦痕 / 液渍贴花 */}
      {scorch && (
        <mesh position={[scorch.x, 0.0015, scorch.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[scorch.r * 2, scorch.r * 2]} />
          <meshBasicMaterial map={scorchTexture()} transparent depthWrite={false} />
        </mesh>
      )}
      {stain && (
        <mesh position={[stain.x, 0.0012, stain.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.24, 0.24]} />
          <meshBasicMaterial map={stainTexture()} color={stain.color} transparent opacity={0.6} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function HeaterPlate() {
  const topRef = useRef<THREE.MeshStandardMaterial>(null);
  const ledRef = useRef<THREE.MeshBasicMaterial>(null);
  const pos = CONTAINER_POS.beaker;
  useFrame(() => {
    const c = useLab.getState().beaker;
    const heat = Math.max(0, Math.min(1, (c.temperature - 40) / 240));
    if (topRef.current) {
      topRef.current.emissive.setRGB(heat * 0.9, heat * 0.12, heat * 0.02);
      topRef.current.emissiveIntensity = heat * 1.6;
    }
    if (ledRef.current) ledRef.current.color.set(c.heating ? '#ff5040' : '#3a4a40');
  });
  return (
    <group position={[pos[0], 0, pos[2]]}>
      {/* 机身 */}
      <mesh position={[0, 0.014, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.22, 0.028, 0.22]} />
        <meshStandardMaterial color="#c9ced2" roughness={0.42} metalness={0.35} />
      </mesh>
      {/* 陶瓷面板 */}
      <mesh position={[0, 0.029, 0]}>
        <cylinderGeometry args={[0.088, 0.088, 0.004, 36]} />
        <meshStandardMaterial ref={topRef} color="#1e2226" roughness={0.55} metalness={0.1} />
      </mesh>
      {/* 面板内圈 */}
      <mesh position={[0, 0.0315, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.074, 0.08, 36]} />
        <meshStandardMaterial color="#33383d" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      {/* 旋钮 */}
      <mesh position={[-0.075, 0.014, 0.118]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.013, 0.013, 0.012, 20]} />
        <meshStandardMaterial color="#2b3035" roughness={0.4} metalness={0.3} />
      </mesh>
      {/* 指示灯 */}
      <mesh position={[0.082, 0.014, 0.118]}>
        <sphereGeometry args={[0.0045, 10, 8]} />
        <meshBasicMaterial ref={ledRef} color="#3a4a40" />
      </mesh>
    </group>
  );
}

function Thermometer() {
  const colRef = useRef<THREE.Mesh>(null);
  const quality = useLab((s) => s.quality);
  const pos = CONTAINER_POS.beaker;
  useFrame(() => {
    const c = useLab.getState().beaker;
    const t = Math.max(0, Math.min(1, (c.temperature - 10) / 290));
    if (colRef.current) {
      colRef.current.scale.y = Math.max(0.02, t);
      colRef.current.position.y = 0.02 + (0.11 * t) / 2;
    }
  });
  return (
    <group position={[pos[0] + 0.088, pos[1], pos[2] + 0.01]} rotation={[0, 0, -0.1]}>
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.004, 0.004, 0.16, 10]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transmission={quality === 'low' ? 0 : 0.9}
          roughness={0.05}
          thickness={0.004}
          transparent
          opacity={0.5}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={colRef} position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.0018, 0.0018, 0.11, 6]} />
        <meshBasicMaterial color="#e0342c" />
      </mesh>
      <mesh position={[0, 0.016, 0]}>
        <sphereGeometry args={[0.006, 10, 8]} />
        <meshBasicMaterial color="#e0342c" />
      </mesh>
      {/* 刻度环 */}
      {[0.06, 0.08, 0.10, 0.12].map((y, i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[0, 0, 0]}>
          <torusGeometry args={[0.0042, 0.0004, 4, 12]} />
          <meshBasicMaterial color="#5a6470" />
        </mesh>
      ))}
    </group>
  );
}

/** 仅负责调用 GLB hook，便于被错误边界包裹。 */
function BenchModel() {
  const bench = useBenchModel();
  return <primitive object={bench} dispose={null} />;
}

function StirRod() {
  const quality = useLab((s) => s.quality);
  const rod = useStirRodModel(quality);
  return <primitive object={rod} position={[0.01, 0.02, 0]} rotation={[0, 0, -0.22]} dispose={null} />;
}
