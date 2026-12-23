import * as THREE from 'three';

// =====================================================================
//  شاحنة المحاصيل: بدل السيارات والناس. اللاعب يطلبها بزر، تجي من الشارع،
//  تقف قدام السوق، تتحمّل الصناديق، تدفع، وتروح. (شاحنة وحدة بس = لعبة أخف)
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
  g.fillStyle = '#2e7d32'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#ffd54a'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#ffffff'; g.font = 'bold 76px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('شاحنة المحاصيل', 256, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createTraffic(o: TrafficOpts) {
  const { scene, ROAD_Z, LANE, WRAP, marketFront } = o;
  const LANE_Z = ROAD_Z - LANE;   // الحارة الشمالية (الأقرب للسوق)، تمشي باتجاه الغرب

  // ---------- مجسّم الشاحنة (الأمام = +x محلياً) ----------
  const g = new THREE.Group(); g.visible = false; g.rotation.y = Math.PI; g.position.set(WRAP, 0, LANE_Z); scene.add(g);
  const body = new THREE.Group(); g.add(body);
  const green = mat(0x2e7d32, .5, .2), dark = mat(0x2a2d31, .6, .3), wood = mat(0x8a5a2b, .9), glass = mat(0x9fd3ea, .15, .6);
  body.add(bx(8.2, .3, 2.2, dark, -.3, .85, 0));                         // الشاسيه
  body.add(bx(4.7, .22, 2.5, wood, -1.95, 1.0, 0));                       // أرضية الحمولة
  for (const s of [-1, 1]) body.add(bx(4.7, .75, .1, wood, -1.95, 1.5, s * 1.2));   // جوانب
  body.add(bx(.1, .75, 2.5, wood, -4.25, 1.5, 0));                        // الباب الخلفي
  body.add(bx(.15, 1.5, 2.5, green, .3, 1.75, 0));                        // حاجز خلف الكابينة
  body.add(bx(2.0, 1.7, 2.4, green, 1.5, 1.85, 0));                       // الكابينة
  body.add(bx(1.0, 1.0, 2.3, green, 2.9, 1.35, 0));                       // الكبوت
  body.add(bx(.06, .85, 2.0, glass, 2.53, 2.25, 0));                      // الزجاج الأمامي
  for (const s of [-1, 1]) body.add(bx(1.2, .75, .05, glass, 1.6, 2.3, s * 1.21));   // زجاج جانبي
  body.add(bx(.35, .35, 2.5, dark, 3.55, .7, 0));                         // الصدّام
  const lampM = new THREE.MeshBasicMaterial({ color: 0xfff1b0 });
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.08, .22, .4), lampM); l.position.set(3.42, 1.3, s * .85); body.add(l); }
  // لوحة جانبية
  const signM = new THREE.MeshBasicMaterial({ map: signTexture(), side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .8), signM); p.position.set(1.5, 1.35, s * 1.215); p.rotation.y = s > 0 ? 0 : Math.PI; body.add(p); }
  // العجلات
  const wheels: THREE.Group[] = [];
  for (const x of [2.4, -1.7, -2.9]) for (const s of [-1, 1]) {
    const wg = new THREE.Group(); wg.position.set(x, .5, s * 1.15);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .42, 16), mat(0x15171a, .95)); tire.rotation.x = Math.PI / 2; wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .44, 10), mat(0xbfc3c7, .4, .6)); hub.rotation.x = Math.PI / 2; wg.add(hub);
    body.add(wg); wheels.push(wg);
  }
  // الصناديق (تظهر وقت التحميل)
  const crateCols = [0xd9534f, 0x5cb85c, 0xf0ad4e, 0x8d6e63];
  const crates: THREE.Mesh[] = [];
  let ci = 0;
  for (const y of [1.38, 1.9]) for (const x of [-3.3, -2.1, -.9]) for (const z of [-.6, .6]) {
    const c = bx(1.0, .5, .9, mat(crateCols[ci++ % crateCols.length], .85), x, y, z); c.visible = false; c.scale.setScalar(.001); body.add(c); crates.push(c);
  }

  // ---------- الحالة ----------
  type St = 'idle' | 'in' | 'loading' | 'out';
  let st: St = 'idle', stopX = 0, v = 0, lt = 0, onLoaded: (() => void) | null = null;
  const LOAD_T = 3.4;
  const spin = (d: number) => { for (const w of wheels) w.rotation.z -= d / .5; };

  return {
    blocks: [] as { x0: number; x1: number; z0: number; z1: number; h: number }[],
    get gatePed() { return false; },
    get busy() { return st !== 'idle'; },
    /** يطلب الشاحنة. onLoad يتنفذ لما تخلص التحميل (هناك ندفع للاعب). يرجع false إذا الشاحنة بالطريق */
    call(onLoad: () => void) {
      if (st !== 'idle') return false;
      onLoaded = onLoad; stopX = marketFront().x - 1.95;   // وسط الحمولة قبال السوق
      g.position.set(WRAP, 0, LANE_Z); g.visible = true; v = 0; lt = 0;
      for (const c of crates) { c.visible = false; c.scale.setScalar(.001); }
      st = 'in'; return true;
    },
    update(dt: number) {
      if (st === 'idle') return;
      dt = Math.min(dt, .05);
      if (st === 'in') {
        const dist = g.position.x - stopX;
        v = THREE.MathUtils.clamp(dist * .7, 1.5, 16);
        const d = Math.min(v * dt, Math.max(0, dist)); g.position.x -= d; spin(d);
        if (dist - d < .05) { g.position.x = stopX; st = 'loading'; lt = 0; }
      } else if (st === 'loading') {
        lt += dt; const n = Math.min(crates.length, Math.floor((lt / LOAD_T) * (crates.length + 1)));
        crates.forEach((c, i) => { if (i < n) { c.visible = true; c.scale.setScalar(Math.min(1, c.scale.x + dt * 6)); } });
        if (lt >= LOAD_T) { crates.forEach(c => { c.visible = true; c.scale.setScalar(1); }); const f = onLoaded; onLoaded = null; f?.(); st = 'out'; v = 0; }
      } else {
        v = Math.min(16, v + 6 * dt); const d = v * dt; g.position.x -= d; spin(d);
        if (g.position.x < -WRAP) { g.visible = false; st = 'idle'; }
      }
    }
  };
}
