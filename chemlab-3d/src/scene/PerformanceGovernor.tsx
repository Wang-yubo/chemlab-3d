import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useLab } from '../store/lab';

/** 性能治理：启动 3s 基准测试自动定档；持续 fps 采样供 HUD 显示。 */
export function PerformanceGovernor() {
  const frames = useRef(0);
  const acc = useRef(0);
  const benchTime = useRef(0);
  const benchFrames = useRef(0);
  const decided = useRef(false);

  useFrame((_, dt) => {
    const s = useLab.getState();
    frames.current++;
    acc.current += dt;
    if (acc.current >= 1) {
      s.setFps(Math.round(frames.current / acc.current));
      frames.current = 0;
      acc.current = 0;
    }
    if (!decided.current && !s.qualityLocked) {
      benchTime.current += dt;
      benchFrames.current++;
      if (benchTime.current >= 3) {
        decided.current = true;
        const fps = benchFrames.current / benchTime.current;
        if (fps < 26) s.setQuality('low');
        else if (fps < 48) s.setQuality('med');
      }
    }
  });

  return null;
}
