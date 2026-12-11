import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useLab, CONTAINER_POS, CONTAINER_DIMS, type ContainerId } from '../store/lab';

/**
 * 热浪视觉（PRD FR-25，降级实现）。
 *
 * 说明：真实的屏幕空间折射需要独立的后期 pass + 深度/颜色缓冲采样，
 * 在中低档会显著掉帧，且需要在 EffectComposer 中插入自定义 Effect。
 * 本实现改为「场景内程序化热扰动」：在容器上方绘制一层随温度上升的
 * 抖动热气流（加色混合、朝相机 billboard），视觉上接近热浪，
 * 开销极小。仅在高档画质且设置开启时挂载（默认关）。
 */

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    // 上升的热气流：越往上越淡
    float rise = smoothstep(1.0, 0.05, vUv.y);
    float side = smoothstep(0.5, 0.12, abs(vUv.x - 0.5));

    // 两层不同速度的噪声制造抖动
    float n1 = noise(vec2(vUv.x * 7.0, vUv.y * 5.0 - uTime * 2.6));
    float n2 = noise(vec2(vUv.x * 13.0 + 4.0, vUv.y * 9.0 - uTime * 4.1));
    float band = abs(n1 - 0.5) * 2.0 * 0.6 + abs(n2 - 0.5) * 2.0 * 0.4;

    // 细密条纹 + 横向摆动
    float wobble = sin(vUv.x * 30.0 + n1 * 8.0 + uTime * 3.0) * 0.5 + 0.5;
    float a = band * wobble * rise * side * uIntensity;

    vec3 col = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.95, 0.85), n1);
    gl_FragColor = vec4(col, a * 0.5);
    #include <colorspace_fragment>
  }
`;

/** 温度驱动的热浪强度：65℃ 起可见，越高越强。 */
export function heatHazeIntensity(temperature: number, heating: boolean): number {
  if (temperature < 65) return 0;
  const base = Math.min(1, (temperature - 65) / 70);
  return base * (heating ? 1 : 0.5);
}

function HazePlane({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const pos = CONTAINER_POS[containerId];
  const ref = useRef<THREE.Mesh>(null);
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uIntensity: { value: 0 } }),
    [],
  );

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const s = useLab.getState();
    const c = s[containerId];
    const k = heatHazeIntensity(c.temperature, c.heating);
    uniforms.uIntensity.value += (k - uniforms.uIntensity.value) * 0.06;
    uniforms.uTime.value = state.clock.elapsedTime;
    mesh.visible = uniforms.uIntensity.value > 0.01 && !c.damaged;
    if (mesh.visible) {
      mesh.quaternion.copy(state.camera.quaternion);
      // 高度随强度微微抬升
      mesh.position.y = dims.height * 0.9 + uniforms.uIntensity.value * 0.02;
      const sc = 0.9 + uniforms.uIntensity.value * 0.35;
      mesh.scale.set(dims.radius * 3.2 * sc, dims.height * 1.5 * sc, 1);
    }
  });

  return (
    <mesh ref={ref} position={[pos[0], dims.height * 0.9, pos[2]]} visible={false} renderOrder={44}>
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** 热浪层：仅高档 + 设置开启时挂载。 */
export function HeatHaze() {
  const enabled = useLab((s) => s.heatHaze);
  const quality = useLab((s) => s.quality);
  const gentle = useLab((s) => s.gentle);
  const selected = useLab((s) => s.selected);
  const beaker = useLab((s) => s.beaker);
  const testtube = useLab((s) => s.testtube);
  const flask = useLab((s) => s.flask);

  if (!enabled || quality !== 'high' || gentle) return null;
  // 只对温度较高的容器显示（渲染层再做平滑）
  const hot = [beaker, testtube, flask]
    .filter((c) => c.heating || c.temperature > 65)
    .map((c) => c.id as ContainerId);
  const ids = hot.length > 0 ? hot : [selected];

  return (
    <>
      {ids.map((id) => (
        <HazePlane key={id} containerId={id} />
      ))}
    </>
  );
}