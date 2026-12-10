// Tiny procedural sound effects with WebAudio – no audio files needed.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
const lastPlayed: Record<string, number> = {};

function ensure(): AudioContext | null {
  if (!enabled) return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.25;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function setSound(on: boolean) {
  enabled = on;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
  const c = ensure();
  if (!c || !master) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function burst(dur: number, vol: number, freq: number) {
  const c = ensure();
  if (!c || !master || !noise) return;
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  src.connect(f).connect(g).connect(master);
  src.start();
  src.stop(c.currentTime + dur);
}

/** Minimum ms between two plays of the same sound (keeps rapid fire from turning into noise). */
const THROTTLE: Record<string, number> = { shoot: 70, boom: 45, pickup: 40, hit: 90 };

export function play(name: string) {
  if (!enabled) return;
  const now = performance.now();
  if (now - (lastPlayed[name] ?? 0) < (THROTTLE[name] ?? 0)) return;
  lastPlayed[name] = now;
  switch (name) {
    case 'shoot': tone(880, 0.05, 'square', 0.04, 0.5); break;
    case 'boom': burst(0.25, 0.35, 900); tone(120, 0.2, 'sine', 0.15, 0.4); break;
    case 'bigboom': burst(0.7, 0.6, 600); tone(70, 0.6, 'sine', 0.3, 0.3); break;
    case 'hit': burst(0.15, 0.4, 2000); tone(200, 0.12, 'sawtooth', 0.1, 0.5); break;
    case 'pickup': tone(1200, 0.06, 'triangle', 0.08, 1.5); break;
    case 'fuel': tone(500, 0.1, 'triangle', 0.12, 2); break;
    case 'dust': tone(1600, 0.12, 'sine', 0.12, 1.3); tone(2400, 0.15, 'sine', 0.08, 1.2, 0.06); break;
    case 'ring': tone(600, 0.2, 'sine', 0.15, 2.5); break;
    case 'launch': burst(1.2, 0.5, 400); tone(90, 1, 'sawtooth', 0.08, 2); break;
    case 'perfect': [660, 880, 1320].forEach((f, i) => tone(f, 0.15, 'square', 0.07, 1, i * 0.07)); break;
    case 'layer': [523, 659, 784].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, 1, i * 0.09)); break;
    case 'stage': burst(0.4, 0.4, 700); tone(150, 0.4, 'sawtooth', 0.08, 1.8); break;
    case 'die': burst(1.2, 0.7, 500); tone(200, 1, 'sawtooth', 0.15, 0.2); break;
    case 'artifact': [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'sine', 0.12, 1, i * 0.1)); break;
    case 'buy': tone(700, 0.07, 'square', 0.06, 1.4); break;
    case 'pull': [400, 500, 650, 900].forEach((f, i) => tone(f, 0.1, 'triangle', 0.08, 1, i * 0.05)); break;
    case 'legendary': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, 'square', 0.06, 1, i * 0.08)); break;
    case 'ach': tone(988, 0.12, 'square', 0.06, 1, 0); tone(1319, 0.25, 'square', 0.06, 1, 0.1); break;
    case 'nope': tone(160, 0.15, 'square', 0.06, 0.8); break;
  }
}
