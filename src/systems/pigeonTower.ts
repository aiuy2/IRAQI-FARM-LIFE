// برج الحمام: 10 مستويات، وفوقه المطيار (سطح الإقلاع والهبوط) والحمام يطير ويحط عليه
import * as THREE from 'three';

// ---------- أدوات صغيرة ----------
const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (c: number, glow = 0, rough = .85) => {
  const k = `${c}:${glow}:${rough}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: rough });
    if (glow) { m.emissive.set(glow); m.emissiveIntensity = 1; }
    mats.set(k, m);
  }
  return m;
};
function mesh(p: THREE.Object3D, geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, glow = 0, rough = .85) {
  const m = new THREE.Mesh(geo, mat(c, glow, rough)); m.position.set(x, y, z); p.add(m); return m;
}
const box = (p: THREE.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number, glow = 0) =>
  mesh(p, new THREE.BoxGeometry(w, h, d), c, x, y, z, glow);
const cyl = (p: THREE.Object3D, rt: number, rb: number, h: number, c: number, x: number, y: number, z: number, seg = 16) =>
  mesh(p, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z);
const ball = (p: THREE.Object3D, r: number, c: number, x: number, y: number, z: number, glow = 0) =>
  mesh(p, new THREE.SphereGeometry(r, 14, 10), c, x, y, z, glow);
/** حلقة أفقية رفيعة (سياج / درابزين) */
const ring = (p: THREE.Object3D, r: number, tube: number, c: number, y: number, rough = .85) => {
  const m = mesh(p, new THREE.TorusGeometry(r, tube, 6, 40), c, 0, y, 0, 0, rough); m.rotation.x = Math.PI / 2; return m;
};
const dome = (p: THREE.Object3D, r: number, c: number, x: number, y: number, z: number) =>
  mesh(p, new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), c, x, y, z, 0, .45);
const clear = (g: THREE.Object3D) => { for (const c of [...g.children]) { g.remove(c); c.traverse(o => (o as THREE.Mesh).geometry?.dispose()); } };

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const M4 = (x: number, y: number, z: number, ry = 0) =>
  new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(1, 1, 1));
/** مجموعة نسخ (Instanced) = رسمة وحدة لمئات القطع الصغيرة (فتحات الأعشاش مثلاً) */
function instanced(p: THREE.Object3D, geo: THREE.BufferGeometry, c: number, ms: THREE.Matrix4[], glow = 0) {
  if (!ms.length) { geo.dispose(); return; }
  const im = new THREE.InstancedMesh(geo, mat(c, glow), ms.length);
  ms.forEach((m, i) => im.setMatrixAt(i, m));
  im.instanceMatrix.needsUpdate = true; p.add(im);
}

// ---------- ألوان ----------
const GOLD = 0xd4af37, TURQ = 0x1fa3a0, DARK = 0x2a1d12, WOOD = 0x7a5a34, DWOOD = 0x5b3d22;
const STONE = 0xcfc6b0, MARBLE = 0xf6f3ea;

type Slot = { p: THREE.Vector3; yaw: number };
type Bird = {
  g: THREE.Group; wl: THREE.Object3D; wr: THREE.Object3D;
  state: 'perch' | 'up' | 'fly' | 'down'; t: number; dur: number; wait: number;
  slot: Slot; from: THREE.Vector3; ang: number; dir: number; spd: number; rad: number; alt: number; ph: number; flyLeft: number;
};

// ---------- الحمام: هندسة مشتركة ----------
const gBody = new THREE.SphereGeometry(.11, 12, 9), gHead = new THREE.SphereGeometry(.058, 10, 8);
const gBeak = new THREE.ConeGeometry(.018, .05, 6), gTail = new THREE.BoxGeometry(.075, .014, .13);
const gWing = new THREE.BoxGeometry(.2, .012, .17);
gBeak.rotateX(Math.PI / 2);
const PALETTE = [
  { body: 0x8e98a6, neck: 0x4f8a7a, wing: 0x737d8c }, { body: 0xf2f2f0, neck: 0xe4e0d6, wing: 0xdcd8cc },
  { body: 0x9b6b4a, neck: 0x6b4a3a, wing: 0x7e553a }, { body: 0x5c626d, neck: 0x3f7f6a, wing: 0x474c56 },
  { body: 0xb9b2a4, neck: 0x8b6f8a, wing: 0x9a9384 }
];

function makeBird(c: typeof PALETTE[number]): Pick<Bird, 'g' | 'wl' | 'wr'> {
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; const body = new THREE.Mesh(gBody, mat(c.body)); body.scale.set(1, .85, 1.5); g.add(body);
  const head = new THREE.Mesh(gHead, mat(c.neck)); head.position.set(0, .075, .15); g.add(head);
  const beak = new THREE.Mesh(gBeak, mat(0xe0a070)); beak.position.set(0, .07, .205); g.add(beak);
  const tail = new THREE.Mesh(gTail, mat(c.wing)); tail.position.set(0, .015, -.2); g.add(tail);
  const wl = new THREE.Group(), wr = new THREE.Group();
  wl.position.set(-.07, .05, 0); wr.position.set(.07, .05, 0);
  const a = new THREE.Mesh(gWing, mat(c.wing)); a.position.x = -.1; wl.add(a);
  const b = new THREE.Mesh(gWing, mat(c.wing)); b.position.x = .1; wr.add(b);
  g.add(wl, wr);
  return { g, wl, wr };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (u: number) => u * u * (3 - 2 * u);

export class PigeonTower {
  /** يتحرك مع مكان البرج: المرساة تتحدد من world */
  private body = new THREE.Group();
  private birdsG = new THREE.Group();
  private birds: Bird[] = [];
  private flags: THREE.Object3D[] = [];
  private clock = 0;
  level = 0;
  /** ارتفاع البرج الحالي مع المطيار (للتصادم والكاميرا) */
  height = 0;
  /** نصف قطر القاعدة (للتصادم) */
  radius = 0;
  private deckY = 0; private deckR = 0;

  constructor(private root: THREE.Group) { root.add(this.body, this.birdsG); root.visible = false; }

  setLevel(lv: number) {
    lv = Math.max(0, Math.min(10, Math.floor(lv) || 0));
    this.level = lv; clear(this.body); this.birdsG.clear(); this.birds = []; this.flags = [];
    this.root.visible = lv >= 1;
    if (lv < 1) { this.height = this.radius = 0; return; }
    const slots = this.build(lv);
    this.spawnBirds(lv, slots);
  }

  // ---------- البناء ----------
  private build(lv: number): Slot[] {
    const u = this.body, slots: Slot[] = [];
    // ألوان حسب المستوى (كل مستوى أحلى من اللي قبله)
    const wall = lv >= 6 ? 0xf3eee2 : lv >= 5 ? 0xe6d9bb : lv >= 3 ? 0xb5643c : lv >= 2 ? 0xc2a478 : 0xb89a6e;
    const trim = lv >= 8 ? GOLD : lv >= 6 ? TURQ : lv >= 5 ? 0xb5643c : lv >= 4 ? 0xf1ebdd : lv >= 3 ? 0x8b765e : 0x9c8157;
    const roof = lv >= 9 ? TURQ : lv >= 4 ? 0xa0452f : lv >= 3 ? 0x8a3b2a : WOOD;
    const deckC = lv >= 8 ? 0x6b4a2b : lv >= 4 ? 0x7a5a34 : 0x8a6a3a;
    const H = 3.6 + 0.58 * lv;
    const R = 1.2 + 0.06 * lv, rTop = R * .78;
    const rAt = (y: number) => R + (rTop - R) * (y / H);
    this.height = H + 0.9 + (lv >= 10 ? 3.6 : lv >= 9 ? 1.2 : 0);
    this.radius = R + (lv >= 3 ? .3 : .08);

    // قاعدة حجر + أرضية
    if (lv >= 2) { const gr = lv >= 6 ? 3.6 : lv >= 4 ? 3.0 : 2.5; cyl(u, gr, gr + .05, .04, lv >= 4 ? STONE : 0xa89270, 0, .02, 0, 40); }
    if (lv >= 3) cyl(u, R + .25, R + .3, .38, lv >= 5 ? 0xbdb59f : 0x8b765e, 0, .19, 0, 24);
    if (lv >= 6) ring(u, 3.6, .09, lv >= 8 ? GOLD : 0xb9b09a, .1);

    // جسم البرج (مخروطي شوي مثل الأبراج التقليدية)
    cyl(u, rTop, R, H, wall, 0, H / 2, 0, 28);
    // كورنيش تحت المطيار + أحزمة
    cyl(u, rTop + .16, rTop + .16, .26, lv >= 4 ? trim : wall, 0, H - .13, 0, 28);
    if (lv >= 4) cyl(u, rAt(H * .22) + .05, rAt(H * .22) + .05, .12, trim, 0, H * .22, 0, 28);
    if (lv >= 6) {   // حزام قاشاني فيروزي
      cyl(u, rAt(H * .38) + .04, rAt(H * .38) + .04, .3, TURQ, 0, H * .38, 0, 28);
      cyl(u, rAt(H * .72) + .04, rAt(H * .72) + .04, .16, TURQ, 0, H * .72, 0, 28);
    }
    if (lv >= 7) {   // فسيفساء: مربعات متناوبة فوق الحزام الفيروزي
      const a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [], y = H * .38, rr = rAt(y) + .06, n = 26;
      for (let i = 0; i < n; i++) (i % 2 ? a : b).push(M4(Math.sin(i / n * 6.2832) * rr, y, Math.cos(i / n * 6.2832) * rr, i / n * 6.2832));
      instanced(u, new THREE.BoxGeometry(.2, .2, .05), 0xf3eee2, a);
      instanced(u, new THREE.BoxGeometry(.2, .2, .05), GOLD, b);
    }
    // أعمدة جانبية (مجسّمة) على الجسم
    if (lv >= 7) for (let i = 0; i < (lv >= 9 ? 8 : 4); i++) {
      const a = (lv >= 9 ? i * Math.PI / 4 : Math.PI / 4 + i * Math.PI / 2) + (lv >= 9 ? Math.PI / 8 : 0);
      const rr = (R + rTop) / 2 + .1;
      cyl(u, .13, .18, H - .5, lv >= 8 ? MARBLE : STONE, Math.sin(a) * rr, (H - .5) / 2 + .2, Math.cos(a) * rr, 10);
    }

    // الباب (جهة +z)
    const dz = rAt(.7) + .02;
    box(u, .84, 1.45, .14, lv >= 10 ? GOLD : DWOOD, 0, .73, dz);
    if (lv >= 3) box(u, .2, .08, .06, 0xd4af37, .22, .7, dz + .09);   // مقبض
    if (lv >= 5) {   // إطار الباب ومظلة
      box(u, 1.1, .12, .2, trim, 0, 1.55, dz); box(u, .12, 1.5, .18, trim, -.52, .75, dz); box(u, .12, 1.5, .18, trim, .52, .75, dz);
      const aw = box(u, 1.5, .08, .8, lv >= 6 ? TURQ : roof, 0, 1.85, dz + .35); aw.rotation.x = .25;
    }
    if (lv >= 4) { box(u, 1.5, .16, .6, lv >= 5 ? 0xbdb59f : 0x8b765e, 0, .08, dz + .4); }
    if (lv >= 10) {   // درج رخام وسجادة ملكية
      box(u, 1.9, .12, .5, MARBLE, 0, .22, dz + .55);
      box(u, .8, .03, 1.5, 0xa01822, 0, .03, dz + 1.3);
      box(u, .88, .015, 1.56, GOLD, 0, .02, dz + 1.3);
    }

    // فتحات الأعشاش + مرابض خشب تحتها (Instanced = رسمة وحدة)
    const y0 = 1.75, rows = Math.max(3, Math.floor((H - .95 - y0) / .55) + 1), rowH = (H - .95 - y0) / (rows - 1);
    const holes: THREE.Matrix4[] = [], ledges: THREE.Matrix4[] = [], frames: THREE.Matrix4[] = [];
    const ledgeSlots: Slot[] = [];
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * rowH, rr = rAt(y), n = Math.max(6, Math.round(Math.PI * 2 * rr / .78)), off = (r % 2) * .5;
      for (let i = 0; i < n; i++) {
        const a = (i + off) / n * Math.PI * 2, front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) );
        if (y < 2.6 && front < .62) continue;   // ما نحط فتحات قدام الباب
        holes.push(M4(Math.sin(a) * (rr + .02), y, Math.cos(a) * (rr + .02), a));
        if (lv >= 2) ledges.push(M4(Math.sin(a) * (rr + .1), y - .17, Math.cos(a) * (rr + .1), a));
        if (lv >= 5) frames.push(M4(Math.sin(a) * (rr + .0), y + .01, Math.cos(a) * (rr + .0), a));
        if (lv >= 2 && r >= rows - 3 && (i + r) % 4 === 0) ledgeSlots.push({ p: new THREE.Vector3(Math.sin(a) * (rr + .1), y - .1, Math.cos(a) * (rr + .1)), yaw: a });
      }
    }
    instanced(u, new THREE.BoxGeometry(.2, .26, .1), lv >= 9 ? 0x1d1410 : DARK, holes);
    instanced(u, new THREE.BoxGeometry(.3, .05, .2), lv >= 6 ? 0xdcd2b8 : WOOD, ledges);
    instanced(u, new THREE.BoxGeometry(.31, .37, .06), lv >= 8 ? GOLD : trim, frames);

    // سلّم خشب للمطيار (للمستويات الأولى)
    if (lv <= 5) {
      const bx = R + .9, tx = rTop + .35, len = Math.hypot(bx - tx, H + .2), ang = -Math.atan2(bx - tx, H + .2);
      const lad = new THREE.Group(); lad.position.set(-(bx + tx) / 2, (H + .2) / 2, 0); lad.rotation.z = ang; u.add(lad);
      for (const z of [-.22, .22]) box(lad, .05, len, .05, DWOOD, 0, 0, z);
      for (let y = -len / 2 + .3; y < len / 2 - .1; y += .4) box(lad, .04, .04, .5, WOOD, 0, y, 0);
    }
    // شرفة وسطى (من المستوى 9)
    if (lv >= 9) {
      const yb = y0 + (Math.floor(rows / 2) - .5) * rowH, rb = rAt(yb) + .55;
      cyl(u, rb, rb, .14, deckC, 0, yb, 0, 32);
      cyl(u, rb + .06, rb + .06, .08, GOLD, 0, yb - .1, 0, 32);
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; box(u, .05, .55, .05, MARBLE, Math.sin(a) * (rb - .06), yb + .34, Math.cos(a) * (rb - .06)); }
      ring(u, rb - .06, .03, GOLD, yb + .62, .45);
    }

    // أعمدة وأقواس حول القاعدة (من المستوى 8)
    if (lv >= 8) {
      const ra = 3.0;
      for (let k = 1; k < 8; k++) {
        const a = k * Math.PI / 4;
        cyl(u, .11, .14, 2.5, MARBLE, Math.sin(a) * ra, 1.25, Math.cos(a) * ra, 12);
        ball(u, .17, GOLD, Math.sin(a) * ra, 2.6, Math.cos(a) * ra);
      }
      ring(u, ra, .08, GOLD, 2.45, .45);
    }
    // معلف + حوض ماي + نافورة
    if (lv >= 4) {
      box(u, .9, .18, .32, WOOD, 2.35, .09, .97); box(u, .8, .03, .24, 0xe0c36a, 2.35, .19, .97);
      cyl(u, .34, .3, .1, 0x8a9096, -2.35, .06, .97); cyl(u, .3, .3, .02, 0x3fb4e6, -2.35, .115, .97);
    }
    if (lv >= 9) {
      const fx = 1.05, fz = -2.54;   // بين عمودين من أعمدة القاعدة
      cyl(u, .5, .56, .3, 0xd8d3c4, fx, .15, fz, 20); cyl(u, .42, .42, .04, 0x3fb4e6, fx, .31, fz, 20);
      cyl(u, .07, .1, .8, 0xd8d3c4, fx, .7, fz, 10); cyl(u, .3, .08, .09, 0xd8d3c4, fx, 1.12, fz, 14); cyl(u, .25, .25, .02, 0x3fb4e6, fx, 1.17, fz, 14);
    }

    // ---------- المطيار: منصة الإقلاع والهبوط فوق البرج ----------
    const dY = H, Rd = rTop + .6, fl = dY + .18;
    this.deckY = fl; this.deckR = Rd;
    cyl(u, Rd, Rd, .18, deckC, 0, dY + .09, 0, 32);
    cyl(u, Rd + .04, Rd + .04, .06, lv >= 8 ? GOLD : DWOOD, 0, dY - .02, 0, 32);
    for (let i = 0; i < 10; i++) {   // كوابيل تحت المنصة
      const a = i / 10 * Math.PI * 2, rr = rTop + .32; const c = box(u, .16, .34, .3, lv >= 4 ? trim : DWOOD, Math.sin(a) * rr, dY - .2, Math.cos(a) * rr); c.rotation.y = a;
    }
    // درابزين
    const np = lv === 1 ? 6 : 10 + lv, railTop = fl + .75;
    for (let i = 0; i < np; i++) {
      const a = i / np * Math.PI * 2, x = Math.sin(a) * (Rd - .07), z = Math.cos(a) * (Rd - .07);
      box(u, .06, .75, .06, lv >= 8 ? GOLD : lv >= 4 ? DWOOD : WOOD, x, fl + .375, z);
      if (lv >= 6) ball(u, .06, lv >= 8 ? GOLD : MARBLE, x, railTop + .05, z);
    }
    ring(u, Rd - .07, .03, lv >= 8 ? GOLD : WOOD, railTop, lv >= 8 ? .45 : .85);
    if (lv >= 2) ring(u, Rd - .07, .02, lv >= 8 ? GOLD : WOOD, fl + .4, lv >= 8 ? .45 : .85);
    if (lv >= 4) ring(u, Rd - .07, .015, 0x9aa3a8, fl + .58);   // سلك
    // مرابض (عوارض) فوق المنصة
    box(u, Rd * 1.5, .05, .06, WOOD, 0, fl + .45, -Rd * .5);
    for (const x of [-Rd * .75, Rd * .75]) box(u, .06, .45, .06, WOOD, x, fl + .225, -Rd * .5);

    // كشك الحمام (من المستوى 2 مفتوح، ومن 3 مقفول)
    const kw = Math.min(1.5, .9 + lv * .06), kh = .75 + lv * .02;
    let roofTop = fl + .2;
    if (lv >= 3) {
      box(u, kw, kh, kw, lv >= 6 ? 0xf3eee2 : wall, 0, fl + kh / 2, 0);
      box(u, .32, .3, .08, DARK, 0, fl + kh * .55, kw / 2 + .02);   // مدخل
      box(u, .5, .05, .2, WOOD, 0, fl + kh * .55 - .2, kw / 2 + .1);   // لوح هبوط
      if (lv >= 9) { dome(u, kw * .72, TURQ, 0, fl + kh, 0); box(u, .04, .5, .04, GOLD, 0, fl + kh + kw * .72 + .22, 0); roofTop = fl + kh + kw * .72 + .45; }
      else {
        for (const s of [-1, 1]) { const rf = box(u, kw * .66, .07, kw + .3, roof, s * kw * .23, fl + kh + .2, 0); rf.rotation.z = -s * .6; }
        roofTop = fl + kh + .5;
      }
    } else if (lv === 2) {
      for (const x of [-.4, .4]) for (const z of [-.4, .4]) box(u, .06, .8, .06, WOOD, x, fl + .4, z);
      for (const s of [-1, 1]) { const rf = box(u, .62, .05, 1.0, WOOD, s * .26, fl + .88, 0); rf.rotation.z = -s * .55; }
      roofTop = fl + 1.15;
    }
    // فوانيس
    if (lv >= 6) for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, x = Math.sin(a) * (Rd - .07), z = Math.cos(a) * (Rd - .07);
      cyl(u, .012, .012, .22, 0x24262a, x, railTop + .22, z, 5); box(u, .14, .2, .14, 0xffc864, x, railTop + .02, z, 0xffa530);
    }
    // أعلام ترفرف
    if (lv >= 7) for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + .5, x = Math.sin(a) * (Rd - .07), z = Math.cos(a) * (Rd - .07);
      cyl(u, .015, .015, 1.3, 0x24262a, x, railTop + .65, z, 5);
      const piv = new THREE.Group(); piv.position.set(x, railTop + 1.15, z); u.add(piv);
      box(piv, .55, .3, .02, lv >= 10 ? (i % 2 ? GOLD : 0xa01822) : (i % 2 ? TURQ : 0xf3eee2), .28, 0, 0);
      this.flags.push(piv);
    }
    // قبة ذهبية على أعمدة رخام فوق المطيار (المستوى 10)
    if (lv >= 10) {
      const ch = 2.6, rc = Rd - .15;
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2, x = Math.sin(a) * rc, z = Math.cos(a) * rc;
        cyl(u, .08, .1, ch, MARBLE, x, fl + ch / 2, z, 10); cyl(u, .13, .13, .12, GOLD, x, fl + .06, z, 10); cyl(u, .13, .13, .1, GOLD, x, fl + ch, z, 10);
      }
      ring(u, rc, .08, GOLD, fl + ch + .08, .4);
      dome(u, rc + .12, GOLD, 0, fl + ch + .1, 0);
      const top = fl + ch + .1 + rc + .12;
      cyl(u, .03, .05, .6, GOLD, 0, top + .25, 0, 8);
      // حمامة ذهبية فوق القبة
      const gp = new THREE.Group(); gp.position.set(0, top + .65, 0); u.add(gp);
      const gb = ball(gp, .13, GOLD, 0, 0, 0); gb.scale.set(1, .85, 1.5); ball(gp, .07, GOLD, 0, .1, .2);
      box(gp, .08, .02, .2, GOLD, 0, 0, -.27);
      for (const s of [-1, 1]) { const w = box(gp, .26, .02, .18, GOLD, s * .15, .07, 0); w.rotation.z = s * .5; }
      roofTop = top + 1;
    }
    this.height = Math.max(this.height, roofTop + .3 - 0);

    // ---------- أماكن وقوف الحمام ----------
    const rail = Math.min(np, 12);
    for (let i = 0; i < rail; i++) {
      const a = (i + .5) / rail * Math.PI * 2;
      slots.push({ p: new THREE.Vector3(Math.sin(a) * (Rd - .07), railTop + .035, Math.cos(a) * (Rd - .07)), yaw: a + (i % 2 ? Math.PI / 2 : -Math.PI / 2) });
    }
    const fr = Rd * .74;
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + .3; slots.push({ p: new THREE.Vector3(Math.sin(a) * fr, fl, Math.cos(a) * fr), yaw: a + rand(-1, 1) }); }
    if (lv >= 3 && lv < 10) slots.push({ p: new THREE.Vector3(0, roofTop - .12, 0), yaw: 0 });
    for (let i = 0; i < 4; i++) slots.push({ p: new THREE.Vector3(-Rd * .75 + i * Rd * .5, fl + .475, -Rd * .5), yaw: Math.PI / 2 * (i % 2 ? 1 : -1) });
    for (const s of ledgeSlots.slice(0, 8)) slots.push(s);
    for (const s of slots) s.p.y += .09;   // مركز جسم الحمامة فوق سطح المرتبة (حتى ما تغطس رجولها)
    return slots;
  }

  // ---------- الحمام ----------
  private spawnBirds(lv: number, slots: Slot[]) {
    const n = Math.min(slots.length, [4, 6, 8, 10, 12, 14, 16, 18, 21, 24][lv - 1]);
    const pool = [...slots].sort(() => Math.random() - .5);
    for (let i = 0; i < n; i++) {
      const b = makeBird(PALETTE[Math.floor(Math.random() * PALETTE.length)]), slot = pool[i];
      const fly = Math.random() < .4;
      const bird: Bird = {
        ...b, state: fly ? 'fly' : 'perch', t: 0, dur: 1, wait: rand(1, 12), slot, from: new THREE.Vector3(),
        ang: rand(0, Math.PI * 2), dir: Math.random() < .5 ? 1 : -1, spd: 0, rad: 0, alt: 0, ph: rand(0, 6.28), flyLeft: rand(5, 14)
      };
      this.newOrbit(bird);
      b.g.position.copy(fly ? this.orbitPos(bird) : slot.p); b.g.rotation.y = fly ? 0 : slot.yaw;
      this.birdsG.add(b.g); this.birds.push(bird);
    }
  }
  private newOrbit(b: Bird) {
    b.rad = this.deckR + 1.4 + rand(0, 2.8); b.alt = this.deckY + 1.2 + rand(0, 2.4); b.spd = rand(.45, .8) / Math.max(1, b.rad * .5); b.spd *= 2.2;
  }
  private orbitPos(b: Bird, out = new THREE.Vector3()) {
    return out.set(Math.sin(b.ang) * b.rad, b.alt + Math.sin(b.ang * 2 + b.ph) * .45, Math.cos(b.ang) * b.rad);
  }

  update(dt: number) {
    if (this.level < 1) return;
    this.clock += dt;
    for (const f of this.flags) f.rotation.y = Math.sin(this.clock * 3 + f.position.x) * .4;
    const tmp = new THREE.Vector3();
    for (const b of this.birds) {
      const g = b.g, flap = Math.sin(this.clock * 24 + b.ph);
      if (b.state === 'perch') {
        b.wait -= dt;
        b.wl.rotation.z = .12; b.wr.rotation.z = -.12; g.rotation.z = 0;
        g.position.y = b.slot.p.y + Math.max(0, Math.sin(this.clock * 3 + b.ph)) * .004;
        g.rotation.x = Math.sin(this.clock * 5 + b.ph * 2) > .93 ? .25 : 0;   // نقر
        if (b.wait <= 0) {   // إقلاع
          b.state = 'up'; b.t = 0; b.dur = rand(.9, 1.4); b.from.copy(g.position);
          b.ang = Math.atan2(b.from.x, b.from.z); b.dir = Math.random() < .5 ? 1 : -1; this.newOrbit(b); b.flyLeft = rand(6, 16);
        }
      } else if (b.state === 'up') {
        b.t += dt; const k = Math.min(1, b.t / b.dur), e = smooth(k);
        this.orbitPos(b, tmp); g.position.lerpVectors(b.from, tmp, e); g.position.y += Math.sin(Math.PI * k) * .35;
        const dx = tmp.x - b.from.x, dz = tmp.z - b.from.z; g.rotation.y = Math.atan2(dx, dz); g.rotation.x = -.2; g.rotation.z = 0;
        b.wl.rotation.z = -flap * .95; b.wr.rotation.z = flap * .95;
        if (k >= 1) b.state = 'fly';
      } else if (b.state === 'fly') {
        b.ang += b.dir * b.spd * dt; b.flyLeft -= dt;
        this.orbitPos(b, g.position);
        const nx = Math.cos(b.ang) * b.dir, nz = -Math.sin(b.ang) * b.dir;   // اتجاه الطيران (مماس الدائرة)
        g.rotation.y = Math.atan2(nx, nz); g.rotation.x = 0; g.rotation.z = -b.dir * .3;
        const glide = Math.sin(this.clock * .9 + b.ph) > .6;   // أحياناً يرفرف وأحياناً يحلّق
        b.wl.rotation.z = glide ? -.25 : -flap * .85; b.wr.rotation.z = glide ? .25 : flap * .85;
        if (b.flyLeft <= 0) { b.state = 'down'; b.t = 0; b.dur = rand(1.5, 2.2); b.from.copy(g.position); }
      } else {   // هبوط على المكان
        b.t += dt; const k = Math.min(1, b.t / b.dur), e = smooth(k);
        g.position.lerpVectors(b.from, b.slot.p, e); g.position.y += Math.sin(Math.PI * k) * .3 * (1 - k);
        const dx = b.slot.p.x - b.from.x, dz = b.slot.p.z - b.from.z;
        const want = k < .75 ? Math.atan2(dx, dz) : b.slot.yaw, d = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y));
        g.rotation.y += d * Math.min(1, dt * 6); g.rotation.x = k > .8 ? -.35 : .1; g.rotation.z *= .9;
        b.wl.rotation.z = -flap * (1 - k * .5); b.wr.rotation.z = flap * (1 - k * .5);
        if (k >= 1) { b.state = 'perch'; b.wait = rand(5, 18); g.rotation.x = 0; g.rotation.y = b.slot.yaw; g.position.copy(b.slot.p); }
      }
    }
  }
}
