import { useLab } from '../store/lab';
import { setCameraPreset } from '../scene/CameraRig';
import { REAGENT_MAP } from '../engine/resolver';

/** 底部操作条 + 倾倒进度浮标。 */
export function BottomBar() {
  const selected = useLab((s) => s.selected);
  const cleanContainer = useLab((s) => s.cleanContainer);
  const resetLab = useLab((s) => s.resetLab);
  const gentle = useLab((s) => s.gentle);
  const setGentle = useLab((s) => s.setGentle);
  const muted = useLab((s) => s.muted);
  const setMuted = useLab((s) => s.setMuted);
  const toggleJournal = useLab((s) => s.toggleJournal);
  const showJournal = useLab((s) => s.showJournal);
  const pouring = useLab((s) => s.pouring);
  const stopPour = useLab((s) => s.stopPour);
  const activeTimeline = useLab((s) => s.activeTimeline);

  return (
    <>
      {pouring && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 glass rounded-full px-4 py-2 flex items-center gap-3 border border-cyan-400/40 animate-fade-in">
          <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: REAGENT_MAP[pouring.reagentId]?.color }} />
          <span className="text-xs text-slate-100">
            正在倾倒 {REAGENT_MAP[pouring.reagentId]?.name}
            <span className="font-mono text-cyan-200 ml-2">
              {pouring.added.toFixed(1)} {REAGENT_MAP[pouring.reagentId]?.state === 'solid' ? 'g' : 'mL'}
            </span>
          </span>
          <button
            onClick={stopPour}
            className="rounded-full px-3 py-1 text-xs bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 hover:bg-cyan-500/50"
          >
            完成倾倒（空格）
          </button>
        </div>
      )}
      {activeTimeline && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 glass rounded-full px-4 py-2 text-xs text-amber-200 border border-amber-400/40 animate-pulse">
          ⚗️ 反应进行中：{activeTimeline.reaction.name}…
        </div>
      )}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 glass rounded-full px-2 py-1.5 flex items-center gap-1 text-xs max-w-[96vw] overflow-x-auto whitespace-nowrap">
        <BarBtn onClick={() => cleanContainer(selected)} title="清洗选中容器">🚿 清洗</BarBtn>
        <BarBtn onClick={resetLab} title="重置台面与全部试剂">↺ 重置</BarBtn>
        <span className="w-px h-5 bg-white/10 mx-1" />
        <BarBtn onClick={() => setCameraPreset('default')} title="全景机位">🎥 全景</BarBtn>
        <BarBtn onClick={() => setCameraPreset('close')} title="容器特写">🔍 特写</BarBtn>
        <BarBtn onClick={() => setCameraPreset('rack')} title="试剂架机位">🗄 试剂架</BarBtn>
        <span className="w-px h-5 bg-white/10 mx-1" />
        <BarBtn onClick={() => setGentle(!gentle)} active={gentle} title="柔和模式：关闭闪光/震动">🕊 柔和</BarBtn>
        <BarBtn onClick={() => setMuted(!muted)} active={muted} title="静音">{muted ? '🔇' : '🔊'}</BarBtn>
        <BarBtn onClick={toggleJournal} active={showJournal} title="实验记录">📓 记录</BarBtn>
      </div>
    </>
  );
}

function BarBtn({ children, onClick, title, active }: {
  children: React.ReactNode; onClick: () => void; title?: string; active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded-full px-2.5 py-1.5 transition-colors ${
        active ? 'bg-cyan-500/30 text-cyan-100' : 'text-slate-300 hover:bg-white/10 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
