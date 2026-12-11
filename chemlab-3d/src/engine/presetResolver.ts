import type {
  ContainerState, LabAction, Reaction, ReactionEvent, ReactionResolver, ReactantSpec,
} from './types';
import { totalAmount } from './color';

/** 兜底操作失误规则（优先级最高，独立于反应库）。 */
function fallbackRule(state: ContainerState, action: LabAction): ReactionEvent | null {
  if (state.damaged && (action.type === 'pour' || action.type === 'ignite')) {
    return { kind: 'fallback', fallback: 'damaged' };
  }
  if (state.residueHazard && action.type === 'pour') {
    return { kind: 'fallback', fallback: 'residue' };
  }
  if (action.type === 'pour' && totalAmount(state) > state.capacity) {
    return { kind: 'fallback', fallback: 'overflow' };
  }
  if (action.type === 'tick' && state.dryHeatSeconds > 10) {
    return { kind: 'fallback', fallback: 'dryheat' };
  }
  return null;
}

function amountOf(state: ContainerState, id: string): number {
  const inContents = state.contents.find((c) => c.reagentId === id)?.amount ?? 0;
  const inPrecip = state.precipitates.find((p) => p.id === id)?.amount ?? 0;
  return inContents + inPrecip;
}

function firstSeq(state: ContainerState, id: string): number {
  return state.contents.find((c) => c.reagentId === id)?.seq ?? Number.MAX_SAFE_INTEGER;
}

function matchReactant(state: ContainerState, spec: ReactantSpec): { ok: boolean; ids: string[] } {
  const candidates = spec.reagent ? [spec.reagent] : spec.anyOf ?? [];
  const matched = candidates.filter((id) => amountOf(state, id) >= spec.min);
  return { ok: matched.length > 0, ids: matched };
}

function matchReaction(state: ContainerState, r: Reaction): boolean {
  if (state.fired.includes(r.id)) return false;
  // 同一沉淀已存在时不再重复析出（避免规则引擎与预设库重复演示同一现象）
  if (r.residue && state.precipitates.some((p) => p.id === r.residue!.id)) return false;

  // 条件
  const cond = r.conditions;
  if (cond?.temperature) {
    const [lo, hi] = cond.temperature;
    if (state.temperature < lo || state.temperature > hi) return false;
  }
  if (cond?.stir === 'required' && !state.stirring) return false;
  if (cond?.stir === 'forbidden' && state.stirring) return false;
  if (cond?.ignite && !state.ignited) return false;

  // 反应物
  const matches = r.reactants.map((spec) => matchReactant(state, spec));
  if (matches.some((m) => !m.ok)) return false;

  // 顺序敏感：各反应物首次加入顺序须与 reactants 数组一致
  if (r.orderSensitive) {
    const seqs = matches.map((m) => Math.min(...m.ids.map((id) => firstSeq(state, id))));
    for (let i = 1; i < seqs.length; i++) {
      if (seqs[i] <= seqs[i - 1]) return false;
    }
  }
  return true;
}

/** 预设反应库解析器：数据驱动，特异性高者优先。 */
export class PresetResolver implements ReactionResolver {
  readonly priority = 100;
  constructor(private reactions: Reaction[]) {}

  resolve(state: ContainerState, action: LabAction): ReactionEvent | null {
    const fb = fallbackRule(state, action);
    if (fb) return fb;
    if (action.type === 'clean' || action.type === 'reset') return null;

    const hits = this.reactions.filter((r) => matchReaction(state, r));
    if (hits.length === 0) return null;
    hits.sort((a, b) => (b.specificity ?? 0) - (a.specificity ?? 0));
    return { kind: 'reaction', reaction: hits[0] };
  }
}
