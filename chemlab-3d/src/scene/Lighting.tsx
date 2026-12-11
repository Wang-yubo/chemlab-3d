import { Environment, Lightformer } from '@react-three/drei';
import { useLab } from '../store/lab';

/** 光照：程序化 HDR 环境（离线）+ 主方向光软阴影 + 补光。 */
export function Lighting() {
  const quality = useLab((s) => s.quality);
  const shadowSize = quality === 'high' ? 2048 : quality === 'med' ? 1024 : 512;
  return (
    <>
      <Environment frames={1} resolution={256}>
        <Lightformer intensity={2.2} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[3.5, 3.5, 1]} color="#f2f6fa" />
        <Lightformer intensity={1.1} position={[-2.5, 1.6, 2]} rotation-y={Math.PI / 3} scale={[2.5, 1.2, 1]} color="#cfe4ff" />
        <Lightformer intensity={0.7} position={[2.5, 1.2, -2]} rotation-y={-Math.PI / 3} scale={[2.5, 1, 1]} color="#ffe9d2" />
        <Lightformer intensity={0.4} position={[0, 1, 3]} scale={[3, 0.6, 1]} color="#dfeaf2" />
      </Environment>
      <directionalLight
        position={[1.6, 3, 2.2]}
        intensity={1.7}
        castShadow={quality !== 'low'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-top={2}
        shadow-camera-bottom={-2}
        shadow-camera-near={0.5}
        shadow-camera-far={8}
        shadow-bias={-0.0004}
      />
      <ambientLight intensity={0.18} />
      <pointLight position={[-1.2, 0.9, 0.8]} intensity={0.25} color="#bcd8ff" />
    </>
  );
}
