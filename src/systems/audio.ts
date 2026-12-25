// نظام الصوت: عام + موسيقى + مؤثرات + أجواء. كل الأصوات مولّدة بالكود (بدون ملفات)
export type Channel = 'master' | 'music' | 'sfx' | 'ambient';
type Prefs = Record<Channel, { v: number; on: boolean }>;
const KEY = 'iraqi-farm-life-audio-v1';
const CHANNELS: Channel[] = ['master', 'music', 'sfx', 'ambient'];
const prefs: Prefs = { master: { v: 0.8, on: true }, music: { v: 0.5, on: true }, sfx: { v: 0.8, on: true }, ambient: { v: 0.5, on: true } };
try {
  const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
  for (const c of CHANNELS) {
    const p = s[c];
    if (p && Number.isFinite(p.v)) prefs[c] = { v: Math.min(1, Math.max(0, p.v)), on: p.on !== false };
  }
} catch { /* القيم الافتراضية */ }

let ac: AudioContext | null = null;
const bus = {} as Record<Channel, GainNode>;
const level = (c: Channel) => (prefs[c].on ? prefs[c].v : 0);

export const getPref = (c: Channel) => ({ ...prefs[c] });
export function setPref(c: Channel, p: Partial<{ v: number; on: boolean }>) {
  Object.assign(prefs[c], p);
  if (ac) bus[c].gain.setTargetAtTime(level(c), ac.currentTime, 0.03);
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}

export function audioCtx(): AudioContext | null {
  if (!ac) {
    try {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      ac = new C() as AudioContext;
    } catch { return null; }
    for (const c of CHANNELS) { bus[c] = ac.createGain(); bus[c].gain.value = level(c); }
    bus.master.connect(ac.destination);
    for (const c of CHANNELS) if (c !== 'master') bus[c].connect(bus.master);
  }
  if (ac.state === 'suspended' && !document.hidden) void ac.resume();
  return ac;
}
/** مخرج قناة معيّنة (بعد audioCtx) */
export const output = (c: Channel): AudioNode => bus[c];

function note(c: Channel, freq: number, t: number, dur: number, vol: number, type: OscillatorType = 'sine', end = freq) {
  const o = ac!.createOscillator(), g = ac!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(end, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus[c]);
  o.start(t); o.stop(t + dur + 0.02);
}

export function playClick() {
  if (!audioCtx()) return;
  note('sfx', 620, ac!.currentTime, 0.09, 0.25, 'triangle', 330);
}

// موسيقى هادئة على مقام الحجاز (شبيهة بالعود)
const SCALE = [146.8, 155.6, 185, 196, 220, 233.1, 261.6, 293.7];
const TUNE = [0, -1, 2, 3, 4, -1, 3, 2, 1, -1, 2, 1, 0, -1, -1, -1, 4, -1, 5, 4, 3, -1, 6, 7, 4, 3, 2, 1, 0, -1, -1, -1];
let step = 0, nextNote = 0, nextBird = 0;
function schedule() {
  if (!ac || ac.state !== 'running') return;
  const now = ac.currentTime;
  if (nextNote < now) nextNote = now + 0.05;
  while (nextNote < now + 0.5) {
    const n = TUNE[step % TUNE.length];
    if (level('music') > 0) {
      if (n >= 0) { note('music', SCALE[n] * 2, nextNote, 0.7, 0.11, 'triangle'); note('music', SCALE[n] * 4, nextNote, 0.25, 0.02); }
      if (step % 8 === 0) note('music', SCALE[0] / 2, nextNote, 2.4, 0.12);
    }
    step++; nextNote += 0.36;
  }
  if (now > nextBird) {   // زقزقة عصافير
    if (level('ambient') > 0) {
      const f = 2400 + Math.random() * 1600, k = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < k; i++) note('ambient', f, now + 0.05 + i * 0.13, 0.09, 0.07, 'sine', f * (1.15 + Math.random() * 0.3));
    }
    nextBird = now + 2 + Math.random() * 5;
  }
}

/** يشتغل مرة وحدة: الصوت يبدي بعد أول لمسة (شرط المتصفح) ويوقف لما تطلع من اللعبة */
export function initAudio() {
  addEventListener('pointerdown', e => {
    audioCtx();
    if ((e.target as Element | null)?.closest?.('button')) playClick();
  }, true);
  addEventListener('pointerup', () => { audioCtx(); }, true);
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) void ac.suspend(); else void ac.resume();
  });
  setInterval(schedule, 150);
}
