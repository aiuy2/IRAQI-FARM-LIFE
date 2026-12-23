import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// =====================================================================
//  شاحنة المحاصيل: بدل السيارات والناس. اللاعب يطلبها بزر، تجي من الشارع،
//  تدخل من باب المزرعة على البك وتوگف على الممر يم اللاعب، تتحمّل الصناديق، تدفع، وتروح. (شاحنة وحدة بس = لعبة أخف)
// =====================================================================
export interface TrafficOpts {
  scene: THREE.Scene; ROAD_Z: number; ROAD_W: number; WRAP: number; LANE: number;
  marketFront: () => THREE.Vector3;   // مكان السوق (الشاحنة تقف قباله على الشارع)
  [k: string]: unknown;
}

const mat = (c: number, rough = .8, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
const bx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o;
};

function signTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b5e20'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#ffffff'; g.font = 'bold 76px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('شاحنة المحاصيل', 256, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createTraffic(o: TrafficOpts) {
  const { scene, ROAD_Z, LANE, WRAP } = o;
  const GATE_Z = o.GATE_Z as number;
  const LANE_Z = ROAD_Z - LANE;   // الحارة الشمالية (الأقرب للسوق)، تمشي باتجاه الغرب

  // ---------- مجسّم الشاحنة (الأمام = +x محلياً) ----------
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const body = new THREE.Group(); g.add(body);
  const paint = mat(0xc62828, .28, .35), cream = mat(0xf5ead0, .4, .15), dark = mat(0x23262b, .6, .35), wood = mat(0x9a6531, .8), woodD = mat(0x6d431d, .85);
  const glass = mat(0x7fc4e8, .08, .7), chrome = mat(0xd7dbe0, .22, .85), gold = mat(0xe8b830, .3, .7);
  const glow = (c: number) => new THREE.MeshBasicMaterial({ color: c });
  const rbx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = .2) => {
    const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o;
  };
  const add = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => body.add(bx(w, h, d, m, x, y, z));
  const rod = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), m); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o;
  };
  add(8.0, .28, 1.7, dark, -.3, .82, 0);                                  // الشاسيه
  add(4.7, .18, 2.5, woodD, -1.95, 1.04, 0);                              // أرضية الحمولة
  for (const s of [-1, 1]) {   // جوانب خشب بألواح وأعمدة
    for (const y of [1.3, 1.62, 1.94]) add(4.7, .24, .08, wood, -1.95, y, s * 1.23);
    for (const x of [-4.25, -3.1, -1.95, -.8, .35]) add(.12, 1.05, .14, dark, x, 1.6, s * 1.24);
    add(4.8, .08, .16, gold, -1.95, 2.14, s * 1.24);
  }
  for (const y of [1.3, 1.62, 1.94]) add(.08, .24, 2.5, wood, -4.3, y, 0);   // الباب الخلفي
  rbx(2.1, 1.85, 2.45, paint, 1.55, 1.95, 0, .35);                        // الكابينة
  rbx(2.2, .22, 2.5, cream, 1.55, 2.95, 0, .1);                           // السقف
  rbx(1.25, 1.0, 2.2, paint, 3.0, 1.45, 0, .3);                           // الكبوت
  add(.08, .78, 2.05, glass, 2.61, 2.35, 0);                              // الزجاج الأمامي
  add(.1, .8, .08, dark, 2.63, 2.35, 0);
  for (const s of [-1, 1]) {
    add(1.25, .72, .05, glass, 1.65, 2.38, s * 1.23);                      // زجاج جانبي
    add(.05, 1.6, .04, dark, .85, 1.95, s * 1.235);                        // خط الباب
    add(.28, .08, .06, chrome, 1.1, 1.85, s * 1.26);                       // يدة الباب
    add(3.0, .09, .05, cream, 2.1, 1.02, s * 1.23);                        // خط زينة
    add(.08, .08, .4, dark, 2.6, 2.2, s * 1.4); rbx(.12, .5, .28, chrome, 2.6, 2.2, s * 1.62, .05);   // المراية
    add(1.0, .1, .4, chrome, 1.5, .78, s * 1.2);                           // درجة الصعود
    rod(.09, 1.9, chrome, .38, 2.45, s * 1.05);                            // الإگزوز
  }
  add(.08, .6, 1.3, dark, 3.63, 1.4, 0);                                  // الشبك
  for (const y of [1.2, 1.35, 1.5, 1.65]) add(.05, .05, 1.25, chrome, 3.68, y, 0);
  rbx(.35, .32, 2.55, chrome, 3.68, .78, 0, .1);                          // الصدّام
  for (const s of [-1, 1]) { const l = rod(.17, .1, glow(0xfff6c4), 3.64, 1.4, s * .9); l.rotation.z = Math.PI / 2; }
  for (const z of [-.8, -.4, 0, .4, .8]) add(.14, .1, .16, glow(0xffa000), 2.35, 3.11, z);   // أضوية السقف
  const tail = glow(0x8a0f0f), back = glow(0x777777);
  for (const s of [-1, 1]) { add(.08, .2, .32, tail, -4.38, .95, s * .95); add(.08, .16, .2, back, -4.38, .95, s * .62); }
  const beacon = glow(0xffa000); rod(.16, .2, beacon, 1.1, 3.16, 0);
  // لوحة الاسم على الجانبين
  const signM = new THREE.MeshBasicMaterial({ map: signTexture() });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.7, .84), signM); p.position.set(-1.95, 1.6, s * 1.33); p.rotation.y = s > 0 ? 0 : Math.PI; body.add(p); }
  // العجلات والرفارف
  const wheels: THREE.Group[] = [];
  const tireM = mat(0x111214, .95);
  for (const x of [2.75, -1.9, -3.15]) for (const s of [-1, 1]) {
    const wg = new THREE.Group(); wg.position.set(x, .55, s * 1.2);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(.37, .18, 10, 24), tireM); tire.castShadow = true; wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .3, 16), chrome); hub.rotation.x = Math.PI / 2; wg.add(hub);
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.46, .07, .33), dark); b.rotation.z = k * Math.PI / 3; wg.add(b); }
    body.add(wg); wheels.push(wg);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(.64, .09, 6, 20, Math.PI), x > 0 ? paint : dark); arch.position.set(x, .55, s * 1.24); body.add(arch);
  }
  // الصناديق (تظهر وقت التحميل)
  const fruit = [0xd32f2f, 0x43a047, 0xff9800, 0xfdd835];
  const crates: THREE.Group[] = [];
  let ci = 0;
  for (const y of [1.36, 1.86]) for (const x of [-3.5, -2.3, -1.1]) for (const z of [-.6, .6]) {
    const c = new THREE.Group(); c.position.set(x, y, z); c.add(bx(1.0, .42, .95, wood, 0, 0, 0));
    const fm = mat(fruit[ci++ % fruit.length], .45);
    for (let i = 0; i < 9; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.15, 10, 8), fm); f.position.set((i % 3 - 1) * .3, .25, (Math.floor(i / 3) - 1) * .28); c.add(f); }
    c.visible = false; body.add(c); crates.push(c);
  }

  // ---------- المسار: شارع ← يرجع على البك من الباب ← الممر (x = 0) ----------
  const R = 7, ARC = R * Math.PI / 2;
  /** موقع واتجاه الشاحنة على مسار الرجوع (d = المسافة المقطوعة) */
  const pose = (d: number) => {
    if (d < ARC) { const a = d / R; g.position.set(-R + R * Math.sin(a), 0, LANE_Z - R + R * Math.cos(a)); g.rotation.y = Math.PI + a; }
    else { g.position.set(0, 0, LANE_Z - R - (d - ARC)); g.rotation.y = Math.PI * 1.5; }
  };

  // ---------- الحالة ----------
  type St = 'idle' | 'in' | 'reverse' | 'loading' | 'leave' | 'out';
  let st: St = 'idle', d = 0, end = 0, v = 0, lt = 0, onLoaded: (() => void) | null = null;
  const LOAD_T = 3.4;
  const spin = (m: number) => { for (const w of wheels) w.rotation.z -= m / .55; };

  return {
    blocks: [] as { x0: number; x1: number; z0: number; z1: number; h: number }[],
    /** يفتح باب المزرعة من تقترب الشاحنة */
    get gatePed() { return g.visible && Math.abs(g.position.x) < 6 && Math.abs(g.position.z - GATE_Z) < 12; },
    get busy() { return st !== 'idle'; },
    /** يطلب الشاحنة وتوگف يم اللاعب. onLoad يتنفذ لما تخلص التحميل (هناك ندفع للاعب) */
    call(onLoad: () => void, px = 0, pz = 0, spot: number | null = null) {
      if (st !== 'idle') return false;
      onLoaded = onLoad;
      // البك (طوله 4.4) يوگف قبل اللاعب بمترين ونص إذا هو على الممر، وإلا بمحاذاته
      const stopZ = THREE.MathUtils.clamp(spot ?? pz + (Math.abs(px) < 3.5 ? 6.9 : 0), -38, LANE_Z - R);
      end = ARC + (LANE_Z - R - stopZ);
      g.position.set(WRAP, 0, LANE_Z); g.rotation.y = Math.PI; g.visible = true; v = 0; lt = 0; d = 0;
      for (const c of crates) { c.visible = false; c.scale.setScalar(.001); }
      st = 'in'; return true;
    },
    update(dt: number) {
      if (st === 'idle') return;
      dt = Math.min(dt, .05);
      const blink = Math.floor(performance.now() / 280) % 2 === 0;
      beacon.color.setHex(blink ? 0xffc400 : 0x6b4200);
      back.color.setHex(st === 'reverse' && blink ? 0xffffff : 0x777777);
      tail.color.setHex(st === 'loading' || (st === 'reverse' && end - d < 4) ? 0xff2a2a : 0x8a0f0f);
      if (st === 'in') {   // على الشارع لحد ما تعبر الباب بشوية
        const dist = g.position.x + R;
        v = THREE.MathUtils.clamp(dist * .7, 2, 18);
        const m = Math.min(v * dt, Math.max(0, dist)); g.position.x -= m; spin(m);
        if (dist - m < .05) { pose(0); st = 'reverse'; }
      } else if (st === 'reverse') {
        v = THREE.MathUtils.clamp((end - d) * .8, 1, 8);
        const m = Math.min(v * dt, end - d); d += m; spin(-m); pose(d);
        if (end - d < .05) { d = end; pose(d); st = 'loading'; lt = 0; }
      } else if (st === 'loading') {
        lt += dt; const n = Math.min(crates.length, Math.floor((lt / LOAD_T) * (crates.length + 1)));
        crates.forEach((c, i) => { if (i < n) { c.visible = true; c.scale.setScalar(Math.min(1, c.scale.x + dt * 6)); } });
        if (lt >= LOAD_T) { crates.forEach(c => { c.visible = true; c.scale.setScalar(1); }); const f = onLoaded; onLoaded = null; f?.(); st = 'leave'; v = 0; }
      } else if (st === 'leave') {   // تطلع گدّام من نفس الباب
        v = Math.min(9, v + 4 * dt); const m = Math.min(v * dt, d); d -= m; spin(m); pose(d);
        if (d <= 0) { g.rotation.y = Math.PI; st = 'out'; }
      } else {
        v = Math.min(18, v + 6 * dt); const m = v * dt; g.position.x -= m; spin(m);
        if (g.position.x < -WRAP) { g.visible = false; st = 'idle'; }
      }
    }
  };
}
