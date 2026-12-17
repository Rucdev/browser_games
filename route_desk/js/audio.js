// 効果音はすべて Web Audio で合成（音声ファイルなし）

let ac = null;
let muted = false;

export function setMuted(m) {
  muted = m;
}

function ctx() {
  if (muted) return null;
  if (!ac) {
    const C = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!C) return null;
    ac = new C();
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function tone({ freq = 440, to = null, type = 'sine', dur = 0.1, vol = 0.2, delay = 0 }) {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise({ dur = 0.1, vol = 0.2, freq = 1200, type = 'lowpass', delay = 0 }) {
  const a = ctx();
  if (!a) return;
  const t = a.currentTime + delay;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  // ゴム印を押す音
  stamp() {
    noise({ dur: 0.07, vol: 0.55, freq: 700 });
    tone({ freq: 150, to: 45, dur: 0.14, vol: 0.5 });
  },
  // ドットプリンタが受付票を打ち出す音
  print() {
    for (let i = 0; i < 7; i++) noise({ dur: 0.022, vol: 0.09, freq: 3200, type: 'bandpass', delay: i * 0.03 });
  },
  // インシデント票
  error() {
    tone({ freq: 230, type: 'square', dur: 0.09, vol: 0.09 });
    tone({ freq: 175, type: 'square', dur: 0.14, vol: 0.09, delay: 0.11 });
  },
  warnSoft() {
    tone({ freq: 520, type: 'triangle', dur: 0.12, vol: 0.1 });
  },
  bonus() {
    tone({ freq: 880, type: 'triangle', dur: 0.08, vol: 0.1 });
    tone({ freq: 1320, type: 'triangle', dur: 0.14, vol: 0.1, delay: 0.07 });
  },
  tick() {
    tone({ freq: 1900, type: 'square', dur: 0.012, vol: 0.035 });
  },
  bell() {
    tone({ freq: 880, dur: 0.7, vol: 0.16 });
    tone({ freq: 660, dur: 0.9, vol: 0.16, delay: 0.35 });
  },
  ring() {
    for (let i = 0; i < 6; i++) tone({ freq: i % 2 ? 1100 : 1350, dur: 0.06, vol: 0.06, delay: i * 0.07 });
  },
  click() {
    tone({ freq: 640, type: 'square', dur: 0.018, vol: 0.04 });
  },
};
