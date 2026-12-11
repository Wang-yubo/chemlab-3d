import { Canvas } from '@react-three/fiber';
import { useLab } from '../store/lab';
import { ProductModel } from './ProductModel';
import { useEscapeClose } from './useEscapeClose';

/** 成果卡 / 失败原因卡。 */
export function ResultCard() {
  const result = useLab((s) => s.result);
  const closeResult = useLab((s) => s.closeResult);
  const toggleCodex = useLab((s) => s.toggleCodex);
  const cleanContainer = useLab((s) => s.cleanContainer);
  const resetLab = useLab((s) => s.resetLab);
  const selected = useLab((s) => s.selected);
  const discovered = useLab((s) => s.discovered);
  useEscapeClose(!!result, closeResult);

  if (!result) return null;
  const r = result.reaction;
  const success = r.outcome.startsWith('success');
  const compound = r.outcome === 'success-compound';
  const hazard = r.outcome === 'fail-hazard';
  const accent = success ? 'border-emerald-400/40' : hazard ? 'border-red-400/50' : 'border-amber-400/40';
  const title = compound ? '🎉 新化合物诞生！' : success ? '✨ 观察到现象' : hazard ? '💥 实验失败 · 危险！' : r.outcome === 'fail-noreaction' ? '🤔 没有发生反应' : '实验失败';

  return (
    <div className={`absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-30 w-[86vw] max-w-80 max-h-[80vh] overflow-y-auto glass rounded-xl border ${accent} shadow-2xl animate-slide-in`}>
      <div className={`px-4 py-3 border-b border-white/10 ${success ? 'bg-emerald-500/10' : hazard ? 'bg-red-500/10' : 'bg-amber-500/10'}`}>
        <div className="text-sm font-bold text-slate-100">{title}</div>
        <div className="text-xs text-slate-300 mt-0.5">{r.name}</div>
      </div>
      <div className="p-4 space-y-3 text-xs">
        {compound && r.products?.[0] && (
          <div className="flex items-center gap-3">
            <div className="w-24 h-24 rounded-lg bg-black/40 border border-white/10 overflow-hidden shrink-0">
              <Canvas camera={{ position: [0, 0.4, 2.4], fov: 40 }} dpr={[1, 1.5]}>
                <ambientLight intensity={0.6} />
                <directionalLight position={[2, 3, 2]} intensity={1.4} />
                <ProductModel formula={r.products[0].formula} color={r.products[0].color ?? r.residue?.color} />
              </Canvas>
            </div>
            <div>
              <div className="text-base font-bold text-cyan-200 font-chem">{r.products[0].formula}</div>
              <div className="text-slate-200">{r.products[0].name}</div>
              {r.reactionType && (
                <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30 text-[10px]">
                  {r.reactionType}反应
                </span>
              )}
            </div>
          </div>
        )}
        {r.equation && (
          <div className="rounded-md bg-black/35 px-3 py-2 font-chem text-[13px] text-slate-100 leading-relaxed border border-white/5">
            {r.equation}
          </div>
        )}
        {r.resultCard.what && <p className="text-slate-200 leading-relaxed">{r.resultCard.what}</p>}
        {r.resultCard.why && (
          <div>
            <div className="text-slate-400 mb-0.5">为什么？</div>
            <p className="text-slate-300 leading-relaxed">{r.resultCard.why}</p>
          </div>
        )}
        {r.resultCard.funFact && (
          <div className="rounded-md bg-cyan-500/10 border border-cyan-400/20 px-2.5 py-2 text-cyan-100 leading-relaxed">
            💡 {r.resultCard.funFact}
          </div>
        )}
        {r.resultCard.safety && (
          <div className="rounded-md bg-red-500/10 border border-red-400/30 px-2.5 py-2 text-red-200 leading-relaxed">
            ⚠️ 安全提示：{r.resultCard.safety}
          </div>
        )}
        {r.products && r.products.length > 1 && (
          <div className="text-slate-400">
            其他产物：{r.products.slice(1).map((p) => `${p.name}（${p.formula}）`).join('、')}
          </div>
        )}
        <div className="flex gap-2 pt-1">
          {success ? (
            <button onClick={closeResult} className="flex-1 rounded-md py-2 bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 hover:bg-emerald-500/40">
              继续实验 →
            </button>
          ) : (
            <button
              onClick={() => { if (useLab.getState()[selected].damaged) resetLab(); else cleanContainer(selected); closeResult(); }}
              className="flex-1 rounded-md py-2 bg-amber-500/25 border border-amber-400/40 text-amber-100 hover:bg-amber-500/40"
            >
              🚿 清洗并重试
            </button>
          )}
          {success && (r.products?.length ?? 0) > 0 && (
            <button
              onClick={() => { closeResult(); toggleCodex(); }}
              title="打开化合物图鉴查看全部已发现产物"
              className="rounded-md px-3 py-2 bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30"
            >
              📖 收入图鉴
            </button>
          )}
          <button onClick={closeResult} className="rounded-md px-3 py-2 bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10">
            关闭
          </button>
        </div>
        {success && (
          <div className="text-[10px] text-slate-500 text-center">已收录图鉴 · 累计发现 {discovered.length} 种物质</div>
        )}
      </div>
    </div>
  );
}
