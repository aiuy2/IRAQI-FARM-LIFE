// نظام الصوت: عام + موسيقى + مؤثرات + أجواء. كل الأصوات مولّدة بالكود (بدون ملفات)
export type Channel = 'master' | 'music' | 'sfx' | 'ambient';
type Prefs = Record<Channel, { v: number; on: boolean }>;
const KEY = 'iraqi-farm-life-audio-v2';
const CHANNELS: Channel[] = ['master', 'music', 'sfx', 'ambient'];
const prefs: Prefs = { master: { v: 0.17, on: true }, music: { v: 0.24, on: true }, sfx: { v: 0.28, on: true }, ambient: { v: 0.33, on: true } };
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

// فيديوهات الشاشة تتبع "الصوت العام" و"المؤثرات"
const videos = new Set<HTMLVideoElement>();
const videoVolume = () => level('master') * level('sfx');
export function bindVideo(v: HTMLVideoElement) { videos.add(v); v.volume = videoVolume(); }

export const getPref = (c: Channel) => ({ ...prefs[c] });
export function setPref(c: Channel, p: Partial<{ v: number; on: boolean }>) {
  Object.assign(prefs[c], p);
  videos.forEach(v => { v.volume = videoVolume(); });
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

// لحن خاص باللعبة (public/sounds/music.mp3)، يتكرر بدون توقف
let musicAsked = false;
let musicGain: GainNode | null = null; // للدخول التدريجي وخفض الموسيقى وقت تغريد البلبل
function loadMusic() {
  if (musicAsked) return;
  musicAsked = true;
  fetch(`${import.meta.env.BASE_URL}sounds/music.mp3`)
    .then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then(data => ac!.decodeAudioData(data))
    .then(buf => {
      const src = ac!.createBufferSource();
      musicGain = ac!.createGain();
      musicGain.gain.setValueAtTime(0, ac!.currentTime);
      musicGain.gain.linearRampToValueAtTime(1, ac!.currentTime + 4);
      musicGain.connect(bus.music);
      src.buffer = buf; src.loop = true; src.connect(musicGain); src.start();
    })
    .catch(() => { musicAsked = false; });
}

// صوت الزراعة: حفر بالتراب، بعدين نثر البذور، بعدين تغطية التراب
function soil(t: number, dur: number, freq: number, vol: number, type: BiquadFilterType = 'bandpass') {
  const buf = ac!.createBuffer(1, Math.ceil(ac!.sampleRate * dur), ac!.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (0.4 + 0.6 * Math.random()) * (1 - i / d.length);
  const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), g = ac!.createGain();
  src.buffer = buf; f.type = type; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(bus.sfx);
  src.start(t);
}
export function playPlant() {
  if (!audioCtx()) return;
  const t = ac!.currentTime + 0.05;
  for (const at of [0, 0.32]) { soil(t + at, 0.22, 900, 2.2); soil(t + at, 0.14, 250, 2.5, 'lowpass'); } // حفر
  for (let i = 0; i < 14; i++) soil(t + 0.68 + i * 0.028 + Math.random() * 0.02, 0.018, 3500 + Math.random() * 2500, 1.8); // بذور
  for (const at of [1.18, 1.38]) { soil(t + at, 0.12, 400, 2.8, 'lowpass'); note('sfx', 130, t + at, 0.1, 0.5, 'sine', 70); } // طبطبة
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

let nextBird = 0;
function schedule() {
  if (!ac || ac.state !== 'running') return;
  loadRecording();
  loadMusic();
  const now = ac.currentTime;
  if (now > nextBird) {
    const len = level('ambient') > 0 ? bulbul(now + 0.05) : 0;
    if (len && musicGain && now > 0) {
      musicGain.gain.setTargetAtTime(0.55, now, 0.3);
      musicGain.gain.setTargetAtTime(1, now + len + 0.2, 0.8);
    }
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
