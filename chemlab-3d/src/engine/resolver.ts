import type { ContainerState, LabAction, ReactionEvent, ReactionResolver } from './types';
import { PresetResolver } from './presetResolver';
import { RuleResolver } from './ruleResolver';
import reactionsData from '../data/reactions.json';
import reagentsData from '../data/reagents.json';
import type { Reaction, Reagent } from './types';

export const REACTIONS = reactionsData as unknown as Reaction[];
export const REAGENTS = reagentsData as unknown as Reagent[];
export const REAGENT_MAP: Record<string, Reagent> = Object.fromEntries(
  REAGENTS.map((r) => [r.id, r]),
);

/** 解析器链：按 priority 降序依次尝试，首个非 null 结果生效。 */
export class ResolverChain {
  private resolvers: ReactionResolver[];
  constructor(resolvers: ReactionResolver[]) {
    this.resolvers = [...resolvers].sort((a, b) => b.priority - a.priority);
  }
  resolve(state: ContainerState, action: LabAction): ReactionEvent | null {
    for (const r of this.resolvers) {
      const ev = r.resolve(state, action);
      if (ev) return ev;
    }
    return null;
  }
}

export const defaultChain = new ResolverChain([
  new PresetResolver(REACTIONS),
  new RuleResolver(),
]);

export function resolve(state: ContainerState, action: LabAction): ReactionEvent | null {
  return defaultChain.resolve(state, action);
}
