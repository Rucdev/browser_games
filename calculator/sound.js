// Web Audio API で効果音を鳴らす
let ctx = null;

const SOUNDS = {
  // 短く高い「ピッ」
  digit: { wave: 'sine', from: 800, to: 400, ramp: 'exp', duration: 0.1 },
  // 少し低めの機械的なクリック
  operator: { wave: 'triangle', from: 600, to: 600, ramp: 'exp', duration: 0.1 },
  // 下降音
  clear: { wave: 'sine', from: 600, to: 200, ramp: 'linear', duration: 0.2 },
  // 上昇する「成功」音
  equals: { wave: 'sine', from: 400, to: 800, ramp: 'linear', duration: 0.15 },
};

export function playSound(type) {
  const s = SOUNDS[type];
  if (!s) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    const end = now + s.duration;
    osc.type = s.wave;
    osc.frequency.setValueAtTime(s.from, now);
    gain.gain.setValueAtTime(0.1, now);
    if (s.ramp === 'exp') {
      osc.frequency.exponentialRampToValueAtTime(s.to, end);
      gain.gain.exponentialRampToValueAtTime(0.01, end);
    } else {
      osc.frequency.linearRampToValueAtTime(s.to, end);
      gain.gain.linearRampToValueAtTime(0.01, end);
    }
    osc.start(now);
    osc.stop(end);
  } catch (e) {
    console.error('Audio playback failed', e);
  }
}
