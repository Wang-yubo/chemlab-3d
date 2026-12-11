import { useState } from 'react';
import { useLab, CONTAINER_IDS } from '../store/lab';
import { REAGENTS, REAGENT_MAP } from '../engine/resolver';
import { totalAmount } from '../engine/color';

const TAB_LABEL: Record<string, string> = {
  beaker: '🧪 烧杯', testtube: '🧫 试管', flask: '⚗️ 锥形瓶',
};

/** 右侧容器参数面板：内容物 / 加热 / 搅拌 / 点燃 / 精确投料 / 撤销 / 清洗。 */
export function ContainerPanel() {
  const selected = useLab((s) => s.selected);
  const select = useLab((s) => s.select);
  const c = useLab((s) => s[selected]);
  const setHeat = useLab((s) => s.setHeat);
  const setStir = useLab((s) => s.setStir);
  const requestIgnite = useLab((s) => s.requestIgnite);
  const pourExact = useLab((s) => s.pourExact);
  const undoLast = useLab((s) => s.undoLast);
  const undoCount = useLab((s) => s.undoStack.length);
  const cleanContainer = useLab((s) => s.cleanContainer);
  const resetLab = useLab((s) => s.resetLab);
  const activeTimeline = useLab((s) => s.activeTimeline);

  const [temp, setTemp] = useState(120);
  const [doseReagent, setDoseReagent] = useState('water');
  const [dose, setDose] = useState(20);
  const [pickerOpen, setPickerOpen] = useState(false);

  const flammable = c.contents.some((x) => REAGENT_MAP[x.reagentId]?.flammable);
  const busy = !!activeTimeline;
  const unitOf = (id: string) => (REAGENT_MAP[id]?.state === 'solid' ? 'g' : 'mL');

  return (
    <div className="absolute right-2 sm:right-3 top-16 z-20 w-[46vw] max-w-64 sm:w-64 glass rounded-xl overflow-hidden">
      <div className="flex border-b border-white/10">
        {CONTAINER_IDS.map((id) => (
          <button
            key={id}
            onClick={() => select(id)}
            className={`flex-1 py-2 text-[11px] transition-colors ${
              selected === id ? 'bg-cyan-400/15 text-cyan-200 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            {TAB_LABEL[id]}
          </button>
        ))}
      </div>

      <div className="p-3 space-y-3 text-xs">
        {c.damaged && (
          <div className="rounded-md bg-red-500/15 border border-red-400/40 text-red-200 px-2 py-2">
            容器已损毁。
            <button className="underline ml-1" onClick={resetLab}>重置台面</button>
          </div>
        )}
        {c.residueHazard && !c.damaged && (
          <div className="rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-200 px-2 py-2">
            ⚠ 危险残留！请先
            <button className="underline ml-1" onClick={() => cleanContainer(selected)}>清洗容器</button>
          </div>
        )}

        {/* 内容物 */}
        <div>
          <div className="text-slate-400 mb-1 flex justify-between">
            <span>内容物</span>
            <span>{totalAmount(c).toFixed(1)} / {c.capacity} mL</span>
          </div>
          {c.contents.length === 0 && c.precipitates.length === 0 && (
            <div className="text-slate-500 italic">空容器 —— 拖入试剂开始实验</div>
          )}
          <div className="space-y-0.5 max-h-28 overflow-y-auto">
            {c.contents.map((x) => (
              <div key={x.reagentId} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: REAGENT_MAP[x.reagentId]?.color ?? '#888' }} />
                <span className="text-slate-200 flex-1 truncate">{REAGENT_MAP[x.reagentId]?.name ?? x.reagentId}</span>
                <span className="text-slate-400">{x.amount.toFixed(1)} {unitOf(x.reagentId)}</span>
              </div>
            ))}
            {c.precipitates.map((p) => (
              <div key={p.id} className="flex items-center gap-1.5 text-slate-400">
                <span className="w-2 h-2 rounded-sm" style={{ background: p.color }} />
                <span className="flex-1">沉淀 {p.id}</span>
                <span>{p.amount.toFixed(1)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* 温度 */}
        <div className="rounded-lg bg-black/25 p-2 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300">🌡 温度</span>
            <span className={`font-mono ${c.temperature > 60 ? 'text-orange-300' : 'text-cyan-200'}`}>
              {c.temperature.toFixed(0)}℃
            </span>
          </div>
          <input
            type="range" min={20} max={300} step={5} value={temp}
            onChange={(e) => setTemp(Number(e.target.value))}
            className="w-full accent-orange-400"
            disabled={c.damaged}
          />
          <div className="flex gap-1.5">
            <button
              onClick={() => setHeat(!c.heating, temp)}
              disabled={c.damaged || busy}
              className={`flex-1 rounded-md py-1.5 border transition-colors disabled:opacity-40 ${
                c.heating
                  ? 'bg-orange-500/25 border-orange-400/50 text-orange-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              {c.heating ? `停止加热（目标 ${temp}℃）` : `加热至 ${temp}℃`}
            </button>
          </div>
        </div>

        {/* 搅拌 / 点燃 */}
        <div className="flex gap-1.5">
          <button
            onClick={() => setStir(!c.stirring)}
            disabled={c.damaged || busy}
            className={`flex-1 rounded-md py-1.5 border transition-colors disabled:opacity-40 ${
              c.stirring
                ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {c.stirring ? '⏸ 停止搅拌' : '🌀 搅拌'}
          </button>
          <button
            onClick={requestIgnite}
            disabled={c.damaged || busy || !flammable}
            title={flammable ? '点燃容器内可燃物' : '容器内没有可燃物'}
            className="flex-1 rounded-md py-1.5 border bg-white/5 border-white/10 text-slate-300 hover:bg-amber-500/20 hover:text-amber-200 disabled:opacity-40 disabled:hover:bg-white/5"
          >
            🔥 点燃
          </button>
        </div>

        {/* 精确投料 */}
        <div className="rounded-lg bg-black/25 p-2 space-y-1.5">
          <div className="text-slate-400">精确投料</div>
          <div className="flex gap-1.5">
            <div className="relative flex-1 min-w-0">
              <button
                onClick={() => setPickerOpen((o) => !o)}
                className="w-full rounded bg-black/40 border border-white/10 px-1.5 py-1 text-slate-200 text-left truncate hover:border-cyan-400/40"
                title="选择试剂"
              >
                {REAGENT_MAP[doseReagent]?.name ?? '选择试剂'} ▾
              </button>
              {pickerOpen && (
                <div className="absolute z-50 left-0 right-0 top-full mt-1 max-h-52 overflow-y-auto rounded-md bg-[#0e1620] border border-white/15 shadow-2xl">
                  {REAGENTS.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => { setDoseReagent(r.id); setPickerOpen(false); }}
                      className={`w-full text-left px-2 py-1 text-[11px] hover:bg-cyan-500/20 flex items-center gap-1.5 ${
                        r.id === doseReagent ? 'text-cyan-200 bg-cyan-500/10' : 'text-slate-200'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: r.color }} />
                      <span className="flex-1 truncate">{r.name}</span>
                      <span className="text-slate-500 font-chem">{r.formula}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <input
              type="number" min={0.1} step={1} value={dose}
              onChange={(e) => setDose(Math.max(0.1, Number(e.target.value)))}
              className="w-14 rounded bg-black/40 border border-white/10 px-1 py-1 text-slate-200 outline-none"
            />
            <span className="self-center text-slate-500">{unitOf(doseReagent)}</span>
          </div>
          <button
            onClick={() => pourExact(doseReagent, selected, dose)}
            disabled={c.damaged || busy}
            className="w-full rounded-md py-1.5 bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/35 disabled:opacity-40"
          >
            ⤵ 一键加入
          </button>
        </div>

        <div className="flex gap-1.5">
          <button
            onClick={undoLast}
            disabled={busy || undoCount === 0}
            title="撤销最近一次未反应的投料"
            className="flex-1 rounded-md py-1.5 bg-white/5 border border-white/10 text-slate-300 hover:bg-white/12 disabled:opacity-40"
          >
            ↩ 撤销投料
          </button>
          <button
            onClick={() => cleanContainer(selected)}
            disabled={busy}
            className="flex-1 rounded-md py-1.5 bg-white/5 border border-white/10 text-slate-300 hover:bg-white/12 disabled:opacity-40"
          >
            🚿 清洗容器
          </button>
        </div>
      </div>
    </div>
  );
}
