/** 引擎层类型定义 —— 零 three 依赖，纯数据。 */

export type Category =
  | 'acid' | 'base' | 'salt' | 'metal' | 'indicator' | 'oxidizer' | 'organic' | 'other';

export type Hazard = 'corrosive' | 'toxic' | 'flammable' | 'oxidizer' | 'irritant';

export interface Reagent {
  id: string;
  name: string;
  formula: string;
  category: Category;
  state: 'liquid' | 'solid';
  color: string;
  concentration?: string;
  hazard: Hazard[];
  bottleCapacity: number;
  pourRate: number;
  defaultDose: number;
  dispenser: 'bottle' | 'dropper' | 'spatula';
  flammable?: boolean;
  description: string;
}

export interface ReactantSpec {
  reagent?: string;
  anyOf?: string[];
  min: number;
}

export interface Conditions {
  temperature?: [number, number];
  stir?: 'any' | 'required' | 'forbidden';
  ignite?: boolean;
}

export type Outcome =
  | 'success-compound' | 'success-phenomenon'
  | 'fail-noreaction' | 'fail-hazard' | 'fail-operation';

export type EffectName =
  | 'liquidColor' | 'turbidity' | 'bubbles' | 'precipitate' | 'precipitateColor'
  | 'smoke' | 'steam' | 'temperature' | 'flame' | 'explosion' | 'crack' | 'overflow'
  | 'scorch' | 'crystal' | 'deposit' | 'dissolve' | 'cameraShake' | 'cameraPush' | 'sound' | 'warning'
  | 'level' | 'diffusion' | 'flash' | 'glow';

export interface EffectSpec {
  at: number;
  effect: EffectName;
  duration?: number;
  params?: Record<string, unknown>;
}

export interface Product {
  name: string;
  formula: string;
  state: 'precipitate' | 'gas' | 'solution' | 'solid';
  color?: string;
}

export interface Residue {
  id: string;
  color: string;
  style: 'flocculent' | 'granular';
  amount: number;
}

export interface ResultCardData {
  what?: string;
  why?: string;
  funFact?: string;
  safety?: string;
}

export interface Reaction {
  id: string;
  name: string;
  reactants: ReactantSpec[];
  orderSensitive?: boolean;
  /** 反应动力学：诱导期（秒）与速率倍率，缺省为立即、1× */
  kinetics?: { induction?: number; rate?: number };
  conditions?: Conditions;
  outcome: Outcome;
  hazardType?: 'explosion' | 'toxic' | 'violent';
  products?: Product[];
  residue?: Residue;
  /** 反应消耗掉的沉淀残留 id（用于沉淀溶解） */
  consumeResidues?: string[];
  /** 反应消耗掉的固体试剂（用于金属溶解） */
  consumeContents?: { reagentId: string; amount: number }[];
  equation?: string;
  reactionType?: string;
  timeline: EffectSpec[];
  resultCard: ResultCardData;
  specificity?: number;
}

export interface ContentItem {
  reagentId: string;
  amount: number;
  /** 加入顺序号（越小越早） */
  seq: number;
}

export interface PrecipitateItem {
  id: string;
  color: string;
  style: 'flocculent' | 'granular';
  amount: number;
}

export interface ContainerState {
  id: string;
  kind: 'beaker' | 'testtube' | 'flask';
  capacity: number;
  contents: ContentItem[];
  precipitates: PrecipitateItem[];
  temperature: number;
  stirring: boolean;
  heating: boolean;
  targetTemperature: number;
  ignited: boolean;
  clean: boolean;
  damaged: boolean;
  residueHazard: boolean;
  fired: string[];
  dryHeatSeconds: number;
  seqCounter: number;
}

export type LabAction =
  | { type: 'pour'; reagentId: string; amount: number }
  | { type: 'heat'; on: boolean; temperature: number }
  | { type: 'stir'; on: boolean }
  | { type: 'ignite' }
  | { type: 'tick'; dt: number }
  | { type: 'clean' }
  | { type: 'reset' };

export type FallbackKind = 'overflow' | 'dryheat' | 'residue' | 'damaged';

export type ReactionEvent =
  | { kind: 'reaction'; reaction: Reaction }
  | { kind: 'fallback'; fallback: FallbackKind };

export interface ReactionResolver {
  readonly priority: number;
  resolve(state: ContainerState, action: LabAction): ReactionEvent | null;
}
