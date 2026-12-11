import type { ContainerState, Reaction } from '../engine/types';

export interface ChallengeContext {
  reaction: Reaction;
  container: ContainerState;
}

export interface Challenge {
  id: string;
  title: string;
  desc: string;
  hint: string;
  /** 难度星标 1~3 */
  level: 1 | 2 | 3;
  check: (ctx: ChallengeContext) => boolean;
}

const hasProduct = (r: Reaction, name: string): boolean =>
  (r.products ?? []).some((p) => p.name === name);
const hasResidue = (c: ContainerState, id: string): boolean =>
  c.precipitates.some((p) => p.id === id);

/**
 * 关卡挑战（P2）：每个挑战由一个可判定的化学结果定义。
 * 判定在反应结算（finishTimeline）时执行，进度持久化到 localStorage。
 */
export const CHALLENGES: Challenge[] = [
  {
    id: 'blue-precipitate',
    title: '蓝色絮状沉淀',
    desc: '制取氢氧化铜沉淀',
    hint: '硫酸铜溶液 + 一种强碱（氢氧化钠或石灰水）',
    level: 1,
    check: ({ reaction, container }) =>
      hasProduct(reaction, '氢氧化铜') || hasResidue(container, 'cuoh2'),
  },
  {
    id: 'limewater-cloudy',
    title: '石灰水变浑浊',
    desc: '生成碳酸钙，让澄清石灰水变浑浊',
    hint: '澄清石灰水 + 碳酸钠溶液',
    level: 1,
    check: ({ reaction, container }) =>
      hasProduct(reaction, '碳酸钙') || hasResidue(container, 'caco3'),
  },
  {
    id: 'make-hydrogen',
    title: '制取氢气',
    desc: '用金属与酸反应收集氢气',
    hint: '锌粒或镁条 + 稀盐酸',
    level: 1,
    check: ({ reaction }) => hasProduct(reaction, '氢气'),
  },
  {
    id: 'make-oxygen',
    title: '催化制氧',
    desc: '用过氧化氢和二氧化锰制取氧气',
    hint: '过氧化氢 + 二氧化锰',
    level: 1,
    check: ({ reaction }) => hasProduct(reaction, '氧气'),
  },
  {
    id: 'kmno4-bleach',
    title: '紫色褪去',
    desc: '让高锰酸钾溶液褪色',
    hint: '酸性条件下：高锰酸钾 + 稀硫酸 + 过氧化氢',
    level: 2,
    check: ({ reaction }) => reaction.id === 'kmno4-h2o2',
  },
  {
    id: 'indicator-red',
    title: '一滴变红',
    desc: '用指示剂让无色溶液变红',
    hint: '酚酞或石蕊 + 氢氧化钠',
    level: 1,
    check: ({ reaction }) =>
      reaction.id === 'phenol-then-naoh' || reaction.id === 'naoh-then-phenol',
  },
  {
    id: 'neutralize',
    title: '红色褪去',
    desc: '把红色的酚酞溶液中和到无色',
    hint: '先加酚酞和氢氧化钠，再加足量稀盐酸',
    level: 2,
    check: ({ reaction }) => reaction.id === 'phenol-red-hcl',
  },
  {
    id: 'crystallize',
    title: '蓝色晶体',
    desc: '蒸发硫酸铜溶液，析出蓝色晶体',
    hint: '加入硫酸铜溶液，加热到 95℃ 以上',
    level: 2,
    check: ({ reaction }) => reaction.id === 'cuso4-evaporate',
  },
  {
    id: 'precipitate-to-black',
    title: '蓝转黑',
    desc: '把氢氧化铜沉淀加热变成黑色氧化铜',
    hint: '先制取氢氧化铜，再加热到 80℃ 以上',
    level: 3,
    check: ({ reaction }) => reaction.id === 'cuoh2-heat',
  },
  {
    id: 'witness-explosion',
    title: '亲眼见证爆炸',
    desc: '把金属钠投入水中（危险演示）',
    hint: '先加水，再投入金属钠',
    level: 2,
    check: ({ reaction }) => reaction.id === 'na-water',
  },
  {
    id: 'toxic-gas',
    title: '毒气警报',
    desc: '混合含氯消毒剂与酸性清洁剂',
    hint: '84 消毒液 + 洁厕灵（现实中严禁模仿！）',
    level: 3,
    check: ({ reaction }) =>
      reaction.hazardType === 'toxic' || reaction.id === 'bleach-toilet',
  },
  {
    id: 'burn-magnesium',
    title: '耀眼白光',
    desc: '点燃镁条，观察强光燃烧',
    hint: '加入镁条后点「点燃」',
    level: 2,
    check: ({ reaction }) => reaction.id === 'mg-ignite',
  },
  {
    id: 'displace-copper',
    title: '湿法炼铜',
    desc: '用活泼金属把铜从硫酸铜溶液里置换出来',
    hint: '硫酸铜溶液 + 锌粒（或铁钉、镁条）',
    level: 2,
    check: ({ reaction }) => (reaction.reactionType ?? '').includes('置换') && reaction.id.includes('Cu'),
  },
  {
    id: 'silver-tree',
    title: '银树',
    desc: '让铜片表面长出银白色晶体',
    hint: '硝酸银溶液 + 铜片',
    level: 3,
    check: ({ reaction }) => reaction.id === 'rule-displace-cu-Ag',
  },
  {
    id: 'metal-acid-rule',
    title: '铁的氢气',
    desc: '用铁钉与稀酸反应制取氢气',
    hint: '铁钉 + 稀盐酸或稀硫酸',
    level: 2,
    check: ({ reaction }) => reaction.id.startsWith('rule-metal-acid-'),
  },
  {
    id: 'permanganate-iron',
    title: '紫色褪去（亚铁）',
    desc: '用高锰酸钾把亚铁离子氧化',
    hint: '硫酸亚铁 + 稀硫酸 + 高锰酸钾',
    level: 2,
    check: ({ reaction }) => reaction.id === 'rule-redox-mnfe',
  },
  {
    id: 'iodine-clock',
    title: '碘的析出',
    desc: '让碘离子被氧化成棕黄色的碘',
    hint: '碘化钾 + 84 消毒液 + 盐酸，或碘化钾 + 氯化铁',
    level: 3,
    check: ({ reaction }) => hasProduct(reaction, '碘'),
  },
  {
    id: 'precipitate-dissolve',
    title: '让沉淀消失',
    desc: '用氨水把沉淀重新溶解',
    hint: '先制得氯化银或氢氧化铜沉淀，再加氨水',
    level: 3,
    check: ({ reaction }) => reaction.id.startsWith('rule-complex'),
  },
  {
    id: 'rule-discovery',
    title: '自由组合的发现',
    desc: '用规则引擎推演出一个预设库没有的反应',
    hint: '试试预设之外的两两组合，比如氯化钡 + 碳酸钠',
    level: 3,
    check: ({ reaction }) => (reaction.reactionType ?? '').includes('规则推演'),
  },
];

export const CHALLENGE_MAP: Record<string, Challenge> = Object.fromEntries(
  CHALLENGES.map((c) => [c.id, c]),
);