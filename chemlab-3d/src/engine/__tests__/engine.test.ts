import { describe, it, expect } from 'vitest';
import { resolve, REACTIONS, REAGENT_MAP } from '../resolver';
import {
  createContainer, applyAction, applyReaction, isOverCapacity,
} from '../containerState';
import { liquidColor, phZone, indicatorColor, fillRatio, mixHex, turbidityOf } from '../color';
import type { ContainerState, LabAction } from '../types';

const beaker = () => createContainer('beaker', 'beaker', 250);

function pour(state: ContainerState, reagentId: string, amount: number): ContainerState {
  return applyAction(state, { type: 'pour', reagentId, amount });
}

function heatTo(state: ContainerState, temp: number): ContainerState {
  let s = applyAction(state, { type: 'heat', on: true, temperature: temp });
  // 直接置温（跳过缓动，模拟已达温）
  s = { ...s, temperature: temp };
  return s;
}

function reactionId(state: ContainerState, action: LabAction): string | null {
  const ev = resolve(state, action);
  return ev?.kind === 'reaction' ? ev.reaction.id : null;
}

describe('数据完整性', () => {
  it('反应库不少于 24 条', () => {
    expect(REACTIONS.length).toBeGreaterThanOrEqual(24);
  });
  it('试剂库 29 种且 id 唯一', () => {
    expect(Object.keys(REAGENT_MAP).length).toBe(29);
  });
  it('每条反应都有时间线与结果卡', () => {
    for (const r of REACTIONS) {
      expect(r.timeline.length, r.id).toBeGreaterThan(0);
      expect(r.resultCard, r.id).toBeTruthy();
    }
  });
  it('反应引用的试剂/沉淀 id 均可解析', () => {
    const residueIds = new Set(REACTIONS.map((r) => r.residue?.id).filter(Boolean));
    for (const r of REACTIONS) {
      for (const spec of r.reactants) {
        const ids = spec.reagent ? [spec.reagent] : spec.anyOf ?? [];
        for (const id of ids) {
          expect(REAGENT_MAP[id] || residueIds.has(id), `${r.id} -> ${id}`).toBeTruthy();
        }
      }
    }
  });
});

describe('基础匹配', () => {
  it('CuSO4 + NaOH 命中蓝色沉淀', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    expect(reactionId(s, { type: 'pour', reagentId: 'naoh', amount: 0 })).toBe('cuso4-naoh');
  });
  it('量不足不触发', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 1); // min 2
    expect(reactionId(s, { type: 'pour', reagentId: 'naoh', amount: 0 })).toBeNull();
  });
  it('单一试剂不触发', () => {
    const s = pour(beaker(), 'cuso4', 30);
    expect(reactionId(s, { type: 'pour', reagentId: 'cuso4', amount: 0 })).toBeNull();
  });
  it('已触发的反应不重复触发', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    const ev = resolve(s, { type: 'stir', on: true });
    expect(ev?.kind).toBe('reaction');
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    expect(reactionId(s, { type: 'stir', on: true })).toBeNull();
  });
  it('清洗后可再次触发', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    const ev = resolve(s, { type: 'stir', on: true });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    s = applyAction(s, { type: 'clean' });
    s = pour(s, 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    expect(reactionId(s, { type: 'pour', reagentId: 'naoh', amount: 0 })).toBe('cuso4-naoh');
  });
  it('anyOf 匹配：石蕊遇多种酸均变红', () => {
    for (const acid of ['hcl', 'h2so4', 'acetic', 'toilet-cleaner']) {
      let s = pour(beaker(), 'litmus', 1);
      s = pour(s, acid, 10);
      expect(reactionId(s, { type: 'pour', reagentId: acid, amount: 0 }), acid).toBe('litmus-acid');
    }
  });
});

describe('条件敏感', () => {
  it('乙醇未点燃不燃烧', () => {
    const s = pour(beaker(), 'ethanol', 30);
    expect(reactionId(s, { type: 'stir', on: true })).toBeNull();
  });
  it('乙醇点燃后燃烧', () => {
    let s = pour(beaker(), 'ethanol', 30);
    s = applyAction(s, { type: 'ignite' });
    expect(reactionId(s, { type: 'ignite' })).toBe('ethanol-ignite');
  });
  it('蒸发结晶需要温度 ≥95℃', () => {
    let s = pour(beaker(), 'cuso4', 30);
    expect(reactionId(s, { type: 'heat', on: true, temperature: 60 })).toBeNull();
    s = heatTo(s, 100);
    expect(reactionId(s, { type: 'tick', dt: 0.1 })).toBe('cuso4-evaporate');
  });
  it('Cu(OH)2 沉淀加热到 80℃ 以上变黑', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    const ev = resolve(s, { type: 'stir', on: true });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    s = heatTo(s, 90);
    expect(reactionId(s, { type: 'tick', dt: 0.1 })).toBe('cuoh2-heat');
  });
  it('低温下 Cu(OH)2 不分解', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 10);
    const ev = resolve(s, { type: 'stir', on: true });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    s = heatTo(s, 50);
    expect(reactionId(s, { type: 'tick', dt: 0.1 })).toBeNull();
  });
});

describe('顺序敏感', () => {
  it('先酚酞后 NaOH 命中 phenol-then-naoh', () => {
    let s = pour(beaker(), 'phenolphthalein', 1);
    s = pour(s, 'naoh', 10);
    expect(reactionId(s, { type: 'pour', reagentId: 'naoh', amount: 0 })).toBe('phenol-then-naoh');
  });
  it('先 NaOH 后酚酞命中 naoh-then-phenol', () => {
    let s = pour(beaker(), 'naoh', 10);
    s = pour(s, 'phenolphthalein', 1);
    expect(reactionId(s, { type: 'pour', reagentId: 'phenolphthalein', amount: 0 })).toBe('naoh-then-phenol');
  });
  it('红色酚酞溶液加足量盐酸命中褪色（特异性高于中和）', () => {
    let s = pour(beaker(), 'phenolphthalein', 1);
    s = pour(s, 'naoh', 10);
    s = pour(s, 'hcl', 15);
    expect(reactionId(s, { type: 'pour', reagentId: 'hcl', amount: 0 })).toBe('phenol-red-hcl');
  });
  it('无指示剂时 HCl+NaOH 命中普通中和', () => {
    let s = pour(beaker(), 'hcl', 15);
    s = pour(s, 'naoh', 15);
    expect(reactionId(s, { type: 'pour', reagentId: 'naoh', amount: 0 })).toBe('hcl-naoh');
  });
});

describe('特异性优先', () => {
  it('钠入水（30）优先于其他', () => {
    let s = pour(beaker(), 'water', 50);
    s = pour(s, 'na', 0.5);
    expect(reactionId(s, { type: 'pour', reagentId: 'na', amount: 0 })).toBe('na-water');
  });
  it('KMnO4+H2O2+H2SO4（15）优先于 H2O2 单独体系', () => {
    let s = pour(beaker(), 'kmno4', 10);
    s = pour(s, 'h2so4', 10);
    s = pour(s, 'h2o2', 20);
    expect(reactionId(s, { type: 'pour', reagentId: 'h2o2', amount: 0 })).toBe('kmno4-h2o2');
  });
});

describe('兜底失误规则', () => {
  it('超容量触发溢出', () => {
    let s = pour(beaker(), 'water', 240);
    s = pour(s, 'water', 30);
    const ev = resolve(s, { type: 'pour', reagentId: 'water', amount: 0 });
    expect(ev).toEqual({ kind: 'fallback', fallback: 'overflow' });
  });
  it('空容器干烧超过 10s 触发开裂', () => {
    let s = applyAction(beaker(), { type: 'heat', on: true, temperature: 200 });
    s = applyAction(s, { type: 'tick', dt: 11 });
    const ev = resolve(s, { type: 'tick', dt: 0.1 });
    expect(ev).toEqual({ kind: 'fallback', fallback: 'dryheat' });
  });
  it('有内容物时干烧计时清零', () => {
    let s = pour(beaker(), 'water', 20);
    s = applyAction(s, { type: 'heat', on: true, temperature: 200 });
    s = applyAction(s, { type: 'tick', dt: 20 });
    expect(s.dryHeatSeconds).toBe(0);
  });
  it('危险残留拒绝继续投料', () => {
    let s = pour(beaker(), 'bleach', 20);
    s = pour(s, 'toilet-cleaner', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'toilet-cleaner', amount: 0 });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'water', amount: 10 });
    expect(ev2).toEqual({ kind: 'fallback', fallback: 'residue' });
  });
  it('爆炸后容器损毁，拒绝投料', () => {
    let s = pour(beaker(), 'water', 50);
    s = pour(s, 'na', 0.5);
    const ev = resolve(s, { type: 'pour', reagentId: 'na', amount: 0 });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    expect(s.damaged).toBe(true);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'water', amount: 10 });
    expect(ev2).toEqual({ kind: 'fallback', fallback: 'damaged' });
  });
  it('清洗解除危险残留', () => {
    let s = pour(beaker(), 'bleach', 20);
    s = pour(s, 'toilet-cleaner', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'toilet-cleaner', amount: 0 });
    if (ev?.kind === 'reaction') s = applyReaction(s, ev.reaction);
    s = applyAction(s, { type: 'clean' });
    expect(s.residueHazard).toBe(false);
    expect(s.damaged).toBe(false);
  });
});

describe('失败反应判定', () => {
  it('铜 + 稀盐酸 → 无反应', () => {
    let s = pour(beaker(), 'cu', 3);
    s = pour(s, 'hcl', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'hcl', amount: 0 });
    expect(ev?.kind === 'reaction' && ev.reaction.outcome).toBe('fail-noreaction');
  });
  it('84 + 洁厕灵 → 毒气', () => {
    let s = pour(beaker(), 'bleach', 20);
    s = pour(s, 'toilet-cleaner', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'toilet-cleaner', amount: 0 });
    expect(ev?.kind === 'reaction' && ev.reaction.hazardType).toBe('toxic');
  });
});

describe('颜色与指示剂', () => {
  it('空杯默认水色', () => {
    expect(liquidColor(beaker(), REAGENT_MAP)).toBe('#cfe4ee');
  });
  it('混合蓝液与无色液得到中间色', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'water', 20);
    const c = liquidColor(s, REAGENT_MAP);
    expect(c).not.toBe('#1e6fd9');
    expect(c).not.toBe('#cfe4ee');
  });
  it('酚酞 + 碱显红，加过量酸褪为基色', () => {
    let s = pour(beaker(), 'phenolphthalein', 1);
    s = pour(s, 'naoh', 10);
    expect(phZone(s)).toBe('basic');
    expect(indicatorColor(s)).toBe('#e0356f');
    s = pour(s, 'hcl', 30);
    expect(phZone(s)).toBe('acidic');
    expect(indicatorColor(s)).toBeNull();
  });
  it('石蕊酸红碱蓝中性紫', () => {
    let s = pour(beaker(), 'litmus', 1);
    s = pour(s, 'hcl', 10);
    expect(indicatorColor(s)).toBe('#d0342c');
    s = pour(s, 'naoh', 30);
    expect(indicatorColor(s)).toBe('#2f5fd0');
  });
  it('mixHex 中点正确', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
  it('液位与浑浊度计算', () => {
    let s = pour(beaker(), 'water', 125);
    expect(fillRatio(s)).toBeCloseTo(0.5);
    s = { ...s, precipitates: [{ id: 'x', color: '#fff', style: 'granular', amount: 0.5 }] };
    expect(turbidityOf(s)).toBeCloseTo(0.45);
  });
  it('isOverCapacity 判定', () => {
    const s = pour(beaker(), 'water', 250);
    expect(isOverCapacity(s)).toBe(false);
    expect(isOverCapacity(s, 1)).toBe(true);
  });
});

describe('状态变换', () => {
  it('pour 累加同种试剂且保持首次 seq', () => {
    let s = pour(beaker(), 'water', 10);
    const seq = s.contents[0].seq;
    s = pour(s, 'water', 10);
    expect(s.contents[0].amount).toBe(20);
    expect(s.contents[0].seq).toBe(seq);
    expect(s.contents.length).toBe(1);
  });
  it('tick 温度向目标缓动', () => {
    let s = applyAction(beaker(), { type: 'heat', on: true, temperature: 100 });
    const t0 = s.temperature;
    s = applyAction(s, { type: 'tick', dt: 1 });
    expect(s.temperature).toBeGreaterThan(t0);
    expect(s.temperature).toBeLessThan(100);
  });
  it('reset 完全恢复', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = applyAction(s, { type: 'heat', on: true, temperature: 200 });
    s = applyAction(s, { type: 'reset' });
    expect(s.contents.length).toBe(0);
    expect(s.temperature).toBe(22);
    expect(s.heating).toBe(false);
  });
});

describe('P1 几何与滴管', () => {
  it('锥形瓶轮廓点为有限值且半径收窄', async () => {
    const { flaskProfile, beakerProfile } = await import('../../scene/glass');
    const pts = flaskProfile(0.05, 0.14);
    expect(pts.length).toBeGreaterThan(8);
    for (const p of pts) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
    }
    // 瓶口半径应小于瓶底
    const maxX = Math.max(...pts.map((p) => p.x));
    const neck = pts.filter((p) => p.y > 0.12).map((p) => p.x);
    expect(Math.min(...neck)).toBeLessThan(maxX);
    // 烧杯轮廓仍正常
    expect(beakerProfile(0.07, 0.15).length).toBeGreaterThan(4);
  });

  it('指示剂使用滴管投放（dispenser=dropper）', () => {
    expect(REAGENT_MAP.phenolphthalein.dispenser).toBe('dropper');
    expect(REAGENT_MAP.litmus.dispenser).toBe('dropper');
    expect(REAGENT_MAP.water.dispenser).toBe('bottle');
    expect(REAGENT_MAP.zn.dispenser).toBe('spatula');
  });
});

describe('P2 规则引擎：离子共存推演', () => {
  const pourBoth = (a: string, aAmt: number, b: string, bAmt: number) => {
    let s = pour(beaker(), a, aAmt);
    s = pour(s, b, bAmt);
    return { state: s, ev: resolve(s, { type: 'pour', reagentId: b, amount: 0 }) };
  };

  it('预设优先：CuSO4+NaOH 仍走预设而非规则', () => {
    const { ev } = pourBoth('cuso4', 20, 'naoh', 10);
    expect(ev?.kind === 'reaction' && ev.reaction.id).toBe('cuso4-naoh');
    expect(ev?.kind === 'reaction' && ev.reaction.reactionType).not.toContain('规则推演');
  });

  it('预设未覆盖的组合由规则引擎推演：CuSO4 + 石灰水 → Cu(OH)₂', () => {
    const { ev } = pourBoth('cuso4', 20, 'limewater', 20);
    expect(ev?.kind).toBe('reaction');
    if (ev?.kind !== 'reaction') return;
    expect(ev.reaction.id).toContain('rule-precip-Cu^2+-OH-');
    expect(ev.reaction.reactionType).toContain('规则推演');
    expect(ev.reaction.products?.[0].formula).toBe('Cu(OH)₂');
    expect(ev.reaction.residue?.id).toBe('cuoh2');
  });

  it('BaCl2 + Na2CO3 → BaCO₃ 白色沉淀（溶解性表推演）', () => {
    const { ev } = pourBoth('bacl2', 10, 'na2co3', 20);
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.equation).toBe('Ba²⁺ + CO₃²⁻ → BaCO₃↓');
    expect(ev.reaction.residue?.id).toBe('rule:baco3');
  });

  it('FeCl3 + Na2CO3 → 双水解（沉淀 + 气泡）', () => {
    const { ev } = pourBoth('fecl3', 20, 'na2co3', 20);
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.reactionType).toContain('双水解');
    expect(ev.reaction.timeline.some((t) => t.effect === 'bubbles')).toBe(true);
    expect(ev.reaction.residue?.id).toBe('feoh3');
  });

  it('84 消毒液 + 稀盐酸 → 氯气（危险，规则推演）', () => {
    const { ev } = pourBoth('bleach', 20, 'hcl', 20);
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.hazardType).toBe('toxic');
    expect(ev.reaction.outcome).toBe('fail-hazard');
    expect(ev.reaction.timeline.some((t) => t.effect === 'warning')).toBe(true);
  });

  it('Na2CO3 + 稀硫酸 → CO₂（酸不同也成立）', () => {
    let s = pour(beaker(), 'na2co3', 20);
    s = pour(s, 'h2so4', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'h2so4', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.reactionType).toContain('气体');
    expect(ev.reaction.products?.[0].formula).toBe('CO₂');
  });

  it('同一规则反应不重复触发', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'limewater', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'limewater', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    s = applyReaction(s, ev.reaction);
    // 再加石灰水，不应重复推演同一沉淀
    s = pour(s, 'limewater', 20);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'limewater', amount: 0 });
    expect(ev2?.kind === 'reaction' ? ev2.reaction.id : null).not.toBe(ev.reaction.id);
  });

  it('预设反应触发后，规则引擎不再针对同一沉淀重复演示', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'naoh', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected preset');
    s = applyReaction(s, ev.reaction);
    // 此时再补石灰水，Cu²⁺ 已沉淀为 cuoh2，不应再生成一次 Cu(OH)₂
    s = pour(s, 'limewater', 20);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'limewater', amount: 0 });
    const id = ev2?.kind === 'reaction' ? ev2.reaction.id : '';
    expect(id).not.toContain('rule-precip-Cu^2+-OH-');
  });

  it('不足痕量的离子不触发推演', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'limewater', 1); // < ION_MIN
    const ev = resolve(s, { type: 'pour', reagentId: 'limewater', amount: 0 });
    expect(ev).toBeNull();
  });

  it('无可配对的离子组合返回 null', () => {
    // NaCl + HCl：离子全部可溶、无气体生成，规则引擎应不推演
    let s = pour(beaker(), 'nacl', 20);
    s = pour(s, 'hcl', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'hcl', amount: 0 });
    expect(ev).toBeNull();
  });
});

describe('P3 规则引擎：金属置换与活动性顺序', () => {
  it('锌 + 硫酸铜 → 置换出铜（活动性顺序）', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'zn', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'zn', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected displacement');
    expect(ev.reaction.reactionType).toContain('置换');
    expect(ev.reaction.id).toBe('rule-displace-zn-Cu');
    expect(ev.reaction.timeline.some((t) => t.effect === 'deposit')).toBe(true);
    expect(ev.reaction.equation).toContain('Zn + Cu²⁺');
  });

  it('铁 + 硫酸铜 → 置换出铜', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'fe', 5);
    const ev = resolve(s, { type: 'pour', reagentId: 'fe', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected displacement');
    expect(ev.reaction.id).toBe('rule-displace-fe-Cu');
  });

  it('铜 + 硝酸银 → 银树（溶液变蓝）', () => {
    let s = pour(beaker(), 'agno3', 10);
    s = pour(s, 'cu', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'cu', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected displacement');
    expect(ev.reaction.id).toBe('rule-displace-cu-Ag');
    const colorFx = ev.reaction.timeline.find((t) => t.effect === 'liquidColor');
    expect(colorFx?.params?.to).toBe('#5fb0e0');
  });

  it('铜 + 硫酸铜 不反应（同种金属 / 活动性不足）', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'cu', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'cu', amount: 0 });
    expect(ev).toBeNull();
  });

  it('铁 + 稀盐酸 → 规则引擎产氢（预设未覆盖）', () => {
    let s = pour(beaker(), 'hcl', 20);
    s = pour(s, 'fe', 5);
    const ev = resolve(s, { type: 'pour', reagentId: 'fe', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected metal-acid');
    expect(ev.reaction.id).toBe('rule-metal-acid-fe');
    expect(ev.reaction.products?.[0].formula).toBe('H₂');
  });

  it('铜 + 稀硫酸 不产氢（排在氢之后）', () => {
    let s = pour(beaker(), 'h2so4', 20);
    s = pour(s, 'cu', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'cu', amount: 0 });
    expect(ev).toBeNull();
  });

  it('锌 + 稀盐酸 仍走预设（不重复演示）', () => {
    let s = pour(beaker(), 'hcl', 20);
    s = pour(s, 'zn', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'zn', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected preset');
    expect(ev.reaction.id).toBe('zn-hcl');
    // 预设触发后，再次投料不应再触发规则的金属酸反应
    s = applyReaction(s, ev.reaction);
    const ev2 = resolve(s, { type: 'stir', on: true });
    expect(ev2).toBeNull();
  });

  it('置换反应只触发一次', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'zn', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'zn', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected displacement');
    s = applyReaction(s, ev.reaction);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'zn', amount: 1 });
    expect(ev2?.kind === 'reaction' ? ev2.reaction.id : null).not.toBe(ev.reaction.id);
  });
});

describe('P3 化学式排版', () => {
  it('置换方程式使用正确的离子上标（Zn²⁺ 而非 Zn^2+）', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'zn', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'zn', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.equation).toBe('Zn + Cu²⁺ → Zn²⁺ + Cu');
    expect(ev.reaction.equation).not.toContain('^');
    expect(ev.reaction.resultCard.why).not.toContain('Zn^2+');
  });

  it('镁置换铜的方程式同样正确', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'mg', 0.5);
    const ev = resolve(s, { type: 'pour', reagentId: 'mg', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.equation).toBe('Mg + Cu²⁺ → Mg²⁺ + Cu');
  });

  it('铁与酸产氢：产物为氢气与 Fe²⁺', () => {
    let s = pour(beaker(), 'hcl', 20);
    s = pour(s, 'fe', 5);
    const ev = resolve(s, { type: 'pour', reagentId: 'fe', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected reaction');
    expect(ev.reaction.products?.[0].formula).toBe('H₂');
    expect(ev.reaction.products?.[1].formula).toBe('Fe²⁺');
    expect(ev.reaction.equation).toBe('Fe + 2H⁺ → Fe²⁺ + H₂↑');
  });
});

describe('P0 修复：锥形瓶液体几何与设置持久化', () => {
  it('截锥液体几何底面在 y=0，上下半径正确', async () => {
    const { createLiquidConeGeometry } = await import('../../scene/LiquidMaterial');
    const g = createLiquidConeGeometry(0.046, 0.0125);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.min.y).toBeCloseTo(0, 3);
    expect(bb.max.y).toBeCloseTo(1, 3);
    const pos = g.attributes.position;
    let topMax = 0;
    let bottomMax = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (Math.abs(pos.getY(i) - 1) < 1e-4) topMax = Math.max(topMax, r);
      if (Math.abs(pos.getY(i)) < 1e-4) bottomMax = Math.max(bottomMax, r);
    }
    expect(bottomMax).toBeCloseTo(0.046, 3);
    expect(topMax).toBeCloseTo(0.0125, 3);
  });


});

describe('第二批：中和规则与同源离子修正', () => {
  it('氨水单独投加不应误判为氨气逸出', () => {
    const s = pour(beaker(), 'ammonia', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'ammonia', amount: 0 });
    expect(ev).toBeNull();
  });

  it('氨水 + 氢氧化钠 → 氨气逸出（不同试剂来源）', () => {
    let s = pour(beaker(), 'ammonia', 20);
    s = pour(s, 'naoh', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'naoh', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected NH3 gas');
    expect(ev.reaction.products?.[0].formula).toBe('NH₃');
  });

  it('稀硫酸 + 氢氧化钠 → 通用中和（预设未覆盖的组合）', () => {
    let s = pour(beaker(), 'h2so4', 20);
    s = pour(s, 'naoh', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'naoh', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected neutralization');
    expect(ev.reaction.reactionType).toContain('中和');
    expect(ev.reaction.equation).toContain('H⁺ + OH⁻');
    expect(ev.reaction.timeline.some((t) => t.effect === 'temperature')).toBe(true);
  });

  it('预设的 HCl + NaOH 仍优先于通用中和', () => {
    let s = pour(beaker(), 'hcl', 20);
    s = pour(s, 'naoh', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'naoh', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected preset');
    expect(ev.reaction.id).toBe('hcl-naoh');
  });
});

describe('第三批：氧化还原与络合溶解', () => {
  it('FeCl3 + 铜片 → 三价铁溶解铜（氧化还原）', () => {
    let s = pour(beaker(), 'fecl3', 20);
    s = pour(s, 'cu', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'cu', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected redox');
    expect(ev.reaction.id).toBe('rule-redox-fe3-cu');
    expect(ev.reaction.reactionType).toContain('氧化还原');
    expect(ev.reaction.equation).toContain('2Fe³⁺');
    const after = applyReaction(s, ev.reaction);
    const cu = after.contents.find((c) => c.reagentId === 'cu');
    expect(!cu || cu.amount < 3).toBe(true);
  });

  it('FeCl3 + 锌粒 → 三价铁溶解锌', () => {
    let s = pour(beaker(), 'fecl3', 20);
    s = pour(s, 'zn', 3);
    const ev = resolve(s, { type: 'pour', reagentId: 'zn', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected redox');
    expect(ev.reaction.id).toBe('rule-redox-fe3-zn');
  });

  it('AgCl 沉淀 + 氨水 → 络合溶解，沉淀消失', () => {
    let s = pour(beaker(), 'agno3', 5);
    s = pour(s, 'nacl', 5);
    const ev = resolve(s, { type: 'pour', reagentId: 'nacl', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected AgCl');
    s = applyReaction(s, ev.reaction);
    expect(s.precipitates.some((p) => p.id === 'agcl')).toBe(true);

    s = pour(s, 'ammonia', 10);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'ammonia', amount: 0 });
    if (ev2?.kind !== 'reaction') throw new Error('expected complexation');
    expect(ev2.reaction.id).toBe('rule-complex-agcl');
    const after = applyReaction(s, ev2.reaction);
    expect(after.precipitates.some((p) => p.id === 'agcl')).toBe(false);
  });

  it('Cu(OH)₂ 沉淀 + 氨水 → 深蓝溶液，沉淀消失', () => {
    let s = pour(beaker(), 'cuso4', 20);
    s = pour(s, 'naoh', 20);
    const ev = resolve(s, { type: 'pour', reagentId: 'naoh', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected Cu(OH)2');
    s = applyReaction(s, ev.reaction);

    s = pour(s, 'ammonia', 10);
    const ev2 = resolve(s, { type: 'pour', reagentId: 'ammonia', amount: 0 });
    if (ev2?.kind !== 'reaction') throw new Error('expected complexation');
    expect(ev2.reaction.id).toBe('rule-complex-cuoh2');
    const after = applyReaction(s, ev2.reaction);
    expect(after.precipitates.some((p) => p.id === 'cuoh2')).toBe(false);
  });

  it('没有沉淀时，单加氨水不会触发络合规则', () => {
    const s = pour(beaker(), 'ammonia', 10);
    const ev = resolve(s, { type: 'pour', reagentId: 'ammonia', amount: 0 });
    expect(ev).toBeNull();
  });
});

describe('第四批：新增试剂与氧化还原规则', () => {
  it('KMnO₄ + FeSO₄ + 稀硫酸 → 紫色褪去', () => {
    let s = pour(beaker(), 'h2so4', 10);
    s = pour(s, 'feso4', 10);
    s = pour(s, 'kmno4', 5);
    const ev = resolve(s, { type: 'pour', reagentId: 'kmno4', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected MnO4/Fe2+ redox');
    expect(ev.reaction.id).toBe('rule-redox-mnfe');
    expect(ev.reaction.equation).toContain('MnO₄⁻');
    expect(ev.reaction.timeline.some((t) => t.effect === 'liquidColor')).toBe(true);
  });

  it('KI + 84 消毒液 + 盐酸 → 生成碘（优先于氯气）', () => {
    let s = pour(beaker(), 'ki', 10);
    s = pour(s, 'bleach', 10);
    s = pour(s, 'hcl', 10);
    const ev = resolve(s, { type: 'pour', reagentId: 'hcl', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected iodide oxidation');
    expect(ev.reaction.id).toBe('rule-redox-iodide-bleach');
    expect(ev.reaction.products?.[0].formula).toBe('I₂');
  });

  it('没有碘离子时，84 + 盐酸仍生成氯气', () => {
    let s = pour(beaker(), 'bleach', 10);
    s = pour(s, 'hcl', 10);
    const ev = resolve(s, { type: 'pour', reagentId: 'hcl', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected chlorine');
    expect(ev.reaction.hazardType).toBe('toxic');
  });

  it('FeCl₃ + KI → 铁离子氧化碘离子', () => {
    let s = pour(beaker(), 'fecl3', 10);
    s = pour(s, 'ki', 10);
    const ev = resolve(s, { type: 'pour', reagentId: 'ki', amount: 0 });
    if (ev?.kind !== 'reaction') throw new Error('expected Fe3+/I- redox');
    expect(ev.reaction.id).toBe('rule-redox-iodide-fe3');
  });

  it('新试剂离子可正常解析（Fe²⁺ / I⁻）', () => {
    const feso4 = REAGENT_MAP.feso4;
    const ki = REAGENT_MAP.ki;
    expect(feso4.formula).toBe('FeSO₄');
    expect(ki.formula).toBe('KI');
    expect(feso4.state).toBe('liquid');
    expect(ki.state).toBe('liquid');
  });
});

describe('第五批：反应动力学调度', () => {
  const mk = (timeline: any[], kinetics?: any) => ({
    id: 't', name: 't', reactants: [], outcome: 'success-phenomenon', timeline, resultCard: {}, kinetics,
  }) as any;

  it('默认无诱导期、速率 1×', async () => {
    const { scheduleReaction } = await import('../../effects/schedule');
    const s = scheduleReaction(mk([{ at: 0, effect: 'sound' }, { at: 1, duration: 3, effect: 'bubbles' }]));
    expect(s.induction).toBe(0);
    expect(s.rate).toBe(1);
    expect(s.effects[1].startAt).toBe(1);
    expect(s.effects[1].playDuration).toBe(3);
    expect(s.end).toBe(4);
  });

  it('诱导期推迟所有特效', async () => {
    const { scheduleReaction } = await import('../../effects/schedule');
    const s = scheduleReaction(mk([{ at: 0, effect: 'sound' }, { at: 2, duration: 2, effect: 'bubbles' }], { induction: 0.5 }));
    expect(s.effects[0].startAt).toBe(0.5);
    expect(s.effects[1].startAt).toBe(2.5);
    expect(s.end).toBe(4.5);
  });

  it('速率 2× 时起始时刻与持续时间减半', async () => {
    const { scheduleReaction } = await import('../../effects/schedule');
    const s = scheduleReaction(mk([{ at: 2, duration: 4, effect: 'bubbles' }], { rate: 2 }));
    expect(s.effects[0].startAt).toBe(1);
    expect(s.effects[0].playDuration).toBe(2);
    expect(s.end).toBe(3);
  });

  it('速率下限保护（非法值不导致除零）', async () => {
    const { scheduleReaction } = await import('../../effects/schedule');
    const s = scheduleReaction(mk([{ at: 1, duration: 1, effect: 'sound' }], { rate: 0 }));
    expect(s.rate).toBeGreaterThanOrEqual(0.1);
    expect(Number.isFinite(s.end)).toBe(true);
  });
});
