// Syntetiserade ljud med WebAudio, inga ljudfiler behövs.
let ac: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
export let muted = false;
export function toggleMute() { muted = !muted; return muted; }

export function unlockAudio() {
  if (!ac) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    ac = new Ctx();
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') void ac.resume();
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, freq: number, q = 1, delay = 0) {
  if (!ac || muted || !noiseBuf) return;
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ac.destination);
  s.start(t); s.stop(t + dur + 0.02);
}

export const sfx = {
  swing: () => noise(0.12, 0.25, 1800, 0.8),
  hit: (big: boolean) => { noise(0.15, 0.6, 600, 0.7); tone('square', big ? 220 : 300, 60, big ? 0.25 : 0.15, 0.25); },
  block: () => { tone('square', 900, 500, 0.06, 0.15); noise(0.05, 0.3, 3000, 2); },
  jump: () => tone('triangle', 200, 420, 0.12, 0.15),
  land: () => noise(0.06, 0.2, 300, 1),
  start: () => { tone('square', 523, 523, 0.1, 0.12); tone('square', 784, 784, 0.18, 0.12, 0.1); },
  point: () => { [659, 784, 988].forEach((f, i) => tone('square', f, f, 0.09, 0.1, i * 0.08)); },
  win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('square', f, f, 0.12, 0.1, i * 0.11)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f, 0.2, 0.15, i * 0.18)); },
  menu: () => tone('square', 660, 880, 0.06, 0.08),
};
