import type { EffectSpec, Reaction } from '../engine/types';

/**
 * 反应时间线调度（纯函数，便于单测）。
 *
 * 动力学参数：
 * - induction：诱导期（秒），从投料到达开始计时，期间视觉上先出现"酝酿"再爆发；
 * - rate：速率倍率，>1 更快、<1 更慢；所有 effect 的起始时刻与持续时间按 1/rate 缩放。
 *
 * 例：induction=0.4、rate=0.5、effect at=2s、duration=4s
 *     → 实际 0.4+4=4.4s 开始，持续 8s。
 */
export interface ScheduledEffect extends EffectSpec {
  /** 相对反应开始的触发时刻（已含诱导期） */
  startAt: number;
  /** 已按 rate 缩放的持续时间 */
  playDuration: number;
}

export interface ReactionSchedule {
  effects: ScheduledEffect[];
  /** 整条时间线的结束时刻（秒） */
  end: number;
  induction: number;
  rate: number;
}

export function scheduleReaction(reaction: Reaction): ReactionSchedule {
  const induction = Math.max(0, reaction.kinetics?.induction ?? 0);
  const rate = Math.max(0.1, reaction.kinetics?.rate ?? 1);
  const effects: ScheduledEffect[] = reaction.timeline.map((e) => ({
    ...e,
    startAt: induction + e.at / rate,
    playDuration: (e.duration ?? 0) / rate,
  }));
  const end = effects.reduce((m, e) => Math.max(m, e.startAt + e.playDuration), 0);
  return { effects, end, induction, rate };
}