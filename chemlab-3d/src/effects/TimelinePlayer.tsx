import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useLab, CONTAINER_POS, type ContainerId } from '../store/lab';
import { fillRatio, mixHex } from '../engine/color';
import type { EffectSpec } from '../engine/types';
import { effectBus } from './bus';
import { scheduleReaction, type ReactionSchedule } from './schedule';
import { playSound } from '../audio/synth';

interface Tween {
  start: number;
  dur: number;
  last: number;
  apply: (k: number) => void;
}

/**
 * 时间线播放器：按 at/duration 调度特效；
 * store 级效果（颜色/浑浊/温度/液位/闪光/警告/相机）用 tween 直写，
 * 粒子级效果经事件总线分发给组件。可被清洗/重置安全打断。
 */
export function TimelinePlayer() {
  const firedRef = useRef<boolean[]>([]);
  const keyRef = useRef<string | null>(null);
  const schedRef = useRef<ReactionSchedule | null>(null);
  const tweensRef = useRef<Tween[]>([]);
  const tickAcc = useRef(0);

  useFrame((_, dt) => {
    const s = useLab.getState();

    // 引擎 tick（温度缓动 / 干烧计时 / 温度条件反应），10Hz
    tickAcc.current += dt;
    if (tickAcc.current >= 0.1) {
      s.tick(tickAcc.current);
      tickAcc.current = 0;
    }
    // 闪光衰减
    if (s.flash > 0) s.setFlash(Math.max(0, s.flash - dt * 2.4));

    const tl = s.activeTimeline;
    if (!tl) {
      if (keyRef.current !== null) {
        keyRef.current = null;
        firedRef.current = [];
        tweensRef.current = [];
      }
      return;
    }
    const key = `${tl.reaction.id}:${tl.start}`;
    if (key !== keyRef.current) {
      keyRef.current = key;
      const sched = scheduleReaction(tl.reaction);
      schedRef.current = sched;
      firedRef.current = sched.effects.map(() => false);
      tweensRef.current = [];
    }
    const sched = schedRef.current;
    if (!sched) return;
    const elapsed = (performance.now() - tl.start) / 1000;
    sched.effects.forEach((ef, i) => {
      if (!firedRef.current[i] && elapsed >= ef.startAt) {
        firedRef.current[i] = true;
        dispatch({ ...ef, duration: ef.playDuration }, tl.containerId, tweensRef.current);
      }
    });
    const now = performance.now();
    tweensRef.current = tweensRef.current.filter((tw) => {
      const k = Math.min(1, (now - tw.start) / tw.dur);
      if (now - tw.last > 90 || k >= 1) {
        tw.last = now;
        tw.apply(k);
      }
      return k < 1;
    });
    if (elapsed > sched.end + 0.4) s.finishTimeline();
  });

  return null;
}

function addTween(tweens: Tween[], dur: number, apply: (k: number) => void): void {
  tweens.push({ start: performance.now(), dur: Math.max(50, dur * 1000), last: 0, apply });
}

function dispatch(ef: EffectSpec, cid: ContainerId, tweens: Tween[]): void {
  const s = useLab.getState();
  const p = ef.params ?? {};
  const dur = ef.duration ?? 2;
  switch (ef.effect) {
    case 'sound':
      playSound((p.id as string) ?? 'pour');
      break;
    case 'cameraShake':
      if (!s.gentle) s.setShake((p.intensity as number) ?? 0.5, dur * 1000);
      break;
    case 'cameraPush':
      if (s.autoPush && !s.gentle) {
        s.setPushTarget(CONTAINER_POS[cid]);
        addTween(tweens, dur, (k) => { if (k >= 1) useLab.getState().setPushTarget(null); });
      }
      break;
    case 'warning':
      s.setWarning(true);
      addTween(tweens, dur, (k) => { if (k >= 1) useLab.getState().setWarning(false); });
      break;
    case 'flash':
      s.setFlash(((p.intensity as number) ?? 1) * (s.gentle ? 0.25 : 1));
      break;
    case 'scorch': {
      const pos = CONTAINER_POS[cid];
      useLab.setState({ scorch: { x: pos[0], z: pos[2], r: (p.radius as number) ?? 0.25 } });
      break;
    }
    case 'temperature': {
      const from = s[cid].temperature;
      const to = from + ((p.delta as number) ?? 10);
      addTween(tweens, dur, (k) => useLab.getState().setContainerTemp(cid, from + (to - from) * k));
      break;
    }
    case 'liquidColor': {
      const from = s.visual[cid].color;
      const to = (p.to as string) ?? from;
      addTween(tweens, dur, (k) => useLab.getState().setVisual(cid, { color: mixHex(from, to, k) }));
      break;
    }
    case 'turbidity': {
      const from = s.visual[cid].turbidity;
      const to = (p.to as number) ?? 0.5;
      addTween(tweens, dur, (k) => useLab.getState().setVisual(cid, { turbidity: from + (to - from) * k }));
      break;
    }
    case 'level': {
      const from = s.visual[cid].fillOverride ?? fillRatio(s[cid]);
      const to = (p.to as number) ?? from;
      addTween(tweens, dur, (k) => useLab.getState().setVisual(cid, { fillOverride: from + (to - from) * k }));
      break;
    }
    default:
      effectBus.emit(ef.effect, p, dur, cid);
  }
}
