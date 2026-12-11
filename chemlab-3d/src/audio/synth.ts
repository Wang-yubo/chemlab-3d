/** WebAudio 程序合成音效 —— 无外部音频资源。 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let ambientStarted = false;
let pourNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

function ensure(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function unlockAudio(): void {
  const c = ensure();
  if (!c || ambientStarted || !master) return;
  ambientStarted = true;
  // 实验室通风底噪
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 220;
  const g = c.createGain();
  g.gain.value = 0.018;
  src.connect(lp).connect(g).connect(master);
  src.start();
}

export function setMuted(m: boolean): void {
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.05);
}

function noise(dur: number, filterType: BiquadFilterType, freq: number, gain: number, decay = true): void {
  const c = ensure();
  if (!c || !master || !noiseBuf) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  const g = c.createGain();
  const t = c.currentTime;
  g.gain.setValueAtTime(gain, t);
  if (decay) g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0): void {
  const c = ensure();
  if (!c || !master) return;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = c.createGain();
  const t = c.currentTime + delay;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function startPourLoop(): void {
  const c = ensure();
  if (!c || !master || !noiseBuf || pourNode) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 900;
  f.Q.value = 0.6;
  const g = c.createGain();
  g.gain.value = 0.0001;
  g.gain.setTargetAtTime(0.12, c.currentTime, 0.08);
  src.connect(f).connect(g).connect(master);
  src.start();
  pourNode = { src, gain: g };
}

export function stopPourLoop(): void {
  if (!pourNode || !ctx) return;
  const { src, gain } = pourNode;
  gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
  src.stop(ctx.currentTime + 0.3);
  pourNode = null;
}

export function playSound(id: string): void {
  const c = ensure();
  if (!c) return;
  switch (id) {
    case 'pour': noise(0.5, 'bandpass', 800, 0.1); break;
    case 'drop': tone(660, 0.12, 'sine', 0.12); tone(880, 0.1, 'sine', 0.08, 0.06); break;
    case 'fizz': noise(1.6, 'highpass', 2400, 0.07); break;
    case 'fizz-loud': noise(2.2, 'highpass', 1800, 0.14); noise(1.8, 'bandpass', 600, 0.06); break;
    case 'boil': noise(2.5, 'lowpass', 500, 0.1); break;
    case 'hiss': noise(1.2, 'highpass', 3600, 0.16); break;
    case 'ignite': noise(0.7, 'bandpass', 1200, 0.14); tone(180, 0.5, 'sine', 0.06); break;
    case 'explosion':
      noise(1.4, 'lowpass', 300, 0.5);
      tone(52, 1.2, 'sine', 0.4);
      tone(38, 1.4, 'sine', 0.3, 0.05);
      noise(0.3, 'highpass', 2000, 0.25);
      break;
    case 'glass': noise(0.35, 'highpass', 3200, 0.22); tone(2400, 0.15, 'triangle', 0.06); tone(3600, 0.12, 'triangle', 0.05, 0.03); break;
    case 'alarm':
      for (let i = 0; i < 4; i++) {
        tone(880, 0.22, 'square', 0.05, i * 0.5);
        tone(660, 0.22, 'square', 0.05, i * 0.5 + 0.25);
      }
      break;
    case 'success': tone(523, 0.3, 'sine', 0.1); tone(659, 0.3, 'sine', 0.1, 0.12); tone(784, 0.45, 'sine', 0.12, 0.24); break;
    case 'crystal': tone(1200, 0.4, 'sine', 0.05); tone(1600, 0.5, 'sine', 0.04, 0.15); break;
    case 'warn': tone(320, 0.25, 'sawtooth', 0.05); break;
    default: break;
  }
}
