// واجهات البيوت 1..10 (مجسمات 3D حسب تصميم صاحب اللعبة). الغرفة الداخلية والباب بـ world.ts
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** نصف عرض البيت لكل مستوى (للعوائق والعشب والثلج) */
export const HOUSE_HALF = [4, 4, 4, 5.6, 5.8, 6.2, 6.2, 6.6, 6.6, 6.6, 7.4];
export const houseHalf = (lv: number) => HOUSE_HALF[lv] ?? 4;
/** لون جدران وسقف الغرفة الأرضية */
export const HOUSE_WALL = [0xcdb58e, 0xcdb58e, 0xeadcc0, 0xeadcc0, 0xecdcbc, 0xeddab8, 0xedd9c0, 0xefdcb6, 0xefdcbc, 0xecd8b2, 0xeee2ca];
export const HOUSE_ROOF = [0x7a5634, 0x7a5634, 0xe0cfae, 0xe0cfae, 0xe0cfae, 0xe0cfae, 0xe0cfae, 0xe4d3b0, 0xe4d3b0, 0xe4d3b0, 0xd4a82c];

const MARBLE = 0x1c1b20;
/** رخام أسود بعروق ذهبية (قصر لفل 10) */
function marbleTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d')!; x.fillStyle = '#1b1a1f'; x.fillRect(0, 0, 128, 128);
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) {
    let px = rnd() * 128, py = rnd() * 128;
    x.strokeStyle = i % 3 ? 'rgba(214,170,70,.75)' : 'rgba(235,225,200,.35)'; x.lineWidth = i % 4 ? 1 : 2;
    x.beginPath(); x.moveTo(px, py);
    for (let j = 0; j < 5; j++) { px += (rnd() - .5) * 40; py += rnd() * 26 - 6; x.lineTo(px, py); }
    x.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function houseMat(c: number, glow = 0) {
  const k = c + ':' + glow;
  let m = mats.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: .8, emissive: glow ? c : 0x000000, emissiveIntensity: glow }); if (c === MARBLE) { m.color.set(0xffffff); m.map = marbleTex(); m.roughness = .35; } mats.set(k, m); }
  return m;
}
type G = THREE.Group;
function put(g: G, geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, glow = 0) {
  const m = new THREE.Mesh(geo, houseMat(c, glow)); m.position.set(x, y, z); g.add(m); return m;
}
const box = (g: G, w: number, h: number, d: number, c: number, x: number, y: number, z: number, glow = 0) => put(g, new THREE.BoxGeometry(w, h, d), c, x, y, z, glow);
const cyl = (g: G, rt: number, rb: number, h: number, c: number, x: number, y: number, z: number, seg = 10) => put(g, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z);

const WOOD = 0x7a4424, IRON = 0x25262a, GOLD = 0xd4a82c, BLUE = 0x1f4f86, WARM = 0xffc45a, DARKROOF = 0x2b2c33, LEAF = 0x3f7a32;

/** شباك بإطار وتقسيمة */
function win(g: G, x: number, y: number, z: number, w: number, h: number, frame: number, glass: number, glow = 0) {
  box(g, w + .16, h + .16, .08, frame, x, y, z);
  box(g, w, h, .06, glass, x, y, z + .04, glow);
  box(g, .05, h, .04, frame, x, y, z + .08);
  box(g, w, .05, .04, frame, x, y + h * .18, z + .08);
  box(g, w + .34, .09, .18, frame, x, y - h / 2 - .1, z + .05);
}
/** شباك مقوّس */
function arch(g: G, x: number, y: number, z: number, w: number, h: number, frame: number, glass: number) {
  win(g, x, y, z, w, h, frame, glass, .5);
  put(g, new THREE.CircleGeometry(w / 2, 14, 0, Math.PI), glass, x, y + h / 2 + .06, z + .09, .5);
  put(g, new THREE.TorusGeometry(w / 2 + .04, .07, 6, 14, Math.PI), frame, x, y + h / 2 + .06, z + .08);
}
/** محجر حديد */
function rail(g: G, x0: number, x1: number, y: number, z: number, c = IRON) {
  const w = x1 - x0, n = Math.max(2, Math.round(w / .28));
  box(g, w, .07, .07, c, (x0 + x1) / 2, y + .8, z);
  for (let i = 0; i <= n; i++) box(g, .045, .8, .045, c, x0 + w * i / n, y + .4, z);
}
/** بلكونة نص دائرية */
function roundBalcony(g: G, x: number, y: number, z: number, r: number, slab: number, iron = IRON) {
  const s = put(g, new THREE.CylinderGeometry(r, r, .2, 20, 1, false, -Math.PI / 2, Math.PI), slab, x, y, z); s.scale.z = .5;
  const t = put(g, new THREE.TorusGeometry(r - .06, .04, 5, 24, Math.PI), iron, x, y + .9, z); t.rotation.x = Math.PI / 2; t.scale.y = .5;
  for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; box(g, .045, .8, .045, iron, x + Math.cos(a) * (r - .06), y + .5, z + Math.sin(a) * (r - .06) * .5); }
}
function column(g: G, x: number, z: number, y0: number, h: number, c: number, cap = c, r = .17) {
  cyl(g, r, r, h, c, x, y0 + h / 2, z);
  box(g, r * 2.8, .18, r * 2.8, cap, x, y0 + .09, z);
  box(g, r * 2.8, .18, r * 2.8, cap, x, y0 + h - .09, z);
}
/** سطح مستوي بكورنيش */
function slab(g: G, x: number, y: number, z: number, w: number, d: number, c: number, trim: number) {
  box(g, w, .22, d, c, x, y, z); box(g, w + .3, .1, d + .3, trim, x, y + .16, z);
}
/** سقف هرمي غامق */
function hip(g: G, x: number, y: number, z: number, w: number, d: number, h: number, c: number) {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4); geo.rotateY(Math.PI / 4); geo.scale(w, h, d);
  put(g, geo, c, x, y + h / 2, z);
}
function planter(g: G, x: number, z: number, s = 1) {
  cyl(g, .22 * s, .16 * s, .34 * s, 0xc9bba2, x, .17 * s, z);
  put(g, new THREE.IcosahedronGeometry(.3 * s, 0), LEAF, x, .55 * s, z);
}
function lamp(g: G, x: number, y: number, z: number) {
  box(g, .14, .3, .14, WARM, x, y, z, 1); box(g, .2, .05, .2, IRON, x, y + .18, z);
}

/** u = فوگ (يختفي لمن اللاعب جوّه) · y = أرضي (يبقى ظاهر) */
export function buildHouseModel(lv: number, u: G, y: G) {
  if (lv < 1) return 0;
  const hw = houseHalf(lv), wall = HOUSE_WALL[lv], F = 2.9;   // F = وجه الواجهة
  const rich = lv >= 7, gold = lv >= 10;
  const trim = gold ? GOLD : rich ? 0xf7ecd4 : 0xf3e6c8;
  const frame = lv === 1 ? WOOD : gold ? GOLD : rich ? 0x3a2a1e : lv === 2 ? 0xf6efe0 : 0x5a3d2a;
  const glass = lv === 1 ? 0x241a14 : rich ? WARM : BLUE, glow = gold ? .8 : lv >= 9 ? .6 : rich ? .25 : 0;

  // إطار الباب ودرجة المدخل
  for (const s of [-1, 1]) box(y, .16, 2.4, .2, frame, s * 1.4, 1.2, F + .1);
  box(y, 2.96, .16, .2, frame, 0, 2.42, F + .1);
  if (lv >= 2) box(y, 3.4, .1, .8, trim, 0, .05, F + .45);

  if (lv === 1) {   // بيت طين متشقق بسقف خشب مكسّر
    for (const s of [-1, 1]) win(y, s * 2.65, 1.75, F + .14, .95, .95, frame, glass);
    for (const [x, h, len, a] of [[-3.5, 2.4, .9, 1.1], [-3.2, .8, .7, -.6], [-1.8, 2.7, .6, .5], [1.9, .7, .8, .9], [3.4, 2.5, 1, -1], [3.6, 1, .6, .4], [-2, .5, .5, -1.2]])
      box(y, len, .035, .02, 0x8a7253, x, h, F + .02).rotation.z = a;
    for (const s of [-1, 1]) {   // سقف مائل من الواح
      const zc = s * 1.75;
      for (let i = 0; i < 15; i++) {
        const b = box(u, .57, .1, 3.7 + (i * 7 % 3) * .12, [0x8a6238, 0x6e4a2c, 0x9a7446, 0x5c3e26][(i * 3 + (s > 0 ? 1 : 0)) % 4], -4.1 + i * .586, 3.95, zc);
        b.rotation.x = s * .24; b.rotation.y = (i % 4 - 1.5) * .012;
      }
    }
    box(u, 8.8, .14, .3, 0x4a3220, 0, 4.41, 0);
    return 4.5;
  }

  const wings = hw > 4, W = hw * 2;
  // الأجنحة الأرضية
  if (wings) for (const s of [-1, 1]) {
    const w = hw - 4, x = s * (4 + w / 2);
    box(y, w, 3.1, 5.6, wall, x, 1.55, -.2);
    if (lv === 9 || gold) win(y, x, 1.55, 2.64, w - .6, 2.3, frame, glass, glow);
    else win(y, x, 1.75, 2.64, Math.min(1.3, w - .5), 1.25, frame, glass, glow);
  }
  // شبابيك الغرفة
  for (const s of [-1, 1]) {
    if (lv === 9 || gold) win(y, s * 2.65, 1.55, F + .14, 1.5, 2.3, frame, glass, glow);
    else win(y, s * 2.65, 1.75, F + .14, lv === 2 ? 1.2 : 1.3, 1.3, frame, glass, glow);
  }

  if (lv === 2) {
    slab(u, 0, 3.55, 0, 8.6, 6.4, wall, trim);
    for (const s of [-1, 1]) { box(y, .25, 3.1, .12, trim, s * 1.8, 1.55, F + .06); planter(y, s * 3.6, 3.5); planter(y, s * 4.25, 3.3, .7); }
    return 3.8;
  }

  const up = 3.42, H = lv >= 9 ? 3.6 : 3, top = up + H;
  // الطابق الثاني
  box(u, 8, H, 5.9, wall, 0, up + H / 2, -.05);
  if (wings) for (const s of [-1, 1]) {
    const w = hw - 4, x = s * (4 + w / 2), h = H - .35;
    box(u, w, h, 5.5, wall, x, 3.1 + h / 2, -.25);
    slab(u, x, 3.1 + h + .1, -.25, w + .2, 5.8, wall, trim);
    if (lv === 8) arch(u, x, up + 1.25, 2.54, Math.min(1.1, w - .6), 1.2, trim, glass);
    else if (lv === 9 || gold) win(u, x, up + 1.5, 2.54, w - .6, 2.2, frame, glass, glow);
    else win(u, x, up + 1.3, 2.54, Math.min(1.2, w - .5), 1.5, frame, glass, glow);
    if (lv >= 7) hip(u, x, 3.1 + h + .3, -.25, w + .3, 5.6, gold ? 1.3 : .8, DARKROOF);
  }
  box(u, lv === 3 ? W + .3 : 8.4, .25, 6.4, trim, 0, 3.3, 0);
  slab(u, 0, top + .1, 0, 8.3, 6.3, wall, trim);

  // شبابيك الطابق الثاني
  if (lv === 9 || gold) {
    for (const x of [-2.7, 0, 2.7]) win(u, x, up + H / 2, 2.96, 1.8, H - .7, frame, glass, glow);
    for (const x of [-3.85, -1.35, 1.35, 3.85]) box(u, .3, H, .3, trim, x, up + H / 2, 3.05);
  } else {
    win(u, 0, up + 1.15, 2.96, 1.7, 1.9, frame, glass, glow);
    for (const s of [-1, 1]) {
      if (lv === 8) arch(u, s * 2.7, up + 1.2, 2.96, 1, 1.3, trim, glass);
      else win(u, s * 2.7, up + 1.25, 2.96, 1.1, 1.6, frame, glass, glow);
    }
  }

  if (lv === 3) {   // طارمة بأعمدة خشب + محجر على اليسار + تانكي
    for (const x of [-5.3, -4.1, -1.9, 1.9]) column(y, x, 4.5, 0, 3.15, WOOD, trim, .15);
    slab(u, -1.7, 3.25, 3.75, 7.8, 1.9, wall, trim);
    rail(u, -5.5, 2.1, 3.45, 4.65);
    box(u, 4.6, .5, .25, wall, -2.4, top + .45, 3.0);
    for (const s of [-1, 1]) box(u, 2.5, .14, .35, trim, -2.4 + s * 1.17, top + .92, 3.0).rotation.z = -s * .2;
    cyl(u, .65, .65, 1.15, 0x17191d, 4.3, top + .9, -.5, 16); cyl(u, .25, .25, .12, 0x17191d, 4.3, top + 1.54, -.5);
  } else if (lv === 4) {   // بلكونة طويلة على عرض الدار
    for (const x of [-1.8, 1.8]) box(y, .4, 3.2, .4, trim, x, 1.6, 4.2);
    slab(u, 0, 3.3, 3.6, W + .2, 1.5, wall, trim);
    rail(u, -hw, hw, 3.5, 4.3);
  } else if (lv === 5 || lv === 6) {   // أعمدة طويلة + بلكونة مدورة
    for (const x of lv === 5 ? [-4, -1.9, 1.9, 4] : [-1.9, 1.9]) {
      box(y, .38, 3.3, .38, trim, x, 1.65, 3.85); box(u, .38, H, .38, trim, x, up + H / 2, 3.85);
    }
    slab(u, 0, top + .15, 3.4, lv === 5 ? 8.6 : 4.4, 1.3, wall, trim);
    roundBalcony(u, 0, 3.35, 3.5, 2, trim);
    for (const s of [-1, 1]) {
      box(u, hw - 1.9, .2, 1.1, trim, s * (1.9 + (hw - 1.9) / 2), 3.3, 3.4);
      rail(u, s > 0 ? 2.1 : -hw, s > 0 ? hw : -2.1, 3.4, 3.9);
      if (lv === 6) { column(y, s * hw, 2.3, 0, 3.2, wall, trim, .45); column(u, s * hw, 2.3, 3.2, H - .3, wall, trim, .45); }
    }
  } else {   // 7..10: مدخل بأعمدة وبلكونة فوگه
    const col = gold ? GOLD : 0xf7eeda;
    for (const x of gold ? [-4, -2.5, -1.75, 1.75, 2.5, 4] : [-2.5, -1.8, 1.8, 2.5]) column(y, x, 4.6, .1, 3.05, gold ? MARBLE : col, trim, .18);
    for (const x of [-4, 4]) column(u, x, 3.35, up, H, gold ? MARBLE : col, trim, .2);
    slab(u, 0, 3.28, 3.9, gold ? 8.8 : 5.6, 1.9, gold ? GOLD : wall, trim);
    rail(u, gold ? -4.3 : -2.7, gold ? 4.3 : 2.7, 3.45, 4.75);
    if (wings) for (const s of [-1, 1]) rail(u, s > 0 ? 4.4 : -hw, s > 0 ? hw : -4.4, 3.25, 2.75);
    for (const s of [-1, 1]) { lamp(y, s * 1.75, 2.1, F + .2); lamp(y, s * 3.75, 2.1, F + .2); planter(y, s * 3.2, 5.1); planter(y, s * (hw - .3), 3.5, .8); }
  }
  if (lv <= 6) for (const s of [-1, 1]) planter(y, s * 3.3, 4.6, .8);

  if (lv === 7) hip(u, 0, top + .3, -.3, 7.6, 5.4, .9, DARKROOF);
  if (lv === 8) {   // جملون مثلث وشعار
    hip(u, 0, top + .3, -.5, 8, 5.4, 1, DARKROOF);
    for (const s of [-1, 1]) box(u, 2.35, .2, .4, trim, s * 1.08, top + .68, 3.05).rotation.z = -s * .36;
    put(u, new THREE.TorusGeometry(.22, .07, 6, 14), GOLD, 0, top + .5, 3.2);
  }
  if (lv === 9) { slab(u, 0, top + .55, .1, 4, 6, wall, trim); }
  if (gold) {   // القصر الملكي: سقوف سوده وذهب وقبب ونافورة
    hip(u, 0, top + .3, -.2, 8.6, 6.4, 1.7, DARKROOF);
    box(u, 4.2, .9, .5, GOLD, 0, top + .65, 3.0); hip(u, 0, top + 1.1, 2.7, 4.6, 1.4, .8, DARKROOF);
    put(u, new THREE.OctahedronGeometry(.45), GOLD, 0, top + .7, 3.35, .5).scale.set(1.6, .8, .3);
    for (const x of [-hw + .5, -4, 4, hw - .5]) {
      const yy = Math.abs(x) > 4.5 ? top + .9 : top + .5, zz = Math.abs(x) > 4.5 ? -.25 : 1.8;
      put(u, new THREE.SphereGeometry(.38, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), GOLD, x, yy, zz, .3);
      cyl(u, 0, .09, .9, GOLD, x, yy + .7, zz, 6);
    }
    for (const x of [-hw, -4, 4, hw]) { column(y, x, 2.95, 0, 3.15, MARBLE, GOLD, .2); column(u, x, 2.95, 3.2, H - .3, MARBLE, GOLD, .18); }
    for (const yy of [3.12, top]) box(u, W + .3, .14, .14, GOLD, 0, yy, 2.98, .4);
    // النافورة قدّام المدخل
    cyl(y, 1.15, 1.25, .36, 0xe8e0cc, 0, .18, 7.6, 20); cyl(y, 1, 1, .06, 0x52c4ee, 0, .39, 7.6, 20);
    cyl(y, .1, .16, .9, 0xe8e0cc, 0, .8, 7.6); cyl(y, .5, .2, .14, 0xe8e0cc, 0, 1.25, 7.6, 14);
    cyl(y, 0, .14, .8, 0xd8f4ff, 0, 1.7, 7.6, 8);
  }
  if (gold) royalBackAndSides(u, y, hw, up, H, top);
  return top + (gold ? 2 : 1);
}

/** يبني على وجه حائط: x على طول الحائط و z للخارج، وبعدين يدوّره لمكانه */
function face(g: G, ry: number, px: number, pz: number, build: (t: G) => void) {
  const t = new THREE.Group(); build(t);
  for (const c of [...t.children]) { c.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); c.position.x += px; c.position.z += pz; c.rotation.y += ry; g.add(c); }
}
/** قطعة واجهة: قاعدة رخام، أعمدة، شبابيك مضوية، حزام ذهب وفوانيس */
function royalWall(t: G, x0: number, x1: number, y0: number, h: number, bays: number, balcony: boolean) {
  const w = x1 - x0, mid = (x0 + x1) / 2, bw = w / bays;
  box(t, w, .5, .1, MARBLE, mid, y0 + .25, .05);
  box(t, w + .1, .1, .16, GOLD, mid, y0 + .54, .08, .2);
  box(t, w + .2, .16, .24, GOLD, mid, y0 + h - .08, .12, .3);
  for (let i = 0; i < bays; i++) {
    const x = x0 + bw * (i + .5);
    win(t, x, y0 + h * .52, .08, Math.min(1.5, bw - .9), h - 1.3, GOLD, WARM, .8);
  }
  for (let i = 0; i <= bays; i++) {
    const x = x0 + bw * i;
    box(t, .34, h, .22, MARBLE, x, y0 + h / 2, .11);
    for (const yy of [.62, h - .28]) box(t, .5, .16, .34, GOLD, x, y0 + yy, .15);
    lamp(t, x, y0 + h * .62, .34);
  }
  if (balcony) { box(t, w, .14, .8, GOLD, mid, y0 + .02, .4); rail(t, x0, x1, y0 + .08, .76, GOLD); }
}
/** خلفية وجوانب القصر الملكي حتى ما تبقى حيطان فارغة */
function royalBackAndSides(u: G, y: G, hw: number, up: number, H: number, top: number) {
  const Z = -3.02;
  // الخلف: الوسط يختفي لمن اللاعب جوّه، والأجنحة الأرضية تبقى
  face(u, Math.PI, 0, Z, t => { royalWall(t, -4, 4, 0, 3.15, 3, false); royalWall(t, -4, 4, up, H, 3, true); });
  for (const s of [-1, 1]) {
    const cx = s * (4 + (hw - 4) / 2), half = (hw - 4) / 2;
    face(y, Math.PI, cx, Z, t => royalWall(t, -half, half, 0, 3.1, 1, false));
    face(u, Math.PI, cx, Z, t => royalWall(t, -half, half, up, H - .35, 1, false));
    // الجوانب
    face(y, s * Math.PI / 2, s * (hw + .02), -.2, t => royalWall(t, -2.7, 2.7, 0, 3.1, 2, false));
    face(u, s * Math.PI / 2, s * (hw + .02), -.25, t => royalWall(t, -2.65, 2.65, up, H - .35, 2, false));
  }
  // تاج ذهبي بالخلف مثل الواجهة
  face(u, Math.PI, 0, Z, t => {
    put(t, new THREE.OctahedronGeometry(.45), GOLD, 0, top + .55, .3, .4).scale.set(1.5, 1, .3);
  });
}

/** يدمج المجسمات حسب اللون (أداء أحسن للموبايلات) */
export function mergeByMaterial(g: G) {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const c of [...g.children]) {
    const m = c as THREE.Mesh; if (!m.isMesh) continue;
    m.updateMatrix();
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrix);
    const mat = m.material as THREE.Material;
    (by.get(mat) ?? by.set(mat, []).get(mat)!).push(geo);
    m.geometry.dispose(); g.remove(m);
  }
  for (const [mat, list] of by) { const geo = mergeGeometries(list); if (geo) g.add(new THREE.Mesh(geo, mat)); list.forEach(x => x.dispose()); }
}
