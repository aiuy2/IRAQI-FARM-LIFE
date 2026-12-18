// بيت الحمام: بيت بطابق واحد وسطح مستوي (مطيار) والحمام يطير ويحط عليه — 8 مستويات تطوير (يكبر وتتغير ألوانه وزينته)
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
  /** يتحرك مع مكان البيت: المرساة تتحدد من world */
  private body = new THREE.Group();
  private birdsG = new THREE.Group();
  private birds: Bird[] = [];
  private flags: THREE.Object3D[] = [];
  private clock = 0;
  level = 0;
  /** ارتفاع البيت الحالي مع الكشك (للتصادم والكاميرا) */
  height = 0;
  /** نصف قطر القاعدة (للتصادم) */
  radius = 0;
  /** نصف عرض الحوش (يكبر مع المستوى) */
  yardHalf = 3.1;
  private deckY = 0; private deckR = 0;

  constructor(private root: THREE.Group) { root.add(this.body, this.birdsG); root.visible = false; }

  setLevel(lv: number) {
    lv = Math.max(0, Math.min(8, Math.floor(lv) || 0));
    this.level = lv; clear(this.body); this.birdsG.clear(); this.birds = []; this.flags = [];
    this.root.visible = lv >= 1;
    if (lv < 1) { this.height = this.radius = 0; this.yardHalf = 3.1; return; }
    const slots = this.build(lv);
    this.spawnBirds(lv, slots);
  }

  // ---------- البناء ----------
  /** بيت حمام عراقي بطابق واحد دائماً (حتى يبقى الحمام مبين من كل مكان) — كل مستوى يكبّر البيت أفقياً ويغيّر ألوانه ويضيف زينة جديدة.
   *  1 = بيت طين صغير وكشك خشب · 2 = صبغ رملي + دكّة وسلم · 3 = أخضر فاتح + كشك مقفول بقرميد + عمود مطيار بقماشة حمرا
   *  4 = أبيض بحزام فيروزي + شرفات · 5 = أزرق سماوي + فوانيس + ظلة بالسطح · 6 = قبة فيروزية + أعلام + نافورة + نخيل
   *  7 = ذهبي + أعمدة مضيئة + أضواء زينة · 8 = ملكي: قبة ذهبية وحمامة ذهبية وتماثيل وسجادة. */
  private build(lv: number): Slot[] {
    const u = this.body, slots: Slot[] = [];
    const S = [1.9, 2.05, 2.2, 2.35, 2.5, 2.6, 2.7, 2.8][lv - 1];   // نصف عرض البيت: يكبر كل مستوى
    const PH = .55, TH = .14;                                         // ارتفاع وسمك سياج السطح
    const H = 1.9 + (lv - 1) * .04, fl = H + .2;                      // طابق واحد بس: الجدران + مستوى أرضية السطح
    const wall = [0xb89a6e, 0xe8d29a, 0xa8cfa0, 0xf3eee2, 0x9cc4e4, 0xf6f1e4, 0xfbf3d6, 0xfff6e0][lv - 1];
    const trim = [0x9c8157, 0xb5651d, 0xf3eee2, TURQ, 0xf3eee2, TURQ, GOLD, GOLD][lv - 1];
    const band = [0, 0x3f7fb5, 0xc0553a, TURQ, 0x2f6fb0, TURQ, GOLD, 0xa01822][lv - 1];   // حزام ملون حول البيت
    const deckC = [0x8a6a3a, 0x8a6a3a, 0x7a5a34, 0x7a5a34, 0x6f5230, 0x6f5230, 0x5b3d22, 0x5b3d22][lv - 1];
    const roof = lv >= 5 ? 0xb04a34 : lv >= 4 ? 0xa0452f : lv >= 3 ? 0x8a3b2a : WOOD;
    const px = S + .08, Y = S + 1.35;                                 // موقع سياج السطح · نصف عرض الحوش
    this.radius = S + .9; this.deckY = fl; this.deckR = S + .4; this.yardHalf = Y;
    const slot = (x: number, y: number, z: number, yaw: number) => slots.push({ p: new THREE.Vector3(x, y, z), yaw });

    // أرضية الحوش
    if (lv >= 8) box(u, 2 * Y + .2, .03, 2 * Y + .2, GOLD, 0, .01, 0);
    box(u, 2 * Y, .04, 2 * Y, lv >= 4 ? STONE : lv >= 2 ? 0xc2ad86 : 0xa89270, 0, .02, 0);

    // البيت (طابق واحد)
    if (lv >= 2) box(u, 2 * S + .1, .25, 2 * S + .1, 0x8b765e, 0, .125, 0);
    box(u, 2 * S, H, 2 * S, wall, 0, H / 2, 0);
    if (lv >= 2) box(u, 2 * S + .05, .14, 2 * S + .05, band, 0, .55, 0);            // حزام ملون
    if (lv >= 4) box(u, 2 * S + .36, .07, 2 * S + .36, trim, 0, H - .035, 0);
    box(u, 2 * S + .3, .2, 2 * S + .3, deckC, 0, H + .1, 0);   // سقف البيت = أرضية السطح

    // سياج السطح — الجهة الشرقية مفتوحة عند نهاية السلم
    const piece = (w: number, d: number, x: number, z: number) => {
      box(u, w, PH, d, wall, x, fl + PH / 2, z);
      if (lv >= 4) box(u, w + .03, .05, d + .06, trim, x, fl + PH + .025, z);
    };
    piece(2 * S + .3, TH, 0, px); piece(2 * S + .3, TH, 0, -px); piece(TH, 2 * S + .3, -px, 0);
    piece(TH, 2 * S - .95, px, .625);
    const pTop = fl + PH + (lv >= 4 ? .05 : 0);
    for (let x = -S + .4; x <= S - .39; x += .75) { slot(x, pTop, px, rand(-1, 1)); slot(x, pTop, -px, Math.PI + rand(-1, 1)); }
    for (let z = -S + .4; z <= S - .39; z += .75) slot(-px, pTop, z, -Math.PI / 2 + rand(-1, 1));
    for (let z = -.2; z <= S - .1; z += .7) slot(px, pTop, z, Math.PI / 2 + rand(-1, 1));

    // شرفات (من 4): قطع صغيرة فوق السياج
    if (lv >= 4) {
      const mc = lv >= 7 ? GOLD : trim, ms: THREE.Matrix4[] = [];
      for (let x = -S + .2; x <= S + .01; x += .5) { ms.push(M4(x, pTop + .12, px)); ms.push(M4(x, pTop + .12, -px)); }
      for (let z = -S + .45; z <= S - .1; z += .5) ms.push(M4(-px, pTop + .12, z));
      for (let z = -.7; z <= S - .1; z += .5) ms.push(M4(px, pTop + .12, z));
      instanced(u, new THREE.BoxGeometry(.2, .22, .12), mc, ms);
    }

    // وجهات البيت (الباب جهة +z): الأمام والخلف والغرب
    const faces = [{ a: 0, nx: 0, nz: 1 }, { a: Math.PI, nx: 0, nz: -1 }, { a: -Math.PI / 2, nx: -1, nz: 0 }];
    const at = (f: typeof faces[number], off: number, t: number, y: number) =>
      new THREE.Vector3(f.nx * (S + off) + Math.cos(f.a) * t, y, f.nz * (S + off) - Math.sin(f.a) * t);

    // شبابيك
    const win = (f: typeof faces[number], t: number, y: number) => {
      const fr = box(u, .62, .62, .07, lv >= 4 ? trim : WOOD, 0, 0, 0), p1 = at(f, .02, t, y); fr.position.copy(p1); fr.rotation.y = f.a;
      const gl = box(u, .46, .46, .07, 0x2b3a46, 0, 0, 0, lv >= 5 ? 0x14202b : 0), p2 = at(f, .04, t, y); gl.position.copy(p2); gl.rotation.y = f.a;
      const sl = box(u, .72, .06, .16, lv >= 4 ? MARBLE : 0x8b765e, 0, 0, 0), p3 = at(f, .08, t, y - .34); sl.position.copy(p3); sl.rotation.y = f.a;
    };
    if (lv >= 2) {
      for (const t of [-S * .6, S * .6]) win(faces[0], t, 1.0);
      for (const t of [-S * .37, S * .37]) { win(faces[2], t, 1.0); win(faces[1], t, 1.0); }
    }

    // فتحات أعشاش الحمام تحت السطح + رف خشب تحت كل فتحة
    const holes: THREE.Matrix4[] = [], perches: THREE.Matrix4[] = [], frames: THREE.Matrix4[] = [];
    const hy = H - .4, ts = lv >= 5 ? [-1.86, -1.24, -.62, 0, .62, 1.24, 1.86] : lv >= 2 ? [-1.4, -.7, 0, .7, 1.4] : [-.7, 0, .7];
    for (const f of faces) ts.forEach((t, k) => {
      const h = at(f, .02, t, hy), pr = at(f, .1, t, hy - .17), fm = at(f, 0, t, hy + .01);
      holes.push(M4(h.x, h.y, h.z, f.a)); perches.push(M4(pr.x, pr.y, pr.z, f.a));
      if (lv >= 2) frames.push(M4(fm.x, fm.y, fm.z, f.a));
      if (k % 2 === 0) slot(pr.x, hy - .145, pr.z, f.a + rand(-.4, .4));
    });
    instanced(u, new THREE.BoxGeometry(.2, .26, .1), lv >= 6 ? 0x1d1410 : DARK, holes);
    instanced(u, new THREE.BoxGeometry(.3, .05, .2), lv >= 4 ? 0xdcd2b8 : WOOD, perches);
    instanced(u, new THREE.BoxGeometry(.31, .37, .06), lv >= 8 ? GOLD : lv >= 5 ? 0xf3eee2 : TURQ, frames);

    // الباب
    const dz = S + .03;
    box(u, .84, 1.25, .12, lv >= 8 ? GOLD : DWOOD, 0, .625, dz);
    if (lv >= 3) {
      box(u, .2, .08, .06, GOLD, .22, .62, dz + .08);
      box(u, 1.1, .1, .16, trim, 0, 1.3, dz); box(u, .1, 1.3, .16, trim, -.52, .65, dz); box(u, .1, 1.3, .16, trim, .52, .65, dz);
    }
    if (lv >= 2) box(u, 1.5, .12, .6, lv >= 5 ? 0xbdb59f : 0x8b765e, 0, .06, S + .35);
    if (lv >= 8) { box(u, .8, .03, .9, 0xa01822, 0, .06, S + .78); box(u, .88, .015, .98, GOLD, 0, .05, S + .78); }

    // السلم الخارجي (جهة الشرق) يوصل للسطح
    const stairC = lv >= 4 ? 0xdcd2b8 : 0x9c8157, n = Math.round(fl / .3), z0 = S - .1, z1 = -S + 1.1, run = (z0 - z1) / n;
    for (let j = 0; j < n; j++) {
      const top = (j + 1) * fl / n, zc = z0 - run * (j + .5);
      box(u, .8, top, run, stairC, S + .5, top / 2, zc);
      if (lv >= 2) box(u, .1, .35, run, lv >= 3 ? trim : wall, S + .85, top + .175, zc);
      if (j % 3 === 2 && j < n - 1) slot(S + .5, top, zc, Math.PI / 2 + rand(-1, 1));
    }
    box(u, .8, fl, 1.1, stairC, S + .5, fl / 2, -S + .55);
    slot(S + .5, fl, -S + .55, rand(0, 6.28));

    // كشك الحمام على السطح (مفتوح بالمستوى 1-2، مقفول من 3، وبقبة من 6)
    const cx = -.75, cz = -.85, kw = Math.min(1.3, .9 + lv * .05), kh = .65 + lv * .015;
    let roofTop = fl + .2;
    if (lv >= 3) {
      box(u, kw, kh, kw, lv >= 4 ? 0xf3eee2 : 0xd8c9a4, cx, fl + kh / 2, cz);
      box(u, .32, .3, .08, DARK, cx, fl + kh * .55, cz + kw / 2 + .02);
      box(u, .5, .05, .2, WOOD, cx, fl + kh * .55 - .2, cz + kw / 2 + .1);
      slot(cx, fl + kh * .55 - .175, cz + kw / 2 + .1, 0);
      if (lv >= 6) {
        dome(u, kw * .62, lv >= 8 ? GOLD : TURQ, cx, fl + kh, cz); box(u, .04, .4, .04, GOLD, cx, fl + kh + kw * .62 + .18, cz); roofTop = fl + kh + kw * .62 + .35;
      } else {
        for (const s of [-1, 1]) { const rf = box(u, kw * .66, .07, kw + .3, roof, cx + s * kw * .23, fl + kh + .2, cz); rf.rotation.z = -s * .6; }
        roofTop = fl + kh + .5; slot(cx, roofTop - .12, cz, 0);
      }
    } else {
      for (const x of [-.4, .4]) for (const z of [-.4, .4]) box(u, .06, .8, .06, WOOD, cx + x, fl + .4, cz + z);
      for (const s of [-1, 1]) { const rf = box(u, .62, .05, 1.0, WOOD, cx + s * .26, fl + .88, cz); rf.rotation.z = -s * .55; }
      roofTop = fl + 1.15;
    }
    const goldPigeon = (p: THREE.Object3D, x: number, y: number, z: number, sc = 1) => {
      const gp = new THREE.Group(); gp.position.set(x, y, z); gp.scale.setScalar(sc); p.add(gp);
      const gb = ball(gp, .13, GOLD, 0, 0, 0); gb.scale.set(1, .85, 1.5); ball(gp, .07, GOLD, 0, .1, .2);
      box(gp, .08, .02, .2, GOLD, 0, 0, -.27);
      for (const s of [-1, 1]) { const w = box(gp, .26, .02, .18, GOLD, s * .15, .07, 0); w.rotation.z = s * .5; }
    };
    if (lv >= 8) { goldPigeon(u, cx, roofTop + .15, cz); roofTop += .4; }   // حمامة ذهبية فوق القبة

    // عارضة وقوف + معلف + حوض ماي على السطح
    const barC = lv >= 7 ? GOLD : WOOD;
    box(u, 1.7, .05, .06, barC, .65, fl + .45, .5);
    for (const x of [-.15, 1.45]) box(u, .06, .45, .06, barC, x, fl + .225, .5);
    for (let i = 0; i < 4; i++) slot(-.1 + i * .5, fl + .475, .5, Math.PI / 2 * (i % 2 ? 1 : -1));
    if (lv >= 2) {
      box(u, .8, .18, .3, WOOD, .8, fl + .09, -1.15); box(u, .7, .03, .22, 0xe0c36a, .8, fl + .19, -1.15);
      cyl(u, .3, .26, .1, 0x8a9096, 1.3, fl + .25 - .2, -.15); cyl(u, .26, .26, .02, 0x3fb4e6, 1.3, fl + .105 + .05, -.15);
    }
    for (const [x, z] of [[-1.4, .6], [-1.4, 1.3], [-.6, 1.2], [0, 1.4], [.8, 1.4], [1.4, 1.2], [1.3, .1], [.1, -.5], [.5, -1.55]]) slot(x, fl, z, rand(0, 6.28));
    if (S >= 2.2) for (const z of [-1.2, 0, 1.2]) slot(-S + .5, fl, z, rand(0, 6.28));
    if (S >= 2.5) for (const [x, z] of [[1.4, S - .6], [-.2, S - .55], [-S + .9, S - .5]]) slot(x, fl, z, rand(0, 6.28));

    // عمود المطيار (من 3): عمود طويل بقماشة حمرا يلوّحون بها للحمام
    if (lv >= 3) {
      const mx = -S + .45, mz = S - .5;
      cyl(u, .03, .035, 2.5, 0x5b3d22, mx, fl + 1.25, mz, 6);
      const piv = new THREE.Group(); piv.position.set(mx, fl + 2.3, mz); u.add(piv);
      box(piv, 1.0, .5, .02, 0xc0392b, .5, 0, 0); box(piv, 1.0, .08, .025, lv >= 7 ? GOLD : 0xf3eee2, .5, 0, 0);
      this.flags.push(piv);
    }

    // فوانيس بالزوايا (من 5) وأعلام (من 6)
    if (lv >= 5) {
      for (const [x, z] of [[-px, -px], [-px, px], [px, px]]) {
        cyl(u, .012, .012, .5, 0x24262a, x, pTop + .25, z, 5); box(u, .14, .2, .14, 0xffc864, x, pTop + .6, z, 0xffa530);
      }
      ball(u, .07, lv >= 8 ? GOLD : MARBLE, px, pTop + .06, -px);
      for (const s of [-1, 1]) box(u, .12, .2, .12, 0xffc864, s * .85, .95, S + .1, 0xffa530);   // فانوس جنب الباب
      // ظلة بالسطح فوق المعلف والحوض: أعمدة وقماش مقلّم
      for (const [x, z] of [[.25, -1.45], [1.65, -1.45], [.25, .05], [1.65, .05]]) cyl(u, .025, .025, 1.05, WOOD, x, fl + .52, z, 6);
      for (let i = 0; i < 4; i++) box(u, .36, .03, 1.7, i % 2 ? 0xf3eee2 : (lv >= 8 ? 0xa01822 : TURQ), .43 + i * .36, fl + 1.07, -.7);
    }
    if (lv >= 6) [[0, px], [-px, 0], [0, -px]].forEach(([x, z], i) => {
      cyl(u, .015, .015, 1.3, 0x24262a, x, pTop + .65, z, 5);
      const piv = new THREE.Group(); piv.position.set(x, pTop + 1.15, z); u.add(piv);
      box(piv, .55, .3, .02, lv >= 8 ? (i % 2 ? GOLD : 0xa01822) : (i % 2 ? TURQ : 0xf3eee2), .28, 0, 0);
      this.flags.push(piv);
    });

    // معلف وحوض ماي بالحوش (من 2) + دكّة طين على الجدار الغربي
    if (lv >= 2) {
      box(u, .9, .18, .32, WOOD, 1.4, .09, S + .7); box(u, .8, .03, .24, 0xe0c36a, 1.4, .19, S + .7);
      cyl(u, .34, .3, .1, 0x8a9096, -1.4, .06, S + .7); cyl(u, .3, .3, .02, 0x3fb4e6, -1.4, .115, S + .7);
      box(u, .5, .4, 2.0, lv >= 4 ? 0xe9e1cc : 0xb08d5a, -S - .3, .2, 0);
      box(u, .56, .06, 2.06, lv >= 3 ? trim : 0x8b765e, -S - .3, .43, 0);
    }
    // جرّة وكيس علف قدام البيت (كل المستويات)
    cyl(u, .2, .16, .5, 0x9a5a35, S + .55, .25, S + .55, 12); cyl(u, .13, .2, .1, 0x9a5a35, S + .55, .53, S + .55, 12);
    ball(u, .24, 0xd8c9a0, -S - .55, .2, S + .5).scale.y = .8;
    // أصص ورد (من 3)
    if (lv >= 3) for (const s of [-1, 1]) {
      cyl(u, .14, .11, .28, 0xa0452f, s * 1.0, .16, S + .25, 10);
      ball(u, .17, lv >= 6 ? 0xd9467a : 0x3f7a32, s * 1.0, .42, S + .25);
    }
    // نخيل صغير بركن الحوش (من 6) + نافورة
    if (lv >= 6) {
      for (const sx of [-1, 1]) {
        const x = sx * (S + .85), z = S + .9;
        cyl(u, .09, .12, 2.0, 0x6b4a2b, x, 1.0, z, 8);
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.Group(); leaf.position.set(x, 2.0, z); leaf.rotation.y = i * Math.PI / 3; u.add(leaf);
          box(leaf, 1.1, .05, .22, 0x3f7a32, .5, -.08, 0).rotation.z = -.35;
        }
      }
      const fx = -(S + .75), fz = -(S + .75);
      cyl(u, .5, .56, .3, 0xd8d3c4, fx, .15, fz, 20); cyl(u, .42, .42, .04, 0x3fb4e6, fx, .31, fz, 20);
      cyl(u, .07, .1, .8, 0xd8d3c4, fx, .7, fz, 10); cyl(u, .3, .08, .09, 0xd8d3c4, fx, 1.12, fz, 14); cyl(u, .25, .25, .02, 0x3fb4e6, fx, 1.17, fz, 14);
    }
    // أعمدة مضيئة عند مدخل الحوش (من 7) وتماثيل حمام ذهبية (8) + أضواء زينة على السياج
    if (lv >= 7) {
      for (const s of [-1, 1]) {
        cyl(u, .13, .16, 1.0, MARBLE, s * 1.25, .5, S + 1.1, 12); box(u, .34, .06, .34, GOLD, s * 1.25, 1.03, S + 1.1);
        if (lv >= 8) goldPigeon(u, s * 1.25, 1.2, S + 1.1, .9); else ball(u, .13, 0xffc864, s * 1.25, 1.2, S + 1.1, 0xffa530);
      }
      const ls: THREE.Matrix4[] = [];
      for (let x = -S + .25; x <= S; x += .45) { ls.push(M4(x, pTop + .2, px)); ls.push(M4(x, pTop + .2, -px)); }
      if (lv >= 8) for (let z = -S + .6; z <= S - .2; z += .45) ls.push(M4(-px, pTop + .2, z));
      instanced(u, new THREE.SphereGeometry(.04, 6, 5), 0xffe2a0, ls, 0xffc040);
    }
    this.height = Math.max(roofTop, lv >= 6 ? pTop + 1.4 : 0) + .3;
    for (const s of slots) s.p.y += .09;
    return slots;
  }

  // ---------- الحمام ----------
  private spawnBirds(lv: number, slots: Slot[]) {
    const n = Math.min(slots.length, [6, 9, 12, 15, 18, 21, 24, 28][lv - 1]);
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
