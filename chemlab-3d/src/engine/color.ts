import type { ContainerState, Reagent } from './types';

/** 颜色工具与指示剂 pH 映射 —— 纯函数。 */

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(
    ca[0] + (cb[0] - ca[0]) * t,
    ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t,
  );
}

const ACIDS = ['hcl', 'h2so4', 'acetic', 'hno3', 'toilet-cleaner'];
const BASES = ['naoh', 'limewater', 'ammonia', 'na2co3'];

export type PhZone = 'acidic' | 'neutral' | 'basic';

/** 用累计加入量近似判断酸碱性（教学简化模型）。 */
export function phZone(state: ContainerState): PhZone {
  let acid = 0;
  let base = 0;
  for (const c of state.contents) {
    if (ACIDS.includes(c.reagentId)) acid += c.amount;
    if (BASES.includes(c.reagentId)) base += c.amount;
  }
  if (acid > base * 1.2 && acid > 1) return 'acidic';
  if (base > acid * 1.2 && base > 1) return 'basic';
  return 'neutral';
}

/** 指示剂显色规则：返回覆盖色，若无指示剂返回 null。 */
export function indicatorColor(state: ContainerState): string | null {
  const has = (id: string) => state.contents.some((c) => c.reagentId === id && c.amount >= 0.1);
  const zone = phZone(state);
  if (has('phenolphthalein')) {
    return zone === 'basic' ? '#e0356f' : null; // 酸性/中性无色，走基色
  }
  if (has('litmus')) {
    if (zone === 'acidic') return '#d0342c';
    if (zone === 'basic') return '#2f5fd0';
    return '#7b4fa0';
  }
  return null;
}

/** 按内容物加权混合液体颜色；指示剂优先。 */
export function liquidColor(
  state: ContainerState,
  reagents: Record<string, Reagent>,
): string {
  const ind = indicatorColor(state);
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const c of state.contents) {
    const reg = reagents[c.reagentId];
    if (!reg || reg.state !== 'liquid') continue;
    const [cr, cg, cb] = hexToRgb(reg.color);
    r += cr * c.amount;
    g += cg * c.amount;
    b += cb * c.amount;
    total += c.amount;
  }
  const base = total > 0 ? rgbToHex(r / total, g / total, b / total) : '#cfe4ee';
  if (ind) return mixHex(base, ind, 0.85);
  return base;
}

/** 浑浊度：由沉淀量推导（0~1）。 */
export function turbidityOf(state: ContainerState): number {
  const sum = state.precipitates.reduce((s, p) => s + p.amount, 0);
  return Math.min(1, sum * 0.9);
}

/** 液位高度比例（0~1），按内容物总量 / 容量。 */
export function fillRatio(state: ContainerState): number {
  const total = state.contents.reduce((s, c) => s + c.amount, 0);
  return Math.max(0, Math.min(1, total / state.capacity));
}

export function totalAmount(state: ContainerState): number {
  return state.contents.reduce((s, c) => s + c.amount, 0);
}
