import * as THREE from 'three';
import type { Reagent } from '../engine/types';

/** 程序化纹理 —— 全部 Canvas 生成，零外部资源。 */

const cache = new Map<string, THREE.Texture>();

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function finish(key: string, c: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

const HAZARD_CHAR: Record<string, string> = {
  corrosive: '腐', toxic: '毒', flammable: '燃', oxidizer: '氧', irritant: '刺',
};

const CATEGORY_COLOR: Record<string, string> = {
  acid: '#e05252', base: '#4f7fe0', salt: '#4fb8a8', metal: '#9aa0a6',
  indicator: '#b06fd8', oxidizer: '#e09a3a', organic: '#6fbf5f', other: '#7fa8c9',
};

/** 试剂瓶标签：中文名 / 化学式 / 浓度 / GHS 危险标记。 */
/** 在 256 坐标系内绘制一张标签（坐标原点在下标处）。 */
function drawLabelTile(g: CanvasRenderingContext2D, reg: Reagent, ox: number, oy: number): void {
  g.save();
  g.translate(ox, oy);
  // 纸底
  g.fillStyle = '#f4f1e8';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(120,110,90,${Math.random() * 0.06})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // 类别色带
  g.fillStyle = CATEGORY_COLOR[reg.category] ?? '#888';
  g.fillRect(0, 0, 256, 14);
  // 边框
  g.strokeStyle = '#b8b2a0';
  g.lineWidth = 4;
  g.strokeRect(6, 6, 244, 244);
  // 名称
  g.fillStyle = '#222';
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  const name = reg.name.length > 7 ? reg.name.slice(0, 7) + '…' : reg.name;
  g.fillText(name, 128, 66);
  // 化学式
  g.font = 'italic 28px Georgia, serif';
  g.fillStyle = '#333';
  g.fillText(reg.formula, 128, 108);
  // 浓度
  if (reg.concentration) {
    g.font = '20px system-ui, sans-serif';
    g.fillStyle = '#666';
    g.fillText(reg.concentration, 128, 142);
  }
  // 危险象形图（菱形）
  const hazards = reg.hazard.slice(0, 3);
  hazards.forEach((h, i) => {
    const x = 128 + (i - (hazards.length - 1) / 2) * 62;
    const y = 196;
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#fff';
    g.strokeStyle = '#d0342c';
    g.lineWidth = 5;
    g.fillRect(-22, -22, 44, 44);
    g.strokeRect(-22, -22, 44, 44);
    g.restore();
    g.fillStyle = '#d0342c';
    g.font = 'bold 26px system-ui, sans-serif';
    g.fillText(HAZARD_CHAR[h] ?? '!', x, y + 9);
  });
  if (hazards.length === 0) {
    g.fillStyle = '#8a9';
    g.font = '18px system-ui, sans-serif';
    g.fillText('常规试剂', 128, 200);
  }
  g.restore();
}

export function labelTexture(reg: Reagent): THREE.Texture {
  const key = `label-${reg.id}`;
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(256);
  drawLabelTile(g, reg, 0, 0);
  const tex = finish(key, c);
  // Blender glTF 导出的 UV 为 V 翻转（top-left 原点），
  // 而 CanvasTexture 默认 flipY=true，会让标签上下颠倒，这里显式关闭。
  tex.flipY = false;
  return tex;
}

/** 软粒子纹理（烟雾/蒸汽）：径向渐变 + 噪声扰动。 */
export function softParticleTexture(): THREE.Texture {
  const key = 'soft';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(128);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // 噪声斑块让边缘不规则
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 30 + Math.random() * 30;
    const x = 64 + Math.cos(a) * r;
    const y = 64 + Math.sin(a) * r;
    const gg = g.createRadialGradient(x, y, 0, x, y, 12 + Math.random() * 10);
    gg.addColorStop(0, 'rgba(0,0,0,0.35)');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gg;
    g.fillRect(0, 0, 128, 128);
  }
  return finish(key, c);
}

/** 瓷砖墙面。 */
export function tileTexture(): THREE.Texture {
  const key = 'tile';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(512);
  g.fillStyle = '#c9d4d8';
  g.fillRect(0, 0, 512, 512);
  const n = 4;
  const s = 512 / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 200 + Math.random() * 14;
      g.fillStyle = `rgb(${v - 8},${v},${v + 4})`;
      g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
    }
  }
  g.strokeStyle = '#9aa8ac';
  g.lineWidth = 4;
  for (let i = 0; i <= n; i++) {
    g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke();
  }
  const t = finish(key, c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/** 台面划痕粗糙度贴图。 */
export function benchRoughnessTexture(): THREE.Texture {
  const key = 'bench-rough';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(256);
  g.fillStyle = '#666';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    g.strokeStyle = `rgba(${Math.random() > 0.5 ? 200 : 60},${Math.random() > 0.5 ? 200 : 60},80,0.12)`;
    g.lineWidth = Math.random() * 1.5;
    g.beginPath();
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 8);
    g.stroke();
  }
  const t = finish(key, c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 焦痕贴花。 */
export function scorchTexture(): THREE.Texture {
  const key = 'scorch';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(256);
  const grad = g.createRadialGradient(128, 128, 8, 128, 128, 126);
  grad.addColorStop(0, 'rgba(10,8,6,0.95)');
  grad.addColorStop(0.5, 'rgba(25,18,12,0.7)');
  grad.addColorStop(0.8, 'rgba(40,30,20,0.25)');
  grad.addColorStop(1, 'rgba(40,30,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 110;
    g.fillStyle = `rgba(15,10,8,${0.2 + Math.random() * 0.4})`;
    g.beginPath();
    g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2 + Math.random() * 8, 0, Math.PI * 2);
    g.fill();
  }
  return finish(key, c);
}

/** 液渍贴花（白色底，材质着色）。 */
export function stainTexture(): THREE.Texture {
  const key = 'stain';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(128);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.4)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return finish(key, c);
}

/** 烧杯刻度（蚀刻感）。 */
export function graduationTexture(capacity: number): THREE.Texture {
  const key = `grad-${capacity}`;
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 256);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = '18px system-ui';
  g.textAlign = 'left';
  const steps = 5;
  for (let i = 1; i <= steps; i++) {
    const y = 256 - (i / steps) * 220 - 16;
    g.lineWidth = i % 1 === 0 ? 3 : 1;
    g.beginPath(); g.moveTo(10, y); g.lineTo(i === steps ? 70 : 46, y); g.stroke();
    g.fillText(String((capacity / steps) * i), 76, y + 6);
  }
  g.font = '14px system-ui';
  g.fillText('mL', 76, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

/** 裂纹贴图。 */
export function crackTexture(): THREE.Texture {
  const key = 'crack';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(230,240,245,0.9)';
  for (let i = 0; i < 7; i++) {
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    let x = 128 + (Math.random() - 0.5) * 40;
    let y = 128 + (Math.random() - 0.5) * 40;
    g.moveTo(x, y);
    const a = Math.random() * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      x += Math.cos(a + (Math.random() - 0.5)) * (14 + Math.random() * 20);
      y += Math.sin(a + (Math.random() - 0.5)) * (14 + Math.random() * 20);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return finish(key, c);
}


/* ================= 标签图集（27 张标签合 1 个 draw call） ================= */

export const LABEL_ATLAS_COLS = 6;
export const LABEL_ATLAS_TILE = 192;

let atlasCache: THREE.Texture | null = null;

/** 返回 UV 矩形（已含 0.5px 内缩，避免 mipmap 采样串色）。 */
export function labelTileRect(
  index: number,
  total = 27,
): { u0: number; v0: number; u1: number; v1: number } {
  const col = index % LABEL_ATLAS_COLS;
  const row = Math.floor(index / LABEL_ATLAS_COLS);
  const rows = Math.max(1, Math.ceil(total / LABEL_ATLAS_COLS));
  const w = LABEL_ATLAS_COLS * LABEL_ATLAS_TILE;
  const h = rows * LABEL_ATLAS_TILE;
  const pad = 0.75;
  const u0 = (col * LABEL_ATLAS_TILE + pad) / w;
  const v0 = (row * LABEL_ATLAS_TILE + pad) / h;
  const u1 = ((col + 1) * LABEL_ATLAS_TILE - pad) / w;
  const v1 = ((row + 1) * LABEL_ATLAS_TILE - pad) / h;
  return { u0, v0, u1, v1 };
}

/** 生成试剂标签图集（按 REAGENTS 顺序排列，index 与 labelTileRect 对应）。 */
export function labelAtlas(reagents: Reagent[]): THREE.Texture {
  if (atlasCache) return atlasCache;
  const cols = LABEL_ATLAS_COLS;
  const tile = LABEL_ATLAS_TILE;
  const rows = Math.ceil(reagents.length / cols);
  const c = document.createElement('canvas');
  c.width = cols * tile;
  c.height = rows * tile;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9e5da';
  g.fillRect(0, 0, c.width, c.height);
  const scale = tile / 256;
  reagents.forEach((reg, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    g.save();
    g.translate(col * tile, row * tile);
    g.scale(scale, scale);
    drawLabelTile(g, reg, 0, 0);
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.flipY = false;
  atlasCache = tex;
  return tex;
}
