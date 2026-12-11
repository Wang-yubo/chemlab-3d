import { useMemo, useState } from 'react';
import { useLab } from '../store/lab';
import { REAGENTS } from '../engine/resolver';
import type { Category, Hazard } from '../engine/types';
import { dragState } from '../interaction/dragState';

const CATEGORY_LABEL: Record<Category, string> = {
  acid: '酸', base: '碱', salt: '盐', metal: '金属',
  indicator: '指示剂', oxidizer: '氧化剂', organic: '有机物', other: '其他',
};
const HAZARD_LABEL: Record<Hazard, string> = {
  corrosive: '腐蚀', toxic: '有毒', flammable: '易燃', oxidizer: '氧化', irritant: '刺激',
};
const CATEGORY_ORDER: Category[] = ['acid', 'base', 'salt', 'metal', 'oxidizer', 'indicator', 'organic', 'other'];

/** 左侧试剂架面板：分类 / 搜索 / 拖拽投料 / 余量与补满。 */
export function ReagentPanel() {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const levels = useLab((s) => s.bottleLevels);
  const hovered = useLab((s) => s.hoveredReagent);
  const startDrag = useLab((s) => s.startDrag);
  const hoverReagent = useLab((s) => s.hoverReagent);
  const refillBottle = useLab((s) => s.refillBottle);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = REAGENTS.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.formula.toLowerCase().includes(q) || r.id.includes(q),
    );
    return CATEGORY_ORDER
      .map((cat) => ({ cat, items: filtered.filter((r) => r.category === cat) }))
      .filter((g) => g.items.length > 0);
  }, [query]);

  if (collapsed) {
    return (
      <button
        className="absolute left-3 top-16 z-20 glass rounded-lg px-3 py-2 text-sm text-cyan-200 hover:bg-white/10"
        onClick={() => setCollapsed(false)}
      >
        ⚗️ 试剂架
      </button>
    );
  }

  return (
    <div className="absolute left-2 sm:left-3 top-16 bottom-24 z-20 w-[42vw] max-w-60 sm:w-60 glass rounded-xl flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="text-sm font-semibold text-cyan-100 flex-1">试剂架</span>
        <button className="text-xs text-slate-400 hover:text-white" onClick={() => setCollapsed(true)}>收起 ✕</button>
      </div>
      <div className="px-3 pb-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索名称 / 化学式…"
          className="w-full rounded-md bg-black/30 border border-white/10 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-cyan-400/50"
        />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-2">
        {groups.map((g) => (
          <div key={g.cat}>
            <div className="px-1 py-1 text-[10px] tracking-widest text-slate-400">{CATEGORY_LABEL[g.cat]}</div>
            <div className="space-y-1">
              {g.items.map((r) => {
                const left = levels[r.id] ?? 0;
                const frac = left / r.bottleCapacity;
                const empty = left <= 0;
                return (
                  <div
                    key={r.id}
                    className={`group rounded-lg px-2 py-1.5 border transition-colors select-none ${
                      hovered === r.id ? 'border-cyan-400/60 bg-cyan-400/10' : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.07]'
                    } ${empty ? 'opacity-60' : 'cursor-grab active:cursor-grabbing'}`}
                    onPointerDown={(e) => {
                      if (empty) return;
                      e.preventDefault();
                      startDrag(r.id);
                      if (useLab.getState().dragging) {
                        dragState.active = true;
                        dragState.reagentId = r.id;
                        dragState.pos.set(0, 0.32, 0.4);
                        dragState.overTarget = null;
                      }
                    }}
                    onPointerEnter={() => hoverReagent(r.id)}
                    onPointerLeave={() => hoverReagent(null)}
                    title={r.description}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full shrink-0 border border-white/20" style={{ background: r.color }} />
                      <span className="text-xs text-slate-100 flex-1 truncate">{r.name}</span>
                      <span className="text-[10px] text-slate-400 font-chem">{r.formula}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <div className="flex-1 h-1 rounded bg-black/40 overflow-hidden">
                        <div className="h-full rounded bg-cyan-400/70" style={{ width: `${frac * 100}%` }} />
                      </div>
                      {r.hazard.slice(0, 2).map((h) => (
                        <span key={h} className="text-[9px] px-1 rounded bg-red-500/20 text-red-300 border border-red-400/30">
                          {HAZARD_LABEL[h]}
                        </span>
                      ))}
                      {empty && (
                        <button
                          className="text-[9px] px-1 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/40"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => { e.stopPropagation(); refillBottle(r.id); }}
                        >
                          补满
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="px-3 py-2 text-[10px] text-slate-500 border-t border-white/5">
        按住卡片或 3D 瓶身，拖到容器口松手倾倒
      </div>
    </div>
  );
}
