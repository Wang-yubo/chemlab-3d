import type { ContainerState, LabAction, Reaction } from './types';
import { totalAmount } from './color';

/** 容器状态纯函数变换。 */

export function createContainer(id: string, kind: 'beaker' | 'testtube' | 'flask', capacity: number): ContainerState {
  return {
    id, kind, capacity,
    contents: [], precipitates: [],
    temperature: 22, stirring: false, heating: false, targetTemperature: 22,
    ignited: false, clean: true, damaged: false, residueHazard: false,
    fired: [], dryHeatSeconds: 0, seqCounter: 0,
  };
}

/** 应用动作，返回新状态（不可变）。 */
export function applyAction(state: ContainerState, action: LabAction): ContainerState {
  switch (action.type) {
    case 'pour': {
      const contents = [...state.contents];
      const idx = contents.findIndex((c) => c.reagentId === action.reagentId);
      if (idx >= 0) {
        contents[idx] = { ...contents[idx], amount: contents[idx].amount + action.amount };
      } else {
        contents.push({ reagentId: action.reagentId, amount: action.amount, seq: state.seqCounter });
      }
      return { ...state, contents, seqCounter: state.seqCounter + 1, clean: false };
    }
    case 'heat':
      return { ...state, heating: action.on, targetTemperature: action.on ? action.temperature : 22 };
    case 'stir':
      return { ...state, stirring: action.on };
    case 'ignite':
      return { ...state, ignited: true };
    case 'tick': {
      // 温度向目标缓动
      const target = state.heating ? state.targetTemperature : 22;
      const k = state.heating ? 0.35 : 0.08;
      const temperature = state.temperature + (target - state.temperature) * Math.min(1, k * action.dt);
      const empty = state.contents.length === 0 && state.precipitates.length === 0;
      const dryHeatSeconds = state.heating && empty ? state.dryHeatSeconds + action.dt : 0;
      return { ...state, temperature, dryHeatSeconds };
    }
    case 'clean':
      return {
        ...createContainer(state.id, state.kind, state.capacity),
        temperature: state.temperature > 60 ? 40 : state.temperature,
      };
    case 'reset':
      return createContainer(state.id, state.kind, state.capacity);
    default:
      return state;
  }
}

/** 反应触发后写入产物残留，并记录已触发（防止重复触发）。 */
export function applyReaction(state: ContainerState, reaction: Reaction): ContainerState {
  let precipitates = [...state.precipitates];
  let contents = [...state.contents];

  // 沉淀溶解：移除指定残留
  if (reaction.consumeResidues?.length) {
    const gone = new Set(reaction.consumeResidues);
    precipitates = precipitates.filter((p) => !gone.has(p.id));
  }
  // 金属溶解：按量扣减固体试剂
  if (reaction.consumeContents?.length) {
    for (const c of reaction.consumeContents) {
      contents = contents
        .map((x) => (x.reagentId === c.reagentId ? { ...x, amount: x.amount - c.amount } : x))
        .filter((x) => x.amount > 0.001);
    }
  }

  if (reaction.residue) {
    const idx = precipitates.findIndex((p) => p.id === reaction.residue!.id);
    if (idx >= 0) {
      precipitates[idx] = { ...precipitates[idx], amount: precipitates[idx].amount + reaction.residue.amount };
    } else {
      precipitates.push({ ...reaction.residue });
    }
  }
  // 危险失败后容器损毁/残留
  const damaged = reaction.hazardType === 'explosion';
  const residueHazard = reaction.outcome === 'fail-hazard';
  return {
    ...state,
    contents,
    precipitates,
    fired: [...state.fired, reaction.id],
    damaged,
    residueHazard,
    ignited: false,
  };
}

export function isOverCapacity(state: ContainerState, extra = 0): boolean {
  return totalAmount(state) + extra > state.capacity;
}
