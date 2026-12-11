import { useLab } from '../store/lab';
import { useEscapeClose } from './useEscapeClose';
import { buildReportMarkdown, downloadText, openPrintableReport, reportFilename } from '../report/exportReport';

const KIND_ICON: Record<string, string> = {
  pour: '⤵', condition: '🎛', reaction: '⚗️', result: '✔', fail: '✘',
};

/** 底部实验记录抽屉（localStorage 持久化最近 50 条）+ 报告导出。 */
export function JournalDrawer() {
  const show = useLab((s) => s.showJournal);
  const journal = useLab((s) => s.journal);
  const discovered = useLab((s) => s.discovered);
  const challenges = useLab((s) => s.challenges);
  const toggle = useLab((s) => s.toggleJournal);
  const clear = useLab((s) => s.clearJournal);
  useEscapeClose(show, toggle);

  if (!show) return null;

  const input = { journal, discovered, challenges };
  const exportMd = () => {
    downloadText(reportFilename(), buildReportMarkdown(input));
  };
  const printPdf = () => openPrintableReport(input);

  return (
    <div className="absolute left-1/2 -translate-x-1/2 bottom-16 z-30 w-[560px] max-w-[92vw] glass rounded-xl overflow-hidden animate-slide-up">
      <div className="flex items-center px-3 py-2 border-b border-white/10">
        <span className="text-xs font-semibold text-cyan-100 flex-1">📓 实验记录（{journal.length}）</span>
        <button
          className="text-[10px] px-2 py-0.5 mr-1 rounded border border-cyan-400/30 text-cyan-200 hover:bg-cyan-500/20"
          onClick={exportMd}
          title="导出 Markdown 实验报告"
        >
          ⬇ 导出报告
        </button>
        <button
          className="text-[10px] px-2 py-0.5 mr-2 rounded border border-white/15 text-slate-300 hover:bg-white/10"
          onClick={printPdf}
          title="打印或另存为 PDF"
        >
          🖨 PDF
        </button>
        <button className="text-[10px] text-slate-400 hover:text-red-300 mr-3" onClick={clear}>清空</button>
        <button className="text-xs text-slate-400 hover:text-white" onClick={toggle}>✕</button>
      </div>
      <div className="max-h-52 overflow-y-auto p-2 space-y-1">
        {journal.length === 0 && <div className="text-xs text-slate-500 italic p-2">还没有记录，开始你的第一个实验吧。</div>}
        {[...journal].reverse().map((e) => (
          <details key={e.id} className="rounded-md bg-white/[0.03] border border-white/5 px-2 py-1.5">
            <summary className="flex items-center gap-2 text-xs cursor-pointer list-none">
              <span className={e.kind === 'fail' ? 'text-red-400' : e.kind === 'result' ? 'text-emerald-400' : 'text-slate-400'}>
                {KIND_ICON[e.kind] ?? '·'}
              </span>
              <span className="text-slate-500 font-mono text-[10px]">{e.time}</span>
              <span className="text-slate-200 flex-1 truncate">{e.text}</span>
              {e.equation && <span className="text-[10px] text-slate-500">展开方程式 ▾</span>}
            </summary>
            {e.equation && (
              <div className="mt-1 ml-5 font-chem text-[12px] text-cyan-100">{e.equation}</div>
            )}
          </details>
        ))}
      </div>
    </div>
  );
}
