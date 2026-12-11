import type { EffectName } from '../engine/types';

/** 特效事件总线：时间线播放器 → 各特效组件，解耦且可整体打断。 */

export interface EffectEvent {
  effect: EffectName;
  params: Record<string, unknown>;
  duration: number;
  containerId: string;
  seq: number;
}

export type BusEvent = EffectEvent | { effect: 'stop-all' };
type Listener = (ev: BusEvent) => void;

class EffectBus {
  private listeners = new Set<Listener>();
  private seq = 0;

  on(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  emit(effect: EffectName, params: Record<string, unknown>, duration: number, containerId: string): void {
    const ev: EffectEvent = { effect, params, duration, containerId, seq: ++this.seq };
    this.listeners.forEach((l) => l(ev));
  }

  stopAll(): void {
    this.listeners.forEach((l) => l({ effect: 'stop-all' }));
  }
}

export const effectBus = new EffectBus();
