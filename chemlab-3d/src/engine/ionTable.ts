/**
 * 规则引擎的化学数据表（P2 / PRD FR-20）。
 * 以「净离子」为推演单位：任意试剂组合先拆成离子，再按溶解性表 / 气体表 / 双水解表匹配。
 * 净离子方程式天然配平，避免任意组合下的系数错误。
 */

/** 试剂 → 可自由移动的离子（强电解质才列出；弱酸/弱碱按简化处理）。 */
export const REAGENT_IONS: Record<string, Record<string, number>> = {
  hcl: { 'H+': 1, 'Cl-': 1 },
  h2so4: { 'H+': 2, 'SO4^2-': 1 },
  hno3: { 'H+': 1, 'NO3-': 1 },
  naoh: { 'Na+': 1, 'OH-': 1 },
  limewater: { 'Ca^2+': 1, 'OH-': 2 },
  nacl: { 'Na+': 1, 'Cl-': 1 },
  agno3: { 'Ag+': 1, 'NO3-': 1 },
  bacl2: { 'Ba^2+': 1, 'Cl-': 2 },
  cuso4: { 'Cu^2+': 1, 'SO4^2-': 1 },
  fecl3: { 'Fe^3+': 1, 'Cl-': 3 },
  na2co3: { 'Na+': 2, 'CO3^2-': 1 },
  kmno4: { 'K+': 1, 'MnO4-': 1 },
  ammonia: { 'NH4+': 1, 'OH-': 1 },
  bleach: { 'Na+': 1, 'ClO-': 1 },
  acetic: { 'H+': 1, 'CH3COO-': 1 },
  feso4: { 'Fe^2+': 1, 'SO4^2-': 1 },
  ki: { 'K+': 1, 'I-': 1 },
};

export interface PrecipitateRule {
  cation: string;
  anion: string;
  name: string;
  formula: string;
  color: string;
  style: 'flocculent' | 'granular';
  /** 净离子方程式 */
  equation: string;
  /** 与预设库共用的沉淀残留 id（同一物质只沉淀一次） */
  residueId: string;
  /** 已被哪些预设反应覆盖（触发过就不再重复推演） */
  presetIds: string[];
  funFact: string;
}

/** 溶解性表：难溶 / 微溶产物。 */
export const PRECIPITATE_RULES: PrecipitateRule[] = [
  {
    cation: 'Ag+', anion: 'Cl-', name: '氯化银', formula: 'AgCl', color: '#ececec', style: 'granular',
    equation: 'Ag⁺ + Cl⁻ → AgCl↓',
    residueId: 'agcl',
    presetIds: ['agno3-nacl'],
    funFact: '氯化银见光会分解出银，颜色由白转灰紫——这正是黑白胶片的原理。',
  },
  {
    cation: 'Ba^2+', anion: 'SO4^2-', name: '硫酸钡', formula: 'BaSO₄', color: '#f0f0f0', style: 'granular',
    equation: 'Ba²⁺ + SO₄²⁻ → BaSO₄↓',
    residueId: 'baso4',
    presetIds: ['bacl2-h2so4'],
    funFact: '硫酸钡既不溶于水也不溶于酸，是医院「钡餐」造影剂。',
  },
  {
    cation: 'Ba^2+', anion: 'CO3^2-', name: '碳酸钡', formula: 'BaCO₃', color: '#f2f2ee', style: 'granular',
    equation: 'Ba²⁺ + CO₃²⁻ → BaCO₃↓',
    residueId: 'rule:baco3',
    presetIds: [],
    funFact: '碳酸钡能溶于盐酸并放出二氧化碳——所以钡餐不能碰到胃酸里的碳酸盐。',
  },
  {
    cation: 'Ca^2+', anion: 'CO3^2-', name: '碳酸钙', formula: 'CaCO₃', color: '#f2f2ee', style: 'granular',
    equation: 'Ca²⁺ + CO₃²⁻ → CaCO₃↓',
    residueId: 'caco3',
    presetIds: ['na2co3-limewater'],
    funFact: '钟乳石、大理石、鸡蛋壳的主要成分都是碳酸钙。',
  },
  {
    cation: 'Cu^2+', anion: 'OH-', name: '氢氧化铜', formula: 'Cu(OH)₂', color: '#4fc3f7', style: 'flocculent',
    equation: 'Cu²⁺ + 2OH⁻ → Cu(OH)₂↓',
    residueId: 'cuoh2',
    presetIds: ['cuso4-naoh'],
    funFact: '蓝色絮状沉淀，加热会分解成黑色的氧化铜。',
  },
  {
    cation: 'Fe^3+', anion: 'OH-', name: '氢氧化铁', formula: 'Fe(OH)₃', color: '#8a3324', style: 'flocculent',
    equation: 'Fe³⁺ + 3OH⁻ → Fe(OH)₃↓',
    residueId: 'feoh3',
    presetIds: ['fecl3-naoh'],
    funFact: '红褐色絮状沉淀，是净水剂吸附悬浮物的关键形态。',
  },
  {
    cation: 'Cu^2+', anion: 'CO3^2-', name: '碳酸铜', formula: 'CuCO₃', color: '#3fa78a', style: 'granular',
    equation: 'Cu²⁺ + CO₃²⁻ → CuCO₃↓',
    residueId: 'rule:cuco3',
    presetIds: [],
    funFact: '蓝绿色沉淀，自然界中的孔雀石就含有碱式碳酸铜。',
  },
  {
    cation: 'Ag+', anion: 'CO3^2-', name: '碳酸银', formula: 'Ag₂CO₃', color: '#efe6b8', style: 'granular',
    equation: '2Ag⁺ + CO₃²⁻ → Ag₂CO₃↓',
    residueId: 'rule:ag2co3',
    presetIds: [],
    funFact: '淡黄色沉淀，见光也会逐渐分解变暗。',
  },
  {
    cation: 'Ag+', anion: 'OH-', name: '氧化银', formula: 'Ag₂O', color: '#4a4038', style: 'granular',
    equation: '2Ag⁺ + 2OH⁻ → Ag₂O↓ + H₂O',
    residueId: 'rule:ag2o',
    presetIds: [],
    funFact: '氢氧化银极不稳定，会立刻脱水变成棕黑色的氧化银。',
  },
];

export interface GasRule {
  /** 需要的离子对 */
  ions: [string, string];
  minAmount: [number, number];
  name: string;
  formula: string;
  equation: string;
  presetIds: string[];
  color: string;
  density: number;
  toxic: boolean;
  alarm: boolean;
  bubbles: boolean;
  funFact: string;
  why: string;
}

/** 气体 / 挥发性产物表。 */
export const GAS_RULES: GasRule[] = [
  {
    ions: ['H+', 'CO3^2-'], minAmount: [2, 2],
    name: '二氧化碳气泡', formula: 'CO₂',
    equation: '2H⁺ + CO₃²⁻ → H₂O + CO₂↑',
    presetIds: ['na2co3-hcl'],
    color: '#dfe8ea', density: 0.35, toxic: false, alarm: false, bubbles: true,
    funFact: '把气体通入澄清石灰水，会看到石灰水变浑浊——这就是检验二氧化碳的方法。',
    why: '酸中的氢离子与碳酸根结合，先生成不稳定的碳酸，随即分解放出二氧化碳。',
  },
  {
    ions: ['NH4+', 'OH-'], minAmount: [3, 3],
    name: '氨气逸出', formula: 'NH₃',
    equation: 'NH₄⁺ + OH⁻ → NH₃↑ + H₂O',
    presetIds: [],
    color: '#e8eef0', density: 0.3, toxic: false, alarm: false, bubbles: true,
    funFact: '氨气有强烈刺激性气味，能使湿润的红色石蕊试纸变蓝。',
    why: '铵根与氢氧根结合生成一水合氨，受热或浓度高时分解逸出氨气。',
  },
  {
    ions: ['H+', 'ClO-'], minAmount: [3, 3],
    name: '氯气逸出（危险）', formula: 'Cl₂',
    equation: 'ClO⁻ + Cl⁻ + 2H⁺ → Cl₂↑ + H₂O',
    presetIds: ['bleach-toilet'],
    color: '#9fb83a', density: 0.85, toxic: true, alarm: true, bubbles: true,
    funFact: '这正是「84 消毒液 + 洁厕灵 = 毒气」的化学本质。',
    why: '次氯酸根在酸性条件下与氯离子发生归中反应，生成黄绿色剧毒氯气。',
  },
];

export interface DoubleHydrolysisRule {
  cation: string;
  anion: string;
  name: string;
  equation: string;
  precipName: string;
  precipFormula: string;
  residueId: string;
  color: string;
  style: 'flocculent' | 'granular';
  presetIds: string[];
  funFact: string;
}

/** 双水解：弱碱阳离子 + 弱酸阴离子，互相促进水解到底。 */
export const DOUBLE_HYDROLYSIS_RULES: DoubleHydrolysisRule[] = [
  {
    cation: 'Fe^3+', anion: 'CO3^2-',
    name: '双水解（沉淀 + 气泡）', equation: '2Fe³⁺ + 3CO₃²⁻ + 3H₂O → 2Fe(OH)₃↓ + 3CO₂↑',
    precipName: '氢氧化铁', precipFormula: 'Fe(OH)₃', residueId: 'feoh3', color: '#8a3324', style: 'flocculent',
    presetIds: [],
    funFact: '两种离子各自水解、相互促进，反应进行得很彻底——这是泡沫灭火器的原理之一。',
  },
];

/** 离子电荷对应的显示名，用于结果卡文案。 */
export const ION_LABEL: Record<string, string> = {
  'H+': 'H⁺', 'Na+': 'Na⁺', 'K+': 'K⁺', 'Ag+': 'Ag⁺', 'NH4+': 'NH₄⁺',
  'Ca^2+': 'Ca²⁺', 'Ba^2+': 'Ba²⁺', 'Cu^2+': 'Cu²⁺', 'Fe^3+': 'Fe³⁺',
  'Mg^2+': 'Mg²⁺', 'Zn^2+': 'Zn²⁺', 'Fe^2+': 'Fe²⁺',
  'OH-': 'OH⁻', 'Cl-': 'Cl⁻', 'I-': 'I⁻', 'SO4^2-': 'SO₄²⁻', 'CO3^2-': 'CO₃²⁻',
  'NO3-': 'NO₃⁻', 'MnO4-': 'MnO₄⁻', 'ClO-': 'ClO⁻', 'CH3COO-': 'CH₃COO⁻',
};

/** 试剂是否能被规则引擎拆解。 */
export function ionsOf(reagentId: string): Record<string, number> | null {
  return REAGENT_IONS[reagentId] ?? null;
}
/* ============ 金属活动性顺序与置换（P3） ============ */

/**
 * 金属活动性顺序（数值越小越活泼）：
 * K Ca Na Mg Al Zn Fe Sn Pb (H) Cu Hg Ag Pt Au
 * 只列出试剂库中存在的金属；(H) 取 8，用于判断能否置换酸中的氢。
 */
export interface MetalSpec {
  reagentId: string;
  name: string;
  symbol: string;
  activity: number;
  /** 溶解后形成的阳离子 */
  ion: string;
}

export const METALS: MetalSpec[] = [
  { reagentId: 'na', name: '钠', symbol: 'Na', activity: 1, ion: 'Na+' },
  { reagentId: 'mg', name: '镁', symbol: 'Mg', activity: 4, ion: 'Mg^2+' },
  { reagentId: 'zn', name: '锌', symbol: 'Zn', activity: 6, ion: 'Zn^2+' },
  { reagentId: 'fe', name: '铁', symbol: 'Fe', activity: 7, ion: 'Fe^2+' },
  { reagentId: 'cu', name: '铜', symbol: 'Cu', activity: 11, ion: 'Cu^2+' },
];

/** 氢在活动性顺序中的位置：活泼性大于它的金属能置换出酸中的氢。 */
export const HYDROGEN_ACTIVITY = 8;

/** 可被置换出来的金属阳离子（盐溶液中的目标离子）。 */
export interface DisplaceTarget {
  ion: string;
  name: string;
  symbol: string;
  activity: number;
  /** 析出金属的颜色（沉积特效用） */
  color: string;
  /** 该阳离子提供试剂 */
  sourceReagents: string[];
}

export const DISPLACE_TARGETS: DisplaceTarget[] = [
  { ion: 'Cu^2+', name: '铜', symbol: 'Cu', activity: 11, color: '#b87333', sourceReagents: ['cuso4'] },
  { ion: 'Ag+', name: '银', symbol: 'Ag', activity: 12, color: '#d8dce2', sourceReagents: ['agno3'] },
];

/** 金属溶解后溶液的大致颜色（用于置换后液体变色）。 */
export const METAL_ION_SOLUTION_COLOR: Record<string, string> = {
  'Na+': '#dfeaee',
  'Mg^2+': '#dfeaee',
  'Zn^2+': '#dfeaee',
  'Fe^2+': '#cfe0d4', // 浅绿
  'Cu^2+': '#5fb0e0', // 蓝
};

/** 按试剂 id 查金属。 */
export function metalOf(reagentId: string): MetalSpec | undefined {
  return METALS.find((m) => m.reagentId === reagentId);
}

/** 活动性顺序的中文展示串（结果卡用）。 */
export const ACTIVITY_SERIES_TEXT = 'K Ca Na Mg Al Zn Fe Sn Pb (H) Cu Hg Ag Pt Au';
