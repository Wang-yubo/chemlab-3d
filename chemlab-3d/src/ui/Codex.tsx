import { useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useLab } from '../store/lab';
import { REACTIONS } from '../engine/resolver';
import type { Product } from '../engine/types';
import { ProductModel } from './ProductModel';
import { useEscapeClose } from './useEscapeClose';

interface CodexEntry extends Product {
  reactionName: string;
  equation?: string;
}

/** 化合物图鉴：网格展示全部可发现产物，未发现显示剪影「?」；点击已发现项查看 3D 模型。 */
export function Codex() {
  const show = useLab((s) => s.showCodex);
  const toggle = useLab((s) => s.toggleCodex);
  const discovered = useLab((s) => s.discovered);
  const [preview, setPreview] = useState<CodexEntry | null>(null);

  const entries = useMemo<CodexEntry[]>(() => {
    const map = new Map<string, CodexEntry>();
    for (const r of REACTIONS) {
      for (const p of r.products ?? []) {
        if (!map.has(p.name)) map.set(p.name, { ...p, reactionName: r.name, equation: r.equation });
      }
    }
    return Array.from(map.values());
  }, []);

  useEscapeClose(show, () => {
    if (preview) setPreview(null);
    else toggle();
  });

  if (!show) return null;
  const found = entries.filter((e) => discovered.includes(e.name)).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="化合物图鉴"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm"
      onClick={toggle}
    >
      <div
        className="w-[680px] max-w-[92vw] max-h-[82vh] glass rounded-2xl border border-cyan-400/30 overflow-hidden flex flex-col animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center px-5 py-3 border-b border-white/10">
          <span className="text-base font-bold text-cyan-100">📖 化合物图鉴</span>
          <span className="ml-3 text-xs text-slate-400">已发现 {found} / {entries.length}</span>
          <span className="flex-1" />
          <button className="text-slate-400 hover:text-white text-sm" onClick={toggle}>✕</button>
        </div>
        <div className="px-5 py-2">
          <div className="h-1.5 rounded bg-black/40 overflow-hidden">
            <div className="h-full rounded bg-gradient-to-r from-cyan-400 to-emerald-400" style={{ width: `${(found / entries.length) * 100}%` }} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-3 sm:grid-cols-4 gap-3">
          {entries.map((e) => {
            const unlocked = discovered.includes(e.name);
            return (
              <button
                key={e.name}
                disabled={!unlocked}
                onClick={() => setPreview(e)}
                className={`rounded-xl border p-3 flex flex-col items-center text-center gap-1.5 text-left transition-colors ${
                  unlocked
                    ? 'border-cyan-400/30 bg-cyan-500/[0.07] hover:bg-cyan-500/15 cursor-pointer'
                    : 'border-white/5 bg-white/[0.02] cursor-default'
                }`}
                title={unlocked ? `来自反应：${e.reactionName}（点击查看 3D）` : '尚未发现'}
              >
                {unlocked ? (
                  <>
                    <span
                      className="w-9 h-9 rounded-full border border-white/20 shadow-inner"
                      style={{ background: e.color ?? '#4fc3f7' }}
                    />
                    <span className="text-sm font-bold text-cyan-200 font-chem leading-tight">{e.formula}</span>
                    <span className="text-[11px] text-slate-200">{e.name}</span>
                    <span className="text-[9px] text-slate-500">
                      {e.state === 'gas' ? '气体' : e.state === 'precipitate' ? '沉淀' : e.state === 'solid' ? '固体' : '溶液'}
                      {' · 3D'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-9 h-9 rounded-full bg-black/40 border border-white/10 flex items-center justify-center text-slate-600 text-lg">?</span>
                    <span className="text-sm font-bold text-slate-600 font-chem">？？？</span>
                    <span className="text-[11px] text-slate-600">未发现</span>
                    <span className="text-[9px] text-slate-700">继续实验解锁</span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        <div className="px-5 py-2.5 border-t border-white/10 text-[10px] text-slate-500">
          通过成功反应解锁对应产物；点击已解锁项可查看 3D 结构预览。
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65"
          onClick={(ev) => { ev.stopPropagation(); setPreview(null); }}
        >
          <div
            className="w-[360px] glass rounded-2xl border border-cyan-400/40 overflow-hidden animate-fade-in"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center px-4 py-2.5 border-b border-white/10">
              <span className="text-sm font-bold text-cyan-100 font-chem">{preview.formula}</span>
              <span className="ml-2 text-xs text-slate-300">{preview.name}</span>
              <span className="flex-1" />
              <button className="text-slate-400 hover:text-white text-sm" onClick={() => setPreview(null)}>✕</button>
            </div>
            <div className="h-56 bg-black/40">
              <Canvas camera={{ position: [0, 0.4, 2.4], fov: 40 }} dpr={[1, 1.5]}>
                <ambientLight intensity={0.6} />
                <directionalLight position={[2, 3, 2]} intensity={1.4} />
                <ProductModel formula={preview.formula} color={preview.color} scale={1.15} />
              </Canvas>
            </div>
            <div className="p-3 space-y-1.5 text-[11px]">
              <div className="text-slate-400">首次来自：<span className="text-slate-200">{preview.reactionName}</span></div>
              {preview.equation && (
                <div className="rounded bg-black/35 border border-white/5 px-2 py-1.5 font-chem text-[12px] text-slate-100">
                  {preview.equation}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}