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

// لحن خاص باللعبة: مقام البيات (بربع تون) على إيقاع الجورجينا العراقي 10/16، بصوت شبيه بالسنطور
const hz = (semi: number) => 146.83 * Math.pow(2, semi / 12);
const BAYAT = [-2, 0, 1.5, 3, 5, 7, 8, 10, 12, 13.5, 15]; // دو ري مي(نص بيمول) فا صول لا سي♭ دو ري مي فا
// كل سطر مازورة من 10 وحدات: رقم = درجة بالسلم، . = سكتة
const BARS = [
  '1..23.4.3.', '2..32.1...', '1.23.45.4.', '3..43.2...',
  '5..54.6.5.', '4.35.4.3..', '2.34.32.1.', '1..01.1...',
  '8..87.8.9.', '8.76.7.5..', '6..65.7.6.', '5.43.45...',
  '3.45.6.54.', '4..32.3.4.', '3.2.1.232.', '1...0.1...',
].map(b => b.split('').map(ch => (ch === '.' ? -1 : ch === 'A' ? 10 : Number(ch))));
const UNIT = 0.17;

function santur(deg: number, t: number, vol: number) {
  const f = hz(BAYAT[deg]) * 2;
  note('music', f, t, 0.9, vol, 'triangle');
  note('music', f * 1.004, t + 0.008, 0.7, vol * 0.6, 'triangle');
  note('music', f * 2, t, 0.25, vol * 0.25);
}

function playUnit(i: number, t: number) {
  const bar = Math.floor(i / 10) % BARS.length, u = i % 10, d = BARS[bar][u];
  if (d >= 0) santur(d, t, u === 0 ? 0.12 : 0.09);
  if (u === 0 || u === 7) note('music', 115, t, 0.28, 0.22, 'sine', 55);      // دم
  if (u === 3 || u === 5) note('music', 420, t, 0.07, 0.07, 'triangle', 260); // تك
  if (u === 0 && bar % 2 === 0) note('music', hz(0) / 2, t, UNIT * 20, 0.07); // قرار
}

// بلبل عراقي: إذا موجود تسجيل حقيقي public/sounds/bulbul.mp3 يشتغل، وإلا تغريد مولّد بالكود
// كل نغمة: [تردد البداية، تردد النهاية، المدة، التوقيت]
const PHRASES = [
  [[1800, 2500, .11, 0], [2700, 2100, .09, .15], [2000, 2900, .14, .29], [2400, 1700, .16, .47]],
  [[2300, 2300, .07, 0], [2900, 2200, .1, .11], [2000, 2600, .08, .25], [3000, 2400, .08, .36], [1900, 2500, .18, .49]],
  [[1600, 2400, .15, 0], [2500, 2800, .08, .2], [2200, 1800, .12, .32]],
  [[2600, 3100, .06, 0], [2600, 3100, .06, .09], [2400, 1900, .11, .2], [2100, 2700, .1, .37], [2700, 2000, .2, .52]],
];
let recording: AudioBuffer | null = null, asked = false;
function loadRecording() {
  if (asked) return;
  asked = true;
  fetch(`${import.meta.env.BASE_URL}sounds/bulbul.mp3`)
    .then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then(data => ac!.decodeAudioData(data))
    .then(buf => { recording = buf; })
    .catch(() => { /* نبقى على التغريد المولّد */ });
}

/** يشغّل تغريدة ويرجّع مدتها بالثواني */
function bulbul(t: number): number {
  if (recording) {
    const src = ac!.createBufferSource();
    src.buffer = recording; src.connect(bus.ambient); src.start(t);
    return recording.duration;
  }
  const phrase = PHRASES[Math.floor(Math.random() * PHRASES.length)];
  const pitch = 0.95 + Math.random() * 0.1;
  const times = Math.random() < 0.5 ? 2 : 1;
  for (let k = 0; k < times; k++) {
    for (const [from, to, dur, at] of phrase) {
      const s = t + k * 0.85 + at;
      note('ambient', from * pitch, s, dur, 0.11, 'sine', to * pitch);
      note('ambient', from * pitch * 2, s, dur, 0.012, 'sine', to * pitch * 2);
    }
  }
  return times * 0.85;
}

let step = 0, nextNote = 0, nextBird = 0;
function schedule() {
  if (!ac || ac.state !== 'running') return;
  loadRecording();
  const now = ac.currentTime;
  if (nextNote < now) nextNote = now + 0.05;
  while (nextNote < now + 0.5) {
    if (level('music') > 0) playUnit(step, nextNote);
    step++; nextNote += UNIT;
  }
  if (now > nextBird) {
    const len = level('ambient') > 0 ? bulbul(now + 0.05) : 0;
    nextBird = now + len + 2.5 + Math.random() * 4;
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
