import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** 简单分子球棍模型数据（缺省时退化为晶簇）。 */
export const MOLECULES: Record<string, { atoms: [string, number, number, number][]; bonds: [number, number][] }> = {
  'H₂': { atoms: [['H', -0.4, 0, 0], ['H', 0.4, 0, 0]], bonds: [[0, 1]] },
  'O₂': { atoms: [['O', -0.45, 0, 0], ['O', 0.45, 0, 0]], bonds: [[0, 1]] },
  'H₂O': { atoms: [['O', 0, 0.15, 0], ['H', -0.6, -0.35, 0], ['H', 0.6, -0.35, 0]], bonds: [[0, 1], [0, 2]] },
  'CO₂': { atoms: [['C', 0, 0, 0], ['O', -0.75, 0, 0], ['O', 0.75, 0, 0]], bonds: [[0, 1], [0, 2]] },
  'NaCl': { atoms: [['Na', -0.45, 0, 0], ['Cl', 0.45, 0, 0]], bonds: [[0, 1]] },
  'MgO': { atoms: [['Mg', -0.45, 0, 0], ['O', 0.45, 0, 0]], bonds: [[0, 1]] },
  'CuO': { atoms: [['Cu', -0.45, 0, 0], ['O', 0.45, 0, 0]], bonds: [[0, 1]] },
};

const ATOM_COLOR: Record<string, string> = {
  H: '#f0f0f0', O: '#e04030', C: '#404040', Na: '#9050d8', Cl: '#40c040',
  Mg: '#60c060', Cu: '#c07030',
};
const ATOM_R: Record<string, number> = { H: 0.2, O: 0.32, C: 0.3, Na: 0.36, Cl: 0.38, Mg: 0.32, Cu: 0.34 };

function Spin({ children, speed = 0.8 }: { children: React.ReactNode; speed?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * speed; });
  return <group ref={ref}>{children}</group>;
}

/** 按化学式渲染球棍模型；无模型数据时按颜色渲染晶簇。 */
export function ProductModel({
  formula,
  color,
  scale = 1,
}: {
  formula?: string;
  color?: string;
  scale?: number;
}) {
  const mol = formula ? MOLECULES[formula] : undefined;
  const tint = color ?? '#4fc3f7';
  const seeds = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ({
      p: [Math.cos(i * 0.9) * 0.5, (i % 3) * 0.3 - 0.3, Math.sin(i * 0.9) * 0.5] as [number, number, number],
      s: 0.28 + (i % 3) * 0.14, r: i * 0.7,
    })),
    [],
  );

  if (mol) {
    return (
      <group scale={scale}>
        <Spin>
          {mol.atoms.map(([el, x, y, z], i) => (
            <mesh key={i} position={[x, y, z]}>
              <sphereGeometry args={[ATOM_R[el] ?? 0.3, 20, 16]} />
              <meshStandardMaterial color={ATOM_COLOR[el] ?? '#888'} roughness={0.3} />
            </mesh>
          ))}
          {mol.bonds.map(([a, b], i) => {
            const pa = new THREE.Vector3(...(mol.atoms[a].slice(1) as [number, number, number]));
            const pb = new THREE.Vector3(...(mol.atoms[b].slice(1) as [number, number, number]));
            const mid = pa.clone().add(pb).multiplyScalar(0.5);
            const dir = pb.clone().sub(pa);
            const len = dir.length();
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
            return (
              <mesh key={`b${i}`} position={mid} quaternion={q}>
                <cylinderGeometry args={[0.07, 0.07, len, 8]} />
                <meshStandardMaterial color="#b8c0c8" roughness={0.4} />
              </mesh>
            );
          })}
        </Spin>
      </group>
    );
  }

  return (
    <group scale={scale}>
      <Spin>
        {seeds.map((sd, i) => (
          <mesh key={i} position={sd.p} rotation={[sd.r, sd.r * 0.6, 0]} scale={sd.s}>
            <octahedronGeometry args={[1, 0]} />
            <meshPhysicalMaterial
              color={tint}
              roughness={0.15}
              transmission={0.3}
              thickness={0.3}
              emissive={tint}
              emissiveIntensity={0.12}
            />
          </mesh>
        ))}
      </Spin>
    </group>
  );
}