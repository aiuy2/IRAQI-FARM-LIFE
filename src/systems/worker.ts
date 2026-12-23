import * as THREE from 'three';

/** 👷 العامل: يشتغل لوحده بالمزرعة (حصاد · سقي · علف · استلام بيض وحليب) ما عدا تشغيل المضخة.
 *  ينام بالجربايه تحت السقيفة، ومن توصل يمّه يطلع نايم وبي مواقف مضحكة. */

export const WORKER_PRICE_GEMS = 1500;
/** مكان استراحة العامل (جربايه + سقيفة) — داخل المزرعة بالزاوية الغربية */
export const REST = new THREE.Vector3(-40, 0, -22);

type Pen = 'coop' | 'goatpen' | 'cowpen';
export type WorkerOps = {
  ripe(): { x: number; z: number }[];
  thirsty(): { x: number; z: number }[];
  harvestAt(x: number, z: number): string | null;
  waterAt(x: number, z: number): string | null;
  penTask(): { pen: Pen; kind: 'feed' | 'collect' } | null;
  penSpot(pen: Pen): { x: number; z: number };
  doPen(pen: Pen, kind: 'feed' | 'collect', x: number, z: number): string | null;
  blocked(x: number, z: number, fx: number, fz: number): boolean;
  say(text: string): void;
  money(): number;
  pay(n: number): boolean;
};
export type WorkerSave = { owned: boolean; helper?: boolean };
export const HELPER_PRICE_GEMS = 3000;
type Kind = 'harvest' | 'water' | 'feed' | 'collect' | 'visit' | 'wake';
/** ما يحتاجه كل عامل من زميله */
export type Partner = {
  owned: boolean; asleep: boolean; pos: THREE.Vector3; taskKey: string;
  say(t: string, secs?: number): void; nudge(): void; tea(): void; hire(): void;
};

const VISIT_LINES = [
  'ها عمي؟ گاعد تتفرج وأني أشتغل؟ 👀', 'چم دقيقة استراحة يمّك... لا تگول لأحد 🤫', 'ظهري طگ! ما تزيد الراتب؟ 💎',
  'إجيت أطمّن عليك... وأشرد من البقرة 🐄', 'ما عندك چاي؟ ريگي نشف ☕'
];
const NEED_HELP = 'ما ألحگ على الشغل! عندي شاغول ابن عمتي يفيدك 😅';
const HELPER_VISIT = [
  'عمي، ابن خالي نايم وأني أشتغل! 😤', 'أني أحسن منه، بس لا تگله 😎', 'ضيّعت المنجل... ولگيته بإيدي 🤦',
  'أكو غدا لو بس شغل؟ 🍛', 'هاي الماعز عضّت دشداشتي 🐐'
];
const QUARRELS: [string, string][] = [
  ['شاغول! هاي النخلة إلي 😠', 'اسمك مكتوب عليها؟ 🤨'], ['إنت تشتغل لو تتمشى؟', 'أتمشى وأشتغل، مو مثلك تنام 😏'],
  ['وين المنجل مالتي؟!', 'يم مخدتك... مثل كل يوم 😂'], ['گول لعمتي تعلّمك الشغل', 'عمتك هي أمي! احترم نفسك 😂']
];
const WAKE_PARTNER = ['گوم ولك! الشغل ينتظر 💦', 'اصحى يا ابن العمة، المعلم إجه! 😱', 'گوم، الغدا وصل! ...چذبت عليك 😂'];

const SLEEP_LINES = [
  'خررررر... زززز 😴', 'يمّه... الطماطة تلاحقني! 🍅', 'لا لا... هذا مو چاي، هذا ماي الجريان! 🫖',
  'شوية بعد... خمس دقايق بس...', 'الراتب جواهر؟! ...يا سلام 💎', 'هاي الماعز تدري بيّ... 🐐',
  'أبو الدجاج... ارجع البيضة! 🥚', 'زززز... خلّي النخلة تنزل التمر بنفسها... 🌴', 'حلمت إني مدير المزرعة 😎... وصحيت!',
  'خررر... فششش... خررر...', 'والله ما سرقت التمر... هاي النملة! 🐜'
];
const WAKE_LINES = [
  'شـ... شنو؟! الصبح؟! 😵', 'ليش صحيتني؟! كنت أحلم بصحن تمن وقيمة 🍛', 'هاا؟! جاي أشتغل جاي... 🥱',
  'الله يهديك! توّني غمّضت عيني 😤', 'حاضر حاضر... أنا شغيل مو بطال 🫡'
];
const WORK_LINES = [
  'شغل شغل... والراتب بالجواهر 💎', 'هاي النخلة أطول مني... وأنا أحسن منها 😎', 'الطماطة جاهزة، وانت نايم؟! 😏',
  'يا ربي شكد هالمزرعة كبيرة! 😮‍💨', 'أبو الجواهر... لا تنسى الچاي ☕', 'ماعز ماعز... ما أحب ماعزكم 🐐😒',
  'أنا وين وهذا الرجال الي يتفرج وين؟ 👀', 'الله يعطيني العافية 💪'
];
const TEA_LINES = ['الله يخليك أبو الذوق! ☕', 'چاي دبش! صار عندي طاقة 💪', 'هذا الي يسوّيه شغيل مرتاح! 😍'];
const TIRED_LINES = ['آه ظهري... أريد أنام شوية 🥱', 'تعبت والله! رايح للجربايه 🛏️'];

const rand = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function bubbleTex(text: string, bg = '#fffbe6', fg = '#222', big = false) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.strokeStyle = '#6b4a2b'; g.lineWidth = 6;
  const r = 28, w = 500, h = 110, x = 6, y = 6;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(236, y + h); g.lineTo(256, 154); g.lineTo(276, y + h); g.fill(); g.stroke();
  g.fillStyle = bg; g.fillRect(242, y + h - 4, 28, 8);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  let size = big ? 52 : 40;
  g.font = `bold ${size}px sans-serif`;
  while (g.measureText(text).width > 470 && size > 20) { size -= 2; g.font = `bold ${size}px sans-serif`; }
  g.fillText(text, 256, 62);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeSprite(w: number) {
  const m = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const s = new THREE.Sprite(m); s.scale.set(w, w * 160 / 512, 1); s.renderOrder = 20; s.visible = false; return s;
}
function weaveTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a07a45'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#6d4f27'; g.lineWidth = 3;
  for (let i = 0; i <= 64; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); }
  g.strokeStyle = '#c9a56a'; g.lineWidth = 1.5;
  for (let i = 4; i <= 64; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function blanketTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b3472f'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#f0d9a5'; for (let i = 0; i < 64; i += 16) g.fillRect(0, i, 64, 5);
  g.fillStyle = '#2f5d7a'; for (let i = 8; i < 64; i += 16) g.fillRect(0, i, 64, 3);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createWorker(scene: THREE.Scene, ops: WorkerOps, saved?: Partial<WorkerSave>, helper = false) {
  let owned = !!(helper ? saved?.helper : saved?.owned);
  const OFF = helper ? -1.15 : 0;   // شاغول ينام على حصيرة يم الجربايه
  let partner: Partner | null = null, onBuyHelper: (() => boolean) | null = null;
  let script: { t: number; fn: () => void }[] = [], visitT = 45 + Math.random() * 45 + (helper ? 40 : 0), quarrelT = 20, stayT = 0;
  const M = (color: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const box = (p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  const cyl = (p: THREE.Object3D, rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  const ball = (p: THREE.Object3D, r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o;
  };

  // ================= الجربايه + السقيفة =================
  const rest = new THREE.Group(); rest.position.copy(REST); rest.visible = owned; if (!helper) scene.add(rest);
  const wood = M(0x6b4423, 0.9), woodL = M(0x8a5a2f, 0.9), tin = M(0x9aa3a8, 0.45), palm = M(0x6f8a3a, 1);
  // الجربايه: 4 أرجل + إطار + مشبك حبل
  const cot = new THREE.Group(); rest.add(cot);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(cot, 0.06, 0.05, 0.62, wood, sx * 0.5, 0.31, sz * 0.98, 7);
  box(cot, 1.12, 0.07, 2.12, wood, 0, 0.64, 0);
  const weave = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.03, 2.0), new THREE.MeshStandardMaterial({ map: weaveTex(), roughness: 1 }));
  weave.position.y = 0.69; cot.add(weave);
  box(cot, 0.96, 0.1, 1.9, M(0xdbcfae, 1), 0, 0.77, 0);                       // فراش
  box(cot, 0.62, 0.12, 0.34, M(0xf4efe0, 1), 0, 0.88, -0.78);                 // مخدة
  // السقيفة: 4 أعمدة + سقف صفيح مائل + سعف على الأطراف
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(rest, 0.08, 0.09, 3.5 + (sz > 0 ? -0.24 : 0), wood, sx * 1.35, (3.5 + (sz > 0 ? -0.24 : 0)) / 2, sz * 1.4, 7);
  const roof = new THREE.Group(); roof.position.set(0, 3.45, 0); roof.rotation.x = 0.07; rest.add(roof);
  for (let i = -3; i <= 3; i++) { const sheet = box(roof, 0.42, 0.045, 3.4, tin, i * 0.4, (i % 2) * 0.03, 0); sheet.rotation.z = 0; }
  box(roof, 3.0, 0.07, 0.1, woodL, 0, -0.05, 1.65); box(roof, 3.0, 0.07, 0.1, woodL, 0, -0.05, -1.65);
  for (let i = -5; i <= 5; i++) { const f = box(roof, 0.28, 0.03, 0.8, palm, i * 0.28, -0.04, -1.85); f.rotation.x = 0.5; const f2 = box(roof, 0.28, 0.03, 0.8, palm, i * 0.28, -0.04, 1.85); f2.rotation.x = -0.5; }
  // فانوس معلّق + قوري وكاسة چاي + نعال + حبّ ماي
  const lantern = new THREE.Group(); lantern.position.set(1.2, 3.0, 1.3); rest.add(lantern);
  cyl(lantern, 0.07, 0.07, 0.2, M(0x222222), 0, 0, 0, 8);
  const glow = ball(lantern, 0.07, new THREE.MeshBasicMaterial({ color: 0xffd36b }), 0, 0, 0); glow.scale.set(1, 1.3, 1);
  const lamp = new THREE.PointLight(0xffc766, 0.0, 7); lamp.position.set(0, 0, 0); lantern.add(lamp);
  const table = new THREE.Group(); table.position.set(1.85, 0, 0.1); rest.add(table);
  cyl(table, 0.3, 0.3, 0.04, woodL, 0, 0.42, 0, 12); for (const a of [0, 2.1, 4.2]) cyl(table, 0.025, 0.025, 0.42, wood, Math.cos(a) * 0.2, 0.21, Math.sin(a) * 0.2, 5);
  const pot = new THREE.Group(); pot.position.set(-0.08, 0.44, 0); table.add(pot);
  cyl(pot, 0.07, 0.09, 0.14, M(0xc0392b, 0.4), 0, 0.07, 0, 12); cyl(pot, 0.045, 0.07, 0.09, M(0xc0392b, 0.4), 0, 0.185, 0, 12);
  cyl(table, 0.03, 0.025, 0.06, M(0xd9a441, 0.3), 0.16, 0.47, 0.05, 8);          // استكان
  const steam = Array.from({ length: 3 }, (_, i) => { const s = ball(table, 0.03, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }), -0.08, 0.7, 0); (s as any).ph = i / 3; return s; });
  box(rest, 0.1, 0.03, 0.26, M(0xe4b021, 0.7), -0.85, 0.02, 1.35).rotation.y = 0.5; box(rest, 0.1, 0.03, 0.26, M(0xe4b021, 0.7), -0.62, 0.02, 1.5).rotation.y = -0.2;   // نعال
  const jar = new THREE.Group(); jar.position.set(-1.9, 0, -0.8); rest.add(jar);
  cyl(jar, 0.2, 0.28, 0.6, M(0x9b5a33, 0.8), 0, 0.3, 0, 14); cyl(jar, 0.12, 0.2, 0.14, M(0x9b5a33, 0.8), 0, 0.67, 0, 14);
  // قطة تنام على طرف الجربايه
  const cat = new THREE.Group(); cat.position.set(0.12, 0.96, 0.9); rest.add(cat);
  ball(cat, 0.14, M(0xd9873a, 0.9), 0, 0.04, 0, 1.3, 0.8, 1); ball(cat, 0.08, M(0xd9873a, 0.9), 0.17, 0.08, 0.02);
  const catZ = makeSprite(0.6); rest.add(catZ); catZ.position.set(0.3, 1.45, 0.9); catZ.material.map = bubbleTex('مياو.. zzz', '#fff', '#444'); catZ.visible = false;

  const label = makeSprite(4.2); label.material.map = bubbleTex('🛖 استراحة العامل', '#fff3c4', '#3a2410', true); label.position.set(0, 5.3, 0); label.visible = true; rest.add(label);
  // ================= الشخصية =================
  const w = new THREE.Group(); w.visible = owned; scene.add(w);
  const skin = M(0xa87048, 0.75), shirt = M(helper ? 0x2f6fb0 : 0x7a8f4a, 0.95), pants = M(0x4a4a52), hatM = M(helper ? 0xc0392b : 0xe2c46b, 1), dark = M(0x1c1512), boot = M(0x3a2a1a);
  const legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.11, 0.92, 0); w.add(hip);
    cyl(hip, 0.085, 0.07, 0.9, pants, 0, -0.45, 0, 8); box(hip, 0.13, 0.08, 0.26, boot, 0, -0.93, 0.05); return hip;
  });
  const torso = new THREE.Group(); w.add(torso);
  const body = cyl(torso, 0.2, 0.25, 0.62, shirt, 0, 1.22, 0, 12); body.scale.z = 0.75;
  box(torso, 0.5, 0.06, 0.2, M(0x5a3a22), 0, 0.93, 0);
  const arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 0.29, 1.46, 0); torso.add(sh);
    cyl(sh, 0.07, 0.06, 0.62, shirt, 0, -0.31, 0, 8); ball(sh, 0.06, skin, 0, -0.66, 0); return sh;
  });
  cyl(torso, 0.07, 0.08, 0.12, skin, 0, 1.58, 0, 8);
  const head = new THREE.Group(); head.position.set(0, 1.78, 0); torso.add(head);
  ball(head, 0.17, skin, 0, 0, 0, 0.92, 1.1, 0.96);
  for (const s of [-1, 1]) { ball(head, 0.03, M(0xf4efe8), s * 0.058, 0.03, 0.148, 1.2, 0.8, 0.5); ball(head, 0.016, dark, s * 0.058, 0.03, 0.165); box(head, 0.07, 0.016, 0.02, dark, s * 0.06, 0.075, 0.155); }
  ball(head, 0.06, dark, 0, -0.06, 0.15, 1.8, 0.4, 0.5);   // شارب كبير
  // قبعة قش
  cyl(head, 0.34, 0.34, 0.025, hatM, 0, 0.15, 0, 20); cyl(head, 0.15, 0.17, 0.14, hatM, 0, 0.22, 0, 14); cyl(head, 0.151, 0.171, 0.03, M(0xb23a2a), 0, 0.17, 0, 14);
  const bubble = makeSprite(2.4); bubble.position.set(0, 2.9, 0); w.add(bubble);
  const status = makeSprite(0.9); status.position.set(0, 2.45, 0); w.add(status);
  const zzz = makeSprite(1.0); zzz.material.map = bubbleTex('Z z z', '#e8f1ff', '#335', true); zzz.position.set(0, 1.9, 0); w.add(zzz);
  zzz.visible = false;

  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 2), M(0x8c2f39, 1)); if (helper) scene.add(bed);

  // ================= المنطق =================
  type St = 'sleep' | 'toTask' | 'work' | 'toBed' | 'idle';
  let st: St = 'sleep';
  let task: { kind: Kind; x: number; z: number; pen?: Pen } | null = null;
  const pos = new THREE.Vector3(REST.x + OFF, 0, REST.z + (helper ? 2.2 : 0)), moveV = new THREE.Vector3();
  let path: { x: number; z: number }[] | null | undefined;   // undefined = لازم نحسبه
  let walkT = 0;
  let workClock = 0, sleepClock = 0, thinkT = 0, workT = 0, speechT = 3, bubbleT = 0, phase = 0, idleT = 0, teaT = 0, quiet = 0;
  const skip = new Map<string, number>();   // أهداف فشل بالوصول إليها (نتجاهلها شوية)
  const WORK_MAX = 150, SLEEP_MIN = 45;
  if (owned) sleepClock = 999;   // لو انحفظ مشترى: ينشل بسرعة إذا انت بعيد
  const bedPos = () => new THREE.Vector3(REST.x + OFF, 0, REST.z + 2.2);   // يوقف بنهاية الجربايه قبل ما ينام

  const say = (t: string, secs = 3.2, bg = '#fffbe6') => { bubble.material.map = bubbleTex(t, bg); bubble.material.needsUpdate = true; bubble.visible = true; bubbleT = secs; };
  const setStatus = (e: string) => { status.material.map = bubbleTex(e, '#ffffffcc', '#111', true); status.material.needsUpdate = true; status.visible = !!e; };

  const toBed = () => { st = 'toBed'; task = null; path = undefined; walkT = 0; setStatus('🛏️'); };
  const fallAsleep = () => { st = 'sleep'; sleepClock = 0; workClock = 0; setStatus(''); };
  function wake(byPlayer: boolean) {
    if (st !== 'sleep') return;
    const b = bedPos(); pos.set(b.x, 0, b.z);   // ينزل يم الجربايه مو بنصها
    if (byPlayer) { say(rand(WAKE_LINES), 3.6, '#ffe0e0'); sleepClock = SLEEP_MIN; st = 'idle'; workClock = WORK_MAX * 0.4; }
    else { st = 'idle'; workClock = 0; say('صباح الخير... أو مساء الخير... مدري 🥱', 3); }
  }
  const key = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`;
  function pickTask() {
    const now = performance.now() / 1000;
    const free = <T extends { x: number; z: number }>(a: T[]) => a.filter(t => (skip.get(key(t.x, t.z)) ?? 0) < now && partner?.taskKey !== key(t.x, t.z));
    const near = <T extends { x: number; z: number }>(a: T[]) => a.sort((p, q) => Math.hypot(p.x - pos.x, p.z - pos.z) - Math.hypot(q.x - pos.x, q.z - pos.z))[0];
    const pt = ops.penTask();
    const r = near(free(ops.ripe()));
    if (r) return { kind: 'harvest' as const, x: r.x, z: r.z };
    if (pt && (skip.get('pen' + pt.pen + pt.kind) ?? 0) < now && partner?.taskKey !== 'pen' + pt.pen) { const s = ops.penSpot(pt.pen); return { kind: pt.kind, x: s.x, z: s.z, pen: pt.pen }; }
    const th = near(free(ops.thirsty()));
    if (th) return { kind: 'water' as const, x: th.x, z: th.z };
    return null;
  }
  /** يسمح بالطلعة من الجربايه بس ما يسمح بالدخول إلها */
  function canGo(nx: number, nz: number, x: number, z: number) {
    if (Math.abs(nx) > 46 || Math.abs(nz) > 46 || ops.blocked(nx, nz, x, z)) return false;
    return !blocksRest(nx, nz, 0.35) || blocksRest(x, z, 0.35);
  }
  /** بحث عن طريق (BFS) لأقرب نقطة تبعد عن الهدف مسافة reach أو أقل؛ null يعني ماكو طريق */
  function findPath(tx: number, tz: number, reach: number) {
    const C = 0.5, N = 200, sx = pos.x, sz = pos.z;
    const id = (i: number, j: number) => (i + N) * (2 * N + 1) + j + N;
    const prev = new Map<number, number>([[id(0, 0), -1]]);
    const q: [number, number][] = [[0, 0]];
    for (let h = 0; h < q.length; h++) {
      const [i, j] = q[h], x = sx + i * C, z = sz + j * C;
      if (Math.hypot(tx - x, tz - z) <= reach) {
        const out: { x: number; z: number }[] = [];
        for (let k = id(i, j); prev.get(k)! >= 0; k = prev.get(k)!)
          out.push({ x: sx + (Math.floor(k / (2 * N + 1)) - N) * C, z: sz + (k % (2 * N + 1) - N) * C });
        return out.reverse();
      }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = i + di, b = j + dj, k = id(a, b);
        if (Math.abs(a) > N || Math.abs(b) > N || prev.has(k) || !canGo(sx + a * C, sz + b * C, x, z)) continue;
        if (di && dj && (!canGo(sx + a * C, z, x, z) || !canGo(x, sz + b * C, x, z))) continue;   // لا يقص الزوايا
        prev.set(k, id(i, j)); q.push([a, b]);
      }
    }
    return null;
  }
  /** يمشي على الطريق؛ يرجع true إذا تحرك فعلاً */
  function follow(dt: number, speed: number) {
    let left = speed * dt, moved = false;
    while (path && path.length && left > 0) {
      const n = path[0], dx = n.x - pos.x, dz = n.z - pos.z, d = Math.hypot(dx, dz);
      if (d < 1e-4) { path.shift(); continue; }
      const sp = Math.min(d, left), nx = pos.x + dx / d * sp, nz = pos.z + dz / d * sp;
      if (!canGo(nx, nz, pos.x, pos.z)) { path = undefined; break; }   // تغير شي بالمزرعة: نحسب الطريق من جديد
      pos.x = nx; pos.z = nz; moveV.set(dx / d, 0, dz / d); left -= sp; moved = true;
      if (sp >= d) path.shift();
    }
    return moved;
  }
  /** الجربايه والسقيفة عائق صلب للاعب والعامل */
  const blocksRest = (x: number, z: number, r: number) => owned && Math.abs(x - REST.x) < 0.62 + r && Math.abs(z - REST.z) < 1.1 + r;

  const face = (dt: number) => { const ang = Math.atan2(moveV.x, moveV.z); w.rotation.y += Math.atan2(Math.sin(ang - w.rotation.y), Math.cos(ang - w.rotation.y)) * Math.min(1, dt * 10); };

  function update(dt: number, player: THREE.Vector3, time01: number) {
    rest.visible = owned; w.visible = bed.visible = owned; if (!owned) return;
    bed.position.set(REST.x + OFF, 0.05, REST.z);
    visitT -= dt; quarrelT -= dt;
    if (script.length && (script[0].t -= dt) <= 0) script.shift()!.fn();
    // يتعاركون من يتلاگون
    const p = partner;
    if (!helper && p?.owned && !p.asleep && st !== 'sleep' && quarrelT <= 0 && !script.length && pos.distanceTo(p.pos) < 4) {
      const [a, b] = rand(QUARRELS); say(a, 3); script.push({ t: 2.5, fn: () => p.say(b, 3.5) }); quarrelT = 30;
    }
    phase += dt; speechT -= dt; teaT = Math.max(0, teaT - dt);
    const glowOn = time01 < 0.28 || time01 > 0.72;
    lamp.intensity += ((glowOn ? 1.6 : 0) - lamp.intensity) * Math.min(1, dt * 2);
    steam.forEach((s: any) => { s.ph = (s.ph + dt * 0.5) % 1; s.position.y = 0.55 + s.ph * 0.45; (s.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - s.ph); });
    const dPlayer = Math.hypot(player.x - REST.x, player.z - REST.z);
    const speed = teaT > 0 ? 4.6 : 3.1;
    let walking = false;

    if (bubbleT > 0) { bubbleT -= dt; if (bubbleT <= 0) bubble.visible = false; }

    if (st === 'sleep') {
      sleepClock += dt;
      // ينام فوق الجربايه (مستلقي)
      w.position.set(REST.x + OFF, helper ? 0.3 : 0.86, REST.z + 0.95); w.rotation.set(-Math.PI / 2, 0, 0, 'YXZ'); w.rotation.y = 0;
      torso.rotation.set(0, 0, 0); head.rotation.set(0.1, 0, 0.35);
      arms[0].rotation.set(0, 0, 0.15 + Math.sin(phase * 1.2) * 0.02); arms[1].rotation.set(0.6, 0, -0.4);   // يد على بطنه
      legs[0].rotation.set(0, 0, 0.0); legs[1].rotation.set(-0.15, 0, 0.15);   // رجل مطلعة
      const breath = 1 + Math.sin(phase * 2) * 0.03; body.scale.set(breath, 1, 0.75 * breath);
      zzz.visible = true; zzz.position.set(0, 0.95 + (helper ? 0.4 : 0), 0.85 + Math.sin(phase * 1.5) * 0.1); bubble.position.set(0, 0.95, 1.75); zzz.scale.setScalar(0.9 + 0.2 * Math.sin(phase * 2));
      catZ.visible = dPlayer < 6; status.visible = false;
      if (dPlayer < 6 && speechT <= 0 && bubbleT <= 0) { say(rand(SLEEP_LINES), 3.8, '#e8f1ff'); speechT = 5 + Math.random() * 3; }
      if (dPlayer >= 6) bubble.visible = false;
      if (sleepClock > SLEEP_MIN * 1.6 && dPlayer > 9) wake(false);   // ينشل لحاله بعد ما يرتاح (وانت بعيد)
      return;
    }
    // صاحي
    zzz.visible = false; catZ.visible = false; bubble.position.set(0, 2.9, 0); w.rotation.set(0, w.rotation.y, 0); body.scale.set(1, 1, 0.75);
    head.rotation.set(0, 0, 0); torso.position.set(0, 0, 0); torso.rotation.set(0, 0, 0);
    workClock += dt;

    if (st === 'idle') {
      thinkT -= dt; idleT += dt; w.position.set(pos.x, 0, pos.z);
      if (workClock > WORK_MAX) { say(rand(TIRED_LINES), 3); toBed(); }
      else if (thinkT <= 0) {
        thinkT = 1.2;
        const goVisit = visitT <= 0, goWake = !goVisit && !!partner?.owned && partner.asleep && Math.random() < 0.08;
        if (goVisit || goWake) {
          const g = goVisit ? player : bedPos();
          task = { kind: goVisit ? 'visit' : 'wake', x: goVisit ? g.x : partner!.pos.x, z: goVisit ? g.z : REST.z + 1.9 };
          if (goVisit) visitT = 90 + Math.random() * 60;
          st = 'toTask'; path = undefined; walkT = 0; idleT = 0; setStatus(goVisit ? '🏃' : '💦'); return;
        }
        const t = pickTask();
        if (t) { task = t; st = 'toTask'; path = undefined; walkT = 0; idleT = 0; setStatus(t.kind === 'harvest' ? '🧺' : t.kind === 'water' ? '💧' : t.kind === 'feed' ? '🌾' : '🥚'); if (speechT <= 0 && dPlayer < 12) { say(rand(WORK_LINES), 3); speechT = 12; } }
        else if (idleT > 6) { toBed(); say('ما اكو شغل... أروح أنام 😌', 3); }
      }
    } else if (st === 'toTask' && task) {
      const reach = task.kind === 'harvest' || task.kind === 'water' ? 2.2 : 1.8;
      walkT += dt;
      // يلحگك وين ما تروح
      if (task.kind === 'visit' && Math.hypot(player.x - task.x, player.z - task.z) > 3) { task.x = player.x; task.z = player.z; path = undefined; }
      if (Math.hypot(task.x - pos.x, task.z - pos.z) <= reach) {
        st = 'work'; workT = 0; stayT = 0;
        if (task.kind === 'visit') { say(helper ? rand(HELPER_VISIT) : partner?.owned ? rand(VISIT_LINES) : NEED_HELP, 5); stayT = 5; }
        if (task.kind === 'wake') { say(rand(WAKE_PARTNER), 3); const q = partner; script.push({ t: 1.5, fn: () => q?.nudge() }); }
      }
      else {
        if (path === undefined) path = findPath(task.x, task.z, reach);
        if (path === null || walkT > 60) { skip.set(task.pen ? 'pen' + task.pen + task.kind : key(task.x, task.z), performance.now() / 1000 + 40); st = 'idle'; task = null; thinkT = 0.3; setStatus(''); }
        else walking = follow(dt, speed);
      }
      if (walking) face(dt);
    } else if (st === 'work' && task) {
      workT += dt;
      if (task.kind === 'visit' || task.kind === 'wake') {
        const q = task.kind === 'visit' ? player : task;
        w.rotation.y = Math.atan2(q.x - pos.x, q.z - pos.z); w.position.set(pos.x, 0, pos.z);
        if (workT >= Math.max(stayT, 2)) { task = null; st = 'idle'; thinkT = 0.2; setStatus(''); }
        return;
      }
      const dur = task.kind === 'water' ? 2.0 : 2.4;
      const ang = Math.atan2(task.x - pos.x, task.z - pos.z); w.rotation.y += Math.atan2(Math.sin(ang - w.rotation.y), Math.cos(ang - w.rotation.y)) * Math.min(1, dt * 8);
      const k = Math.sin(Math.min(1, workT / dur) * Math.PI);
      torso.rotation.x = 0.9 * k; torso.position.set(0, 1 - Math.cos(0.9 * k) - 0.1 * k, -Math.sin(0.9 * k));
      arms[0].rotation.x = -1.2 * k + Math.sin(workT * 12) * 0.2 * k; arms[1].rotation.x = -1.2 * k - Math.sin(workT * 12) * 0.2 * k;
      for (const l of legs) l.rotation.x = -0.35 * k;
      if (workT >= dur) {
        let m: string | null = null;
        if (task.kind === 'harvest') m = ops.harvestAt(pos.x, pos.z);
        else if (task.kind === 'water') m = ops.waterAt(pos.x, pos.z);
        else if (task.pen) m = ops.doPen(task.pen, task.kind as 'feed' | 'collect', pos.x, pos.z);
        if (!m) skip.set(task.pen ? 'pen' + task.pen + task.kind : key(task.x, task.z), performance.now() / 1000 + 40);
        else ops.say('👷 العامل: ' + m);
        task = null; st = 'idle'; thinkT = 0.2; idleT = 0; setStatus('');
      }
      w.position.set(pos.x, 0, pos.z);
      return;
    } else if (st === 'toBed') {
      const bp = bedPos(); walkT += dt;
      if (path === undefined) path = findPath(bp.x, bp.z, 0.6);
      if (path && path.length) { walking = follow(dt, speed); if (walking) face(dt); }
      if (path === null || (path && !path.length) || walkT > 60) { pos.set(REST.x, 0, REST.z); fallAsleep(); return; }
    }
    // مشية
    if (walking) {
      const s = Math.sin(phase * 9) * 0.7;
      legs[0].rotation.x = s; legs[1].rotation.x = -s; arms[0].rotation.x = -s * 0.8; arms[1].rotation.x = s * 0.8;
      torso.position.y = Math.abs(Math.sin(phase * 9)) * 0.03;
    } else if (st !== 'work') { legs[0].rotation.x = legs[1].rotation.x = 0; arms[0].rotation.x = arms[1].rotation.x = Math.sin(phase * 1.5) * 0.04; }
    w.position.set(pos.x, 0, pos.z);
  }

  // ================= واجهة العامل (زر صحّيه / چاي / بطاقة الشراء) =================
  const css = document.createElement('style');
  css.textContent = `
  #workerBox{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(28px,env(safe-area-inset-bottom)) + 230px);display:flex;gap:8px;z-index:30;direction:rtl}
  #workerBox.hidden{display:none}
  #workerBox button{padding:10px 14px;border-radius:14px;border:2px solid rgba(255,255,255,.6);background:rgba(60,35,15,.9);color:#fff;font-size:15px;font-weight:bold}
  #workerCard{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:60;display:flex;align-items:center;justify-content:center;direction:rtl}
  #workerCard.hidden{display:none}
  #workerCard .wc{width:min(88vw,360px);background:linear-gradient(#5a3a1c,#3a2410);border:3px solid #d9a441;border-radius:20px;padding:18px;color:#fff;text-align:center;box-shadow:0 10px 40px #000a}
  #workerCard h2{margin:0 0 6px;font-size:22px} #workerCard p{margin:6px 0;font-size:14px;line-height:1.6;opacity:.95}
  #workerCard .wbtn{margin-top:10px;width:100%;padding:13px;border-radius:14px;border:0;font-size:17px;font-weight:bold;background:#7b3fe4;color:#fff}
  #workerCard .wbtn.off{background:#555}
  #workerCard .wx{margin-top:8px;background:transparent;border:0;color:#ffd;font-size:14px}`;
  if (!helper) document.head.appendChild(css);
  const boxEl = document.createElement('div'); boxEl.id = 'workerBox'; boxEl.className = 'hidden';
  boxEl.innerHTML = '<button data-w="wake">🥱 صحّيه</button><button data-w="tea">☕ چاي (1,000)</button>';
  if (!helper) document.body.appendChild(boxEl);
  const card = document.createElement('div'); card.id = 'workerCard'; card.className = 'hidden'; if (!helper) document.body.appendChild(card);
  let onBuy: (() => boolean) | null = null;
  let goto: (() => void) | null = null;
  function openCard(gems: number) {
    card.classList.remove('hidden');
    card.innerHTML = `<div class="wc"><div style="font-size:54px">👷</div><h2>العامل الشغيل</h2>
      <p>يشتغل عنك بالمزرعة كلها: يحصد <b>النخيل والحمضيات والخضروات</b>، يسقيها من الخزان، ويطعم <b>الدجاج والماعز والبقر</b> ويستلم البيض والحليب.<br>ما يشغّل المضخة (هذي شغلتك 😉).</p>
      <p>🛖 ينام بالجربايه تحت السقيفة، ولو وصلت يمّه وهو نايم... شوف شنو يصير 😂</p>
      ${owned ? '<p style="color:#9f9"><b>✅ عندك عامل شغّال</b></p><button class="wbtn" id="wGo" style="background:#2e7d32">📍 خذني للجربايه</button>' : `<button class="wbtn ${gems >= WORKER_PRICE_GEMS ? '' : 'off'}" id="wBuy">اشتري العامل · ${WORKER_PRICE_GEMS.toLocaleString('en-US')} 💎</button>`}
      ${!owned ? '' : partner?.owned ? '<p style="color:#9f9"><b>✅ وشاغول ابن عمته ويّاه</b></p>' : `<hr><p>👨‍🌾 <b>شاغول ابن عمته</b><br>يشتغل ويّاه، يصحّيه من ينام، ويتعارك ويّاه 😂</p><button class="wbtn ${gems >= HELPER_PRICE_GEMS ? '' : 'off'}" id="wBuy2">اشتري شاغول · ${HELPER_PRICE_GEMS.toLocaleString('en-US')} 💎</button>`}
      <button class="wx" id="wClose">إغلاق</button></div>`;
    card.querySelector('#wClose')!.addEventListener('click', () => card.classList.add('hidden'));
    card.querySelector('#wGo')?.addEventListener('click', () => { card.classList.add('hidden'); goto?.(); });
    card.querySelector('#wBuy2')?.addEventListener('click', () => { if (onBuyHelper?.()) card.classList.add('hidden'); });
    card.querySelector('#wBuy')?.addEventListener('click', () => { if (onBuy?.()) card.classList.add('hidden'); });
  }
  card.addEventListener('pointerdown', e => { if (e.target === card) card.classList.add('hidden'); });
  boxEl.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.w === 'wake') { partner?.nudge(); if (st === 'sleep') wake(true); else say('أنا صاحي أشتغل! 😤', 2.5); }
    if (b.dataset.w === 'tea') {
      if (!ops.pay(1000)) return ops.say('رصيدك ما يكفي للچاي ☕');
      teaT = 90; partner?.tea(); if (st === 'sleep') wake(true); say(rand(TEA_LINES), 3.5, '#e6ffe6');
    }
  });

  function showButtons(player: THREE.Vector3) {
    const near = !helper && owned && Math.hypot(player.x - REST.x, player.z - REST.z) < 4.5;
    boxEl.classList.toggle('hidden', !near);
  }

  return {
    get asleep() { return st === 'sleep'; },
    pos,
    get taskKey() { return !owned || !task ? '' : task.pen ? 'pen' + task.pen : key(task.x, task.z); },
    say(t: string, secs = 3.2) { say(t, secs); },
    nudge() { if (owned && st === 'sleep') { wake(true); } },
    tea() { teaT = 90; },
    setPartner(q: Partner) { partner = q; },
    setBuyHelperHandler(fn: () => boolean) { onBuyHelper = fn; },
    /** الترحيب بالعامل الجديد */
    welcome() {
      const q = partner!; if (st === 'sleep') wake(false);
      script = [
        { t: 1, fn: () => say('هلا بيك شاغول! نورت المزرعة 🤗', 3.5) },
        { t: 3.5, fn: () => q.say('هلا ابن خالي! بعدك تنام بالشغل؟ 😏', 3.5) },
        { t: 3.5, fn: () => say('هاا؟! منو گالك؟ عمتي؟ 😳', 3) },
        { t: 3, fn: () => q.say('يلا نشتغل، وأني المسؤول 😎', 3.5) },
        { t: 3.5, fn: () => say('مسؤول؟! روح جيب چاي أول ☕', 3.5) }
      ];
    },
    get owned() { return owned; },
    get state() { return st; },
    update(dt: number, player: THREE.Vector3, time01: number) { update(dt, player, time01); showButtons(player); },
    blocks: blocksRest,
    /** يربط شراء العامل: fn ترجع true إذا نجح الشراء (وتخصم الجواهر) */
    /** نقل الجربايه والسقيفة لمكان جديد (من قائمة النقل) */
    moveTo(x: number, z: number) { REST.set(x, 0, z); rest.position.set(x, 0, z); path = undefined; if (st === 'sleep') pos.set(x, 0, z); },
    setBuyHandler(fn: () => boolean) { onBuy = fn; },
    setGotoHandler(fn: () => void) { goto = fn; },
    openCard,
    /** يُستدعى بعد الشراء الناجح */
    hire() {
      owned = true; path = undefined; rest.visible = w.visible = true; if (helper) { pos.set(REST.x + OFF, 0, REST.z + 2.2); st = 'idle'; return; }
      pos.set(REST.x, 0, REST.z); fallAsleep(); goto?.();
      ops.say('👷 وصل العامل! ... وطبعاً أول شي نام من التعب 😂 اقترب من الجربايه وشوفه');
    },
    serialize(): WorkerSave { return { owned }; }
  };
}
