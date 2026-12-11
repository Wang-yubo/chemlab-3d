import { useLab, type Quality } from '../store/lab';
import { useEscapeClose } from './useEscapeClose';

/** 顶部提示条。 */
export function Toast() {
  const toast = useLab((s) => s.toast);
  if (!toast) return null;
  const color = toast.kind === 'danger'
    ? 'bg-red-500/20 border-red-400/50 text-red-100'
    : toast.kind === 'warn'
      ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
      : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-100';
  return (
    <div className={`absolute top-16 left-1/2 -translate-x-1/2 z-40 rounded-lg border px-4 py-2 text-xs glass ${color} animate-fade-in`}>
      {toast.text}
    </div>
  );
}

/** 爆炸白闪覆盖层（柔和模式由 store 降低强度并偏橙）。 */
export function FlashOverlay() {
  const flash = useLab((s) => s.flash);
  const gentle = useLab((s) => s.gentle);
  if (flash <= 0.01) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50"
      style={{
        background: gentle ? '#c06020' : '#ffffff',
        opacity: flash * (gentle ? 0.4 : 0.85),
      }}
    />
  );
}

/** 毒气/危险警告红晕。 */
export function WarningVignette() {
  const warning = useLab((s) => s.warning);
  if (!warning) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 animate-pulse"
      style={{ boxShadow: 'inset 0 0 160px 40px rgba(255,60,40,0.45)' }}
    >
      <div className="absolute top-20 left-1/2 -translate-x-1/2 rounded-lg bg-red-600/80 text-white text-sm font-bold px-4 py-2">
        ⚠ 危险气体！立即通风！
      </div>
    </div>
  );
}

const ONBOARDING_STEPS = [
  {
    title: '欢迎来到 ChemLab 3D ⚗️',
    body: '这是一座高仿真 3D 化学操作台。按住左侧试剂卡片（或场景中的试剂瓶），拖到烧杯口上方松手，即可倾倒投料。先试试拖一瓶「蒸馏水」进去！',
    tip: '倾倒时长决定用量，按空格或点「完成倾倒」停止。',
  },
  {
    title: '控制反应条件 🎛',
    body: '右侧面板可以加热（20~300℃）、搅拌、点燃可燃物，还能精确计量投料。很多反应需要特定条件——比如把硫酸铜溶液加热到 95℃ 以上会析出晶体。',
    tip: '加入顺序也会影响现象：先酚酞后碱，与先碱后酚酞，节奏不同。',
  },
  {
    title: '成功与失败都有戏 🎬',
    body: '反应成功会弹出化合物成果卡；失败则有专属动画——钠入水会爆炸，84+洁厕灵会触发毒气警报。底部记录抽屉保存你的实验历程。',
    tip: '设置里可开启「柔和模式」，关闭闪光与震动。危险反应仅为演示，现实中严禁模仿！',
  },
];

/** 首次进入引导。 */
export function Onboarding() {
  const step = useLab((s) => s.onboarding);
  const setStep = useLab((s) => s.setOnboarding);
  const active = step >= 0 && step < ONBOARDING_STEPS.length;
  useEscapeClose(active, () => setStep(-1));
  if (!active) return null;
  const s = ONBOARDING_STEPS[step];
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="新手引导"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm"
    >
      <div className="w-[420px] max-w-[90vw] glass rounded-2xl p-6 border border-cyan-400/30 animate-fade-in">
        <div className="text-lg font-bold text-cyan-100">{s.title}</div>
        <p className="mt-3 text-sm text-slate-200 leading-relaxed">{s.body}</p>
        <p className="mt-2 text-xs text-cyan-300/80">💡 {s.tip}</p>
        <div className="mt-5 flex items-center gap-2">
          <div className="flex-1 flex gap-1">
            {ONBOARDING_STEPS.map((_, i) => (
              <span key={i} className={`h-1 flex-1 rounded ${i <= step ? 'bg-cyan-400' : 'bg-white/15'}`} />
            ))}
          </div>
          <button className="text-xs text-slate-400 hover:text-white px-2 py-1" onClick={() => setStep(-1)}>跳过</button>
          <button
            className="rounded-lg px-4 py-2 bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 text-sm hover:bg-cyan-500/40"
            onClick={() => setStep(step + 1 >= ONBOARDING_STEPS.length ? -1 : step + 1)}
          >
            {step === ONBOARDING_STEPS.length - 1 ? '开始实验 →' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 镁燃烧强光确认。 */
export function ConfirmIgnite() {
  const show = useLab((s) => s.confirmIgnite);
  const doIgnite = useLab((s) => s.doIgnite);
  const cancel = useLab((s) => s.cancelIgnite);
  useEscapeClose(show, cancel);
  if (!show) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="强光提示"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55"
    >
      <div className="w-96 max-w-[90vw] glass rounded-xl p-5 border border-amber-400/40">
        <div className="text-sm font-bold text-amber-200">🔆 强光提示</div>
        <p className="mt-2 text-xs text-slate-200 leading-relaxed">
          镁条燃烧会发出耀眼白光（现实中严禁直视，会灼伤视网膜）。动画已做亮度处理，确定点燃吗？
        </p>
        <div className="mt-4 flex gap-2 justify-end">
          <button className="rounded-md px-3 py-1.5 text-xs bg-white/5 border border-white/10 text-slate-300" onClick={cancel}>取消</button>
          <button className="rounded-md px-3 py-1.5 text-xs bg-amber-500/25 border border-amber-400/50 text-amber-100" onClick={doIgnite}>确定点燃</button>
        </div>
      </div>
    </div>
  );
}

/** 设置面板。 */
export function Settings() {
  const show = useLab((s) => s.showSettings);
  const toggle = useLab((s) => s.toggleSettings);
  const quality = useLab((s) => s.quality);
  const setQuality = useLab((s) => s.setQuality);
  const gentle = useLab((s) => s.gentle);
  const setGentle = useLab((s) => s.setGentle);
  const autoPush = useLab((s) => s.autoPush);
  const setAutoPush = useLab((s) => s.setAutoPush);
  const heatHaze = useLab((s) => s.heatHaze);
  const setHeatHaze = useLab((s) => s.setHeatHaze);
  const dof = useLab((s) => s.dof);
  const setDof = useLab((s) => s.setDof);
  const ssao = useLab((s) => s.ssao);
  const setSsao = useLab((s) => s.setSsao);
  const muted = useLab((s) => s.muted);
  const setMuted = useLab((s) => s.setMuted);
  if (!show) return null;
  return (
    <div className="absolute right-3 top-16 z-40 w-72 glass rounded-xl p-4 space-y-3 text-xs border border-white/10 animate-fade-in">
      <div className="flex items-center">
        <span className="font-semibold text-cyan-100 flex-1">⚙ 设置</span>
        <button className="text-slate-400 hover:text-white" onClick={toggle}>✕</button>
      </div>
      <label className="flex items-center justify-between gap-2">
        <span className="text-slate-300">画质档位</span>
        <select
          value={quality}
          onChange={(e) => setQuality(e.target.value as Quality, true)}
          className="rounded bg-black/40 border border-white/10 px-2 py-1 text-slate-200 outline-none"
        >
          <option value="high">高（独显）</option>
          <option value="med">中（核显）</option>
          <option value="low">低（老设备）</option>
        </select>
      </label>
      <Toggle label="柔和模式（无闪光/震动/强光）" value={gentle} onChange={setGentle} />
      {quality === 'high' && (
        <>
          <Toggle label="景深 DoF（聚焦容器，默认关）" value={dof} onChange={setDof} />
          <Toggle label="环境光遮蔽 SSAO（默认关）" value={ssao} onChange={setSsao} />
          <Toggle label="热浪扭曲（默认关）" value={heatHaze} onChange={setHeatHaze} />
        </>
      )}
      <Toggle label="反应高潮自动推近镜头" value={autoPush} onChange={setAutoPush} />
      <Toggle label="静音" value={muted} onChange={setMuted} />
      <div className="border-t border-white/10 pt-2 text-[10px] text-slate-500 leading-relaxed">
        免责声明：本项目为教学娱乐向仿真，现象与比例经过艺术化简化，不构成真实实验操作指导。危险反应仅以动画呈现，现实中严禁模仿。
        <br />ChemLab 3D v0.1 · 全部资源程序化生成 · MIT
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 cursor-pointer">
      <span className="text-slate-300">{label}</span>
      <button
        onClick={() => onChange(!value)}
        className={`w-9 h-5 rounded-full transition-colors relative ${value ? 'bg-cyan-500/70' : 'bg-white/15'}`}
      >
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${value ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}
