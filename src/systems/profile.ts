import { accountCloudBox } from './cloud';
// الإعدادات (زر الترس ⚙️) + البروفايل: اسم اللاعب · ID من 8 أرقام · صورة من الاستوديو مع قص وتكبير
import { NAME_CHANGE_GEMS, NAME_FREE_DAYS } from '../config';
import { getPref, setPref, playClick, type Channel } from './audio';
import { QUALITY_NAMES, QUALITY_ORDER, getQuality } from './weather';

type Stored = { name: string; nameAt: number; avatar: string; localId: string };
type Social = { getMe(): Promise<{ id: string; friend_code: string; name: string }>; setName(n: string): Promise<void>; setAvatar(url: string | null): Promise<void>; setFrame(frame: number): Promise<void>; configured: boolean };
export type ProfileHooks = {
  social: Social;
  gems: () => number;
  spendGems: (n: number) => boolean;   // يخصم ويعرض رسالة إذا الجواهر ما تكفي
  message: (t: string, ms?: number) => void;
  badges: () => { level: number; pct: number; farm: number; harvests: number; coins: number; chickens: number; cattle: number; hunted: number; complete: number } | null;
  quality: () => ReturnType<typeof getQuality>;
  onQuality: (q: ReturnType<typeof getQuality>) => void;
  onSave: () => void;
  onChange: () => void;                // بعد خصم جواهر (تحديث الواجهة والحفظ)
};

const KEY = 'iraqi-farm-life-profile-v1';
const NAME_KEY = 'iraqi-farm-life-chat-name-v1';   // نفس مفتاح اسم الدردشة
const DAY = 86400000;
const FRAME_NEED_SQL = 'انحفظ عندك، بس حتى يبين للباقين شغّل ملف supabase/frames.sql بـ Supabase.';
const AV_NEED_SQL = 'انحفظت عندك، بس حتى تبين لأصدقائك شغّل ملف supabase/avatars.sql بـ Supabase.';

/** نسخة مصغّرة 96×96 تنرفع للسيرفر حتى تظهر بالدردشة */
function thumb(dataUrl: string, size = 96): Promise<string> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d')!.drawImage(i, 0, 0, size, size); res(c.toDataURL('image/jpeg', 0.75)); };
    i.onerror = () => rej(new Error('img')); i.src = dataUrl;
  });
}

// ID محلي عشوائي من 8 أرقام (يُستعمل إذا ماكو اتصال). الأرقام من crypto حتى كل لاعب يطلع رقمه مختلف تماماً.
function randomId(): string {
  const a = new Uint32Array(2); crypto.getRandomValues(a);
  const n = 10000000 + Number((BigInt(a[0]) * 4294967296n + BigInt(a[1])) % 90000000n);
  return String(n);
}
function load(): Stored {
  let s: Partial<Stored> = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Stored>; } catch { s = {}; }
  let name = typeof s.name === 'string' ? s.name : '';
  if (!name) { try { name = localStorage.getItem(NAME_KEY) || ''; } catch { name = ''; } }
  return { name: name || 'مزارع', nameAt: Number(s.nameAt) || 0, avatar: typeof s.avatar === 'string' ? s.avatar : '', localId: /^\d{8}$/.test(String(s.localId)) ? String(s.localId) : randomId() };
}
let data = load();
function persist(): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}
persist();

const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
};
const btn = (text: string, cls: string, fn: () => void) => { const b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

// ---------- قص الصورة ----------
const VIEW = 300, R = 130, OUT = 256;
function loadBitmap(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { res(img); };   // المتصفحات الحديثة تلف الصورة حسب EXIF تلقائياً
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src = url;
  });
}
function openCropper(img: HTMLImageElement, done: (dataUrl: string | null) => void) {
  const wrap = mk('div', 'pf-crop'); wrap.dir = 'rtl';
  const box = mk('div', 'pf-cropbox');
  box.appendChild(mk('b', '', '✂️ اضبط الصورة'));
  box.appendChild(mk('small', '', 'اسحب الصورة لتحريكها · كبّر بالسلايدر أو بإصبعين'));
  const cv = mk('canvas'); cv.width = VIEW; cv.height = VIEW;
  const g = cv.getContext('2d')!;
  const zoom = mk('input'); zoom.type = 'range'; zoom.min = '0'; zoom.max = '100'; zoom.value = '0';
  const row = mk('div', 'pf-croprow');
  box.append(cv, zoom, row); wrap.appendChild(box); document.body.appendChild(wrap);

  const iw = img.naturalWidth, ih = img.naturalHeight;
  const minS = (2 * R) / Math.min(iw, ih), maxS = minS * 5;
  let s = minS, ox = VIEW / 2, oy = VIEW / 2;
  const clamp = () => {
    s = Math.max(minS, Math.min(maxS, s));
    const hw = (iw * s) / 2, hh = (ih * s) / 2, c = VIEW / 2;
    ox = Math.max(c + R - hw, Math.min(c - R + hw, ox));
    oy = Math.max(c + R - hh, Math.min(c - R + hh, oy));
  };
  const draw = () => {
    clamp();
    g.clearRect(0, 0, VIEW, VIEW);
    g.fillStyle = '#111'; g.fillRect(0, 0, VIEW, VIEW);
    g.drawImage(img, ox - (iw * s) / 2, oy - (ih * s) / 2, iw * s, ih * s);
    g.save(); g.fillStyle = 'rgba(0,0,0,.62)'; g.beginPath();
    g.rect(0, 0, VIEW, VIEW); g.arc(VIEW / 2, VIEW / 2, R, 0, Math.PI * 2);
    g.fill('evenodd'); g.restore();
    g.strokeStyle = '#ffd54a'; g.lineWidth = 2; g.beginPath(); g.arc(VIEW / 2, VIEW / 2, R, 0, Math.PI * 2); g.stroke();
  };
  zoom.addEventListener('input', () => { s = minS + (maxS - minS) * (Number(zoom.value) / 100); draw(); });
  const syncZoom = () => { zoom.value = String(Math.round(((s - minS) / (maxS - minS)) * 100)); };

  const ptrs = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * VIEW, y: ((e.clientY - r.top) / r.height) * VIEW }; };
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, pos(e)); pinch = 0; });
  cv.addEventListener('pointermove', e => {
    const old = ptrs.get(e.pointerId); if (!old) return;
    const p = pos(e); ptrs.set(e.pointerId, p);
    if (ptrs.size === 1) { ox += p.x - old.x; oy += p.y - old.y; }
    else if (ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) s *= d / pinch; pinch = d;
    }
    draw(); syncZoom();
  });
  const up = (e: PointerEvent) => { ptrs.delete(e.pointerId); pinch = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); s *= e.deltaY < 0 ? 1.06 : 0.94; draw(); syncZoom(); }, { passive: false });

  const close = (v: string | null) => { wrap.remove(); URL.revokeObjectURL(img.src); done(v); };
  row.append(
    btn('✅ حفظ الصورة', 'pf-ok', () => {
      const out = mk('canvas'); out.width = OUT; out.height = OUT;
      const o = out.getContext('2d')!; const k = OUT / (2 * R);
      const left = ox - (iw * s) / 2 - (VIEW / 2 - R), top = oy - (ih * s) / 2 - (VIEW / 2 - R);
      o.fillStyle = '#fff'; o.fillRect(0, 0, OUT, OUT);
      o.drawImage(img, left * k, top * k, iw * s * k, ih * s * k);
      close(out.toDataURL('image/jpeg', 0.86));
    }),
    btn('❌ إلغاء', 'pf-cancel', () => close(null))
  );
  draw();
}

// ---------- صور جاهزة (بدون صورة شخصية) ----------
const READY: [string, string][] = [['👨‍🌾', '#3f8f4f'], ['👩‍🌾', '#c0603a'], ['🧔', '#2f78a8'], ['👳', '#8a5ab0'], ['🧕', '#b84a72'], ['🐄', '#5b8f8a'], ['🐓', '#d08a1e'], ['🌴', '#2e7d6b'], ['🚜', '#a8462f'], ['🦅', '#4a5a78']];
// شخصيات كرتونية جاهزة (public/avatars)
const PEOPLE = ['boy', 'girl', 'boy-glasses', 'farmer-boy', 'farmer-girl', 'girl-long', 'shemagh-red', 'hajji', 'hijab-pink', 'hijab-purple'];
const personUrl = (n: string) => `${import.meta.env.BASE_URL}avatars/${n}.jpg`;
/** نحوّل الصورة الجاهزة إلى data URL حتى تنحفظ وتنرفع مثل صورة الاستوديو */
function imageAvatar(src: string): Promise<string> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = OUT; c.getContext('2d')!.drawImage(i, 0, 0, OUT, OUT); res(c.toDataURL('image/jpeg', 0.86)); };
    i.onerror = () => rej(new Error('img')); i.src = src;
  });
}
function emojiAvatar(emoji: string, color: string): string {
  const c = mk('canvas'); c.width = c.height = OUT;
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, OUT, OUT);
  g.font = '150px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, OUT / 2, OUT / 2 + 10);
  return c.toDataURL('image/jpeg', 0.86);
}

// ---------- الإطارات (تنفتح باللفل) والأوسمة ----------
const FRAMES: { name: string; level: number }[] = [
  { name: 'خشبي', level: 1 },
  { name: 'أخضر', level: 10 },
  { name: 'فضي', level: 25 },
  { name: 'ذهبي', level: 50 },
  { name: 'أسطوري', level: 80 }
];
const FRAME_KEY = 'iraqi-farm-life-frame';
type BadgeData = NonNullable<ReturnType<ProfileHooks['badges']>>;
// [أيقونة، اسم، المصدر، المطلوب، الشرح]
type Goal = [string, string, keyof BadgeData, number, string];
const ACHIEVEMENTS: Goal[] = [
  ['🌾', 'محاصيل وفيرة', 'harvests', 100, 'احصد 100 مرة'], ['🐄', 'مربي مواشي', 'cattle', 5, 'ربّي 5 من البقر أو الماعز'],
  ['🐔', 'مربي دجاج', 'chickens', 5, 'ربّي 5 دجاجات'], ['🏠', 'مطور المزرعة', 'farm', 80, 'طوّر المزرعة 80%'], ['🐺', 'صياد ماهر', 'hunted', 100, 'اصطاد 100 من الخنازير والضباع والذياب']
];
const TITLES: Goal[] = [
  ['🌱', 'فلاح', 'level', 1, 'لفل 1'], ['🐗', 'صياد', 'level', 20, 'لفل 20'], ['🏆', 'مثابر', 'level', 35, 'لفل 35'],
  ['🏚️', 'هامور', 'level', 50, 'لفل 50'], ['👑', 'شيخ المزرعة', 'level', 75, 'لفل 75'], ['🦁', 'أسطورة', 'level', 100, 'لفل 100'],
  ['🐎', 'فارس الريف', 'level', 150, 'لفل 150'], ['🌴', 'سيد النخيل', 'level', 200, 'لفل 200'], ['🚜', 'باشا الفلاحين', 'level', 250, 'لفل 250'],
  ['🦅', 'صقر الرافدين', 'level', 300, 'لفل 300'], ['⚔️', 'أمير المزرعة', 'level', 350, 'لفل 350'], ['🏰', 'سلطان الريف', 'level', 400, 'لفل 400'],
  ['🌟', 'إمبراطور المزارع', 'level', 450, 'لفل 450'], ['🤴', 'ملك اللعبة', 'level', 500, 'لفل 500'],
  ['💰', 'مليونير', 'coins', 100000000, 'اجمع 100 مليون عملة'],
  ['💎', 'ملك الجواهر', 'complete', 1, 'كمّل كل التطويرات واشتري كل الحيوانات']
];
const TITLE_KEY = 'iraqi-farm-life-title';
const DAYS_KEY = 'iraqi-farm-life-playdays';
/** اللقب اللي يطلع: المختار إذا مفتوح، وإلا أعلى لقب مفتوح */
function pickTitle(stats: BadgeData | null): Goal {
  const has = (g: Goal) => !!stats && stats[g[2]] >= g[3];
  let picked = '';
  try { picked = localStorage.getItem(TITLE_KEY) ?? ''; } catch { /* ignore */ }
  return TITLES.find(g => g[1] === picked && has(g)) ?? [...TITLES].reverse().find(has) ?? TITLES[0];
}
export const titleText = (stats: ReturnType<ProfileHooks['badges']>) => { const t = pickTitle(stats); return `${t[0]} ${t[1]}`; };
/** أيام اللعب الحقيقية: ينحسب كل تاريخ مرة وحدة */
function playDays(): number {
  const today = new Date().toDateString();
  let d = { last: '', n: 0 };
  try { d = { ...d, ...JSON.parse(localStorage.getItem(DAYS_KEY) ?? '{}') }; } catch { /* ignore */ }
  if (d.last !== today) { d = { last: today, n: d.n + 1 }; try { localStorage.setItem(DAYS_KEY, JSON.stringify(d)); } catch { /* ignore */ } }
  return d.n;
}

// ---------- لوحة الإعدادات ----------
export function initProfile(h: ProfileHooks) {
  const panel = mk('div', 'st-wrap hidden'); panel.id = 'settings'; panel.dir = 'rtl';
  document.body.appendChild(panel);
  const close = () => panel.classList.add('hidden');
  panel.addEventListener('click', e => { if (e.target === panel) close(); });
  let tab: 'sound' | 'gfx' | 'account' | 'link' = 'sound';
  let renaming = false;
  playDays();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) playDays(); });
  let noteEl: HTMLElement;
  const say = (t: string) => { noteEl.textContent = t; if (t) setTimeout(() => { if (noteEl.textContent === t) noteEl.textContent = ''; }, 3500); };

  const setAvatarEl = (el: HTMLElement) => {
    el.textContent = ''; el.style.backgroundImage = '';
    if (data.avatar) el.style.backgroundImage = `url(${data.avatar})`; else el.textContent = '👤';
  };
  function useAvatar(url: string) {
    const old = data.avatar;
    data.avatar = url;
    if (!persist()) { data.avatar = old; return say('ما كدرت أحفظ الصورة (مساحة الجهاز).'); }
    render(); h.onSave(); say(url ? 'تم تغيير الصورة ✅' : 'صرت بدون صورة ✅');
    if (!h.social.configured) return;
    const sent = url ? thumb(url).then(t => h.social.setAvatar(t)) : h.social.setAvatar(null);
    void sent.catch(() => say(AV_NEED_SQL));
  }
  function photoSheet(pick: () => void) {
    const wrap = mk('div', 'st-sheet'), box = mk('div', 'st-sheetbox');
    const shut = () => wrap.remove();
    wrap.addEventListener('click', e => { if (e.target === wrap) shut(); });
    const grid = mk('div', 'st-ready');
    for (const n of PEOPLE) {
      const b = btn('', 'st-person', () => { shut(); void imageAvatar(personUrl(n)).then(useAvatar).catch(() => say('ما انفتحت الشخصية، تأكد من الإنترنت.')); });
      b.style.backgroundImage = `url(${personUrl(n)})`; b.setAttribute('aria-label', 'شخصية جاهزة'); grid.appendChild(b);
    }
    for (const [emoji, color] of READY) {
      const b = btn(emoji, '', () => { shut(); useAvatar(emojiAvatar(emoji, color)); });
      b.style.background = color; grid.appendChild(b);
    }
    box.append(mk('b', '', 'صورة الحساب'), btn('🖼️ اختار من الاستوديو', 'st-opt green', () => { shut(); pick(); }), mk('small', '', 'أو اختار شخصية جاهزة'), grid);
    if (data.avatar) box.appendChild(btn('👤 بدون صورة', 'st-opt', () => { shut(); useAvatar(''); }));
    box.appendChild(btn('إلغاء', 'st-opt', shut));
    wrap.appendChild(box); panel.querySelector('.st-modal')!.appendChild(wrap);
  }
  const freeIn = () => Math.max(0, Math.ceil((data.nameAt + NAME_FREE_DAYS * DAY - Date.now()) / DAY));
  const isFree = () => data.nameAt === 0 || Date.now() - data.nameAt >= NAME_FREE_DAYS * DAY;

  function render() {
    const oldScroll = panel.querySelector('.st-body')?.scrollTop ?? 0;
    panel.textContent = '';
    const modal = mk('div', 'st-modal');
    const head = mk('div', 'st-head');
    const acc = tab === 'account';
    head.append(mk('b', '', acc ? 'حساب اللاعب' : 'الإعدادات'), btn('✕', 'st-x', () => { if (acc) { tab = 'sound'; renaming = false; render(); } else close(); }));
    const tabs = mk('div', 'st-tabs');
    for (const [id, icon, label] of [['sound', '🔊', 'الصوت'], ['gfx', '🎨', 'الرسوميات'], ['account', '👤', 'حساب اللاعب'], ['link', '🔗', 'الربط']] as const) {
      const t = btn('', id === tab ? 'on' : '', () => { tab = id; render(); });
      t.append(mk('span', '', icon), mk('small', '', label));
      tabs.appendChild(t);
    }
    noteEl = mk('div', 'st-note');
    const body = mk('div', 'st-body');
    const foot = mk('div', 'st-foot');
    foot.appendChild(btn('💾 حفظ اللعبة', 'st-save', () => { h.onSave(); say('تم الحفظ ✅'); }));
    modal.append(head, ...(acc ? [] : [tabs]), body, noteEl, foot);
    if (acc) modal.classList.add('acc');
    panel.appendChild(modal);

    if (tab === 'sound') {
      const rows: [Channel, string, string][] = [['master', '🔊', 'الصوت العام'], ['music', '🎵', 'الموسيقى'], ['sfx', '💥', 'المؤثرات'], ['ambient', '🐦', 'أصوات الطبيعة']];
      for (const [c, icon, label] of rows) {
        const p = getPref(c);
        const r = mk('div', 'st-sound' + (p.on ? '' : ' off'));
        const sw = btn(p.on ? icon : '🔇', 'st-mute', () => { setPref(c, { on: !getPref(c).on }); render(); });
        sw.setAttribute('aria-label', (p.on ? 'كتم ' : 'تشغيل ') + label);
        const pct = mk('output', '', p.on ? `${Math.round(p.v * 100)}%` : 'مكتوم');
        const sl = mk('input'); sl.type = 'range'; sl.min = '0'; sl.max = '100'; sl.value = String(Math.round(p.v * 100));
        sl.setAttribute('aria-label', label);
        const fill = () => sl.style.setProperty('--p', sl.value + '%');
        fill();
        sl.addEventListener('input', () => {
          setPref(c, { v: Number(sl.value) / 100, on: true }); fill();
          r.classList.remove('off'); sw.textContent = icon; pct.textContent = sl.value + '%';
        });
        sl.addEventListener('change', () => { if (c === 'sfx' || c === 'master') playClick(); });
        r.append(sw, mk('b', '', label), pct, sl);
        body.appendChild(r);
      }
    } else if (tab === 'gfx') {
      const info = { low: 'أسرع، يناسب الأجهزة الضعيفة', medium: 'توازن بين الشكل والسرعة', high: 'أحلى شكل، يحتاج جهاز قوي' };
      for (const q of QUALITY_ORDER) {
        const on = q === h.quality();
        const b = btn('', 'st-q' + (on ? ' on' : ''), () => h.onQuality(q));
        b.append(mk('b', '', QUALITY_NAMES[q]), mk('small', '', info[q]), mk('i', '', on ? '✓' : ''));
        body.appendChild(b);
      }
      body.appendChild(mk('small', 'pf-hint', 'تغيير الرسوميات يعيد تحميل اللعبة.'));
    } else if (tab === 'account') {
    // --- البروفايل ---
    const stats = h.badges();
    const lvl = stats?.level ?? 1;
    let saved = 0;
    try { saved = Number(localStorage.getItem(FRAME_KEY)) || 0; } catch { /* ignore */ }
    const frame = FRAMES[saved] && FRAMES[saved].level <= lvl ? saved : 0;
    const card = mk('div', 'st-hero');
    const av = mk('button', 'pf-avatar'); av.type = 'button'; setAvatarEl(av);
    av.appendChild(mk('i', 'pf-cam', '📷'));
    const file = mk('input'); file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
    av.addEventListener('click', () => photoSheet(() => file.click()));
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; file.value = ''; if (!f) return;
      try {
        const img = await loadBitmap(f);
        openCropper(img, url => {
          if (!url) return;
          useAvatar(url);
        });
      } catch { say('هذي الصورة ما انفتحت، جرّب صورة ثانية.'); }
    });
    const who = mk('div', 'pf-who');
    const nameB = mk('b', 'pf-name', data.name);
    const idRow = mk('div', 'pf-idrow');
    const idB = mk('span', 'pf-id', data.localId);
    idRow.append(mk('small', '', 'ID'), idB, btn('📋', 'pf-copy', () => {
      try { void navigator.clipboard.writeText(idB.textContent || ''); say('تم نسخ الـ ID ✅'); } catch { say('انسخه يدوياً'); }
    }));
    who.append(nameB, idRow);
    const ring = mk('div', 'st-ring r' + frame); ring.appendChild(av);
    const nameRow = mk('div', 'st-name');
    const pen = btn('✏️', '', () => { renaming = !renaming; render(); }); pen.setAttribute('aria-label', 'تعديل الاسم');
    nameRow.append(nameB, pen);
    const bar = mk('div', 'st-lv'), track = mk('div'), fill = mk('i'); fill.style.width = `${stats?.pct ?? 0}%`;
    track.append(fill, mk('small', '', `${stats?.pct ?? 0}%`)); bar.append(mk('b', '', String(lvl)), track);
    who.textContent = ''; who.append(nameRow, idRow, bar);
    card.append(ring, who, file);
    body.appendChild(card);

    // الـ ID الحقيقي من السيرفر (نفس رقم الأصدقاء)
    if (h.social.configured) void h.social.getMe().then(p => { if (p.friend_code) idB.textContent = p.friend_code; }).catch(() => { /* بدون اتصال: نعرض الرقم المحلي */ });

    // --- تغيير الاسم ---
    const nb = mk('div', 'fr-box');
    nb.appendChild(mk('div', 'fr-lbl', '✏️ اسم اللاعب'));
    const row = mk('div', 'fr-row');
    const inp = mk('input'); inp.type = 'text'; inp.maxLength = 16; inp.value = data.name; inp.placeholder = 'اسمك';
    const free = isFree();
    const go = btn(free ? 'تغيير مجاني' : `تغيير بـ ${NAME_CHANGE_GEMS} 💎`, 'fr-act', async () => {
      const n = inp.value.trim().replace(/\s+/g, ' ');
      if (n.length < 2) return say('الاسم لازم حرفين على الأقل.');
      if (n === data.name) return say('هذا نفس اسمك الحالي.');
      const isF = isFree();
      if (!isF && h.gems() < NAME_CHANGE_GEMS) { h.spendGems(NAME_CHANGE_GEMS); return; }   // يعرض رسالة «جواهرك ما تكفي»
      if (!isF && !confirm(`تغيير الاسم الآن يكلّف ${NAME_CHANGE_GEMS} جوهرة. تكمل؟`)) return;
      try { if (h.social.configured) await h.social.setName(n); }
      catch { return say('ما كدرت أغيّر الاسم بالسيرفر، تأكد من الإنترنت وجرّب مرة ثانية.'); }
      if (!isF && !h.spendGems(NAME_CHANGE_GEMS)) return;
      data.name = n; data.nameAt = Date.now(); persist();
      try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ }
      h.onChange(); render(); say('تم تغيير الاسم ✅');
    });
    row.append(inp, go); nb.appendChild(row);
    nb.appendChild(mk('small', 'pf-hint', free ? `التغيير المجاني متاح الآن. بعده كل ${NAME_FREE_DAYS} يوم مرة مجاناً، أو بأي وقت بـ ${NAME_CHANGE_GEMS} جوهرة.` : `التغيير المجاني الجاي بعد ${freeIn()} يوم — أو غيّره الآن بـ ${NAME_CHANGE_GEMS} جوهرة (عندك ${h.gems()}).`));
    if (renaming) body.appendChild(nb);

    const days = mk('div', 'st-days'); days.append(mk('span', '', '🔥'), mk('small', '', 'أيام اللعب'), mk('b', '', String(playDays())));
    body.appendChild(days);

    const has = (g: Goal) => !!stats && stats[g[2]] >= g[3];
    const section = (title: string) => { const box = mk('div', 'st-sec'); box.appendChild(mk('h4', '', title)); body.appendChild(box); return box; };

    const fr = section('إطار الصورة'), frames = mk('div', 'st-frames');
    FRAMES.forEach((f, i) => {
      const open = lvl >= f.level;
      const b = btn('', (i === frame ? 'on' : '') + (open ? '' : ' lock'), () => {
        if (!open) return say(`إطار ${f.name} ينفتح بلفل ${f.level} 🔒`);
        try { localStorage.setItem(FRAME_KEY, String(i)); } catch { /* ignore */ }
        render();
        if (h.social.configured) void h.social.setFrame(i).catch(() => say(FRAME_NEED_SQL));
      });
      b.setAttribute('aria-label', 'إطار ' + f.name);
      b.appendChild(mk('i', 'r' + i, open ? '' : '🔒')); frames.appendChild(b);
    });
    fr.appendChild(frames);

    const ach = section('إنجازاتي'), aGrid = mk('div', 'st-medals five');
    for (const g of ACHIEVEMENTS) {
      const b = btn('', has(g) ? '' : 'lock', () => say(has(g) ? `إنجاز ${g[1]} 🎉` : `${g[1]}: ${g[4]}`));
      b.append(mk('span', '', g[0]), mk('small', '', g[1])); aGrid.appendChild(b);
    }
    ach.appendChild(aGrid);

    const current = pickTitle(stats);
    const tit = section('ألقابي');
    tit.appendChild(mk('div', 'st-current', `${current[0]} ${current[1]}`));
    const tGrid = mk('div', 'st-medals');
    for (const g of TITLES) {
      const open = has(g);
      const b = btn('', g === current ? 'on' : open ? '' : 'lock', () => {
        if (!open) return say(`لقب ${g[1]} ينفتح: ${g[4]} 🔒`);
        try { localStorage.setItem(TITLE_KEY, g[1]); } catch { /* ignore */ }
        render();
      });
      b.append(mk('span', '', g[0]), mk('small', '', g[1]), mk('em', '', open ? 'مفتوح' : '🔒 مغلق')); tGrid.appendChild(b);
    }
    tit.appendChild(tGrid);

    }
    if (tab === 'link') body.appendChild(accountCloudBox());
    body.scrollTop = oldScroll;
  }

  // مزامنة صورتك وإطارك مع السيرفر (حتى يشوفهم الباقين بالعام والأصدقاء والترتيب)
  function syncLook() {
    if (!h.social.configured) return;
    if (data.avatar) void thumb(data.avatar).then(t => h.social.setAvatar(t)).catch(() => { /* ignore */ });
    let f: string | null = null;
    try { f = localStorage.getItem(FRAME_KEY); } catch { /* ignore */ }
    if (f !== null && FRAMES[Number(f)]) void h.social.setFrame(Number(f)).catch(() => { /* ignore */ });
  }
  setTimeout(syncLook, 6000);

  return {
    open() {
      panel.classList.remove('hidden'); render();
      syncLook();   // إذا اخترت الصورة أو الإطار قبل تشغيل ملف SQL
    },
    get name() { return data.name; },
    get avatar() { return data.avatar; }
  };
}
