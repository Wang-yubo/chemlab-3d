import * as THREE from 'three';
import type { Quality } from '../store/lab';

/** 玻璃材质工厂：高/中档用真实透射，低档降级为半透明近似。 */
export function createGlassMaterial(quality: Quality): THREE.MeshPhysicalMaterial {
  const low = quality === 'low';
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0,
    roughness: 0.06,
    transmission: low ? 0 : 1,
    transparent: low,
    opacity: low ? 0.28 : 1,
    thickness: 0.02,
    ior: 1.5,
    attenuationColor: new THREE.Color('#e6f2ea'),
    attenuationDistance: 0.6,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.1,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

/** 烧杯截面（带壁厚与倾倒嘴简化）：外壁-杯口-内壁-内底。 */
export function beakerProfile(R: number, H: number, t = 0.004): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0001, 0),
    new THREE.Vector2(R * 0.98, 0),
    new THREE.Vector2(R, 0.004),
    new THREE.Vector2(R, H * 0.97),
    new THREE.Vector2(R * 1.03, H), // 杯口外翻
    new THREE.Vector2(R - t, H * 0.985),
    new THREE.Vector2(R - t, t),
    new THREE.Vector2(0.0001, t),
  ];
}

/** 试管截面（圆底）。 */
export function testtubeProfile(R: number, H: number, t = 0.0025): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0001, 0),
    new THREE.Vector2(R * 0.5, 0.001),
    new THREE.Vector2(R * 0.86, 0.005),
    new THREE.Vector2(R, 0.014),
    new THREE.Vector2(R, H),
    new THREE.Vector2(R - t, H),
    new THREE.Vector2(R - t, 0.016),
    new THREE.Vector2(R * 0.7, 0.008),
    new THREE.Vector2(0.0001, 0.006),
  ];
}

/** 锥形瓶（Erlenmeyer）截面：宽底-锥身-细颈-瓶口。 */
export function flaskProfile(R: number, H: number, t = 0.0035): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0001, 0),
    new THREE.Vector2(R * 0.98, 0),
    new THREE.Vector2(R, 0.006),
    new THREE.Vector2(R * 0.96, H * 0.22),
    new THREE.Vector2(R * 0.6, H * 0.55),
    new THREE.Vector2(R * 0.3, H * 0.72),
    new THREE.Vector2(R * 0.26, H * 0.78),
    new THREE.Vector2(R * 0.26, H * 0.96),
    new THREE.Vector2(R * 0.3, H),
    new THREE.Vector2(R * 0.26 - t, H * 0.955),
    new THREE.Vector2(R * 0.26 - t, H * 0.78),
    new THREE.Vector2(R * 0.3 - t, H * 0.72),
    new THREE.Vector2(R * 0.6 - t, H * 0.55),
    new THREE.Vector2(R * 0.96 - t, H * 0.22),
    new THREE.Vector2(R - t, 0.008),
    new THREE.Vector2(0.0001, 0.008),
  ];
}

/** 试剂瓶截面。 */
export function bottleProfile(R = 0.032, H = 0.1): THREE.Vector2[] {
  return [
    new THREE.Vector2(0.0001, 0),
    new THREE.Vector2(R * 0.96, 0),
    new THREE.Vector2(R, 0.006),
    new THREE.Vector2(R, H * 0.62),
    new THREE.Vector2(R * 0.82, H * 0.74),
    new THREE.Vector2(R * 0.42, H * 0.82),
    new THREE.Vector2(R * 0.4, H * 0.96),
    new THREE.Vector2(R * 0.46, H),
    new THREE.Vector2(R * 0.3, H),
    new THREE.Vector2(R * 0.28, H * 0.84),
    new THREE.Vector2(R * 0.62, H * 0.72),
    new THREE.Vector2(R - 0.003, H * 0.6),
    new THREE.Vector2(R - 0.003, 0.005),
    new THREE.Vector2(0.0001, 0.004),
  ];
}
