import * as THREE from 'three';
import { TOWER_LOOKS } from './towerLevels';

/**
 * برج القنص 🎯
 * - برج عالي بالمزرعة (الجدار الغربي) بغرفة فوق بأربع شبابيك.
 * - السلاح (قناصة) ما يطلع إلا لمن اللاعب يصعد لفوق.
 * - من فوق: يشتري علبة 20 طلقة بالعملة، يفتح السكوب ويصيد حيوانات برية (خنزير · ذيب · واوي) برّه السور.
 * - إصابات واقعية: راس = قتل فوري · صدر/رقبة = إصابة بالغة (يركض شوية ويطيح) · بطن/كفل = متوسطة (تحتاج طلقة ثانية) · رجل = يعرج.
 */

export type HuntSave = { ammo: number; mag: number; kills: Record<string, number> };
type Kind = 'pig' | 'wolf' | 'jackal';
type ZoneName = 'head' | 'neck' | 'vital' | 'body' | 'leg';

// ====================================================================
//  الإعدادات (غيّر الأرقام هنا حتى تضبط اللعبة)
// ====================================================================
export const TOWER = { x: -40.5, z: 10, floor: 6.85 };
const CFG = {
  boxRounds: 20,          // عدد الطلقات بالعلبة
  boxPrice: 6000,         // سعر العلبة (د.ع)
  maxAmmo: 100,           // أكثر عدد طلقات يشيلها اللاعب
  magSize: 5,             // سعة المخزن
  boltTime: 1.25,         // ثواني بين طلقة وطلقة (سحب الترباس)
  reloadBase: 0.7, reloadPerRound: 0.45,
  zoom: [3, 6, 10],       // مستويات التكبير
  hFov: 60,               // الزاوية الأفقية بدون تكبير (درجة)
  maxYaw: 0.75, minPitch: -0.6, maxPitch: 0.4,
  sway: 0.0013,           // اهتزاز اليد (راديان)
  breathTime: 3.5,        // مدة حبس النفس
  corpseTime: 2.5,        // ثواني تبقى الجثة قبل ما تختفي
  rewardOn: true          // مكافأة مالية على كل حيوان مقتول (اجعلها false لإلغائها)
};
const SPEC: Record<Kind, { ar: string; emoji: string; hp: number; walk: number; run: number; reward: number; fatal: number; fatalSec: [number, number] }> = {
  pig:    { ar: 'الخنزير البري', emoji: '🐗', hp: 120, walk: 1.0, run: 6.8, reward: 5000, fatal: 0.70, fatalSec: [6, 11] },
  wolf:   { ar: 'الذيب',         emoji: '🐺', hp: 65,  walk: 1.3, run: 9.0, reward: 8000, fatal: 0.92, fatalSec: [3, 6] },
  jackal: { ar: 'الواوي',        emoji: '🦊', hp: 40,  walk: 1.2, run: 8.0, reward: 3500, fatal: 0.95, fatalSec: [2.5, 5] }
};
const POP: Kind[] = ['wolf', 'wolf', 'pig', 'pig', 'pig', 'jackal', 'jackal'];   // العدد الكلي للحيوانات البرية
// مناطق الحيوانات البرية (برّه السور): [x0, x1, z0, z1]
const ZONES: [number, number, number, number][] = [[-125, -57, -70, 38], [-45, 60, -100, -58]];
// السلم: x نسبة لمركز البرج (برّه حافة السطح، مقابل فتحة الدرابزين) · العتبات كل 36 سم
const LAD = { x: 2.62, behind: 0.33, r0: 0.4, pitch: 0.36, steps: 18 };
// التحكم بالسكوب: gain = سرعة السحب · accel = تسارع خفيف للسحبة السريعة · smooth = نعومة الحركة (أكبر = أسرع استجابة)
const AIM = { gain: 1.3, accel: 0.45, smooth: 20, zoomSmooth: 14 };
const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ====================================================================
//  المجسمات
// ====================================================================
const mats = new Map<number, THREE.MeshStandardMaterial>();
const M = (c: number, rough = 0.9) => { const k = c * 10 + Math.round(rough * 9); let m = mats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough }); mats.set(k, m); } return m; };
const GBOX = new THREE.BoxGeometry(1, 1, 1);
const GSPH = new THREE.SphereGeometry(1, 12, 10);
const GCYL = new THREE.CylinderGeometry(1, 1, 1, 8);
const GCONE = new THREE.ConeGeometry(1, 1, 6);
const GPYR = new THREE.ConeGeometry(1, 1, 4);
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, shadow = false) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m); return m;
}
const bx = (p: THREE.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number, rough = 0.95) => put(p, GBOX, M(c, rough), x, y, z, w, h, d, true);

/** البرج: عمود لبن + سطح + غرفة بأربع شبابيك + سلم حديد */
function buildTower(lv = 0) {
  const g = new THREE.Group(); g.position.set(TOWER.x, 0, TOWER.z);
  const LK = TOWER_LOOKS[Math.max(0, Math.min(TOWER_LOOKS.length - 1, lv))];
  const brick = LK.body, brickD = LK.belt, stone = LK.base, wood = LK.trim, roofC = LK.roof, steel = 0x4b4f55;
  const GOLD = new THREE.MeshStandardMaterial({ color: 0xe0b341, metalness: 0.8, roughness: 0.32 });
  const GLOW = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffc860, emissiveIntensity: 1.2, roughness: 0.4 });
  const goldBx = (w: number, h: number, d: number, x: number, y: number, z: number) => put(g, GBOX, GOLD, x, y, z, w, h, d, true);
  const F = TOWER.floor;
  bx(g, 3.9, 0.35, 3.9, stone, 0, 0.17, 0);                     // أساس
  bx(g, 3.2, F - 0.45, 3.2, brick, 0, 0.35 + (F - 0.45) / 2, 0); // الجسم
  for (const y of [1.6, 3.2, 4.8]) bx(g, 3.32, 0.12, 3.32, brickD, 0, y, 0);   // أحزمة
  if (LK.plinth) { bx(g, 4.5, 0.22, 4.5, stone, -0.3, 0.11, 0); bx(g, 4.1, 0.2, 4.1, brickD, -0.1, 0.45, 0); }   // قاعدة أعرض (ما توصل السلم بالجهة الشرقية)
  if (LK.buttress) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {   // دعامات الزوايا + تيجان
    const mat = LK.gold ? GOLD : M(brickD);
    bx(g, 0.42, F - 0.5, 0.42, brick, sx * 1.62, 0.35 + (F - 0.5) / 2, sz * 1.62);
    put(g, GBOX, mat, sx * 1.62, F - 0.12, sz * 1.62, 0.56, 0.16, 0.56, true);
  }
  if (LK.medals) for (const y of [2.4, 4.4]) {   // ميداليات معينة على الجدران (غير الشرقي)
    for (const sz of [-1, 1]) { const m = goldBx(0.8, 0.8, 0.06, 0, y, sz * 1.63); m.rotation.z = Math.PI / 4; }
    const m = goldBx(0.06, 0.8, 0.8, -1.63, y, 0); m.rotation.x = Math.PI / 4;
  }
  if (LK.gold) for (const y of [0.9, 5.9]) put(g, GBOX, GOLD, 0, y, 0, 3.36, 0.1, 3.36, true);   // أحزمة ذهبية
  for (const s of [-1, 1]) for (const y of [2.4, 4.0, 5.6]) { bx(g, 0.14, 0.6, 0.34, 0x2a1d12, 1.65, y, s * 0.9); bx(g, 0.34, 0.6, 0.14, 0x2a1d12, s * 0.9, y, 1.65); bx(g, 0.34, 0.6, 0.14, 0x2a1d12, s * 0.9, y, -1.65); }   // فتحات ضيّقة
  // سطح الغرفة (مع فتحة السلم بالجهة الشرقية)
  const DH = 2.5, dy = F - 0.12;
  bx(g, 2 * DH, 0.25, 2 * DH, 0x6e5a40, 0, dy, 0);
  // درابزين حول السطح
  const post = (x: number, z: number) => bx(g, 0.07, 0.9, 0.07, wood, x, F + 0.45, z);
  for (let i = -3; i <= 3; i++) { const v = (i / 3) * DH; post(v, -DH); post(v, DH); post(-DH, v); if (Math.abs(v) > 0.5) post(DH, v); }
  bx(g, 2 * DH, 0.06, 0.06, wood, 0, F + 0.88, -DH); bx(g, 2 * DH, 0.06, 0.06, wood, 0, F + 0.88, DH);
  bx(g, 0.06, 0.06, 2 * DH, wood, -DH, F + 0.88, 0);
  bx(g, 0.06, 0.06, DH - 0.5, wood, DH, F + 0.88, -(DH + 0.5) / 2); bx(g, 0.06, 0.06, DH - 0.5, wood, DH, F + 0.88, (DH + 0.5) / 2);
  // سطح مفتوح من كل الجهات: أربع أعمدة تشيل السقف (بدون جدران ولا شبابيك)
  const CH = 1.9, WH = 2.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.16, WH, 0.16, wood, sx * CH, F + WH / 2, sz * CH);
  for (const sz of [-1, 1]) bx(g, 2 * CH + 0.16, 0.14, 0.16, wood, 0, F + WH - 0.07, sz * CH);
  for (const sx of [-1, 1]) bx(g, 0.16, 0.14, 2 * CH + 0.16, wood, sx * CH, F + WH - 0.07, 0);
  bx(g, 3.5, 0.05, 3.5, 0x7a5c38, 0, F + 0.03, 0);                           // أرضية خشب
  if (LK.corbels) for (let v = -DH + 0.3; v <= DH - 0.2; v += 0.65) {   // كوابيل تحت حافة السطح (W/N/S)
    const cm = LK.gold ? GOLD : M(brickD);
    put(g, GBOX, cm, v, F - 0.42, -DH + 0.12, 0.3, 0.36, 0.3, true); put(g, GBOX, cm, v, F - 0.42, DH - 0.12, 0.3, 0.36, 0.3, true);
    put(g, GBOX, cm, -DH + 0.12, F - 0.42, v, 0.3, 0.36, 0.3, true);
  }
  if (LK.lanterns) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {   // فوانيس مضيئة على زوايا الدرابزين
    put(g, GBOX, LK.gold ? GOLD : M(0x2a2a2a), sx * DH, F + 0.98, sz * DH, 0.22, 0.05, 0.22);
    put(g, GBOX, GLOW, sx * DH, F + 1.13, sz * DH, 0.16, 0.22, 0.16);
    put(g, GBOX, LK.gold ? GOLD : M(0x2a2a2a), sx * DH, F + 1.28, sz * DH, 0.24, 0.05, 0.24);
  }
  const flames: THREE.Mesh[] = [];
  if (LK.torches) {   // مشاعل نار على أعمدة ذهبية: بزوايا السطح وزوايا القاعدة
    const FL1 = new THREE.MeshStandardMaterial({ color: 0xff6a00, emissive: 0xff5a00, emissiveIntensity: 1.7, transparent: true, opacity: 0.93 });
    const FL2 = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xffc01a, emissiveIntensity: 2.0, transparent: true, opacity: 0.95 });
    const torch = (x: number, y0: number, z: number, h: number, k: number) => {
      put(g, GBOX, GOLD, x, y0 + 0.06, z, 0.34 * k, 0.12, 0.34 * k, true);                  // قاعدة العمود
      put(g, GCYL, GOLD, x, y0 + h / 2, z, 0.09 * k, h, 0.09 * k, true);                    // العمود
      put(g, GCYL, GOLD, x, y0 + h + 0.07, z, 0.22 * k, 0.16, 0.22 * k, true);              // طاسة النار
      const f1 = put(g, GCONE, FL1, x, y0 + h + 0.4 * k, z, 0.19 * k, 0.62 * k, 0.19 * k); // الشعلة الخارجية
      const f2 = put(g, GCONE, FL2, x, y0 + h + 0.3 * k, z, 0.1 * k, 0.4 * k, 0.1 * k);    // اللب الأصفر
      f1.userData.base = f1.scale.y; f2.userData.base = f2.scale.y; flames.push(f1, f2);
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) torch(sx * DH, F + 0.0, sz * DH, 1.5, 1);
    for (const x of [-2.3, 2.1]) for (const sz of [-1, 1]) torch(x, 0.2, sz * 2.3, 1.3, 0.85);
  }
  if (LK.banners) for (const sz of [-1, 1]) for (const sx of [-1.3, 1.3]) {   // رايات طويلة معلّقة من السطح
    put(g, GBOX, M(LK.accent, 0.8), sx, F - 1.9, sz * (DH + 0.04), 0.8, 2.6, 0.03, true);
    put(g, GBOX, GOLD, sx, F - 0.55, sz * (DH + 0.05), 0.9, 0.07, 0.07, true); put(g, GBOX, GOLD, sx, F - 3.2, sz * (DH + 0.05), 0.5, 0.18, 0.05, true);
  }
  const roofMat = LK.roofKind === 'pyr' ? M(roofC) : new THREE.MeshStandardMaterial({ color: roofC, roughness: LK.gold ? 0.3 : 0.55, metalness: LK.gold ? 0.75 : 0.1 });
  let topY = F + WH + 1.1;   // قمة السقف
  if (LK.roofKind === 'pyr') {
    const roof = put(g, GPYR, roofMat, 0, F + WH + 0.55, 0, 3.3, 1.1, 3.3 + 0, true); roof.rotation.y = Math.PI / 4;
    if (LK.cupola) { bx(g, 0.9, 0.7, 0.9, wood, 0, topY + 0.25, 0); const cr = put(g, GPYR, roofMat, 0, topY + 0.9, 0, 1.3, 0.9, 1.3, true); cr.rotation.y = Math.PI / 4; topY += 1.35; }
  } else {
    const dm = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
    const R = 2.75, H = LK.roofKind === 'dome' ? 1.9 : 2.5;
    dm.scale.set(R, H, R); dm.position.set(0, F + WH, 0); dm.castShadow = true; g.add(dm);
    put(g, GCYL, LK.gold ? GOLD : M(brickD), 0, F + WH + 0.06, 0, R + 0.1, 0.12, R + 0.1);   // طوق القبة
    topY = F + WH + H;
    if (LK.roofKind === 'onion') { const tip = put(g, GCONE, roofMat, 0, topY + 0.35, 0, 0.55, 0.9, 0.55, true); topY += 0.7; void tip; }
    if (LK.cupola) { put(g, GCYL, LK.gold ? GOLD : M(brickD), 0, topY + 0.05, 0, 0.7, 0.12, 0.7); put(g, GSPH, roofMat, 0, topY + 0.3, 0, 0.55, 0.55, 0.55, true); topY += 0.8; }
  }
  // سارية + كرة ذهبية + علم (الارتفاع الإضافي لكل مستوى)
  const mastH = 0.4 + LK.spire;
  put(g, GCYL, LK.gold ? GOLD : M(0x3a2a1c), 0, topY + mastH / 2, 0, 0.05, mastH, 0.05);
  put(g, GSPH, GOLD, 0, topY + mastH + 0.05, 0, 0.11, 0.11, 0.11);
  if (lv >= 1) { const fl = put(g, GBOX, M(LK.accent, 0.8), 0.45, topY + mastH - 0.28, 0, 0.9, 0.5, 0.03); fl.userData.flag = true; }
  // السلم الحديد (الجهة الشرقية)
  const LX = LAD.x;
  for (const s of [-1, 1]) bx(g, 0.06, F + 0.8, 0.06, steel, LX, (F + 0.8) / 2, s * 0.3, 0.5);
  for (let y = 0.4; y < F + 0.9; y += 0.36) put(g, GCYL, M(steel, 0.5), LX, y, 0, 0.025, 0.6, 0.025).rotation.x = Math.PI / 2;
  for (const y of [1.2, 3.4, 5.6]) for (const s of [-1, 1]) bx(g, LX - 1.64, 0.05, 0.05, steel, (LX + 1.64) / 2, y, s * 0.3);   // مسامير تربط السلم بجدار البرج
  // طاولة وبرميل بالغرفة
  bx(g, 0.9, 0.06, 0.6, wood, -1.25, F + 0.72, -1.25); for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(g, 0.06, 0.7, 0.06, wood, -1.25 + sx * 0.4, F + 0.37, -1.25 + sz * 0.25);
  // السلاح: يظهر فقط لمن اللاعب يصعد
  const rifle = buildRifle(); rifle.position.set(-1.25, F + 0.75 + 0.084, -1.25); g.add(rifle);   // مستلقية على الطاولة (القاعدة الثنائية + المؤخرة)
  rifle.rotation.y = 0.98; rifle.visible = false;   // بمحاذاة قطر الطاولة
  const crate = new THREE.Group(); crate.position.set(-1.35, F + 0.05, 1.2); g.add(crate);
  bx(crate, 0.6, 0.36, 0.4, 0x3d5a3a, 0, 0.18, 0); bx(crate, 0.62, 0.04, 0.42, 0x2c4329, 0, 0.38, 0);
  crate.visible = false;
  const lamp = new THREE.PointLight(0xffe2b0, 0.9, 7); lamp.position.set(0, F + 2.1, 0); lamp.visible = false; g.add(lamp);
  return { g, rifle, crate, lamp, flames };
}


/** قناصة ترباس واقعية (بنمط Remington 700 / AWM): مؤخرة خشب + سكوب بعدسات + مصبّ فوهة + قاعدة ثنائية. الفوهة باتجاه +z، المحور y=0 */
function buildRifle() {
  const root = new THREE.Group(), r = new THREE.Group(); r.scale.setScalar(0.78); root.add(r);
  r.position.z = -0.12;   // مركز الثقل قريب من نقطة الأصل
  const mm = (c: number, rough: number, metal: number, emis = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, emissive: emis, emissiveIntensity: emis ? 0.5 : 0 });
  const steel = mm(0x2a2d31, 0.38, 0.75), blued = mm(0x15171a, 0.32, 0.8), wood = mm(0x5b3a22, 0.62, 0.05), woodD = mm(0x452b18, 0.7, 0.05);
  const rubber = mm(0x0e0e0e, 0.95, 0), brass = mm(0xb08d3c, 0.35, 0.85), glass = mm(0x17324f, 0.05, 0.95, 0x0a1d33), glass2 = mm(0x3a2a55, 0.05, 0.95, 0x1a0f2e), alu = mm(0x3a3d42, 0.45, 0.7);
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; r.add(o); return o;
  };
  // أسطوانة باتجاه z (rTop عند الأمام)
  const cz = (m: THREE.Material, rT: number, rB: number, len: number, x: number, y: number, z: number, seg = 18) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, len, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); o.castShadow = true; r.add(o); return o;
  };
  const cy = (m: THREE.Material, rT: number, rB: number, h: number, x: number, y: number, z: number, seg = 14) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, seg), m); o.position.set(x, y, z); o.castShadow = true; r.add(o); return o;
  };

  // ---------- الماسورة ----------
  cz(blued, 0.0105, 0.0138, 0.56, 0, 0.012, 0.50);                         // ماسورة ثقيلة مستدقّة
  cz(steel, 0.0145, 0.0145, 0.03, 0, 0.012, 0.215);                         // حلقة الماسورة عند المستقبِل
  cz(steel, 0.012, 0.012, 0.05, 0, 0.012, 0.795);                           // سن لولبي قبل مصبّ الفوهة
  // مصبّ فوهة (muzzle brake) بفتحات
  cz(blued, 0.0185, 0.0185, 0.085, 0, 0.012, 0.855, 20);
  cz(rubber, 0.0095, 0.0095, 0.09, 0, 0.012, 0.855, 12);                    // فتحة الفوهة السوداء
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) box(rubber, 0.006, 0.026, 0.012, sx * 0.0185, 0.012, 0.832 + i * 0.022);   // فتحات جانبية
  cz(steel, 0.0195, 0.0195, 0.008, 0, 0.012, 0.9);                          // حلقة الطرف

  // ---------- المستقبِل (receiver) ----------
  cz(steel, 0.0255, 0.0255, 0.27, 0, 0.026, 0.045, 20);                    // جسم أسطواني
  box(steel, 0.046, 0.03, 0.27, 0, 0.002, 0.045);                           // الجزء السفلي المسطح
  box(rubber, 0.004, 0.016, 0.075, 0.0245, 0.03, 0.08);                     // نافذة طرد الظرف (يمين)
  cz(blued, 0.0165, 0.0165, 0.08, 0, 0.022, -0.115);                        // غطاء الترباس الخلفي
  cz(steel, 0.0125, 0.0125, 0.03, 0, 0.022, -0.165);                        // مؤخرة الترباس
  box(steel, 0.016, 0.014, 0.026, 0, 0.036, -0.157);                        // ذراع الأمان
  // مقبض الترباس (يمين) بكرة
  const bh = cy(steel, 0.0065, 0.0065, 0.075, 0.062, 0.03, -0.048); bh.rotation.z = Math.PI / 2 - 0.35;
  const bk = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 14, 12), blued); bk.position.set(0.098, 0.005, -0.048); bk.castShadow = true; r.add(bk);
  // سكة بيكاتيني + شقوق
  box(alu, 0.022, 0.007, 0.28, 0, 0.0545, 0.045);
  for (let i = 0; i < 12; i++) box(rubber, 0.024, 0.0035, 0.007, 0, 0.0555, -0.082 + i * 0.0235);

  // ---------- السكوب ----------
  const sy = 0.092;
  cz(blued, 0.0165, 0.0165, 0.30, 0, sy, 0.04, 22);                         // الأنبوب الرئيسي
  cz(blued, 0.0275, 0.019, 0.075, 0, sy, 0.2, 22);                          // جرس العدسة الأمامية
  cz(blued, 0.0285, 0.0285, 0.07, 0, sy, 0.265, 22);                        // ظلّة العدسة
  cz(glass, 0.0255, 0.0255, 0.004, 0, sy, 0.3, 24);                         // عدسة أمامية (عاكسة)
  cz(blued, 0.0215, 0.0185, 0.06, 0, sy, -0.14, 22);                        // العدسة العينية
  cz(rubber, 0.0245, 0.0245, 0.018, 0, sy, -0.185, 22);                     // مطاط العين
  cz(glass2, 0.0185, 0.0185, 0.004, 0, sy, -0.195, 20);                     // عدسة العين
  cz(steel, 0.0205, 0.0205, 0.012, 0, sy, -0.095, 22);                      // حلقة التكبير
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; box(rubber, 0.003, 0.004, 0.01, Math.cos(a) * 0.0208, sy + Math.sin(a) * 0.0208, -0.095); }
  // أبراج الضبط: ارتفاع (فوق) · اتجاه (يمين) · بُعد (يسار)
  cy(steel, 0.0125, 0.0125, 0.03, 0, sy + 0.0245, 0.07);
  cy(alu, 0.0135, 0.0135, 0.008, 0, sy + 0.0415, 0.07);
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; box(rubber, 0.002, 0.008, 0.002, Math.cos(a) * 0.0135, sy + 0.0415, 0.07 + Math.sin(a) * 0.0135); }
  const tr = cy(steel, 0.0105, 0.0105, 0.026, 0.0245, sy, 0.07); tr.rotation.z = Math.PI / 2;
  const tl = cy(steel, 0.0105, 0.0105, 0.026, -0.0245, sy, 0.07); tl.rotation.z = Math.PI / 2;
  const tcap = cy(alu, 0.0115, 0.0115, 0.007, 0.0395, sy, 0.07); tcap.rotation.z = Math.PI / 2;
  // حلقات التثبيت
  for (const z of [-0.03, 0.12]) { cz(steel, 0.0215, 0.0215, 0.026, 0, sy, z, 20); box(steel, 0.03, 0.026, 0.03, 0, 0.066, z); }

  // ---------- الغطاء الخشبي (المؤخرة والقبضة والمقدمة) ----------
  box(wood, 0.052, 0.07, 0.17, 0, -0.002, 0.355);                           // المقدمة (تحت الماسورة)
  box(woodD, 0.056, 0.012, 0.17, 0, -0.04, 0.355);                          // حافة المقدمة السفلية
  box(wood, 0.05, 0.078, 0.2, 0, 0.0, -0.18);                               // جسم المؤخرة الأمامي
  box(wood, 0.046, 0.098, 0.24, 0, 0.004, -0.36, 0.05);                     // المؤخرة
  box(wood, 0.04, 0.036, 0.2, 0, 0.065, -0.36, 0.05);                       // وسادة الخد (cheek riser)
  box(rubber, 0.05, 0.13, 0.026, 0, -0.004, -0.495, 0.05);                  // نعل ارتداد مطاطي
  // قبضة المسدس (pistol grip) مائلة
  box(wood, 0.04, 0.075, 0.05, 0, -0.058, -0.085, -0.38);
  box(woodD, 0.043, 0.012, 0.055, 0, -0.1, -0.094, -0.38);                // نهاية القبضة
  // حماية الزناد + الزناد
  box(steel, 0.008, 0.008, 0.095, 0, -0.055, -0.013);
  box(steel, 0.008, 0.045, 0.008, 0, -0.035, 0.0345);
  box(steel, 0.008, 0.04, 0.008, 0, -0.037, -0.058);
  box(blued, 0.006, 0.026, 0.008, 0, -0.026, -0.0135, 0.25);                // الزناد
  // مخزن صندوقي قصير
  box(blued, 0.034, 0.05, 0.08, 0, -0.06, 0.075);
  box(steel, 0.036, 0.008, 0.082, 0, -0.087, 0.075);
  // دبابيس الحزام
  cy(steel, 0.005, 0.005, 0.014, 0, -0.06, -0.38).rotation.z = Math.PI / 2;
  cy(steel, 0.005, 0.005, 0.014, 0, -0.045, 0.43).rotation.z = Math.PI / 2;
  // مسمار بلوك الفوهة والترباس الأمامي
  for (const z of [0.3, 0.42]) cy(brass, 0.006, 0.006, 0.006, 0, -0.037, z);

  // ---------- القاعدة الثنائية (bipod) مفتوحة ----------
  const bz = 0.43;
  box(blued, 0.05, 0.016, 0.028, 0, -0.042, bz);
  for (const sx of [-1, 1]) {
    const leg = box(alu, 0.01, 0.058, 0.012, sx * 0.036, -0.074, bz); leg.rotation.z = sx * 0.28;
    box(rubber, 0.016, 0.012, 0.022, sx * 0.046, -0.106, bz);                 // قدم مطاط
    cy(steel, 0.006, 0.006, 0.014, sx * 0.02, -0.046, bz).rotation.z = Math.PI / 2;
  }
  // ملحق خرطوشة نحاسية صغيرة جنب القاعدة (تفصيل واقعي)
  const sh = cy(brass, 0.0055, 0.0065, 0.03, 0.07, -0.088, 0.12); sh.rotation.z = Math.PI / 2 - 0.15;
  return root;
}

// ----- الحيوانات البرية (مجسم رباعي بالكود) -----
interface P {
  coat: number; belly: number; dark: number; snoutC: number;
  bodyY: number; body: [number, number, number];
  chest: [number, number, number, number]; rump: [number, number, number, number];
  legTop: number; legR: number; legX: number; legF: number; legB: number;
  neck: [number, number, number]; neckLen: number; head: [number, number, number]; headZ: number;
  snoutLen: number; snoutR: number; ear: [number, number, number, number, number]; tail: [number, number, number, number];
  tusks?: boolean; mane?: boolean; bushy?: boolean;
}
const PARAMS: Record<Kind, P> = {
  pig: {
    coat: 0x4b4036, belly: 0x5a4c40, dark: 0x1f1813, snoutC: 0x6e5c52,
    bodyY: 0.66, body: [0.36, 0.36, 0.66], chest: [0.38, 0.4, 0.36, 0.3], rump: [0.34, 0.34, 0.38, -0.32],
    legTop: 0.44, legR: 0.06, legX: 0.2, legF: 0.4, legB: -0.42,
    neck: [0, 0.74, 0.56], neckLen: 0.3, head: [0.2, 0.2, 0.3], headZ: 0.42,
    snoutLen: 0.26, snoutR: 0.1, ear: [0.07, 0.16, 0.11, 0.17, 0.3], tail: [0.04, 0.2, 0.6, -0.66],
    tusks: true, mane: true
  },
  wolf: {
    coat: 0x77736b, belly: 0xaaa497, dark: 0x1a1a1a, snoutC: 0x8a8478,
    bodyY: 0.74, body: [0.19, 0.23, 0.5], chest: [0.2, 0.26, 0.28, 0.3], rump: [0.19, 0.22, 0.28, -0.28],
    legTop: 0.52, legR: 0.045, legX: 0.11, legF: 0.3, legB: -0.34,
    neck: [0, 0.84, 0.5], neckLen: 0.24, head: [0.14, 0.13, 0.17], headZ: 0.3,
    snoutLen: 0.22, snoutR: 0.065, ear: [0.05, 0.15, 0.07, 0.15, 0.25], tail: [0.07, 0.5, 0.74, -0.52],
    bushy: true
  },
  jackal: {
    coat: 0xb88d4e, belly: 0xe0c895, dark: 0x1a1a1a, snoutC: 0xc9a468,
    bodyY: 0.52, body: [0.14, 0.17, 0.38], chest: [0.15, 0.19, 0.2, 0.22], rump: [0.14, 0.16, 0.2, -0.2],
    legTop: 0.36, legR: 0.032, legX: 0.08, legF: 0.22, legB: -0.25,
    neck: [0, 0.6, 0.38], neckLen: 0.18, head: [0.1, 0.095, 0.13], headZ: 0.22,
    snoutLen: 0.17, snoutR: 0.045, ear: [0.045, 0.17, 0.05, 0.12, 0.19], tail: [0.06, 0.36, 0.52, -0.4],
    bushy: true
  }
};
type Zone = { z: ZoneName; c: THREE.Vector3; r: number };
function zonesFor(p: P): Zone[] {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hr = Math.max(...p.head) * 1.15;
  const zs: Zone[] = [
    { z: 'head', c: v(0, p.neck[1] - 0.02, p.neck[2] + p.headZ), r: hr },
    { z: 'neck', c: v(0, p.neck[1], p.neck[2] + p.neckLen * 0.35), r: Math.max(p.head[1] * 1.15, 0.12) },
    { z: 'vital', c: v(0, p.bodyY, p.chest[3]), r: p.chest[1] * 1.08 },
    { z: 'body', c: v(0, p.bodyY, p.rump[3]), r: p.rump[0] * 1.2 + 0.03 }
  ];
  for (const sx of [-1, 1]) for (const zz of [p.legF, p.legB]) zs.push({ z: 'leg', c: v(sx * p.legX, p.legTop * 0.5, zz), r: p.legR * 2.4 + 0.04 });
  return zs;
}
const ZONE_CACHE: Record<Kind, Zone[]> = { pig: zonesFor(PARAMS.pig), wolf: zonesFor(PARAMS.wolf), jackal: zonesFor(PARAMS.jackal) };

// ----- فرو واقعي: نسيج مولّد بالكود (خطوط شعر فاتحة وغامقة) -----
type Fur = [number, number, number];   // [الأساس، فاتح، غامق]
interface Pal { coat: Fur; belly: Fur; accent: Fur; tail: Fur; tip: number; eye: number; sock?: boolean }
const PAL: Record<Kind, Pal> = {
  pig:    { coat: [0x4b4036, 0x7b6b58, 0x211a14], belly: [0x65554a, 0x8d7c6a, 0x3a2e25], accent: [0x2a211a, 0x4a3b30, 0x120d09], tail: [0x3a3028, 0x5a4a3c, 0x1a130e], tip: 0x1f1813, eye: 0x120d09 },
  wolf:   { coat: [0x7a756c, 0xb9b1a0, 0x3d3a36], belly: [0xbab4a5, 0xdcd6c6, 0x8a8478], accent: [0x4b4843, 0x6d6962, 0x24221f], tail: [0x6b675f, 0x9a9486, 0x33312d], tip: 0x24221f, eye: 0xc9921c },
  jackal: { coat: [0xb77b3d, 0xe3ad66, 0x6b4220], belly: [0xefe5d0, 0xffffff, 0xcdbfa4], accent: [0x2c2018, 0x4a3426, 0x120c08], tail: [0xb77b3d, 0xe3ad66, 0x6b4220], tip: 0xf4efe2, eye: 0xd9a21f, sock: true }
};
const hex6 = (n: number) => '#' + n.toString(16).padStart(6, '0');
const furCache = new Map<string, THREE.MeshStandardMaterial>();
function fur(base: number, hi: number, lo: number): THREE.MeshStandardMaterial {
  const k = `${base}-${hi}-${lo}`; let m = furCache.get(k); if (m) return m;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = hex6(base); g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * 128, y = Math.random() * 128, len = 3 + Math.random() * 8, an = Math.PI / 2 + (Math.random() - 0.5) * 0.7;
    g.strokeStyle = hex6(Math.random() < 0.55 ? hi : lo); g.globalAlpha = 0.12 + Math.random() * 0.28; g.lineWidth = 0.6 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * len, y + Math.sin(an) * len); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t, roughness: 1 }); furCache.set(k, m); return m;
}
const ASPH = new THREE.SphereGeometry(1, 18, 14);
const ACONE = new THREE.ConeGeometry(1, 1, 14);
const AMUZ = new THREE.CylinderGeometry(0.6, 1, 1, 14);   // خطم: مقدمته أدق من مؤخرته
const taperCache = new Map<string, THREE.CylinderGeometry>();
const taper = (rt: number, rb: number, h: number) => { const k = `${rt.toFixed(3)}-${rb.toFixed(3)}-${h.toFixed(3)}`; let g = taperCache.get(k); if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, 10); taperCache.set(k, g); } return g; };
let shadowMat: THREE.MeshBasicMaterial | null = null;
function blobShadow() {
  if (!shadowMat) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  return shadowMat;
}

function buildAnimal(kind: Kind) {
  const p = PARAMS[kind], pal = PAL[kind];
  const root = new THREE.Group(), bodyG = new THREE.Group(); root.add(bodyG);
  const coat = fur(...pal.coat), belly = fur(...pal.belly), acc = fur(...pal.accent), tailM = fur(...pal.tail);
  const dark = M(p.dark, 0.8), nose = M(0x0d0b0a, 0.35);
  const snoutF = kind === 'pig' ? fur(0x66554a, 0x8a786a, 0x3a2e26) : coat;
  const pig = kind === 'pig';
  // ظل ناعم تحت الحيوان (يثبّته ع الأرض)
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobShadow());
  sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.095, 0); sh.scale.set(p.legX * 2 + 0.5, (p.legF - p.legB) + 0.95, 1); root.add(sh);

  // ----- الجسم: صدر + بطن + كفل + عضلات الكتف والفخذ -----
  put(bodyG, ASPH, coat, 0, p.bodyY, 0, p.body[0], p.body[1], p.body[2]);
  put(bodyG, ASPH, coat, 0, p.bodyY + 0.03, p.chest[3], p.chest[0], p.chest[1], p.chest[2]);
  put(bodyG, ASPH, coat, 0, p.bodyY, p.rump[3], p.rump[0], p.rump[1], p.rump[2]);
  put(bodyG, ASPH, belly, 0, p.bodyY - p.body[1] * 0.55, 0.02, p.body[0] * 0.85, p.body[1] * 0.55, p.body[2] * 0.9);
  for (const sx of [-1, 1]) {
    put(bodyG, ASPH, coat, sx * p.chest[0] * 0.72, p.bodyY - 0.02, p.legF - 0.02, p.chest[0] * 0.42, p.chest[1] * 0.62, p.chest[2] * 0.55);   // كتف
    put(bodyG, ASPH, coat, sx * p.rump[0] * 0.78, p.bodyY - 0.03, p.legB + 0.03, p.rump[0] * 0.5, p.rump[1] * 0.78, p.rump[2] * 0.7);       // فخذ
  }
  const ell = (cy: number, ry: number, cz: number, rz: number, z: number) => { const t = (z - cz) / rz; return Math.abs(t) >= 1 ? -9 : cy + ry * Math.sqrt(1 - t * t); };
  const topAt = (z: number) => Math.max(ell(p.bodyY, p.body[1], 0, p.body[2], z), ell(p.bodyY + 0.03, p.chest[1], p.chest[3], p.chest[2], z), ell(p.bodyY, p.rump[1], p.rump[3], p.rump[2], z));
  if (pig) {
    put(bodyG, ASPH, coat, 0, p.bodyY + 0.09, p.chest[3] - 0.02, p.chest[0] * 0.8, p.chest[1] * 0.62, p.chest[2] * 0.85);   // سنام الكتف
    const N = 11;   // عرف شعر خشن على الظهر
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), z = p.chest[3] + p.chest[2] * 0.7 - u * (p.chest[3] - p.rump[3] + p.chest[2] * 0.7 - p.rump[2] * 0.3), h = 0.13 - u * 0.07;
      const c = put(bodyG, ACONE, acc, 0, topAt(z) + h * 0.35, z, 0.024, h, 0.024); c.rotation.x = -0.35;
    }
  }
  if (kind === 'wolf') put(bodyG, ASPH, acc, 0, p.bodyY + p.body[1] * 0.55, 0.02, p.body[0] * 0.8, p.body[1] * 0.58, p.body[2] * 0.8);   // سرج غامق ع الظهر

  // ----- الأرجل: فخذ + ساق بمفصل ركبة + مخلب/ظلف -----
  const legs: THREE.Group[] = [];
  const upper = p.legTop * 0.48, lower = p.legTop - upper - 0.025;
  const lowerM = pig ? acc : kind === 'wolf' ? acc : M(0x241a12, 0.9);
  for (const sz of [p.legF, p.legB]) for (const sx of [-1, 1]) {
    const l = new THREE.Group(); l.position.set(sx * p.legX, p.legTop, sz); bodyG.add(l);
    put(l, taper(p.legR * 1.45, p.legR * 0.95, upper), coat, 0, -upper / 2, 0);
    const shin = new THREE.Group(); shin.position.set(0, -upper, 0); l.add(shin);
    put(shin, taper(p.legR * 0.85, p.legR * 0.62, lower), lowerM, 0, -lower / 2, 0);
    if (pig) put(shin, GBOX, M(0x17110d, 0.6), 0, -lower - 0.012, 0.012, p.legR * 1.35, 0.045, p.legR * 2.0);
    else put(shin, ASPH, lowerM, 0, -lower - 0.005, 0.02, p.legR * 0.95, 0.03, p.legR * 1.9);
    l.userData.shin = shin;
    legs.push(l);   // 0: أمامي يسار · 1: أمامي يمين · 2: خلفي يسار · 3: خلفي يمين
  }

  // ----- الراس والرقبة -----
  const headG = new THREE.Group(); headG.position.set(p.neck[0], p.neck[1], p.neck[2]); bodyG.add(headG);
  put(headG, ASPH, coat, 0, -0.02, p.neckLen * 0.4, p.head[0] * 0.95, p.head[1], p.neckLen * 0.9);
  if (!pig) put(headG, ASPH, belly, 0, -0.065, p.neckLen * 0.35, p.head[0] * 0.8, p.head[1] * 0.85, p.neckLen * 0.7);   // لبدة/صدر فاتح
  put(headG, ASPH, coat, 0, -0.02, p.headZ, p.head[0], p.head[1], p.head[2]);
  const mz = p.headZ + p.head[2] * 0.8;
  put(headG, AMUZ, snoutF, 0, -0.045, mz + p.snoutLen / 2 - 0.02, p.snoutR, p.snoutLen, p.snoutR * 0.85).rotation.x = Math.PI / 2;
  if (!pig) {
    put(headG, AMUZ, belly, 0, -0.045 - p.snoutR * 0.55, mz + p.snoutLen * 0.42, p.snoutR * 0.75, p.snoutLen * 0.85, p.snoutR * 0.5).rotation.x = Math.PI / 2;   // فك سفلي فاتح
    put(headG, ASPH, nose, 0, -0.035, mz + p.snoutLen - 0.012, p.snoutR * 0.66, p.snoutR * 0.5, p.snoutR * 0.5);
    for (const sx of [-1, 1]) put(headG, ASPH, belly, sx * p.head[0] * 0.6, -0.06, p.headZ - 0.01, p.head[0] * 0.45, p.head[1] * 0.55, p.head[2] * 0.55);   // خدود
  } else {
    put(headG, GCYL, M(0x86706a, 0.7), 0, -0.04, mz + p.snoutLen, p.snoutR * 1.15, 0.03, p.snoutR).rotation.x = Math.PI / 2;   // قرص الخطم
    for (const sx of [-1, 1]) put(headG, ASPH, nose, sx * p.snoutR * 0.4, -0.04, mz + p.snoutLen + 0.018, 0.014, 0.014, 0.01);
  }
  for (const sx of [-1, 1]) {
    // عيون ع سطح الجمجمة
    const ex = sx * p.head[0] * 0.64, ey = -0.02 + p.head[1] * 0.32, ez = p.headZ + p.head[2] * 0.7;
    if (pig) put(headG, ASPH, M(0x0d0b0a, 0.3), ex, ey, ez, 0.016, 0.016, 0.016);
    else { put(headG, ASPH, M(pal.eye, 0.35), ex, ey, ez, 0.022, 0.02, 0.022); put(headG, ASPH, nose, ex + sx * 0.008, ey, ez + 0.007, 0.011, 0.015, 0.011); }
    // الأذن + باطنها
    const earM = kind === 'jackal' ? acc : coat;
    const e = put(headG, ACONE, earM, sx * p.ear[2], p.ear[3], p.ear[4], p.ear[0], p.ear[1], p.ear[0] * 0.35); e.rotation.z = -sx * 0.22;
    const ei = put(headG, ACONE, M(0x3a2a22, 0.9), sx * p.ear[2], p.ear[3] - 0.005, p.ear[4] + 0.012, p.ear[0] * 0.6, p.ear[1] * 0.8, p.ear[0] * 0.2); ei.rotation.z = -sx * 0.22;
    if (pig) { const t = put(headG, GCONE, M(0xe8e2cf, 0.5), sx * 0.085, -0.075, p.headZ + p.head[2] * 0.85 + 0.05, 0.016, 0.1, 0.016); t.rotation.x = 0.6; }   // الأنياب
  }

  // ----- الذيل (متدلي): كثيف بطرف مميز للذيب والواوي، رفيع بخصلة للخنزير -----
  const tailG = new THREE.Group(); tailG.position.set(0, p.tail[1], p.tail[3] + 0.02); bodyG.add(tailG);
  const TL = p.tail[2] * 0.55, r = p.tail[0];
  const tg = new THREE.Group(); tg.rotation.x = pig ? -1.1 : -0.75; tailG.add(tg);
  if (p.bushy) {
    put(tg, ASPH, tailM, 0, 0, -TL * 0.3, r, r, TL * 0.32);
    put(tg, ASPH, tailM, 0, 0, -TL * 0.62, r * 1.05, r * 1.05, TL * 0.3);
    put(tg, ASPH, M(pal.tip, 0.9), 0, 0, -TL * 0.9, r * 0.9, r * 0.9, TL * 0.2);
  } else {
    put(tg, GCYL, tailM, 0, 0, -0.09, p.tail[0] * 0.7, 0.2, p.tail[0] * 0.7).rotation.x = Math.PI / 2;
    put(tg, ASPH, acc, 0, 0, -0.2, p.tail[0] * 1.2, p.tail[0] * 1.2, 0.05);
  }
  return { root, bodyG, legs, headG, tailG, shadow: sh };
}

// ====================================================================
//  الحيوان: حالة + ذكاء بسيط
// ====================================================================
type AState = 'idle' | 'walk' | 'alert' | 'flee' | 'dying' | 'dead';
interface Rect { x0: number; x1: number; z0: number; z1: number }
const inForbidden = (x: number, z: number) => x > -50 && x < 50 && z > -50 && z < 70;   // داخل المزرعة والشارع: ممنوع على الحيوانات

class Animal {
  g: THREE.Group; kind: Kind; spec: typeof SPEC[Kind];
  parts: ReturnType<typeof buildAnimal>;
  state: AState = 'idle'; t = rand(1, 4); hp: number; maxHp: number;
  yaw = Math.random() * Math.PI * 2; sp = 0; phase = Math.random() * 6; time = Math.random() * 10;
  tx = 0; tz = 0; home: Rect; limp = 0; fleeT = 0; fatalT = 0; startleIn = -1; startleFlee = true;
  graze = 0; lieT = 0; side = 1; deadT = 0; bleedT = 0; wounded = false; zig = 0;
  constructor(kind: Kind, home: Rect, x: number, z: number) {
    this.kind = kind; this.spec = SPEC[kind]; this.hp = this.maxHp = this.spec.hp; this.home = home;
    this.parts = buildAnimal(kind); this.g = this.parts.root; this.g.position.set(x, -0.09, z); this.g.rotation.y = this.yaw;
    this.side = Math.random() < 0.5 ? 1 : -1; this.tx = x; this.tz = z;
  }
  get alive() { return this.state !== 'dead'; }
  get x() { return this.g.position.x; } get z() { return this.g.position.z; }
  pickTarget() {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2, d = rand(6, 22);
      const x = clamp(this.x + Math.cos(a) * d, this.home.x0, this.home.x1), z = clamp(this.z + Math.sin(a) * d, this.home.z0, this.home.z1);
      if (!inForbidden(x, z)) { this.tx = x; this.tz = z; return; }
    }
    this.tx = (this.home.x0 + this.home.x1) / 2; this.tz = (this.home.z0 + this.home.z1) / 2;
  }
  /** يستمع للطلقة */
  startle(delay: number, flee: boolean) { if (this.alive && this.state !== 'dying' && this.startleIn < 0) { this.startleIn = delay; this.startleFlee = flee; } }
  runFrom(px: number, pz: number, secs: number) {
    this.state = 'flee'; this.fleeT = secs; this.zig = Math.random() * 6;
    this.tx = this.x + (this.x - px); this.tz = this.z + (this.z - pz);
  }
  die() { this.state = 'dead'; this.deadT = 0; this.sp = 0; }
  update(dt: number, px: number, pz: number) {
    this.time += dt;
    if (this.state === 'dead') {
      this.deadT += dt; this.lieT = Math.min(1, this.lieT + dt * 2.2); this.pose(dt);
      const f = clamp((this.deadT - (CFG.corpseTime - 0.9)) / 0.9, 0, 1);   // تختفي تدريجياً بآخر ثانية
      this.g.scale.setScalar(1 - f * 0.98); return;
    }
    if (this.startleIn >= 0) {
      this.startleIn -= dt;
      if (this.startleIn < 0 && (this.state === 'idle' || this.state === 'walk')) { this.state = 'alert'; this.t = rand(0.7, 1.8); }
      else if (this.startleIn < 0) this.startleIn = -1;
    }
    let want = 0, turn = 3;
    switch (this.state) {
      case 'idle':
        this.graze += ((this.t > 1 ? 1 : 0) - this.graze) * Math.min(1, dt * 2);
        this.t -= dt; if (this.t <= 0) { if (Math.random() < 0.65) { this.pickTarget(); this.state = 'walk'; } else this.t = rand(2, 6); }
        break;
      case 'walk': {
        this.graze *= 0.9;
        const dx = this.tx - this.x, dz = this.tz - this.z, d = Math.hypot(dx, dz);
        if (d < 1.2) { this.state = 'idle'; this.t = rand(2, 7); break; }
        this.steer(Math.atan2(dx, dz), dt, 2.2); want = this.spec.walk * (1 - 0.5 * this.limp);
        break;
      }
      case 'alert':
        this.graze *= 0.8; this.steer(Math.atan2(px - this.x, pz - this.z), dt, 3);
        this.t -= dt; if (this.t <= 0) { if (this.startleFlee) this.runFrom(px, pz, rand(4, 7)); else { this.state = 'idle'; this.t = rand(2, 4); this.startleIn = -1; } }
        break;
      case 'flee': case 'dying': {
        this.graze = 0; turn = 6;
        const away = Math.atan2(this.x - px, this.z - pz) + Math.sin(this.time * 1.7 + this.zig) * 0.45;
        this.steer(away, dt, turn); want = this.spec.run * (1 - 0.45 * this.limp) * (this.state === 'dying' ? 0.75 : 1);
        if (this.state === 'flee') { this.fleeT -= dt; if (this.fleeT <= 0) { this.startleIn = -1; if (this.wounded) { this.state = 'walk'; this.pickTarget(); } else { this.state = 'idle'; this.t = rand(2, 5); } } }
        else {
          this.fatalT -= dt; this.bleedT -= dt;
          if (this.fatalT <= 0) { this.die(); this.onDie?.(this); return; }
        }
        break;
      }
    }
    this.sp += (want - this.sp) * Math.min(1, dt * 4);
    // الحركة (ممنوع يدخل المزرعة)
    if (this.sp > 0.02) {
      const nx = this.x + Math.sin(this.yaw) * this.sp * dt, nz = this.z + Math.cos(this.yaw) * this.sp * dt;
      if (!inForbidden(nx, nz)) this.g.position.set(nx, -0.09, Math.min(nz, 40));
      else if (!inForbidden(nx, this.z)) this.g.position.x = nx;
      else if (!inForbidden(this.x, nz)) this.g.position.z = Math.min(nz, 40);
      else { this.yaw += Math.PI * 0.6; }
    }
    if (this.state === 'dying' && this.bleedT <= 0) { this.bleedT = 0.45; this.onDrip?.(this.x, this.z); }
    this.phase += this.sp * dt * (this.kind === 'pig' ? 3.2 : 2.6);
    this.pose(dt);
  }
  onDie?: (a: Animal) => void; onDrip?: (x: number, z: number) => void;
  steer(target: number, dt: number, rate: number) {
    const diff = wrapPi(target - this.yaw); this.yaw += clamp(diff, -rate * dt, rate * dt); this.g.rotation.y = this.yaw;
  }
  pose(dt: number) {
    const { legs, headG, tailG, bodyG, shadow } = this.parts;
    if (this.state === 'dead') {
      const k = this.lieT;
      this.g.rotation.z = this.side * 1.45 * k; this.g.position.y = -0.09 + 0.18 * k;
      legs.forEach((l, i) => { l.rotation.x = 0.35 * k * (i % 2 ? 1 : -1); (l.userData.shin as THREE.Group).rotation.x = 0.5 * k; });
      shadow.visible = false; headG.rotation.x = 0.15 * k; return;
    }
    const amp = clamp(this.sp / 6, 0, 1) * 0.85 + (this.sp > 0.05 ? 0.12 : 0), s = Math.sin(this.phase);
    legs[0].rotation.x = s * amp; legs[3].rotation.x = s * amp; legs[1].rotation.x = -s * amp; legs[2].rotation.x = -s * amp;
    if (this.limp > 0) legs[2].rotation.x *= 0.3;
    for (const l of legs) (l.userData.shin as THREE.Group).rotation.x = clamp(-l.rotation.x, 0, 1.2) * 0.9 + 0.05;   // الركبة تنثني وقت رفع الرجل
    shadow.visible = true; bodyG.scale.y = 1 + Math.sin(this.time * 2.2) * 0.012;   // تنفّس
    bodyG.position.y = Math.abs(Math.cos(this.phase)) * 0.03 * amp - this.limp * 0.02 * Math.sin(this.phase * 2);
    bodyG.rotation.z = this.limp * 0.05 * Math.sin(this.phase);
    const running = this.sp > 4;
    headG.rotation.x = this.graze * 0.85 + (running ? -0.05 : 0) + Math.sin(this.time * 6) * 0.01;
    headG.rotation.y = (this.state === 'idle' ? Math.sin(this.time * 0.6) * 0.5 * (1 - this.graze) : Math.sin(this.phase) * 0.06);
    tailG.rotation.y = Math.sin(this.time * (running ? 9 : 2.5)) * 0.35;
    this.g.rotation.z = 0; this.g.position.y = -0.09;
  }
}

// ====================================================================
//  الجسيمات (دم · تراب) وقطرات الدم على الأرض
// ====================================================================
class Fx {
  parts: { m: THREE.Mesh; v: THREE.Vector3; life: number; g: number }[] = [];
  drips: { m: THREE.Mesh; life: number }[] = [];
  blood = new THREE.MeshBasicMaterial({ color: 0x8a0f12 }); dust = new THREE.MeshBasicMaterial({ color: 0xcdb58a, transparent: true, opacity: 0.8 });
  dripM = new THREE.MeshBasicMaterial({ color: 0x5a0a0c, transparent: true, opacity: 0.9, depthWrite: false });
  constructor(scene: THREE.Scene) {
    const sg = new THREE.SphereGeometry(0.05, 6, 5), cg = new THREE.CircleGeometry(0.16, 8);
    for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(sg, this.blood); m.visible = false; scene.add(m); this.parts.push({ m, v: new THREE.Vector3(), life: 0, g: 9 }); }
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(cg, this.dripM); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); this.drips.push({ m, life: 0 }); }
  }
  burst(pos: THREE.Vector3, n: number, kind: 'blood' | 'dust') {
    for (const p of this.parts) {
      if (n <= 0) break; if (p.life > 0) continue; n--;
      p.m.material = kind === 'blood' ? this.blood : this.dust; p.m.visible = true; p.m.position.copy(pos);
      const sp = kind === 'blood' ? rand(1, 3.2) : rand(0.8, 2.4), a = Math.random() * Math.PI * 2;
      p.v.set(Math.cos(a) * sp, rand(0.6, kind === 'blood' ? 2.6 : 2.0), Math.sin(a) * sp); p.life = rand(0.45, 0.9); p.g = kind === 'blood' ? 9 : 4;
      p.m.scale.setScalar(kind === 'blood' ? rand(0.7, 1.3) : rand(1.2, 2.2));
    }
  }
  drip(x: number, z: number) {
    const d = this.drips.reduce((a, b) => (a.life < b.life ? a : b));
    d.life = 25; d.m.visible = true; d.m.position.set(x + rand(-0.15, 0.15), -0.06, z + rand(-0.15, 0.15)); d.m.scale.setScalar(rand(0.5, 1.2));
  }
  update(dt: number) {
    for (const p of this.parts) {
      if (p.life <= 0) continue; p.life -= dt; p.v.y -= p.g * dt; p.m.position.addScaledVector(p.v, dt);
      if (p.life <= 0 || p.m.position.y < -0.1) { p.life = 0; p.m.visible = false; }
    }
    for (const d of this.drips) { if (d.life <= 0) continue; d.life -= dt; if (d.life <= 0) d.m.visible = false; }
  }
}

// ====================================================================
//  الواجهة (تنبني بالكود حتى ما نلمس index.html)
// ====================================================================
const SCOPE_SVG = `<svg viewBox="0 0 100 100" class="h-ret" preserveAspectRatio="xMidYMid meet">
<g stroke="#000" fill="none" stroke-linecap="butt">
<line x1="3" y1="50" x2="46" y2="50" stroke-width=".45"/><line x1="54" y1="50" x2="97" y2="50" stroke-width=".45"/>
<line x1="50" y1="3" x2="50" y2="46" stroke-width=".45"/><line x1="50" y1="54" x2="50" y2="97" stroke-width=".45"/>
<line x1="0" y1="50" x2="30" y2="50" stroke-width="1.6"/><line x1="70" y1="50" x2="100" y2="50" stroke-width="1.6"/>
<line x1="50" y1="0" x2="50" y2="30" stroke-width="1.6"/><line x1="50" y1="70" x2="50" y2="100" stroke-width="1.6"/>
<g stroke-width=".35"><line x1="40" y1="48.8" x2="40" y2="51.2"/><line x1="30" y1="48.5" x2="30" y2="51.5"/><line x1="60" y1="48.8" x2="60" y2="51.2"/><line x1="70" y1="48.5" x2="70" y2="51.5"/>
<line x1="48.8" y1="60" x2="51.2" y2="60"/><line x1="48.5" y1="70" x2="51.5" y2="70"/><line x1="48.8" y1="40" x2="51.2" y2="40"/></g>
</g><circle cx="50" cy="50" r=".55" fill="#d11"/></svg>`;

interface Deps {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  world: { setExtraBlock(fn: ((x: number, z: number, r: number, y?: number) => boolean) | null): void };
  player: {
    group: THREE.Group; position: THREE.Vector3; turn(d: THREE.Vector3, dt: number): void; animate(dt: number, speed: number): void;
    climbPose(o: { footL: [number, number]; footR: [number, number]; handL: THREE.Vector3; handR: THREE.Vector3; lean: number; look: number; sway: number }): void;
    resetPose(): void;
  };
  visiting: boolean;
  getMoney(): number; setMoney(v: number): void;
  message(t: string, ms?: number): void; fmt(n: number): string;
  canUse(): boolean; onChange(): void;
  setLook(angle: number, pitch: number): void; stopAuto(): void;
  saved?: Partial<HuntSave>;
}
type St = 'ground' | 'approach' | 'climb' | 'top' | 'scope' | 'descend';

export class Hunting {
  private d: Deps;
  private tower: ReturnType<typeof buildTower>;
  private animals: Animal[] = [];
  private respawn: { kind: Kind; t: number }[] = [];
  private fx: Fx;
  private st: St = 'ground';
  private t = 0;
  private from = new THREE.Vector2();
  private px = 1.0; private pz = 0;
  ammo = 0; mag = 0; kills: Record<string, number> = { pig: 0, wolf: 0, jackal: 0 };
  // السكوب
  private ay = 0; private ap = 0; private zoomI = 1; private swayT = 0;
  private recoilP = 0; private recoilY = 0; private bolt = 0; private reload = 0; private reloadN = 0;
  private breath = 0; private breathCool = 0; private msgT = 0;
  private tay = 0; private tap = 0;          // هدف التصويب (السحب يغيّره، والكاميرا تلحقه بنعومة)
  private btnT = 0;
  private ac: AudioContext | null = null;
  private el: Record<string, HTMLElement> = {};
  private ray = new THREE.Vector3(); private ro = new THREE.Vector3();

  constructor(d: Deps) {
    this.d = d;
    this.tower = buildTower(this.lv); d.scene.add(this.tower.g);
    this.fx = new Fx(d.scene);
    const s = d.saved;
    if (s) {
      this.ammo = clamp(Math.floor(Number(s.ammo)) || 0, 0, CFG.maxAmmo);
      this.mag = clamp(Math.floor(Number(s.mag)) || 0, 0, CFG.magSize);
      for (const k of Object.keys(this.kills)) { const v = Number(s.kills?.[k]); if (Number.isFinite(v) && v > 0) this.kills[k] = Math.floor(v); }
    }
    const half = 1.9;
    d.world.setExtraBlock((x, z, r, y) => {
      if (y !== undefined && y > 10.6) return false;
      return Math.abs(x - TOWER.x) < half + r && Math.abs(z - TOWER.z) < half + r;
    });
    if (!d.visiting) this.spawnAll();
    this.buildUi();
  }

  get busy() { return this.st !== 'ground'; }
  /** نقل البرج لمكان جديد (اللاعب ينقله من قائمة النقل). كل مواقع النظام تقرأ TOWER لحظياً */
  private lv = 0;
  private flameT = 0;
  /** مستوى البرج 0..6 (يعيد بناء شكله مع الحفاظ على حالة السلاح والمصباح) */
  setLevel(lv: number) {
    const n = clamp(Math.floor(lv) || 0, 0, TOWER_LOOKS.length - 1);
    if (this.tower && n === this.lv) return;
    this.lv = n;
    if (!this.tower) return;
    const old = this.tower, nt = buildTower(n);
    nt.rifle.visible = old.rifle.visible; nt.crate.visible = old.crate.visible; nt.lamp.visible = old.lamp.visible;
    this.d.scene.remove(old.g); this.tower = nt; this.d.scene.add(nt.g);
  }
  setTowerPos(x: number, z: number) { TOWER.x = x; TOWER.z = z; this.tower.g.position.set(x, 0, z); }
  serialize(): HuntSave { return { ammo: this.ammo, mag: this.mag, kills: { ...this.kills } }; }

  // ---------------- الحيوانات ----------------
  private spawnAnimal(kind: Kind) {
    const zr = ZONES[Math.random() < 0.65 ? 0 : 1];
    const home: Rect = { x0: zr[0], x1: zr[1], z0: zr[2], z1: zr[3] };
    let x = 0, z = 0;
    for (let i = 0; i < 20; i++) {
      x = rand(home.x0, home.x1); z = rand(home.z0, home.z1);
      const dist = Math.hypot(x - TOWER.x, z - TOWER.z);
      if (dist > 30 && dist < 100 && !inForbidden(x, z)) break;
    }
    const a = new Animal(kind, home, x, z);
    a.onDie = an => this.onKilled(an);
    a.onDrip = (px, pz) => this.fx.drip(px, pz);
    a.pickTarget(); this.d.scene.add(a.g); this.animals.push(a);
  }
  private spawnAll() { for (const k of POP) this.spawnAnimal(k); }
  private onKilled(a: Animal) {
    this.kills[a.kind] = (this.kills[a.kind] || 0) + 1;
    const r = CFG.rewardOn ? a.spec.reward : 0;
    if (r > 0) this.d.setMoney(this.d.getMoney() + r);
    const txt = `${a.spec.emoji} نفق ${a.spec.ar}${r ? ` · +${this.d.fmt(r)} د.ع` : ''}`;
    this.d.message(txt, 3500); this.flash(txt, 'kill');
    this.d.onChange();
  }

  // ---------------- الواجهة ----------------
  private buildUi() {
    const root = document.createElement('div'); root.id = 'huntUi';
    root.innerHTML = `
<button id="towerBtn" class="hunt-go hidden">🪜 اصعد البرج</button>
<div id="huntTop" class="hidden" dir="rtl">
  <div class="h-pill" id="hTopInfo"></div>
  <div class="h-row">
    <button id="hScopeBtn">🔭 السكوب</button>
    <button id="hBuyBtn"></button>
    <button id="hDownBtn">⬇️ انزل</button>
  </div>
</div>
<div id="huntScope" class="hidden" dir="rtl">
  <div id="aimPad"></div>
  <div id="scopeMask"></div>${SCOPE_SVG}
  <button id="hExit" class="h-b h-exit">✖</button>
  <div id="hInfo" class="h-pill"></div>
  <div id="hRange" class="h-pill"></div>
  <div id="hMsg" class="hidden"></div>
  <button id="hFire" class="h-b h-fire">🔥<small>أطلق</small></button>
  <button id="hFire2" class="h-b h-fire2">🔥<small>أطلق</small></button>
  <button id="hBreath" class="h-b h-breath">🫁<small>حبس نفس</small></button>
  <button id="hReload" class="h-b h-reload">🔄<small>تعمير</small></button>
  <button id="hZoom" class="h-b h-zoom"></button>
</div>`;
    document.body.appendChild(root);
    for (const id of ['towerBtn', 'huntTop', 'hTopInfo', 'hScopeBtn', 'hBuyBtn', 'hDownBtn', 'huntScope', 'aimPad', 'hExit', 'hInfo', 'hRange', 'hMsg', 'hFire', 'hFire2', 'hBreath', 'hReload', 'hZoom']) this.el[id] = root.querySelector('#' + id) as HTMLElement;
    const on = (id: string, fn: () => void) => this.el[id].addEventListener('click', e => { e.stopPropagation(); fn(); });
    on('towerBtn', () => this.startClimb());
    on('hDownBtn', () => this.startDescend());
    on('hScopeBtn', () => this.enterScope());
    on('hBuyBtn', () => this.buyAmmo());
    on('hExit', () => this.exitScope());
    // أزرار السكوب تشتغل لحظة اللمس (pointerdown) مو بالـ click، حتى تشتغل وإصبع ثاني يسحب للتصويب
    const press = (id: string, fn: () => void) => this.el[id].addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
    press('hFire', () => this.fire());
    press('hFire2', () => this.fire());
    press('hReload', () => this.startReload());
    press('hBreath', () => this.holdBreath());
    press('hZoom', () => { this.zoomI = (this.zoomI + 1) % CFG.zoom.length; this.refreshScope(); });
    // السحب للتصويب: يحرّك الهدف، والكاميرا تلحقه بنعومة (updateScope) · تسارع خفيف للسحبات السريعة، والبطيئة دقيقة
    const pad = this.el.aimPad; let pid = -1, lx = 0, ly = 0, lt = 0;
    pad.addEventListener('pointerdown', e => { if (pid !== -1) return; pid = e.pointerId; lx = e.clientX; ly = e.clientY; lt = performance.now(); pad.setPointerCapture(e.pointerId); });
    pad.addEventListener('pointermove', e => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
      const now = performance.now(), dtm = Math.max(4, now - lt); lt = now;
      const k = AIM.gain * 0.0052 * Math.tan(this.vfov() / 2) / Math.tan(THREE.MathUtils.degToRad(32.5));
      const acc = 1 + Math.min(AIM.accel, Math.hypot(dx, dy) / dtm * 0.3);
      this.tay = wrapPi(this.tay - dx * k * acc);   // دوران حر 360°
      this.tap = clamp(this.tap - dy * k * acc, CFG.minPitch, CFG.maxPitch);
    });
    for (const ev of ['pointerup', 'pointercancel'] as const) pad.addEventListener(ev, e => { if (e.pointerId === pid) pid = -1; });
    this.refreshTop();
  }
  private refreshTop() {
    const money = this.d.getMoney();
    this.el.hBuyBtn.innerHTML = `🛒 علبة ${CFG.boxRounds} طلقة — ${this.d.fmt(CFG.boxPrice)}<i class="coin"></i>`;
    this.el.hBuyBtn.classList.toggle('dim', money < CFG.boxPrice || this.ammo + this.mag >= CFG.maxAmmo);
    const k = this.kills;
    this.el.hTopInfo.innerHTML = `🔫 المخزن ${this.mag}/${CFG.magSize} · احتياط ${this.ammo} &nbsp;|&nbsp; 🐺${k.wolf} 🐗${k.pig} 🦊${k.jackal}`;
  }
  private refreshScope() {
    const dots = Array.from({ length: CFG.magSize }, (_, i) => (i < this.mag ? '●' : '○')).join(' ');
    this.el.hInfo.innerHTML = `<b dir="ltr">${dots}</b> &nbsp; احتياط ${this.ammo}${this.bolt > 0 ? ' · 🔩' : ''}${this.reload > 0 ? ' · 🔄 يعمّر…' : ''}`;
    this.el.hZoom.innerHTML = `🔍<small>×${CFG.zoom[this.zoomI]}</small>`;
    this.el.hBreath.classList.toggle('dim', this.breath <= 0 && this.breathCool > 0);
    this.el.hBreath.classList.toggle('on', this.breath > 0);
  }
  private flash(text: string, kind: string) {
    const m = this.el.hMsg; if (!m) return;
    m.textContent = text; m.className = 'h-' + kind; this.msgT = 2.6;
  }
  private setBody(cls: string | null) {
    for (const c of ['hunt-climb', 'hunt-top', 'hunt-scope']) document.body.classList.toggle(c, c === cls);
  }

  // ---------------- التنقل: صعود / نزول ----------------
  private baseX() { return TOWER.x + LAD.x + LAD.behind; }   // وقفة اللاعب خلف السلم (يواجه البرج)
  private startClimb() {
    if (this.st !== 'ground' || !this.d.canUse()) return;
    this.d.stopAuto();
    const p = this.d.player; this.from.set(p.group.position.x, p.group.position.z);
    p.position.set(this.baseX(), 0, TOWER.z);   // موقع الحفظ يبقى بقاعدة السلم
    this.st = 'approach'; this.t = 0; this.setBody('hunt-climb');
    this.el.towerBtn.classList.add('hidden');
    this.d.message('تطلع السلم… 🪜', 2000);
  }
  private startDescend() {
    if (this.st !== 'top') return;
    this.st = 'descend'; this.t = 0; this.setBody('hunt-climb');
    this.el.huntTop.classList.add('hidden');
    const p = this.d.player; p.group.visible = true; this.tower.rifle.visible = false; this.tower.crate.visible = false; this.tower.lamp.visible = false;
    this.d.camera.fov = 65; this.d.camera.updateProjectionMatrix();
  }
  private towerCam(y: number) {
    const c = this.d.camera;
    c.position.set(TOWER.x + 6.4, y + 2.0, TOWER.z + 4.4);          // من الجنب حتى تبين الأيدي والأرجل على العتبات
    c.lookAt(TOWER.x + LAD.x + 0.2, y + 1.15, TOWER.z);
  }
  private endClimbUp() {
    const p = this.d.player; p.resetPose(); p.group.visible = false; this.st = 'top'; this.setBody('hunt-top');
    this.px = 1.0; this.pz = 0; this.tower.rifle.visible = true; this.tower.crate.visible = true; this.tower.lamp.visible = true;
    this.d.setLook(Math.PI / 2, 0.55);   // يطل ع الشباك الغربي
    this.d.camera.fov = 75; this.d.camera.updateProjectionMatrix();
    this.el.huntTop.classList.remove('hidden'); this.refreshTop();
    this.d.message('وصلت فوق 🎯 — السلاح جاهز. اشتر طلقات وافتح السكوب.', 4200);
  }

  /**
   * وضعية اللاعب على السلم. sig = تقدّم التسلق: كل 1 = خطوة (عتبة) وحدة، من 0 إلى steps (التسلق) ثم +1 (الطلوع فوق السطح).
   * wb = مزج من وقفة عادية (0) إلى الإمساك بالسلم (1).
   * التبادل: الرجل اليسار ثابتة + اليمين تطلع (وبالعكس) واليد المعاكسة تمسك العتبة اللي فوق، والجسم يرتفع بعد ما تستقر الرجل.
   */
  private ladderFrame(sig: number, wb: number) {
    const p = this.d.player, PI = LAD.pitch, TOP = LAD.steps, F = TOWER.floor;
    const lx = TOWER.x + LAD.x, hz = TOWER.z;
    const sc = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const m = clamp(sig - TOP, 0, 1);                       // مرحلة الصعود من السلم للسطح
    const sg = Math.min(sig, TOP), j = Math.min(Math.floor(sg), TOP - 1), fr = sg - j;
    const yTop = -0.02 + PI * TOP;
    const y = sig <= TOP ? -0.02 + PI * (j + sc((fr - 0.2) / 0.8)) : yTop + (F - yTop) * sc(m);
    const bx = lx + LAD.behind - 0.7 * sc(m);
    const hipY = y + 0.92, ankle = 0.06;
    p.group.position.set(bx, y, hz); p.group.rotation.y = -Math.PI / 2;   // يواجه السلم/البرج (-x)

    // ---- الأرجل (x,y بالعالم ثم نحوّلها لإحداثيات الورك)
    let fl: [number, number], fr2: [number, number];
    const even = j % 2 === 0;                                // زوجي: اليسار ثابتة واليمين تتحرك
    if (sig <= TOP) {
      const S = LAD.r0 + PI * j, ef = sc(fr / 0.7);
      const sup: [number, number] = [lx + ankle, S];
      const swg: [number, number] = [lx + ankle + 0.1 * Math.sin(Math.PI * ef), S - PI + 2 * PI * ef];
      fl = even ? sup : swg; fr2 = even ? swg : sup;
    } else {
      const r18 = LAD.r0 + PI * TOP, r17 = r18 - PI, plat = F + 0.005;
      const tl = sc(m * 1.3), tr = sc((m - 0.15) / 0.85);
      fl = [lx + ankle + ((bx - 0.05 + ankle) - (lx + ankle)) * tl, r18 + (plat - r18) * tl];
      fr2 = [lx + ankle + ((bx + 0.05 + ankle) - (lx + ankle)) * tr, r17 + (plat - r17) * tr + 0.14 * Math.sin(Math.PI * tr)];
    }
    const stand: [number, number] = [0, -(0.44 + 0.4775) * 0.999];
    const rel = (f: [number, number]): [number, number] => [stand[0] + (bx - f[0] - stand[0]) * wb, stand[1] + (f[1] - hipY - stand[1]) * wb];

    // ---- الأيدي: العتبة اللي فوق الكتف، واليد المعاكسة للرجل المتحركة هي اللي تنتقل
    const railTop = F + 0.7, zz = 0.27;
    const hv = (side: number, h: number, push: number) => {
      const rail = new THREE.Vector3(lx + 0.03 + push, Math.min(h, railTop), hz + side * zz);
      const rest = new THREE.Vector3(bx - 0.05, y + 0.82, hz + side * 0.3);
      if (sig > TOP) rail.lerp(rest, sc(m));
      return rest.lerp(rail, wb);
    };
    let hl: THREE.Vector3, hr: THREE.Vector3;
    if (sig <= TOP) {
      const Hs = LAD.r0 + PI * (j + 4), eh = sc(fr / 0.8);
      const swH = Hs - PI + 2 * PI * eh, push = 0.05 * Math.sin(Math.PI * eh);
      hl = hv(-1, even ? swH : Hs, even ? push : 0); hr = hv(1, even ? Hs : swH, even ? 0 : push);
    } else { hl = hv(-1, railTop, 0); hr = hv(1, railTop, 0); }

    p.climbPose({ footL: rel(fl), footR: rel(fr2), handL: hl, handR: hr, lean: 0.12 * wb * (1 - m), look: 0.28 * wb * (1 - m), sway: 0.035 * wb * Math.sin(sig * Math.PI) });
    return y;
  }

  // ---------------- السكوب ----------------
  private vfov() { const a = this.d.camera.aspect || 1, h = THREE.MathUtils.degToRad(CFG.hFov); return 2 * Math.atan(Math.tan(h / 2) / CFG.zoom[this.zoomI] / a); }
  private applyFov() { const c = this.d.camera; c.fov = THREE.MathUtils.radToDeg(this.vfov()); c.updateProjectionMatrix(); this.refreshScope(); }
  private enterScope() {
    if (this.st !== 'top') return;
    // يبدي التصويب من نفس اتجاه النظر الحالي
    this.ay = wrapPi(this.lookAngle + Math.PI); this.ap = -0.02; this.tay = this.ay; this.tap = this.ap; this.recoilP = this.recoilY = 0;
    this.st = 'scope'; this.setBody('hunt-scope');
    this.el.huntTop.classList.add('hidden'); this.el.huntScope.classList.remove('hidden');
    this.tower.rifle.visible = false;
    if (this.mag === 0 && this.ammo > 0) this.startReload();
    this.applyFov();
  }
  private exitScope() {
    if (this.st !== 'scope') return;
    this.st = 'top'; this.setBody('hunt-top');
    this.el.huntScope.classList.add('hidden'); this.el.huntTop.classList.remove('hidden');
    this.tower.rifle.visible = true;
    const c = this.d.camera; c.fov = 75; c.updateProjectionMatrix();
    this.d.setLook(wrapPi(this.ay + Math.PI), 0.55);
    this.reload = 0; this.refreshTop();
  }
  private holdBreath() {
    if (this.breath > 0 || this.breathCool > 0) return;
    this.breath = CFG.breathTime; this.refreshScope();
  }
  private startReload() {
    if (this.reload > 0 || this.mag >= CFG.magSize || this.ammo <= 0) { if (this.ammo <= 0 && this.mag < CFG.magSize) this.flash('ما عندك طلقات احتياط — اشتر علبة 🛒', 'miss'); return; }
    this.reloadN = Math.min(CFG.magSize - this.mag, this.ammo);
    this.reload = CFG.reloadBase + CFG.reloadPerRound * this.reloadN;
    this.click(900, 0.06); this.refreshScope();
  }
  private buyAmmo() {
    if (this.st !== 'top') return;
    if (this.ammo + this.mag >= CFG.maxAmmo) return this.d.message('حاملة أكثر عدد طلقات ممكن.', 2500);
    const money = this.d.getMoney();
    if (money < CFG.boxPrice) return this.d.message(`فلوسك ما تكفي — العلبة بـ ${this.d.fmt(CFG.boxPrice)} د.ع`, 3000);
    this.d.setMoney(money - CFG.boxPrice);
    this.ammo = Math.min(CFG.maxAmmo - this.mag, this.ammo + CFG.boxRounds);
    if (this.mag === 0) { const n = Math.min(CFG.magSize, this.ammo); this.mag = n; this.ammo -= n; }   // التعمير الأولي بالهدوء
    this.click(700, 0.05);
    this.d.message(`اشتريت علبة ${CFG.boxRounds} طلقة 🔫`, 2500); this.d.onChange(); this.refreshTop();
  }

  // ---------------- الإطلاق ----------------
  private fire() {
    if (this.st !== 'scope') return;
    if (this.reload > 0 || this.bolt > 0) return;
    if (this.mag <= 0) {
      if (this.ammo > 0) { this.startReload(); return; }   // المخزن فاضي وعندك احتياط: يعمّر لحاله
      this.click(1500, 0.05); this.flash('خلصت الطلقات — اشتر علبة 🛒', 'miss'); return;
    }
    this.mag--; this.bolt = CFG.boltTime;
    this.boom(); navigator.vibrate?.(35);
    // اتجاه الطلقة = منتصف السكوب (مع انتشار صغير جداً)
    const cam = this.d.camera; cam.getWorldDirection(this.ray);
    this.ray.x += rand(-0.0004, 0.0004); this.ray.y += rand(-0.0004, 0.0004); this.ray.normalize();
    this.ro.copy(cam.position);
    const hit = this.cast(this.ro, this.ray);
    const tGround = this.ray.y < -1e-4 ? -this.ro.y / this.ray.y : Infinity;
    if (hit && hit.t < tGround) this.applyHit(hit.a, hit.zone, hit.point);
    else {
      this.flash('💨 طلقة ضايعة', 'miss');
      if (Number.isFinite(tGround) && tGround < 400) { const p = this.ro.clone().addScaledVector(this.ray, tGround); p.y = 0; this.fx.burst(p, 10, 'dust'); }
    }
    this.scare();
    // ارتداد السلاح
    this.recoilP = 0.013; this.recoilY = rand(-0.004, 0.004);
    this.d.onChange(); this.refreshScope();
  }
  private cast(o: THREE.Vector3, dir: THREE.Vector3) {
    let best: { t: number; a: Animal; zone: ZoneName; point: THREE.Vector3 } | null = null;
    const inv = new THREE.Matrix4(), lo = new THREE.Vector3(), ld = new THREE.Vector3();
    for (const a of this.animals) {
      if (a.state === 'dead') continue;
      // فحص سريع بالكرة الكبيرة
      const dx = a.x - o.x, dy = 0.6 - o.y, dz = a.z - o.z, b = dx * dir.x + dy * dir.y + dz * dir.z;
      if (b < 0 || dx * dx + dy * dy + dz * dz - b * b > 2.6) continue;
      a.g.updateMatrixWorld(true); inv.copy(a.g.matrixWorld).invert();
      lo.copy(o).applyMatrix4(inv); ld.copy(dir).transformDirection(inv);
      for (const zn of ZONE_CACHE[a.kind]) {
        const t = raySphere(lo, ld, zn.c, zn.r);
        if (t > 0 && (!best || t < best.t)) best = { t, a, zone: zn.z, point: o.clone().addScaledVector(dir, t) };
      }
    }
    return best;
  }
  private applyHit(a: Animal, zone: ZoneName, point: THREE.Vector3) {
    const m = a.maxHp;
    this.fx.burst(point, 14, 'blood');
    let dmg = 0, kill = false, fatal = false, res: [string, string] = ['', 'miss'];
    const reveal = (txt: string, k: string) => { res = [txt, k]; };
    if (zone === 'head') { kill = true; reveal(`💀 هيدشوت — قتلته ${a.spec.emoji}`, 'kill'); }
    else if (zone === 'neck' || zone === 'vital') {
      dmg = (zone === 'neck' ? 0.7 : 0.8) * m * rand(0.95, 1.05);
      if (a.hp - dmg <= 0) { kill = true; reveal(`✅ إصابة قاتلة — طاح ${a.spec.emoji}`, 'kill'); }
      else if (Math.random() < a.spec.fatal) { fatal = true; reveal(`🩸 إصابة بالغة (${zone === 'neck' ? 'رقبة' : 'صدر'}) — راح يطيح بعد ثواني`, 'fatal'); }
      else { reveal('⚠️ إصابة متوسطة — الطلقة ما اخترقت زين، لازم طلقة ثانية', 'medium'); a.limp = Math.max(a.limp, 0.25); }
    } else if (zone === 'body') {
      dmg = rand(0.5, 0.68) * m;
      if (a.hp - dmg <= 0) { kill = true; reveal(`✅ الطلقة الثانية خلصته ${a.spec.emoji}`, 'kill'); } else reveal('⚠️ إصابة متوسطة (بطن/كفل) — لازم طلقة ثانية', 'medium');
    } else {
      dmg = 0.22 * m;
      if (a.hp - dmg <= 0) { kill = true; reveal(`✅ نزّلته ${a.spec.emoji}`, 'kill'); } else reveal('🦵 إصابة بالرجل — صار يعرج، يحتاج طلقة ثانية', 'light');
    }
    a.hp = Math.max(0, a.hp - dmg);
    if (kill) { a.hp = 0; a.die(); this.onKilled(a); this.flash(res[0], 'kill'); this.d.message(res[0], 3000); return; }
    a.wounded = true;
    if (zone === 'leg') a.limp = Math.min(1, a.limp + 0.6);
    if (zone === 'body') a.limp = Math.min(1, a.limp + 0.3);
    if (fatal) { a.state = 'dying'; a.fatalT = rand(a.spec.fatalSec[0], a.spec.fatalSec[1]); a.zig = Math.random() * 6; a.limp = Math.max(a.limp, 0.2); }
    else a.runFrom(this.ro.x, this.ro.z, rand(5, 8));
    this.flash(res[0], res[1]); this.d.message(res[0], 3000);
  }
  /** صوت الطلقة يخلي الحيوانات القريبة تنتبه وتهرب */
  private scare() {
    for (const a of this.animals) {
      if (!a.alive || a.state === 'dying' || a.state === 'flee') continue;
      const dist = Math.hypot(a.x - TOWER.x, a.z - TOWER.z);
      if (dist < 120) a.startle(rand(0.15, 0.9) + dist / 340, a.kind === 'pig' ? Math.random() < 0.55 : true);
    }
  }

  // ---------------- أصوات (WebAudio مولّد بالكود) ----------------
  private master: DynamicsCompressorNode | null = null;
  private verb: ConvolverNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private audio() {
    if (!this.ac) { try { const C = (window as any).AudioContext || (window as any).webkitAudioContext; this.ac = new C(); } catch { this.ac = null; } }
    if (this.ac && this.ac.state === 'suspended') void this.ac.resume();
    if (this.ac) this.setup(this.ac);
    return this.ac;
  }
  /** سلسلة الصوت: ضاغط (يمنع التشويش) + صدى صحراء مفتوحة */
  private setup(ac: AudioContext) {
    if (this.master) return;
    const sr = ac.sampleRate;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 12; comp.ratio.value = 10; comp.attack.value = 0.001; comp.release.value = 0.3;
    const out = ac.createGain(); out.gain.value = 0.95; comp.connect(out); out.connect(ac.destination);
    const len = Math.floor(sr * 2.6), ir = ac.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.35 * (1 - x) + 0.02);   // الذيل يصير أغمق مع الوقت
        d[i] = lp * 3 * Math.pow(1 - x, 2.4) * Math.min(1, i / (sr * 0.015));
      }
    }
    const cv = ac.createConvolver(); cv.buffer = ir;
    const vg = ac.createGain(); vg.gain.value = 0.6; cv.connect(vg); vg.connect(comp);
    const nl = Math.floor(sr * 2), nb = ac.createBuffer(1, nl, sr), nd = nb.getChannelData(0);
    for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
    this.master = comp; this.verb = cv; this.noiseBuf = nb;
  }
  /** نبضة ضوضاء مفلترة (أساس الفرقعة والدوي والمعدن) */
  private nz(ac: AudioContext, t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, wet = 0.3, q = 0.7) {
    const s = ac.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master!);
    if (wet > 0 && this.verb) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.verb); }
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05);
  }
  private tone(ac: AudioContext, t: number, f0: number, f1: number, dur: number, gain: number, wet = 0.2) {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master!);
    if (wet > 0 && this.verb) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.verb); }
    o.start(t); o.stop(t + dur + 0.02);
  }
  /** نقرة معدنية (ترباس / مخزن) */
  private metal(ac: AudioContext, t: number, freq: number, dur: number, vol: number) {
    this.nz(ac, t, dur, 'bandpass', freq, freq * 0.8, vol, 0.15, 6);
    this.tone(ac, t, freq * 1.6, freq * 1.5, dur * 0.8, vol * 0.2, 0.1);
  }
  /** طلقة قناصة: فرقعة حادة + دوي الفوهة + باس + صدى بعيد + سحب الترباس + سقوط الظرف */
  private boom() {
    const ac = this.audio(); if (!ac || !this.master) return;
    const t = ac.currentTime + 0.005;
    this.nz(ac, t, 0.05, 'highpass', 3500, 1800, 1.0, 0.5, 0.5);     // فرقعة تجاوز سرعة الصوت
    this.nz(ac, t, 0.30, 'bandpass', 2200, 280, 1.0, 0.4, 0.8);      // انفجار الفوهة
    this.nz(ac, t, 0.90, 'lowpass', 1100, 80, 1.1, 0.7);             // الدوي المنخفض
    this.tone(ac, t, 110, 34, 0.5, 1.0, 0.3);                        // ضربة الباس
    this.tone(ac, t, 60, 28, 0.7, 0.7, 0.4);                         // سب باس
    this.nz(ac, t + 0.32, 1.3, 'lowpass', 600, 70, 0.26, 0.9);       // صدى بعيد 1
    this.nz(ac, t + 0.80, 1.4, 'lowpass', 420, 60, 0.13, 0.9);       // صدى بعيد 2
    // سحب الترباس + الظرف الفارغ
    this.metal(ac, t + 0.40, 1800, 0.05, 0.5);                       // رفع الترباس
    this.metal(ac, t + 0.58, 1200, 0.07, 0.7);                       // سحبه للخلف
    this.tone(ac, t + 0.72, 4300, 4200, 0.18, 0.10, 0.3);            // الظرف يطيح
    this.tone(ac, t + 0.80, 5200, 5100, 0.12, 0.06, 0.3);
    this.metal(ac, t + 0.88, 1000, 0.06, 0.6);                       // دفعه للأمام
    this.metal(ac, t + 1.04, 2200, 0.05, 0.8);                       // قفله
  }
  private click(freq: number, dur: number) {
    const ac = this.audio(); if (!ac || !this.master) return;
    this.metal(ac, ac.currentTime, freq * 1.6, 0.05 + dur, 0.6);
  }

  // ---------------- الحلقة ----------------
  private lookAngle = 0; private uiT = 0;
  /** يرجع true إذا اللاعب بالبرج (الكاميرا بإيد هذا الموديل) */
  update(dt: number, move: THREE.Vector3, camAngle: number, camPitch: number): boolean {
    this.flameT += dt;   // رفرفة لهب مشاعل البرج (المستوى 7)
    this.tower.flames.forEach((f, i) => { const b = f.userData.base as number; f.scale.y = b * (1 + 0.22 * Math.sin(this.flameT * 13 + i * 1.9) + 0.08 * Math.sin(this.flameT * 29 + i)); });
    this.lookAngle = camAngle;
    this.fx.update(dt);
    this.updateAnimals(dt);
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.el.hMsg.className = 'hidden'; }
    const p = this.d.player, c = this.d.camera;
    switch (this.st) {
      case 'ground': {
        const free = !this.d.visiting && this.d.canUse();
        const near = free && Math.hypot(p.position.x - (TOWER.x + 2.7), p.position.z - TOWER.z) < 2.6;
        this.el.towerBtn.classList.toggle('hidden', !near);
        if (near && (this.btnT -= dt) <= 0) { this.btnT = 0.12; this.placeTowerBtn(); }
        return false;
      }
      case 'approach': {
        // يمشي لقاعدة السلم ويواجه البرج
        const bx = this.baseX(), dist = Math.hypot(bx - this.from.x, TOWER.z - this.from.y), dur = clamp(dist / 3.0, 0.5, 1.4);
        this.t += dt; const u = clamp(this.t / dur, 0, 1), e = u * u * (3 - 2 * u);
        const x = this.from.x + (bx - this.from.x) * e, z = this.from.y + (TOWER.z - this.from.y) * e;
        p.group.position.set(x, 0, z);
        const dir = u < 0.8 && dist > 0.3 ? new THREE.Vector3(bx - this.from.x, 0, TOWER.z - this.from.y) : new THREE.Vector3(-1, 0, 0);
        p.turn(dir, dt); p.animate(dt, u < 1 ? 0.7 : 0);
        this.towerCam(0);
        if (u >= 1) { this.st = 'climb'; this.t = 0; p.group.rotation.y = -Math.PI / 2; }
        return true;
      }
      case 'climb': {
        // 0.4 ث يمسك السلم → يتسلق خطوة كل 0.34 ث → يطلع فوق السطح بـ 0.9 ث
        const PREP = 0.4, STEP = 0.34, MOUNT = 0.9, tClimb = LAD.steps * STEP;
        this.t += dt; const wb = clamp(this.t / PREP, 0, 1), u = Math.max(0, this.t - PREP);
        const sig = u < tClimb ? u / STEP : LAD.steps + clamp((u - tClimb) / MOUNT, 0, 1);
        const y = this.ladderFrame(sig, wb * wb * (3 - 2 * wb));
        this.towerCam(y);
        if (u >= tClimb + MOUNT) this.endClimbUp();
        return true;
      }
      case 'descend': {
        // يطلع من السطح للسلم (0.9 ث) → ينزل خطوة كل 0.3 ث → يفلت السلم (0.4 ث)
        const MOUNT = 0.9, STEP = 0.3, REL = 0.4, tDown = LAD.steps * STEP;
        this.t += dt; const t = this.t;
        const sig = t < MOUNT ? LAD.steps + 1 - t / MOUNT : Math.max(0, LAD.steps - (t - MOUNT) / STEP);
        const rel = clamp((t - MOUNT - tDown) / REL, 0, 1), wb = 1 - rel * rel * (3 - 2 * rel);
        p.group.visible = true;
        const y = this.ladderFrame(sig, wb);
        this.towerCam(y);
        if (rel >= 1) {
          this.st = 'ground'; this.setBody(null); p.resetPose();
          p.group.position.set(this.baseX(), 0, TOWER.z); p.position.set(this.baseX(), 0, TOWER.z);
          p.group.rotation.y = -Math.PI / 2;
          this.d.setLook(Math.PI / 2, 0.55);
          this.d.onChange(); return false;
        }
        return true;
      }
      case 'top': {
        const len = move.length();
        if (len > 0.12) {
          const mv = move.clone().normalize().applyAxisAngle(UP, camAngle), sp = 1.7 * Math.min(1, len);
          this.px = clamp(this.px + mv.x * sp * dt, -1.35, 1.35); this.pz = clamp(this.pz + mv.z * sp * dt, -1.35, 1.35);
        }
        const lp = clamp((0.55 - camPitch) * 1.1, -0.7, 0.7);
        c.position.set(TOWER.x + this.px, TOWER.floor + 1.6, TOWER.z + this.pz);
        c.lookAt(c.position.x - Math.sin(camAngle) * Math.cos(lp), c.position.y + Math.sin(lp), c.position.z - Math.cos(camAngle) * Math.cos(lp));
        this.uiT += dt; if (this.uiT > 0.5) { this.uiT = 0; this.refreshTop(); }
        return true;
      }
      case 'scope': this.updateScope(dt); return true;
    }
    return false;
  }
  /** زر الصعود يطلع فوق أزرار الحظيرة (علف/استلام) إذا ظاهرة، حتى ما يتراكب عليها */
  private placeTowerBtn() {
    const btn = this.el.towerBtn, pen = document.getElementById('penBox');
    const r = pen && !pen.classList.contains('hidden') ? pen.getBoundingClientRect() : null;
    btn.style.bottom = r && r.height > 0 ? `${Math.round(window.innerHeight - r.top + 14)}px` : '';
  }
  private updateScope(dt: number) {
    const c = this.d.camera;
    this.swayT += dt;
    if (this.breath > 0) { this.breath -= dt; if (this.breath <= 0) { this.breathCool = 5; this.refreshScope(); } }
    else if (this.breathCool > 0) { this.breathCool -= dt; if (this.breathCool <= 0) this.refreshScope(); }
    const calm = this.breath > 0 ? 0.12 : this.breathCool > 0 ? 1.7 : 1;
    const A = CFG.sway * calm, t = this.swayT;
    const sy = A * (Math.sin(t * 1.3) + 0.6 * Math.sin(t * 2.9 + 1)), sp = A * (Math.cos(t * 1.1) + 0.5 * Math.sin(t * 3.3) + 0.35 * Math.sin(t * 7.1));
    this.recoilP *= Math.exp(-dt * 4.5); this.recoilY *= Math.exp(-dt * 4.5);
    if (this.bolt > 0) { this.bolt -= dt; if (this.bolt <= 0) { if (this.mag === 0 && this.ammo > 0) this.startReload(); this.refreshScope(); } }   // تعمير تلقائي بعد آخر طلقة
    if (this.reload > 0) {
      this.reload -= dt;
      if (this.reload <= 0) { this.click(1000, 0.06); this.mag += this.reloadN; this.ammo -= this.reloadN; this.reloadN = 0; this.d.onChange(); this.refreshScope(); }
    }
    // نعومة التصويب: الاتجاه الفعلي يلحق الهدف (مستقل عن معدل الإطارات)
    const sa = 1 - Math.exp(-dt * AIM.smooth);
    this.ay = wrapPi(this.ay + wrapPi(this.tay - this.ay) * sa);
    this.ap += (this.tap - this.ap) * sa;
    const tf = THREE.MathUtils.radToDeg(this.vfov());   // تبديل التكبير بنعومة
    if (Math.abs(c.fov - tf) > 0.01) { c.fov += (tf - c.fov) * (1 - Math.exp(-dt * AIM.zoomSmooth)); c.updateProjectionMatrix(); }
    const psi = this.ay + sy + this.recoilY, phi = this.ap + sp + this.recoilP;
    const dx = Math.sin(psi) * Math.cos(phi), dy = Math.sin(phi), dz = Math.cos(psi) * Math.cos(phi);
    c.position.set(TOWER.x + this.px, TOWER.floor + 1.6, TOWER.z + this.pz);
    c.lookAt(c.position.x + dx, c.position.y + dy, c.position.z + dz);
    // مقياس المسافة
    this.ro.copy(c.position); this.ray.set(dx, dy, dz);
    const h = this.cast(this.ro, this.ray), tg = this.ray.y < -1e-4 ? -this.ro.y / this.ray.y : Infinity;
    const dist = h && h.t < tg ? h.t : tg;
    this.el.hRange.textContent = Number.isFinite(dist) && dist < 999 ? `📏 ${Math.round(dist)} م` : '📏 --';
    if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) this.refreshScope();
  }
  /** بعد atm.update: بالسكوب نبعّد الضباب حتى نشوف الحيوانات البعيدة */
  postAtmosphere(fog: THREE.Fog | null) { if (this.st === 'scope' && fog) { fog.near = 160; fog.far = 420; } }

  private updateAnimals(dt: number) {
    if (this.d.visiting) return;
    const px = TOWER.x, pz = TOWER.z;
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      a.update(dt, px, pz);
      const far = Math.hypot(a.x - px, a.z - pz) > 190;
      if ((a.state === 'dead' && a.deadT > CFG.corpseTime) || far) {
        if (a.state === 'dead') this.fx.burst(new THREE.Vector3(a.x, 0.3, a.z), 10, 'dust');
        this.d.scene.remove(a.g); this.animals.splice(i, 1);
        this.respawn.push({ kind: a.kind, t: rand(20, 55) });
      }
    }
    for (let i = this.respawn.length - 1; i >= 0; i--) { const r = this.respawn[i]; r.t -= dt; if (r.t <= 0) { this.spawnAnimal(r.kind); this.respawn.splice(i, 1); } }
  }
}

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - cc;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc); let t = -b - s; if (t < 0) t = -b + s;
  return t;
}
