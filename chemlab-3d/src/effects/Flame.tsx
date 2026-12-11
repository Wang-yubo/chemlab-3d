import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { effectBus } from './bus';
import { useLab, CONTAINER_DIMS, type ContainerId } from '../store/lab';
import { fillRatio } from '../engine/color';

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uInner;
  uniform vec3 uOuter;
  uniform float uIntensity;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    return 0.55 * noise(p) + 0.3 * noise(p * 2.3) + 0.15 * noise(p * 4.9);
  }
  void main() {
    vec2 uv = vUv;
    float x = uv.x - 0.5;
    float n = fbm(vec2(uv.x * 3.5, uv.y * 4.5 - uTime * 2.8));
    float width = 0.34 * (1.0 - uv.y * 0.75) + n * 0.07;
    float body = smoothstep(width, width * 0.25, abs(x));
    float tip = smoothstep(1.0, 0.35, uv.y + n * 0.22);
    float base = smoothstep(0.0, 0.08, uv.y);
    float flame = body * tip * base * (0.65 + 0.5 * n);
    vec3 col = mix(uInner, uOuter, clamp(uv.y * 1.7 + n * 0.35 - 0.2, 0.0, 1.0));
    float a = flame * uIntensity;
    if (a < 0.02) discard;
    gl_FragColor = vec4(col * (0.8 + flame), a);
    #include <colorspace_fragment>
  }
`;
const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

/** 火焰：噪声 shader 面片（内焰/外焰分层）+ 闪烁点光源。 */
export function Flame({ containerId }: { containerId: ContainerId }) {
  const dims = CONTAINER_DIMS[containerId];
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const active = useRef({ until: 0, height: 0.16 });
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uInner: { value: new THREE.Color('#9fd8ff') },
    uOuter: { value: new THREE.Color('#2f6fe0') },
    uIntensity: { value: 1 },
  }), []);

  useEffect(() => effectBus.on((ev) => {
    if (ev.effect === 'stop-all') { active.current.until = 0; return; }
    if (ev.effect !== 'flame' || ev.containerId !== containerId) return;
    const p = ev.params;
    active.current.until = performance.now() + (ev.duration || 5) * 1000;
    active.current.height = (p.height as number) ?? 0.16;
    const white = p.color === 'white';
    uniforms.uInner.value.set(white ? '#ffffff' : '#9fd8ff');
    uniforms.uOuter.value.set(white ? '#ffd890' : '#2f6fe0');
    if (lightRef.current) lightRef.current.color.set(white ? '#fff2d0' : '#7fb8ff');
  }), [containerId, uniforms]);

  useFrame((state) => {
    const mesh = meshRef.current;
    const light = lightRef.current;
    if (!mesh || !light) return;
    const s = useLab.getState();
    const c = s[containerId];
    const surface = (s.visual[containerId].fillOverride ?? fillRatio(c)) * (dims.height - 0.012);
    const on = performance.now() < active.current.until && !c.damaged;
    mesh.visible = on;
    light.visible = on;
    if (!on) return;
    uniforms.uTime.value = state.clock.elapsedTime;
    const h = active.current.height;
    mesh.scale.set(h * 0.75, h, 1);
    mesh.position.set(0, surface + h / 2 + 0.004, 0);
    mesh.quaternion.copy(state.camera.quaternion);
    const t = state.clock.elapsedTime;
    light.position.set(0, surface + h * 0.6, 0);
    light.intensity = 1.4 + Math.sin(t * 17) * 0.3 + Math.sin(t * 31 + 1.3) * 0.2;
  });

  return (
    <group>
      <mesh ref={meshRef} visible={false} renderOrder={41}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={matRef}
          vertexShader={VERT}
          fragmentShader={FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <pointLight ref={lightRef} visible={false} distance={0.9} decay={2} intensity={0} />
    </group>
  );
}
