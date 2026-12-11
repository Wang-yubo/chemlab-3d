import { create } from 'zustand';
import type { ContainerState, FallbackKind, Reaction } from '../engine/types';
import { createContainer, applyAction, applyReaction } from '../engine/containerState';
import { liquidColor, turbidityOf, fillRatio } from '../engine/color';
import { resolve, REAGENTS, REAGENT_MAP } from '../engine/resolver';
import { effectBus } from '../effects/bus';
import { playSound, setMuted, startPourLoop, stopPourLoop, unlockAudio } from '../audio/synth';
import { CHALLENGES } from '../data/challenges';

export type Quality = 'high' | 'med' | 'low';
export type ContainerId = 'beaker' | 'testtube' | 'flask';

export const CONTAINER_IDS: ContainerId[] = ['beaker', 'testtube', 'flask'];
export const CONTAINER_NAME: Record<ContainerId, string> = {
  beaker: '烧杯', testtube: '试管', flask: '锥形瓶',
};
export const containerName = (id: ContainerId): string => CONTAINER_NAME[id];

export interface Visual {
  color: string;
  turbidity: number;
  fillOverride: number | null;
}

/** 撤销快照：记录一次投料前的容器/视觉/瓶余量状态。 */
export interface UndoEntry {
  containerId: ContainerId;
  container: ContainerState;
  visual: Visual;
  bottleLevels: Record<string, number>;
  firedCount: number;
}

export interface JournalEntry {
  id: number;
  time: string;
  kind: 'pour' | 'condition' | 'reaction' | 'result' | 'fail';
  text: string;
  equation?: string;
}

interface Toast { text: string; kind: 'info' | 'warn' | 'danger' }

interface LabState {
  // 设置
  quality: Quality;
  qualityLocked: boolean;
  gentle: boolean;
  muted: boolean;
  autoPush: boolean;
  // 容器与视觉
  beaker: ContainerState;
  testtube: ContainerState;
  flask: ContainerState;
  selected: ContainerId;
  visual: Record<ContainerId, Visual>;
  bottleLevels: Record<string, number>;
  undoStack: UndoEntry[];
  // 交互
  hoveredReagent: string | null;
  dragging: { reagentId: string } | null;
  pouring: { reagentId: string; containerId: ContainerId; added: number } | null;
  // 反应
  activeTimeline: { reaction: Reaction; start: number; containerId: ContainerId } | null;
  result: { reaction: Reaction } | null;
  journal: JournalEntry[];
  discovered: string[];
  challenges: Record<string, boolean>;
  // 反馈
  toast: Toast | null;
  warning: boolean;
  flash: number;
  shake: { intensity: number; until: number } | null;
  pushTarget: [number, number, number] | null;
  scorch: { x: number; z: number; r: number } | null;
  stain: { color: string; x: number; z: number } | null;
  // UI
  showJournal: boolean;
  showSettings: boolean;
  showCodex: boolean;
  heatHaze: boolean;
  dof: boolean;
  ssao: boolean;
  showChallenges: boolean;
  onboarding: number; // 0..2 进行中，-1 完成
  confirmIgnite: boolean;
  fps: number;

  // actions
  setQuality: (q: Quality, lock?: boolean) => void;
  setGentle: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  setAutoPush: (v: boolean) => void;
  setFps: (v: number) => void;
  select: (id: ContainerId) => void;
  hoverReagent: (id: string | null) => void;
  startDrag: (reagentId: string) => void;
  endDrag: () => void;
  startPour: (reagentId: string, containerId: ContainerId) => void;
  stopPour: () => void;
  commitPour: (amount: number) => void;
  pourExact: (reagentId: string, containerId: ContainerId, amount: number) => void;
  undoLast: () => void;
  refillBottle: (reagentId: string) => void;
  setHeat: (on: boolean, temperature: number) => void;
  setStir: (on: boolean) => void;
  requestIgnite: () => void;
  doIgnite: () => void;
  cancelIgnite: () => void;
  tick: (dt: number) => void;
  setContainerTemp: (id: ContainerId, temp: number) => void;
  setVisual: (id: ContainerId, patch: Partial<Visual>) => void;
  cleanContainer: (id: ContainerId) => void;
  resetLab: () => void;
  startTimeline: (reaction: Reaction, containerId: ContainerId) => void;
  finishTimeline: () => void;
  handleFallback: (kind: FallbackKind, containerId: ContainerId) => void;
  closeResult: () => void;
  toastMsg: (text: string, kind?: Toast['kind']) => void;
  setWarning: (v: boolean) => void;
  setFlash: (v: number) => void;
  setShake: (intensity: number, ms: number) => void;
  setPushTarget: (t: [number, number, number] | null) => void;
  toggleJournal: () => void;
  toggleSettings: () => void;
  toggleCodex: () => void;
  toggleChallenges: () => void;
  setHeatHaze: (v: boolean) => void;
  setDof: (v: boolean) => void;
  setSsao: (v: boolean) => void;
  setOnboarding: (step: number) => void;
  clearJournal: () => void;
}

const JOURNAL_KEY = 'chemlab-journal';
const DISCOVERED_KEY = 'chemlab-discovered';
const CHALLENGE_KEY = 'chemlab-challenges';
const SETTINGS_KEY = 'chemlab-settings';

interface StoredSettings {
  quality?: Quality;
  qualityLocked?: boolean;
  gentle?: boolean;
  muted?: boolean;
  autoPush?: boolean;
  heatHaze?: boolean;
  dof?: boolean;
  ssao?: boolean;
}

const STORED_SETTINGS = loadJson<StoredSettings>(SETTINGS_KEY, {});

/** 合并写入设置（localStorage 配额/隐私模式下静默失败）。 */
function persistSettings(patch: StoredSettings): void {
  Object.assign(STORED_SETTINGS, patch);
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(STORED_SETTINGS));
  } catch {
    // 隐私模式或配额不足时忽略
  }
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function now(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

/** 载入历史记录并修复 id 唯一性（旧版本重启后 id 可能从 1 重排导致冲突）。 */
const LOADED_JOURNAL = (() => {
  const raw = loadJson<JournalEntry[]>(JOURNAL_KEY, []);
  const seen = new Set<number>();
  let max = 0;
  const entries = raw.map((e) => {
    let id = Number(e.id) || 0;
    if (!id || seen.has(id)) {
      max += 1;
      id = max;
    }
    seen.add(id);
    if (id > max) max = id;
    return { ...e, id };
  });
  return { entries, nextId: max + 1 };
})();

let journalId = LOADED_JOURNAL.nextId;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const initialVisual = (): Visual => ({ color: '#cfe4ee', turbidity: 0, fillOverride: null });

/** 初始画质：URL ?q= 优先（调试用），否则读持久化设置，最后回落 high。 */
const INITIAL_QUALITY: { q: Quality; locked: boolean } = (() => {
  if (typeof window === 'undefined') return { q: 'high', locked: false };
  const p = new URLSearchParams(window.location.search).get('q');
  if (p === 'high' || p === 'med' || p === 'low') return { q: p, locked: true };
  const q = STORED_SETTINGS.quality;
  const stored = q === 'high' || q === 'med' || q === 'low' ? q : 'high';
  return { q: stored, locked: !!STORED_SETTINGS.qualityLocked };
})();

const PREFERS_REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useLab = create<LabState>((set, get) => ({
  quality: INITIAL_QUALITY.q,
  qualityLocked: INITIAL_QUALITY.locked,
  gentle: STORED_SETTINGS.gentle ?? PREFERS_REDUCED_MOTION,
  muted: STORED_SETTINGS.muted ?? false,
  autoPush: STORED_SETTINGS.autoPush ?? true,
  beaker: createContainer('beaker', 'beaker', 250),
  testtube: createContainer('testtube', 'testtube', 20),
  flask: createContainer('flask', 'flask', 100),
  selected: 'beaker',
  visual: { beaker: initialVisual(), testtube: initialVisual(), flask: initialVisual() },
  bottleLevels: Object.fromEntries(REAGENTS.map((r) => [r.id, r.bottleCapacity])),
  undoStack: [],
  hoveredReagent: null,
  dragging: null,
  pouring: null,
  activeTimeline: null,
  result: null,
  journal: LOADED_JOURNAL.entries,
  discovered: loadJson<string[]>(DISCOVERED_KEY, []),
  challenges: loadJson<Record<string, boolean>>(CHALLENGE_KEY, {}),
  toast: null,
  warning: false,
  flash: 0,
  shake: null,
  pushTarget: null,
  scorch: null,
  stain: null,
  showJournal: false,
  showSettings: false,
  showCodex: false,
  heatHaze: STORED_SETTINGS.heatHaze ?? false,
  dof: STORED_SETTINGS.dof ?? false,
  ssao: STORED_SETTINGS.ssao ?? false,
  showChallenges: false,
  onboarding: loadJson<number>('chemlab-onboarding', 0),
  confirmIgnite: false,
  fps: 60,

  setQuality: (q, lock = false) => {
    const locked = lock || get().qualityLocked;
    persistSettings({ quality: q, qualityLocked: locked });
    set({ quality: q, qualityLocked: locked });
  },
  setGentle: (v) => { persistSettings({ gentle: v }); set({ gentle: v }); },
  setMuted: (v) => { persistSettings({ muted: v }); setMuted(v); set({ muted: v }); },
  setAutoPush: (v) => { persistSettings({ autoPush: v }); set({ autoPush: v }); },
  setFps: (v) => set({ fps: v }),
  select: (id) => set({ selected: id }),
  hoverReagent: (id) => set({ hoveredReagent: id }),

  startDrag: (reagentId) => {
    unlockAudio();
    const s = get();
    // 拖起试剂本身不锁定；真正投料时按目标容器判定
    if ((s.bottleLevels[reagentId] ?? 0) <= 0) { s.toastMsg('试剂已用尽，请先补满', 'warn'); return; }
    set({ dragging: { reagentId }, result: null });
  },
  endDrag: () => set({ dragging: null }),

  startPour: (reagentId, containerId) => {
    const s = get();
    if (reactingHere(s, containerId)) { s.toastMsg('该容器反应进行中，请稍候', 'warn'); return; }
    const c = s[containerId];
    if (c.damaged) { s.toastMsg('容器已损毁，请重置台面', 'danger'); set({ dragging: null }); return; }
    if (c.residueHazard) { s.toastMsg('容器内有危险残留，请先清洗！', 'danger'); set({ dragging: null }); return; }
    if ((s.bottleLevels[reagentId] ?? 0) <= 0) { s.toastMsg('试剂已用尽', 'warn'); set({ dragging: null }); return; }
    unlockAudio();
    startPourLoop();
    pushUndo(set, get, containerId);
    set({ pouring: { reagentId, containerId, added: 0 }, dragging: null, selected: containerId, result: null });
  },

  stopPour: () => {
    const s = get();
    if (!s.pouring) return;
    stopPourLoop();
    const { reagentId, containerId, added } = s.pouring;
    if (added > 0.05) {
      const reg = REAGENT_MAP[reagentId];
      const unit = reg?.state === 'solid' ? 'g' : 'mL';
      pushJournal(set, get, {
        kind: 'pour',
        text: `向${containerName(containerId)}加入 ${reg?.name ?? reagentId} ${added.toFixed(1)} ${unit}`,
      });
    }
    set({ pouring: null });
  },

  commitPour: (amount) => {
    const s = get();
    const p = s.pouring;
    if (!p) return;
    const reg = REAGENT_MAP[p.reagentId];
    const left = s.bottleLevels[p.reagentId] ?? 0;
    const real = Math.min(amount, left);
    if (real <= 0) { s.stopPour(); s.toastMsg('试剂已用尽', 'warn'); return; }
    if (reactingHere(s, p.containerId)) {
      s.stopPour();
      s.toastMsg('该容器反应进行中，请稍候', 'warn');
      return;
    }
    const c = s[p.containerId];
    const next = applyAction(c, { type: 'pour', reagentId: p.reagentId, amount: real });
    const ev = resolve(next, { type: 'pour', reagentId: p.reagentId, amount: real });
    if (ev?.kind === 'reaction' && busyElsewhere(s, p.containerId)) {
      s.stopPour();
      s.toastMsg('另一容器正在反应，请等待结束后再投料', 'warn');
      return;
    }
    set({
      [p.containerId]: next,
      bottleLevels: { ...s.bottleLevels, [p.reagentId]: left - real },
      pouring: { ...p, added: p.added + real },
      visual: {
        ...s.visual,
        [p.containerId]: {
          color: liquidColor(next, REAGENT_MAP),
          turbidity: turbidityOf(next),
          fillOverride: null,
        },
      },
    } as Partial<LabState>);
    if (ev?.kind === 'reaction') {
      get().stopPour();
      get().startTimeline(ev.reaction, p.containerId);
    } else if (ev?.kind === 'fallback') {
      get().stopPour();
      get().handleFallback(ev.fallback, p.containerId);
    }
    void reg;
  },

  pourExact: (reagentId, containerId, amount) => {
    const s = get();
    if (reactingHere(s, containerId)) { s.toastMsg('该容器反应进行中，请稍候', 'warn'); return; }
    const c = s[containerId];
    if (c.damaged) { s.toastMsg('容器已损毁，请重置台面', 'danger'); return; }
    if (c.residueHazard) { s.toastMsg('容器内有危险残留，请先清洗！', 'danger'); return; }
    const left = s.bottleLevels[reagentId] ?? 0;
    const real = Math.min(amount, left);
    if (real <= 0) { s.toastMsg('试剂已用尽', 'warn'); return; }
    const next = applyAction(c, { type: 'pour', reagentId, amount: real });
    const ev = resolve(next, { type: 'pour', reagentId, amount: real });
    if (ev?.kind === 'reaction' && busyElsewhere(s, containerId)) {
      s.toastMsg('另一容器正在反应，请等待结束后再投料', 'warn');
      return;
    }
    unlockAudio();
    pushUndo(set, get, containerId);
    const reg = REAGENT_MAP[reagentId];
    const unit = reg?.state === 'solid' ? 'g' : 'mL';
    set({
      [containerId]: next,
      bottleLevels: { ...s.bottleLevels, [reagentId]: left - real },
      selected: containerId,
      result: null,
      visual: {
        ...s.visual,
        [containerId]: { color: liquidColor(next, REAGENT_MAP), turbidity: turbidityOf(next), fillOverride: null },
      },
    } as Partial<LabState>);
    pushJournal(set, get, { kind: 'pour', text: `向${containerName(containerId)}加入 ${reg?.name} ${real.toFixed(1)} ${unit}` });
    playSound(reg?.state === 'solid' ? 'pour' : 'pour');
    if (ev?.kind === 'reaction') get().startTimeline(ev.reaction, containerId);
    else if (ev?.kind === 'fallback') get().handleFallback(ev.fallback, containerId);
  },

  undoLast: () => {
    const s = get();
    const entry = s.undoStack[s.undoStack.length - 1];
    if (s.activeTimeline && entry && s.activeTimeline.containerId === entry.containerId) {
      s.toastMsg('该容器反应进行中，无法撤销', 'warn');
      return;
    }
    if (!entry) { s.toastMsg('没有可撤销的投料', 'info'); return; }
    const cur = s[entry.containerId];
    if (cur.fired.length !== entry.firedCount) {
      s.toastMsg('已发生反应，无法撤销，请清洗容器', 'warn');
      return;
    }
    set({
      [entry.containerId]: entry.container,
      visual: { ...s.visual, [entry.containerId]: entry.visual },
      bottleLevels: entry.bottleLevels,
      undoStack: s.undoStack.slice(0, -1),
      result: null,
    } as Partial<LabState>);
    pushJournal(set, get, { kind: 'condition', text: `撤销最近一次投料（${containerName(entry.containerId)}）` });
    s.toastMsg('已撤销最近投料', 'info');
  },

  refillBottle: (reagentId) => {
    const reg = REAGENT_MAP[reagentId];
    if (!reg) return;
    set({ bottleLevels: { ...get().bottleLevels, [reagentId]: reg.bottleCapacity } });
    get().toastMsg(`${reg.name} 已补满`, 'info');
  },

  setHeat: (on, temperature) => {
    const s = get();
    const id = s.selected;
    if (reactingHere(s, id)) { s.toastMsg('该容器反应进行中，请稍候', 'warn'); return; }
    const next = applyAction(s[id], { type: 'heat', on, temperature });
    const ev = resolve(next, { type: 'heat', on, temperature });
    if (ev?.kind === 'reaction' && busyElsewhere(s, id)) {
      s.toastMsg('另一容器正在反应，请稍候', 'warn');
      return;
    }
    set({ [id]: next } as Partial<LabState>);
    pushJournal(set, get, { kind: 'condition', text: on ? `开始加热至 ${temperature}℃` : '停止加热' });
    if (ev?.kind === 'reaction') get().startTimeline(ev.reaction, id);
    else if (ev?.kind === 'fallback') get().handleFallback(ev.fallback, id);
  },

  setStir: (on) => {
    const s = get();
    const id = s.selected;
    if (reactingHere(s, id)) { s.toastMsg('该容器反应进行中，请稍候', 'warn'); return; }
    const next = applyAction(s[id], { type: 'stir', on });
    const ev = resolve(next, { type: 'stir', on });
    if (ev?.kind === 'reaction' && busyElsewhere(s, id)) {
      s.toastMsg('另一容器正在反应，请稍候', 'warn');
      return;
    }
    set({ [id]: next } as Partial<LabState>);
    pushJournal(set, get, { kind: 'condition', text: on ? '开始搅拌' : '停止搅拌' });
    if (ev?.kind === 'reaction') get().startTimeline(ev.reaction, id);
  },

  requestIgnite: () => {
    const s = get();
    const c = s[s.selected];
    const flammable = c.contents.some((x) => REAGENT_MAP[x.reagentId]?.flammable);
    if (!flammable) { s.toastMsg('容器内没有可燃物，无法点燃', 'warn'); return; }
    const hasMg = c.contents.some((x) => x.reagentId === 'mg');
    if (hasMg) { set({ confirmIgnite: true }); return; }
    get().doIgnite();
  },

  doIgnite: () => {
    const s = get();
    const id = s.selected;
    if (reactingHere(s, id)) { s.toastMsg('该容器反应进行中，请稍候', 'warn'); return; }
    const next = applyAction(s[id], { type: 'ignite' });
    const ev = resolve(next, { type: 'ignite' });
    if (ev?.kind === 'reaction' && busyElsewhere(s, id)) {
      set({ confirmIgnite: false });
      s.toastMsg('另一容器正在反应，请稍候', 'warn');
      return;
    }
    set({ [id]: next, confirmIgnite: false } as Partial<LabState>);
    pushJournal(set, get, { kind: 'condition', text: '点燃' });
    if (ev?.kind === 'reaction') get().startTimeline(ev.reaction, id);
    else get().toastMsg('点燃了，但没有发生明显反应', 'info');
  },

  cancelIgnite: () => set({ confirmIgnite: false }),

  tick: (dt) => {
    const s = get();
    for (const id of CONTAINER_IDS) {
      const c = s[id];
      if (!c.heating && Math.abs(c.temperature - 22) < 0.05 && c.dryHeatSeconds === 0) continue;
      const next = applyAction(c, { type: 'tick', dt });
      set({ [id]: next } as Partial<LabState>);
      const ev = resolve(next, { type: 'tick', dt });
      if (ev?.kind === 'reaction') {
        if (!busyElsewhere(s, id)) get().startTimeline(ev.reaction, id);
      } else if (ev?.kind === 'fallback') get().handleFallback(ev.fallback, id);
    }
  },

  setContainerTemp: (id, temp) => {
    const c = get()[id];
    set({ [id]: { ...c, temperature: temp } } as Partial<LabState>);
  },

  setVisual: (id, patch) => {
    set({ visual: { ...get().visual, [id]: { ...get().visual[id], ...patch } } });
  },

  cleanContainer: (id) => {
    const s = get();
    if (s.activeTimeline && s.activeTimeline.containerId === id) {
      effectBus.stopAll();
      set({ activeTimeline: null, warning: false, flash: 0 });
    }
    get().stopPour();
    const next = applyAction(s[id], { type: 'clean' });
    set({
      [id]: next,
      visual: { ...s.visual, [id]: initialVisual() },
      result: null,
      stain: id === 'beaker' ? null : s.stain,
      undoStack: s.undoStack.filter((u) => u.containerId !== id),
    } as Partial<LabState>);
    playSound('pour');
    pushJournal(set, get, { kind: 'condition', text: `清洗${containerName(id)}` });
    get().toastMsg('容器已清洗', 'info');
  },

  resetLab: () => {
    effectBus.stopAll();
    stopPourLoop();
    const s = get();
    set({
      beaker: createContainer('beaker', 'beaker', 250),
      testtube: createContainer('testtube', 'testtube', 20),
      flask: createContainer('flask', 'flask', 100),
      visual: { beaker: initialVisual(), testtube: initialVisual(), flask: initialVisual() },
      bottleLevels: Object.fromEntries(REAGENTS.map((r) => [r.id, r.bottleCapacity])),
      activeTimeline: null, result: null, pouring: null, dragging: null, undoStack: [],
      warning: false, flash: 0, shake: null, pushTarget: null, scorch: null, stain: null,
    });
    pushJournal(set, get, { kind: 'condition', text: '重置台面' });
    get().toastMsg('台面已重置，试剂已归位', 'info');
    void s;
  },

  startTimeline: (reaction, containerId) => {
    const s = get();
    if (s.activeTimeline && s.activeTimeline.containerId !== containerId) {
      s.toastMsg('另一容器正在反应，请稍候', 'warn');
      return;
    }
    effectBus.stopAll();
    stopPourLoop();
    const next = applyReaction(s[containerId], reaction);
    set({
      [containerId]: next,
      activeTimeline: { reaction, start: performance.now(), containerId },
      pouring: null,
      result: null,
      undoStack: [],
    } as Partial<LabState>);
    pushJournal(set, get, {
      kind: reaction.outcome.startsWith('fail') ? 'fail' : 'reaction',
      text: reaction.name,
      equation: reaction.equation,
    });
  },

  finishTimeline: () => {
    const s = get();
    const tl = s.activeTimeline;
    if (!tl) return;
    const r = tl.reaction;
    const discovered = [...s.discovered];
    for (const p of r.products ?? []) {
      if (!discovered.includes(p.name)) discovered.push(p.name);
    }
    localStorage.setItem(DISCOVERED_KEY, JSON.stringify(discovered));

    // 关卡挑战判定
    const container = s[tl.containerId];
    const challenges = { ...s.challenges };
    const newlyDone: string[] = [];
    for (const ch of CHALLENGES) {
      if (challenges[ch.id]) continue;
      try {
        if (ch.check({ reaction: r, container })) {
          challenges[ch.id] = true;
          newlyDone.push(ch.title);
        }
      } catch {
        // 单个挑战判定异常不影响结算
      }
    }
    if (newlyDone.length > 0) {
      localStorage.setItem(CHALLENGE_KEY, JSON.stringify(challenges));
    }

    set({ activeTimeline: null, result: { reaction: r }, discovered, challenges, warning: false });
    pushJournal(set, get, {
      kind: r.outcome.startsWith('fail') ? 'fail' : 'result',
      text: r.outcome.startsWith('success') ? `✔ ${r.name}` : `✘ ${r.name}`,
      equation: r.equation,
    });
    if (r.outcome.startsWith('success')) playSound('success');
    if (newlyDone.length > 0) {
      get().toastMsg(`🎯 挑战达成：${newlyDone.join('、')}`, 'info');
      playSound('success');
      pushJournal(set, get, { kind: 'result', text: `达成挑战：${newlyDone.join('、')}` });
    }
  },

  handleFallback: (kind, containerId) => {
    const s = get();
    switch (kind) {
      case 'overflow': {
        // 截断到容量
        const c = s[containerId];
        const total = c.contents.reduce((a, b) => a + b.amount, 0);
        const k = c.capacity / total;
        const contents = c.contents.map((x) => ({ ...x, amount: x.amount * k }));
        set({ [containerId]: { ...c, contents } } as Partial<LabState>);
        effectBus.emit('overflow', { color: s.visual[containerId].color }, 2.5, containerId);
        playSound('pour');
        get().toastMsg('容器已满，液体溢出！', 'danger');
        pushJournal(set, get, { kind: 'fail', text: '操作失误：液体溢出' });
        break;
      }
      case 'dryheat': {
        const c = s[containerId];
        set({ [containerId]: { ...c, damaged: true, heating: false } } as Partial<LabState>);
        effectBus.emit('crack', {}, 2, containerId);
        playSound('glass');
        get().toastMsg('空容器干烧，容器开裂！', 'danger');
        pushJournal(set, get, { kind: 'fail', text: '操作失误：空容器干烧开裂' });
        break;
      }
      case 'residue':
        get().toastMsg('容器内有危险残留，请先清洗！', 'danger');
        playSound('warn');
        break;
      case 'damaged':
        get().toastMsg('容器已损毁，请重置台面', 'danger');
        playSound('warn');
        break;
    }
  },

  closeResult: () => set({ result: null }),

  toastMsg: (text, kind = 'info') => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { text, kind } });
    toastTimer = setTimeout(() => set({ toast: null }), 3200);
  },

  setWarning: (v) => set({ warning: v }),
  setFlash: (v) => set({ flash: v }),
  setShake: (intensity, ms) => set({ shake: { intensity, until: performance.now() + ms } }),
  setPushTarget: (t) => set({ pushTarget: t }),
  toggleJournal: () => set({ showJournal: !get().showJournal }),
  toggleSettings: () => set({ showSettings: !get().showSettings }),
  toggleCodex: () => set({ showCodex: !get().showCodex }),
  toggleChallenges: () => set({ showChallenges: !get().showChallenges }),
  setHeatHaze: (v) => { persistSettings({ heatHaze: v }); set({ heatHaze: v }); },
  setDof: (v) => { persistSettings({ dof: v }); set({ dof: v }); },
  setSsao: (v) => { persistSettings({ ssao: v }); set({ ssao: v }); },
  setOnboarding: (step) => {
    localStorage.setItem('chemlab-onboarding', JSON.stringify(step));
    set({ onboarding: step });
  },
  clearJournal: () => {
    localStorage.setItem(JOURNAL_KEY, '[]');
    set({ journal: [] });
  },
}));

function pushJournal(
  set: (p: Partial<LabState>) => void,
  get: () => LabState,
  entry: Omit<JournalEntry, 'id' | 'time'>,
): void {
  const journal = [...get().journal, { ...entry, id: journalId++, time: now() }].slice(-50);
  localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal));
  set({ journal });
}

/** 该容器自身正在播放反应时间线。 */
function reactingHere(s: LabState, containerId: ContainerId): boolean {
  return !!s.activeTimeline && s.activeTimeline.containerId === containerId;
}

/** 目标容器之外有反应在进行时，避免覆盖当前时间线。 */
function busyElsewhere(s: LabState, containerId: ContainerId): boolean {
  return !!s.activeTimeline && s.activeTimeline.containerId !== containerId;
}

/** 投料前压入撤销快照（上限 12 条）。 */
function pushUndo(
  set: (p: Partial<LabState>) => void,
  get: () => LabState,
  containerId: ContainerId,
): void {
  const s = get();
  const entry: UndoEntry = {
    containerId,
    container: s[containerId],
    visual: s.visual[containerId],
    bottleLevels: { ...s.bottleLevels },
    firedCount: s[containerId].fired.length,
  };
  set({ undoStack: [...s.undoStack, entry].slice(-12) });
}

/** 容器在场景中的位置（场景与特效共用）。 */
export const CONTAINER_POS: Record<ContainerId, [number, number, number]> = {
  beaker: [0, 0.03, 0.25],
  testtube: [0.55, 0.02, 0.1],
  flask: [-0.55, 0.0, 0.28],
};

export const CONTAINER_DIMS: Record<ContainerId, { radius: number; height: number }> = {
  beaker: { radius: 0.07, height: 0.15 },
  testtube: { radius: 0.018, height: 0.13 },
  flask: { radius: 0.05, height: 0.14 },
};

export function visualFill(id: ContainerId): number {
  const s = useLab.getState();
  const v = s.visual[id];
  return v.fillOverride ?? fillRatio(s[id]);
}
