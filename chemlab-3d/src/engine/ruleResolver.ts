import type {
  ContainerState, EffectSpec, LabAction, Product, Reaction, ReactionEvent, ReactionResolver, ReactantSpec,
} from './types';
import { totalAmount } from './color';
import {
  ACTIVITY_SERIES_TEXT, DISPLACE_TARGETS, DOUBLE_HYDROLYSIS_RULES, GAS_RULES,
  HYDROGEN_ACTIVITY, ION_LABEL, METALS, METAL_ION_SOLUTION_COLOR,
  PRECIPITATE_RULES, ionsOf,
} from './ionTable';

/** 参与推演所需的最小试剂量（mL/g），低于此视为痕量不反应。 */
const ION_MIN = 2;

interface IonPool {
  /** 离子 → 总量 */
  amount: Record<string, number>;
  /** 离子 → 提供它的试剂 id 列表 */
  sources: Record<string, string[]>;
}

/** 把容器内容物拆成离子池。 */
function buildIonPool(state: ContainerState): IonPool {
  const amount: Record<string, number> = {};
  const sources: Record<string, string[]> = {};
  for (const c of state.contents) {
    if (c.amount < ION_MIN) continue;
    const ions = ionsOf(c.reagentId);
    if (!ions) continue;
    for (const [ion, n] of Object.entries(ions)) {
      amount[ion] = (amount[ion] ?? 0) + c.amount * n;
      if (!sources[ion]) sources[ion] = [];
      if (!sources[ion].includes(c.reagentId)) sources[ion].push(c.reagentId);
    }
  }
  return { amount, sources };
}

function hasIon(pool: IonPool, ion: string): boolean {
  return (pool.amount[ion] ?? 0) >= ION_MIN;
}

/** 生成时间线：沉淀类。 */
function precipitateTimeline(color: string, style: 'flocculent' | 'granular', duration = 8): EffectSpec[] {
  return [
    { at: 0, effect: 'turbidity', duration: 1.8, params: { to: 0.72 } },
    {
      at: 0.2,
      effect: 'precipitate',
      duration,
      params: { color, style, amount: 0.7, settle: style === 'flocculent' ? 5.5 : 3.5 },
    },
    { at: 0, effect: 'sound', params: { id: 'fizz' } },
    { at: 0.5, effect: 'cameraPush', duration: 3 },
  ];
}

/**
 * 两个离子必须来自不同试剂才可能反应。
 * 例：氨水单独存在时同时提供 NH₄⁺ 与 OH⁻，不应判为"铵盐+碱"。
 */
function fromDifferentReagents(pool: IonPool, a: string, b: string): boolean {
  const sa = pool.sources[a] ?? [];
  const sb = pool.sources[b] ?? [];
  if (sa.length === 0 || sb.length === 0) return false;
  const identical = sa.length === sb.length && sa.every((id) => sb.includes(id));
  return !identical;
}

function residueAmount(state: ContainerState, id: string): number {
  return state.precipitates.find((p) => p.id === id)?.amount ?? 0;
}

function solidAmount(state: ContainerState, id: string): number {
  return state.contents.find((c) => c.reagentId === id)?.amount ?? 0;
}

function reactantSpecs(ids: string[]): ReactantSpec[] {
  return ids.map((id) => ({ reagent: id, min: ION_MIN }));
}

/**
 * 规则引擎（PRD FR-20）：离子共存 / 溶解性 / 气体 / 双水解推演。
 * priority 低于 PresetResolver —— 预设库命中时优先使用手工调校的现象；
 * 预设未覆盖的任意组合交由本引擎生成动态反应。
 */
export class RuleResolver implements ReactionResolver {
  readonly priority = 10;

  resolve(state: ContainerState, action: LabAction): ReactionEvent | null {
    // 仅在「有新物质进入或条件变化」时推演
    if (action.type === 'clean' || action.type === 'reset' || action.type === 'stir') return null;
    if (totalAmount(state) < ION_MIN * 2) return null;

    const pool = buildIonPool(state);
    const fired = new Set(state.fired);
    const existingResidues = new Set(state.precipitates.map((p) => p.id));

    // 1) 双水解优先（同一对离子可能同时满足沉淀/气体两条规则，双水解现象更完整）
    for (const rule of DOUBLE_HYDROLYSIS_RULES) {
      const id = `rule-dh-${rule.cation}-${rule.anion}`;
      if (fired.has(id)) continue;
      if (rule.presetIds.some((p) => fired.has(p))) continue;
      if (existingResidues.has(rule.residueId)) continue;
      if (!hasIon(pool, rule.cation) || !hasIon(pool, rule.anion)) continue;
      if (!fromDifferentReagents(pool, rule.cation, rule.anion)) continue;

      const reagents = [...new Set([...(pool.sources[rule.cation] ?? []), ...(pool.sources[rule.anion] ?? [])])];
      const reaction: Reaction = {
        id,
        name: rule.name,
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 双水解',
        products: [
          { name: rule.precipName, formula: rule.precipFormula, state: 'precipitate', color: rule.color },
          { name: '二氧化碳', formula: 'CO₂', state: 'gas' },
        ],
        residue: { id: rule.residueId, color: rule.color, style: rule.style, amount: 0.7 },
        equation: rule.equation,
        timeline: [
          { at: 0, effect: 'turbidity', duration: 1.6, params: { to: 0.75 } },
          {
            at: 0.2,
            effect: 'precipitate',
            duration: 8,
            params: { color: rule.color, style: rule.style, amount: 0.7, settle: 5 },
          },
          { at: 0.3, effect: 'bubbles', duration: 4, params: { rate: 160, size: 1.1 } },
          { at: 0, effect: 'sound', params: { id: 'fizz-loud' } },
        ],
        resultCard: {
          what: `溶液中同时出现${rule.precipName}沉淀和气泡。`,
          why: '两种离子各自水解，一个产生 OH⁻、一个产生 H⁺，互相中和使水解持续进行到底（双水解）。',
          funFact: rule.funFact,
        },
        specificity: 5,
      };
      return { kind: 'reaction', reaction };
    }

    // 3c) 络合溶解：AgCl / Cu(OH)₂ 遇氨水
    if (solidAmount(state, 'ammonia') >= 3) {
      if (residueAmount(state, 'agcl') > 0 && !fired.has('rule-complex-agcl')) {
        const reaction: Reaction = {
          id: 'rule-complex-agcl',
          kinetics: {"induction":0.15,"rate":0.7},
          name: '氯化银溶解',
          reactants: [{ reagent: 'ammonia', min: 3 }],
          outcome: 'success-compound',
          reactionType: '规则推演 · 络合',
          products: [{ name: '二氨合银离子', formula: '[Ag(NH₃)₂]⁺', state: 'solution' }],
          consumeResidues: ['agcl'],
          equation: 'AgCl + 2NH₃ → [Ag(NH₃)₂]⁺ + Cl⁻',
          timeline: [
            { at: 0, effect: 'dissolve', duration: 3 },
            { at: 0, effect: 'liquidColor', duration: 3, params: { to: '#dce8ee' } },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
          ],
          resultCard: {
            what: '白色氯化银沉淀逐渐溶解，溶液重新变澄清。',
            why: '氨分子与 Ag⁺ 形成稳定的二氨合银配离子，使 AgCl 的溶解平衡向右移动，沉淀溶解。',
            funFact: '这也是「银镜反应」前处理银盐的常用手段；再加稀硝酸，沉淀又会重新析出。',
          },
          specificity: 20,
        };
        return { kind: 'reaction', reaction };
      }
      if (residueAmount(state, 'cuoh2') > 0 && !fired.has('rule-complex-cuoh2')) {
        const reaction: Reaction = {
          id: 'rule-complex-cuoh2',
          kinetics: {"induction":0.15,"rate":0.7},
          name: '氢氧化铜溶解（深蓝溶液）',
          reactants: [{ reagent: 'ammonia', min: 3 }],
          outcome: 'success-compound',
          reactionType: '规则推演 · 络合',
          products: [{ name: '四氨合铜离子', formula: '[Cu(NH₃)₄]²⁺', state: 'solution', color: '#1a4fa0' }],
          consumeResidues: ['cuoh2'],
          equation: 'Cu(OH)₂ + 4NH₃ → [Cu(NH₃)₄]²⁺ + 2OH⁻',
          timeline: [
            { at: 0, effect: 'dissolve', duration: 3 },
            { at: 0, effect: 'liquidColor', duration: 3.5, params: { to: '#1a4fa0' } },
            { at: 0.3, effect: 'cameraPush', duration: 3 },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
          ],
          resultCard: {
            what: '蓝色絮状沉淀溶解，溶液变成漂亮的深蓝色。',
            why: '氨分子与 Cu²⁺ 形成四氨合铜配离子，把沉淀拉回溶液。',
            funFact: '这个深蓝色是铜氨配离子的特征色，常用于检验 Cu²⁺。',
          },
          specificity: 20,
        };
        return { kind: 'reaction', reaction };
      }
    }

    // 2a) 氧化还原：高锰酸钾氧化亚铁、碘离子被氧化
    if (hasIon(pool, 'MnO4-') && hasIon(pool, 'Fe^2+') && hasIon(pool, 'H+')
        && !fired.has('rule-redox-mnfe')
        && fromDifferentReagents(pool, 'MnO4-', 'Fe^2+')
        && fromDifferentReagents(pool, 'Fe^2+', 'H+')) {
      const reagents = [...new Set([
        ...(pool.sources['MnO4-'] ?? []),
        ...(pool.sources['Fe^2+'] ?? []),
        ...(pool.sources['H+'] ?? []),
      ])];
      const reaction: Reaction = {
        id: 'rule-redox-mnfe',
          kinetics: {"induction":0.1,"rate":0.8},
        name: '高锰酸钾氧化亚铁（紫色褪去）',
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 氧化还原',
        products: [
          { name: '锰离子', formula: 'Mn²⁺', state: 'solution' },
          { name: '铁离子', formula: 'Fe³⁺', state: 'solution' },
        ],
        equation: 'MnO₄⁻ + 5Fe²⁺ + 8H⁺ → Mn²⁺ + 5Fe³⁺ + 4H₂O',
        timeline: [
          { at: 0, effect: 'liquidColor', duration: 4.5, params: { to: '#e6dde3' } },
          { at: 0, effect: 'temperature', duration: 5, params: { delta: 8 } },
          { at: 0, effect: 'sound', params: { id: 'fizz' } },
          { at: 0.4, effect: 'cameraPush', duration: 3 },
        ],
        resultCard: {
          what: '深紫色迅速褪去，溶液变成几乎无色的浅色。',
          why: '酸性条件下 MnO₄⁻ 是强氧化剂，把 Fe²⁺ 氧化为 Fe³⁺，自身被还原为几乎无色的 Mn²⁺。',
          funFact: '高锰酸钾滴定法就是靠这个"紫色消失"来判断终点的。',
        },
        specificity: 22,
      };
      return { kind: 'reaction', reaction };
    }

    if (hasIon(pool, 'I-') && hasIon(pool, 'ClO-') && hasIon(pool, 'H+')
        && !fired.has('rule-redox-iodide-bleach')
        && fromDifferentReagents(pool, 'I-', 'ClO-')) {
      const reagents = [...new Set([
        ...(pool.sources['I-'] ?? []),
        ...(pool.sources['ClO-'] ?? []),
        ...(pool.sources['H+'] ?? []),
      ])];
      const reaction: Reaction = {
        id: 'rule-redox-iodide-bleach',
          kinetics: {"induction":0.15,"rate":1},
        name: '碘离子被氧化（溶液变棕黄）',
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 氧化还原',
        products: [{ name: '碘', formula: 'I₂', state: 'solution', color: '#8a5a2a' }],
        equation: 'ClO⁻ + 2I⁻ + 2H⁺ → I₂ + Cl⁻ + H₂O',
        timeline: [
          { at: 0, effect: 'liquidColor', duration: 3, params: { to: '#8a5a2a' } },
          { at: 0.2, effect: 'bubbles', duration: 3, params: { rate: 60, size: 0.8 } },
          { at: 0, effect: 'sound', params: { id: 'fizz' } },
        ],
        resultCard: {
          what: '无色溶液迅速变成棕黄色。',
          why: '次氯酸根在酸性条件下把 I⁻ 氧化成 I₂；碘单质溶于水呈棕黄色。',
          funFact: '这就是碘量法：用淀粉作指示剂，碘遇淀粉会变深蓝色。',
          safety: '碘对皮肤和黏膜有刺激性，废液需回收。',
        },
        specificity: 24,
      };
      return { kind: 'reaction', reaction };
    }

    if (hasIon(pool, 'I-') && hasIon(pool, 'Fe^3+')
        && !fired.has('rule-redox-iodide-fe3')
        && fromDifferentReagents(pool, 'I-', 'Fe^3+')) {
      const reagents = [...new Set([
        ...(pool.sources['I-'] ?? []),
        ...(pool.sources['Fe^3+'] ?? []),
      ])];
      const reaction: Reaction = {
        id: 'rule-redox-iodide-fe3',
          kinetics: {"induction":0.1,"rate":0.9},
        name: '铁离子氧化碘离子',
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 氧化还原',
        products: [
          { name: '碘', formula: 'I₂', state: 'solution', color: '#6b4423' },
          { name: '亚铁离子', formula: 'Fe²⁺', state: 'solution' },
        ],
        equation: '2Fe³⁺ + 2I⁻ → 2Fe²⁺ + I₂',
        timeline: [
          { at: 0, effect: 'liquidColor', duration: 3.5, params: { to: '#6b4423' } },
          { at: 0, effect: 'temperature', duration: 4, params: { delta: 5 } },
          { at: 0, effect: 'sound', params: { id: 'fizz' } },
        ],
        resultCard: {
          what: '黄色溶液逐渐变为棕褐色。',
          why: 'Fe³⁺ 的氧化性强于 I₂，把 I⁻ 氧化成 I₂，自身还原为浅绿色的 Fe²⁺。',
          funFact: '溶液颜色是棕黄（碘）与浅绿（Fe²⁺）的叠加。',
        },
        specificity: 22,
      };
      return { kind: 'reaction', reaction };
    }

    // 2) 气体（含剧毒氯气）
    for (const rule of GAS_RULES) {
      const [a, b] = rule.ions;
      const id = `rule-gas-${a}-${b}`;
      if (fired.has(id)) continue;
      if (rule.presetIds.some((p) => fired.has(p))) continue;
      if (!hasIon(pool, a) || !hasIon(pool, b)) continue;
      if (!fromDifferentReagents(pool, a, b)) continue;

      const reagents = [...new Set([...(pool.sources[a] ?? []), ...(pool.sources[b] ?? [])])];
      const products: Product[] = [{ name: rule.name.replace('（危险）', ''), formula: rule.formula, state: 'gas' }];
      const timeline: EffectSpec[] = [];
      if (rule.bubbles) {
        timeline.push({
          at: 0,
          effect: 'bubbles',
          duration: 6,
          params: { rate: rule.toxic ? 200 : 180, size: 1.15, violent: rule.toxic },
        });
      }
      if (rule.toxic) {
        timeline.push(
          { at: 0.2, effect: 'smoke', duration: 6, params: { color: rule.color, density: rule.density, toxic: true } },
          { at: 0.2, effect: 'warning', duration: 5 },
          { at: 0.2, effect: 'sound', params: { id: 'alarm' } },
        );
      } else {
        timeline.push(
          { at: 0.3, effect: 'steam', duration: 4, params: { density: rule.density } },
          { at: 0, effect: 'sound', params: { id: 'fizz' } },
        );
      }

      const reaction: Reaction = {
        id,
        name: rule.name,
        reactants: reactantSpecs(reagents),
        outcome: rule.toxic ? 'fail-hazard' : 'success-compound',
        hazardType: rule.toxic ? 'toxic' : undefined,
        reactionType: '规则推演 · 气体',
        products,
        equation: rule.equation,
        timeline,
        resultCard: {
          what: `溶液中产生${rule.name.replace('（危险）', '')}。`,
          why: rule.why,
          funFact: rule.funFact,
          safety: rule.toxic
            ? '氯气是剧毒气体，现实中严禁将含氯消毒剂与酸性清洁剂混用！'
            : undefined,
        },
        specificity: 5,
      };
      return { kind: 'reaction', reaction };
    }

    // 2b) 通用强酸 + 强碱中和（H⁺ + OH⁻）
    {
      const a = 'H+';
      const b = 'OH-';
      const totalIon = (pool.amount[a] ?? 0) + (pool.amount[b] ?? 0);
      const id = `rule-neutralize-${Math.round(totalIon / 10) * 10}`;
      const already = fired.has(id);
      if (!already && (pool.amount[a] ?? 0) >= 4 && (pool.amount[b] ?? 0) >= 4
          && fromDifferentReagents(pool, a, b)) {
        const reagents = [...new Set([...(pool.sources[a] ?? []), ...(pool.sources[b] ?? [])])];
        const reaction: Reaction = {
          id,
          name: '酸碱中和',
          kinetics: { induction: 0, rate: 0.9 },
          reactants: reactantSpecs(reagents),
          outcome: 'success-compound',
          reactionType: '规则推演 · 中和',
          products: [{ name: '水', formula: 'H₂O', state: 'solution' }],
          equation: 'H⁺ + OH⁻ → H₂O（中和放热）',
          timeline: [
            { at: 0, effect: 'temperature', duration: 6, params: { delta: 14 } },
            { at: 0.8, effect: 'steam', duration: 5, params: { density: 0.25 } },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
          ],
          resultCard: {
            what: '溶液温度上升，杯口出现淡淡水汽，没有明显颜色变化。',
            why: '酸中的 H⁺ 与碱中的 OH⁻ 结合生成水，并放出中和热。无论强酸强碱具体是什么，净反应都是这一条。',
            funFact: '如果先加一滴酚酞，就能看到红色在接近中和点时突然褪去——这就是滴定终点的判断原理。',
          },
          specificity: 7,
        };
        return { kind: 'reaction', reaction };
      }
    }

    // 3) 金属置换（活动性顺序）：活泼金属 + 不活泼金属盐溶液
    for (const metal of METALS) {
      // 钠遇水优先剧烈反应，交给预设库处理，不参与盐溶液置换
      if (metal.reagentId === 'na') continue;
      const metalItem = state.contents.find((c) => c.reagentId === metal.reagentId);
      if (!metalItem || metalItem.amount <= 0) continue;

      for (const target of DISPLACE_TARGETS) {
        if (metal.activity >= target.activity) continue; // 活动性不足，无法置换
        if (!hasIon(pool, target.ion)) continue;
        const id = `rule-displace-${metal.reagentId}-${target.symbol}`;
        if (fired.has(id)) continue;

        const sourceReagent = target.sourceReagents.find((r) => pool.sources[target.ion]?.includes(r))
          ?? pool.sources[target.ion]?.[0];
        const reagents = [metal.reagentId, ...(sourceReagent ? [sourceReagent] : [])];
        const solutionTo = METAL_ION_SOLUTION_COLOR[metal.ion] ?? '#dfeaee';

        const reaction: Reaction = {
          id,
          name: `${target.name}被置换析出`,
          reactants: reactantSpecs(reagents),
          outcome: 'success-compound',
          reactionType: '规则推演 · 置换',
          products: [{ name: target.name, formula: target.symbol, state: 'solid', color: target.color }],
          equation: `${metal.symbol} + ${ION_LABEL[target.ion] ?? target.ion} → ${ION_LABEL[metal.ion] ?? metal.ion} + ${target.symbol}`,
          timeline: [
            { at: 0, effect: 'deposit', duration: 6, params: { color: target.color, symbol: target.symbol, amount: 0.9 } },
            { at: 0.3, effect: 'liquidColor', duration: 4.5, params: { to: solutionTo } },
            { at: 0, effect: 'temperature', duration: 4, params: { delta: 5 } },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
            { at: 0.5, effect: 'cameraPush', duration: 3 },
          ],
          resultCard: {
            what: `${metal.name}表面逐渐析出${target.name}（${target.symbol}），溶液颜色随之改变。`,
            why: `金属活动性顺序为 ${ACTIVITY_SERIES_TEXT}。${metal.name}排在${target.name}之前，能把${target.name}从其盐溶液中置换出来，自身溶解为 ${ION_LABEL[metal.ion] ?? metal.ion}。`,
            funFact: target.symbol === 'Ag'
              ? '把铜丝伸进硝酸银溶液，会长出亮闪闪的「银树」——这是经典的置换反应演示。'
              : '这是湿法炼铜的原理：用铁把铜从硫酸铜溶液里置换出来。',
          },
          specificity: 6,
        };
        return { kind: 'reaction', reaction };
      }
    }

    // 3b) 金属与非氧化性酸反应产氢（活动性排在氢之前才反应）
    for (const metal of METALS) {
      if (metal.reagentId === 'na') continue;
      if (metal.activity >= HYDROGEN_ACTIVITY) continue; // 铜等排在氢之后，不反应
      const metalItem = state.contents.find((c) => c.reagentId === metal.reagentId);
      if (!metalItem || metalItem.amount <= 0) continue;
      if (!hasIon(pool, 'H+')) continue;

      const id = `rule-metal-acid-${metal.reagentId}`;
      if (fired.has(id)) continue;
      // 预设库已有锌/镁 + 盐酸的精细现象，避免重复演示
      const PRESET_COVER: Record<string, string> = { zn: 'zn-hcl', mg: 'mg-hcl' };
      const coveredBy = PRESET_COVER[metal.reagentId];
      if (coveredBy && fired.has(coveredBy)) continue;

      const acidReagent = pool.sources['H+']?.[0];
      const reagents = [metal.reagentId, ...(acidReagent ? [acidReagent] : [])];
      const reaction: Reaction = {
        id,
        name: `${metal.name}与酸反应产氢`,
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 置换',
        products: [
          { name: '氢气', formula: 'H₂', state: 'gas' },
          { name: `${metal.name}离子`, formula: ION_LABEL[metal.ion] ?? metal.ion, state: 'solution' },
        ],
        equation: `${metal.symbol} + 2H⁺ → ${ION_LABEL[metal.ion] ?? metal.ion} + H₂↑`,
        timeline: [
          { at: 0, effect: 'bubbles', duration: 8, params: { rate: 150, size: 1.05, nucleation: 'solid' } },
          { at: 0, effect: 'temperature', duration: 6, params: { delta: 10 } },
          { at: 0, effect: 'sound', params: { id: 'fizz' } },
          { at: 0.5, effect: 'cameraPush', duration: 3 },
        ],
        resultCard: {
          what: `${metal.name}表面持续冒出气泡，溶液温度略有上升。`,
          why: `金属活动性顺序中${metal.name}排在氢之前，能置换出酸里的氢，生成氢气。`,
          funFact: '铜排在氢之后，所以铜片放进稀盐酸里不会有任何气泡——可以对比试试。',
        },
        specificity: 6,
      };
      return { kind: 'reaction', reaction };
    }

    // 3d) 氧化还原：Fe³⁺ 溶解铜/锌
    if (hasIon(pool, 'Fe^3+')) {
      if (solidAmount(state, 'cu') >= 0.2 && !fired.has('rule-redox-fe3-cu')) {
        const solution = [...new Set([...(pool.sources['Fe^3+'] ?? []), 'cu'])];
        const reaction: Reaction = {
          id: 'rule-redox-fe3-cu',
          kinetics: {"induction":0.3,"rate":0.6},
          name: '三价铁溶解铜',
          reactants: reactantSpecs(solution),
          outcome: 'success-compound',
          reactionType: '规则推演 · 氧化还原',
          products: [
            { name: '铜离子', formula: 'Cu²⁺', state: 'solution', color: '#2f8fbf' },
            { name: '亚铁离子', formula: 'Fe²⁺', state: 'solution' },
          ],
          consumeContents: [{ reagentId: 'cu', amount: 0.2 }],
          equation: 'Cu + 2Fe³⁺ → Cu²⁺ + 2Fe²⁺',
          timeline: [
            { at: 0, effect: 'liquidColor', duration: 4, params: { to: '#2f8fbf' } },
            { at: 0, effect: 'temperature', duration: 4, params: { delta: 6 } },
            { at: 0.4, effect: 'bubbles', duration: 2.5, params: { rate: 30, size: 0.6, nucleation: 'solid' } },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
          ],
          resultCard: {
            what: '铜片表面逐渐被腐蚀，溶液由黄色变为蓝绿色。',
            why: 'Fe³⁺ 是氧化剂，把 Cu 氧化成 Cu²⁺，自身被还原为 Fe²⁺。这是蚀刻铜电路板的经典反应。',
            funFact: '溶液颜色从 Fe³⁺ 的黄色，变成 Cu²⁺ 与 Fe²⁺ 混合的蓝绿色。',
          },
          specificity: 18,
        };
        return { kind: 'reaction', reaction };
      }
      if (solidAmount(state, 'zn') >= 0.2 && !fired.has('rule-redox-fe3-zn')) {
        const solution = [...new Set([...(pool.sources['Fe^3+'] ?? []), 'zn'])];
        const reaction: Reaction = {
          id: 'rule-redox-fe3-zn',
          kinetics: {"induction":0.25,"rate":0.65},
          name: '三价铁溶解锌',
          reactants: reactantSpecs(solution),
          outcome: 'success-compound',
          reactionType: '规则推演 · 氧化还原',
          products: [
            { name: '锌离子', formula: 'Zn²⁺', state: 'solution' },
            { name: '亚铁离子', formula: 'Fe²⁺', state: 'solution' },
          ],
          consumeContents: [{ reagentId: 'zn', amount: 0.2 }],
          equation: 'Zn + 2Fe³⁺ → Zn²⁺ + 2Fe²⁺',
          timeline: [
            { at: 0, effect: 'liquidColor', duration: 4, params: { to: '#cfe0d4' } },
            { at: 0, effect: 'temperature', duration: 4, params: { delta: 10 } },
            { at: 0, effect: 'sound', params: { id: 'fizz' } },
          ],
          resultCard: {
            what: '锌粒逐渐溶解，溶液由黄色变为浅绿色。',
            why: '锌比铁活泼，先把 Fe³⁺ 还原为 Fe²⁺，自身氧化为 Zn²⁺；浅绿色来自 Fe²⁺。',
            funFact: '若锌过量，还能继续把 Fe²⁺ 置换成铁单质。',
          },
          specificity: 18,
        };
        return { kind: 'reaction', reaction };
      }
    }

    // 4) 沉淀（溶解性表）
    for (const rule of PRECIPITATE_RULES) {
      const id = `rule-precip-${rule.cation}-${rule.anion}`;
      if (fired.has(id)) continue;
      if (rule.presetIds.some((p) => fired.has(p))) continue;
      if (existingResidues.has(rule.residueId)) continue;
      if (!hasIon(pool, rule.cation) || !hasIon(pool, rule.anion)) continue;
      if (!fromDifferentReagents(pool, rule.cation, rule.anion)) continue;

      const reagents = [...new Set([...(pool.sources[rule.cation] ?? []), ...(pool.sources[rule.anion] ?? [])])];
      const reaction: Reaction = {
        id,
        name: `${rule.name}沉淀`,
        reactants: reactantSpecs(reagents),
        outcome: 'success-compound',
        reactionType: '规则推演 · 复分解',
        products: [{ name: rule.name, formula: rule.formula, state: 'precipitate', color: rule.color }],
        residue: { id: rule.residueId, color: rule.color, style: rule.style, amount: 0.6 },
        equation: rule.equation,
        timeline: precipitateTimeline(rule.color, rule.style),
        resultCard: {
          what: `溶液中出现${rule.name}（${rule.formula}）${rule.style === 'flocculent' ? '絮状' : '颗粒状'}沉淀。`,
          why: `根据溶解性表，${ION_LABEL[rule.cation] ?? rule.cation} 与 ${ION_LABEL[rule.anion] ?? rule.anion} 结合生成的 ${rule.formula} 难溶于水，因此从溶液中析出。`,
          funFact: rule.funFact,
        },
        specificity: 5,
      };
      return { kind: 'reaction', reaction };
    }

    return null;
  }
}