import * as THREE from 'three';

/**
 * 高仿真液体材质：
 * - Beer–Lambert 近似的深度颜色吸收（越深越饱和）
 * - 表面法线波动（搅拌/加热/剧烈反应时增强）
 * - 浑浊度（沉淀悬浮）
 * - 高光与菲涅尔边缘
 * 液体以不透明方式渲染（进入玻璃 transmission 的折射缓冲），
 * 半透明感由吸收模型伪造，避免透明排序问题。
 */

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWave;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vTop;
  void main() {
    vec3 pos = position;
    vTop = step(0.5, normal.y);
    // 液面波动（仅顶面顶点）
    float w = sin(pos.x * 55.0 + uTime * 3.1) * cos(pos.z * 47.0 + uTime * 2.3)
            + 0.5 * sin(pos.x * 90.0 - uTime * 4.7);
    pos.y += vTop * uWave * 0.006 * w;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTurbidity;
  uniform float uDepth;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vTop;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(N, V));
    float fres = pow(1.0 - ndv, 2.2);
    // 吸收：视线路径越长颜色越深
    float path = uDepth * (0.35 + 0.65 / max(ndv, 0.25));
    vec3 absorb = (vec3(1.0) - uColor) * 2.4 + 0.12;
    vec3 col = uColor * exp(-absorb * path * 1.7);
    // 浑浊：向乳白偏移
    vec3 milky = vec3(0.9, 0.92, 0.93) * (0.35 + 0.65 * uColor);
    col = mix(col, milky, uTurbidity * 0.8);
    // 顶面微波纹高光
    vec3 L = normalize(vec3(0.45, 0.85, 0.5));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 110.0) * (0.7 + 0.3 * vTop);
    col += vec3(spec);
    col += fres * 0.10;
    // 轻微底部暗角
    col *= 0.92 + 0.08 * smoothstep(0.0, 0.05, vWorldPos.y);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createLiquidMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uColor: { value: new THREE.Color('#cfe4ee') },
      uTurbidity: { value: 0 },
      uDepth: { value: 0.05 },
      uWave: { value: 0.3 },
      uTime: { value: 0 },
    },
  });
}

/** 单位高度液体几何（lathe），y 缩放即液位；顶面边缘上翘形成弯月面。 */
export function createLiquidGeometry(radius: number): THREE.LatheGeometry {
  const r = radius;
  const pts = [
    new THREE.Vector2(0.0001, 0),
    new THREE.Vector2(r, 0),
    new THREE.Vector2(r, 1.0),
    new THREE.Vector2(r * 0.985, 1.035), // 弯月面：边缘爬升
    new THREE.Vector2(r * 0.6, 1.012),
    new THREE.Vector2(0.0001, 1.0),
  ];
  return new THREE.LatheGeometry(pts, 40);
}


/**
 * 锥形瓶液体：截锥几何（底面半径 rBottom，单位高度处半径 rTop）。
 * 与锥身内壁同斜率，纵向缩放时液面半径随之变化，避免圆柱穿壁或悬空。
 */
export function createLiquidConeGeometry(rBottom: number, rTop: number): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, 1, 48, 1, false);
  // 圆柱几何以中心为原点；液体以底面为基准纵向缩放，需把底面移到 y=0
  geo.translate(0, 0.5, 0);
  return geo;
}
