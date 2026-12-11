import { useLab } from '../store/lab';
import { CHALLENGES } from '../data/challenges';
import { useEscapeClose } from './useEscapeClose';

const LEVEL_TEXT = ['', '★', '★★', '★★★'];

/** 关卡挑战面板：目标列表 + 达成状态 + 提示。 */
export function ChallengePanel() {
  const show = useLab((s) => s.showChallenges);
  const toggle = useLab((s) => s.toggleChallenges);
  const progress = useLab((s) => s.challenges);

  useEscapeClose(show, toggle);

  if (!show) return null;
  const done = CHALLENGES.filter((c) => progress[c.id]).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="实验挑战"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm"
      onClick={toggle}
    >
      <div
        className="w-[600px] max-w-[92vw] max-h-[82vh] glass rounded-2xl border border-amber-400/30 overflow-hidden flex flex-col animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center px-5 py-3 border-b border-white/10">
          <span className="text-base font-bold text-amber-100">🎯 实验挑战</span>
          <span className="ml-3 text-xs text-slate-400">已完成 {done} / {CHALLENGES.length}</span>
          <span className="flex-1" />
          <button className="text-slate-400 hover:text-white text-sm" onClick={toggle}>✕</button>
        </div>
        <div className="px-5 py-2">
          <div className="h-1.5 rounded bg-black/40 overflow-hidden">
            <div
              className="h-full rounded bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${(done / CHALLENGES.length) * 100}%` }}
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {CHALLENGES.map((c) => {
            const ok = !!progress[c.id];
            return (
              <div
                key={c.id}
                className={`rounded-xl border px-3 py-2.5 ${
                  ok ? 'border-emerald-400/40 bg-emerald-500/[0.08]' : 'border-white/8 bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`text-sm ${ok ? 'text-emerald-400' : 'text-slate-600'}`}>
                    {ok ? '✔' : '○'}
                  </span>
                  <span className={`text-sm font-semibold ${ok ? 'text-emerald-200' : 'text-slate-200'}`}>
                    {c.title}
                  </span>
                  <span className="text-[10px] text-amber-400/80">{LEVEL_TEXT[c.level]}</span>
                  <span className="flex-1" />
                  {ok && <span className="text-[10px] text-emerald-400/80">已达成</span>}
                </div>
                <div className="mt-0.5 ml-6 text-[11px] text-slate-400">{c.desc}</div>
                {!ok && (
                  <div className="mt-1 ml-6 text-[10px] text-cyan-300/60">💡 {c.hint}</div>
                )}
              </div>
            );
          })}
        </div>
        <div className="px-5 py-2.5 border-t border-white/10 text-[10px] text-slate-500">
          挑战在每次反应结算时自动判定，进度自动保存。达成挑战会写入实验记录。
        </div>
      </div>
    </div>
  );
}