import { useLab } from '../store/lab';
import { ReagentPanel } from './ReagentPanel';
import { ContainerPanel } from './ContainerPanel';
import { ResultCard } from './ResultCard';
import { JournalDrawer } from './JournalDrawer';
import { Codex } from './Codex';
import { ChallengePanel } from './ChallengePanel';
import { BottomBar } from './BottomBar';
import { Toast, FlashOverlay, WarningVignette, Onboarding, ConfirmIgnite, Settings } from './Overlays';

/** 全部 HUD 覆盖层。 */
export function HUD() {
  const toggleSettings = useLab((s) => s.toggleSettings);
  const toggleCodex = useLab((s) => s.toggleCodex);
  const toggleChallenges = useLab((s) => s.toggleChallenges);
  const challengeProgress = useLab((s) => s.challenges);
  const setOnboarding = useLab((s) => s.setOnboarding);
  const fps = useLab((s) => s.fps);
  const discovered = useLab((s) => s.discovered);

  return (
    <>
      {/* 顶栏 */}
      <div className="absolute top-0 left-0 right-0 z-20 h-12 flex items-center px-4 glass border-b border-white/5">
        <span className="text-base font-bold bg-gradient-to-r from-cyan-300 to-emerald-300 bg-clip-text text-transparent">
          ⚗️ ChemLab 3D
        </span>
        <span className="ml-2 text-[10px] text-slate-500 hidden sm:inline">3D 化学操作台 · 教学娱乐仿真</span>
        <span className="flex-1" />
        <button className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded hover:bg-white/10" onClick={toggleCodex}>
          📖<span className="hidden sm:inline"> 图鉴 </span><span className="text-slate-500">{discovered.length}</span>
        </button>
        <button className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded hover:bg-white/10" onClick={toggleChallenges}>
          🎯<span className="hidden sm:inline"> 挑战 </span><span className="text-slate-500">{Object.values(challengeProgress).filter(Boolean).length}</span>
        </button>
        <span className="text-[10px] font-mono text-slate-600 mr-2">{fps} fps</span>
        <button className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded hover:bg-white/10" onClick={() => setOnboarding(0)}>
          ❓<span className="hidden sm:inline"> 引导</span>
        </button>
        <button className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded hover:bg-white/10" onClick={toggleSettings}>
          ⚙<span className="hidden sm:inline"> 设置</span>
        </button>
      </div>

      <ReagentPanel />
      <ContainerPanel />
      <BottomBar />
      <JournalDrawer />
      <Codex />
      <ChallengePanel />
      <ResultCard />
      <Settings />
      <Toast />
      <WarningVignette />
      <FlashOverlay />
      <Onboarding />
      <ConfirmIgnite />
    </>
  );
}
