import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// =====================================================================
//  نظام السيارات الواقعي: أنواع عراقية، بقالة، ناس تنزل وتتبضع وترجع
// =====================================================================
export interface TrafficOpts {
  scene: THREE.Scene; ROAD_Z: number; ROAD_W: number; WRAP: number; LANE: number;
  LOT_X0: number; LOT_X1: number; LOT_Z1: number; BAYS: number[]; BAY_Z: number;
  GATE_Z: number; marketFront: () => THREE.Vector3;   // مكان وقوف الزبون قدام سوق اللاعب
}
type Kind = 'saipa' | 'sedan' | 'taxi' | 'tahoe' | 'suv' | 'pickup' | 'old' | 'coaster' | 'boxtruck';
type Cond = 'new' | 'ok' | 'old';
type V2 = [number, number];

const rnd = Math.random;
const pick = <T,>(a: readonly T[]): T => a[(rnd() * a.length) | 0];
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp8 = (n: number) => Math.max(0, Math.min(255, n)) | 0;
const ch = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const pack = (r: number, g: number, b: number) => (clamp8(r) << 16) | (clamp8(g) << 8) | clamp8(b);
const tint = (c: number, k: number) => { const [r, g, b] = ch(c); return pack(r * k, g * k, b * k); };
const fade = (c: number, a: number) => { const [r, g, b] = ch(c); const m = (r + g + b) / 3; return pack(r + (m - r) * a, g + (m - g) * a, b + (m - b) * a); };

const stdCache = new Map<string, THREE.MeshStandardMaterial>();
const std = (c: number, rough = .85, metal = 0) => {
  const k = c + '_' + rough + '_' + metal; let m = stdCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); stdCache.set(k, m); }
  return m;
};
// خريطة انعكاس سماء (تتولد بالكود) حتى تلمع الدهانات والزجاج مثل السيارات الحقيقية
let _env: THREE.Texture | null = null;
function envTex() {
  if (_env) return _env;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#4f8fd0'); sky.addColorStop(.35, '#a9cfee'); sky.addColorStop(.49, '#f4f1e8'); sky.addColorStop(.51, '#a89878'); sky.addColorStop(1, '#5f5038');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 256);
  const sun = g.createRadialGradient(150, 62, 2, 150, 62, 70); sun.addColorStop(0, 'rgba(255,252,230,1)'); sun.addColorStop(1, 'rgba(255,252,230,0)');
  g.fillStyle = sun; g.fillRect(0, 0, 512, 256);
  g.fillStyle = 'rgba(255,255,255,.45)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.ellipse(rnd() * 512, 30 + rnd() * 70, 30 + rnd() * 50, 6 + rnd() * 8, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = 'rgba(55,50,45,.55)'; for (let x = 0; x < 512; x += 10 + rnd() * 18) g.fillRect(x, 120 - rnd() * 10, 8 + rnd() * 14, 10 + rnd() * 10);
  const tx = new THREE.CanvasTexture(c); tx.mapping = THREE.EquirectangularReflectionMapping; tx.colorSpace = THREE.SRGBColorSpace;
  return (_env = tx);
}
const E = envTex();
const matNew = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .26, metalness: .55, clearcoat: 1, clearcoatRoughness: .04, envMap: E, envMapIntensity: 1.0 });
const matOk = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, metalness: .4, clearcoat: .55, clearcoatRoughness: .18, envMap: E, envMapIntensity: .75 });
const matOld = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: .12, envMap: E, envMapIntensity: .22 });
const matGlass = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .04, metalness: .9, clearcoat: 1, clearcoatRoughness: .02, envMap: E, envMapIntensity: 1.3 });
const matWin = new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: .3, roughness: .05, metalness: .25, envMap: E, envMapIntensity: 1.2, depthWrite: false });
const matInt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 });
const matChrome = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: 1, envMap: E, envMapIntensity: 1.2 });
const matRim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .95, envMap: E, envMapIntensity: .9 });
const matTire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .95, metalness: 0, side: THREE.DoubleSide });
const ENV_BASE = new Map<THREE.Material, number>([[matNew, 1.0], [matOk, .75], [matOld, .22], [matGlass, 1.3], [matWin, 1.2], [matChrome, 1.2], [matRim, .9]]);
const matFor = (c: Cond) => c === 'new' ? matNew : c === 'old' ? matOld : matOk;
const headMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });

// ظل ناعم تحت السيارة/الشخص (يشتغل حتى على الجودة الخفيفة)
let _blob: THREE.Texture | null = null;
function blobMesh(w: number, d: number, op = .4) {
  if (!_blob) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(.6, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); _blob = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: _blob, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .025; m.userData.noShadow = true; m.renderOrder = 1; return m;
}
// لوحات أرقام عراقية
const _plates: THREE.Texture[] = [];
function plateTex() {
  if (_plates.length < 6) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(3, 3, 250, 58);
    g.fillStyle = '#1a3f8f'; g.fillRect(8, 8, 26, 48);
    g.fillStyle = '#111'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(10000 + ((rnd() * 89999) | 0)), 118, 34);
    g.font = 'bold 20px sans-serif'; g.fillText(pick(['بغداد', 'بصرة', 'نجف', 'كربلاء', 'اربيل', 'ذي قار']), 222, 32);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; _plates.push(tx); return tx;
  }
  return pick(_plates);
}

/** يجمّع أجزاء ملوّنة بلون لكل رأس (vertex color) ويدمجها بمش واحد → draw call واحد للسيارة */
class Parts {
  geos: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    const gg = g.index ? g.toNonIndexed() : g; gg.applyMatrix4(m);
    const c = new THREE.Color(color), n = gg.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    gg.setAttribute('color', new THREE.BufferAttribute(arr, 3)); this.geos.push(gg);
  }
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  merge() { return mergeGeometries(this.geos, false)!; }
}
/** مقطع جانبي (x,y) يُسحب بعرض السيارة */
const prof = (pts: V2[], W: number, round = .28) => {
  // مقطع بزوايا مدوّرة (سقف/غطاء محرك/صندوق ناعم بدل الحواف الحادة)
  const s = new THREE.Shape(), n = pts.length;
  const mid = (a: V2, b: V2, k: number): V2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const rr: { a: V2; c: V2; b: V2 }[] = pts.map((c, i) => {
    const p = pts[(i + n - 1) % n], q = pts[(i + 1) % n];
    const lp = Math.hypot(p[0] - c[0], p[1] - c[1]), lq = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const r = Math.min(round, lp * .42, lq * .42);
    return { a: mid(c, p, r / lp), c, b: mid(c, q, r / lq) };
  });
  rr.forEach((v, i) => { if (i) s.lineTo(v.a[0], v.a[1]); else s.moveTo(v.a[0], v.a[1]); s.quadraticCurveTo(v.c[0], v.c[1], v.b[0], v.b[1]); });
  const g = new THREE.ExtrudeGeometry(s, { depth: W - .16, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(W - .16) / 2); return g;
};
const slantGlass = (P: Parts, a: V2, b: V2, W: number, glass: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
  const nx = dy / len, ny = -dx / len;
  P.box(len * .86, .04, W - .3, glass, (a[0] + b[0]) / 2 + nx * .025, (a[1] + b[1]) / 2 + ny * .025, 0, 0, 0, ang);
};

/** ميلان الجوانب فوق الخصر (tumblehome) + تضييق الأنف والذيل + تنعيم الإضاءة بدل الوجوه المسطحة */
const shapeBody = (g: THREE.BufferGeometry, L: number, belt: number, roof: number, tumble: number) => {
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const t = Math.max(0, Math.min(1, (y - belt) / Math.max(.1, roof - belt)));
    const e = Math.pow(Math.min(1, Math.abs(x) / (L / 2)), 3);
    pos.setZ(i, pos.getZ(i) * (1 - tumble * t - .09 * e));
  }
  return toCreasedNormals(g, Math.PI / 3.2);
};
// ---------------------------------------------------------------- تعريف الأنواع
interface Def { L: number; W: number; wr: number; bot: number; pts: V2[]; cab: V2[]; door?: { hx: number; dw: number; belt: number; top: number }; colors: number[] }
const WHITE = 0xf1f1ee, SILVER = 0xc4c8cc, BLACK = 0x17181b;
const DEFS: Partial<Record<Kind, Def>> = {
  saipa: { L: 3.95, W: 1.67, wr: .3, bot: .28, pts: [[-1.97, .9], [-1.75, .95], [-1.4, 1.36], [.35, 1.38], [.9, .93], [1.97, .78]], cab: [[-1.75, .95], [-1.4, 1.36], [.35, 1.38], [.9, .93]],
    door: { hx: .5, dw: .9, belt: .93, top: 1.26 }, colors: [WHITE, WHITE, SILVER, 0x7fb2d6, 0xb52a2a, 0xe8d36a, 0x2f5d3a, 0xf0e6d2, 0x9fb7a2] },
  sedan: { L: 4.7, W: 1.85, wr: .34, bot: .3, pts: [[-2.35, .88], [-1.5, .93], [-.9, 1.42], [.5, 1.42], [1.1, .95], [2.35, .84]], cab: [[-1.5, .93], [-.9, 1.42], [.5, 1.42], [1.1, .95]],
    door: { hx: .62, dw: 1.0, belt: .95, top: 1.3 }, colors: [WHITE, SILVER, BLACK, 0x3a4a63, 0x7a1f2b, 0x6b6e72, 0xcbb88a, 0x1d3f6e] },
  tahoe: { L: 5.3, W: 2.05, wr: .42, bot: .45, pts: [[-2.65, 1.5], [-2.5, 1.98], [.95, 1.98], [1.5, 1.42], [2.65, 1.3]], cab: [[-2.6, 1.5], [-2.5, 1.98], [.95, 1.98], [1.5, 1.42]],
    door: { hx: 1.05, dw: 1.15, belt: 1.45, top: 1.88 }, colors: [BLACK, BLACK, WHITE, SILVER, 0x1d2f4a, 0x3b2a22, 0x5c5f63] },
  suv: { L: 4.5, W: 1.9, wr: .37, bot: .38, pts: [[-2.25, 1.3], [-2.15, 1.75], [.7, 1.77], [1.25, 1.25], [2.25, 1.08]], cab: [[-2.2, 1.3], [-2.15, 1.75], [.7, 1.77], [1.25, 1.25]],
    door: { hx: .85, dw: 1.0, belt: 1.28, top: 1.67 }, colors: [WHITE, BLACK, SILVER, 0x8c1d1d, 0x2c4b3a, 0xd7c9a8, 0x4a5b73] },
  old: { L: 5.0, W: 1.9, wr: .35, bot: .32, pts: [[-2.5, .95], [-1.75, 1.0], [-1.3, 1.45], [.6, 1.45], [1.15, 1.02], [2.5, .92]], cab: [[-1.75, 1.0], [-1.3, 1.45], [.6, 1.45], [1.15, 1.02]],
    door: { hx: .7, dw: 1.1, belt: 1.0, top: 1.35 }, colors: [0x8a8f7a, 0xa89f8d, 0x7c8a95, 0xb2776a, 0x93a08a, 0xc0b27a, 0x8d8d8d] },
  pickup: { L: 5.2, W: 1.9, wr: .4, bot: .45, pts: [[-.15, 1.22], [-.1, 1.88], [1.0, 1.9], [1.55, 1.25], [2.6, 1.2]], cab: [[-.12, 1.25], [-.1, 1.86], [1.0, 1.88], [1.5, 1.28]],
    door: { hx: 1.1, dw: 1.0, belt: 1.27, top: 1.8 }, colors: [WHITE, 0xc7b99a, 0x5b6770, 0x1f4d3a, 0x9b2a1d, 0x2b2b2b] }
};
DEFS.taxi = { ...DEFS.sedan!, colors: [0xf2a01d] };

export interface Car {
  g: THREE.Group; kind: Kind; L: number; W: number; hasDoor: boolean; pivot: THREE.Group | null; doorX: number; doorOpen: number;
  wheels: THREE.Group[]; wr: number; tail: THREE.MeshStandardMaterial; busy: boolean;
  steer: THREE.Group[]; body: THREE.Group; pr: [number, number]; lean: number;
}

function buildCar(kind: Kind, cond: Cond): Car {
  const g = new THREE.Group(), m = new THREE.Group(); g.add(m);
  const tail = new THREE.MeshStandardMaterial({ color: 0x7a1010, emissive: 0xff1010, emissiveIntensity: .3, roughness: .5 });
  const wheels: THREE.Group[] = [], steer: THREE.Group[] = [];
  const old = cond === 'old';
  const D = DEFS[kind];
  let L: number, W: number, wr: number, bot: number, body: number, glass = old ? 0x3d4a52 : 0x1c2c3a;
  const P = new Parts(), HL = new Parts(), TL = new Parts(), G = new Parts(), C = new Parts(), GW = new Parts(), I = new Parts();
  let pivot: THREE.Group | null = null, doorX = 0;
  const mk = (p: Parts, mat: THREE.Material) => { if (!p.geos.length) return null; const o = new THREE.Mesh(p.merge(), mat); m.add(o); return o; };

  if (D) {
    ({ L, W, wr, bot } = D);
    body = kind === 'taxi' ? 0xf2a01d : pick(D.colors);
    if (old) body = tint(fade(body, .55), .85);
    const top = D.pts, last = top[top.length - 1], first = top[0];
    const cabY = D.cab.map(q => q[1]), belt = Math.min(...cabY) - .02, roof0 = Math.max(...cabY), TB = .13;
    const lo: V2[] = [first]; for (const q of [D.cab[0], D.cab[3], last]) if (Math.hypot(q[0] - lo[lo.length - 1][0], q[1] - lo[lo.length - 1][1]) > .12) lo.push(q);
    P.add(shapeBody(prof([[first[0], bot], ...lo, [last[0], bot]], W), L, belt, roof0, 0), body);   // الجسم السفلي فقط
    const cw = W * .84, hz = cw / 2, cx = D.cab.reduce((t, q) => t + q[0], 0) / 4, cy = D.cab.reduce((t, q) => t + q[1], 0) / 4;
    const [c0, c1, c2, c3] = D.cab, hH = roof0 - belt;
    const seg = (Pt: Parts, a: V2, b: V2, th: number, d: number, col: number, z: number) => {
      const dx = b[0] - a[0], dy = b[1] - a[1]; Pt.box(Math.hypot(dx, dy), th, d, col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, 0, 0, Math.atan2(dy, dx));
    };
    const gp = D.cab.map(q => [cx + (q[0] - cx) * .93, cy + (q[1] - cy) * .9] as V2);
    for (const sd of [-1, 1]) {
      const shp = new THREE.Shape(); gp.forEach((q, i) => i ? shp.lineTo(q[0], q[1]) : shp.moveTo(q[0], q[1]));
      const gg = new THREE.ExtrudeGeometry(shp, { depth: .02, bevelEnabled: false }); gg.translate(0, 0, sd * hz - .01); GW.add(gg, glass);   // زجاج جانبي شفاف
      seg(P, c3, c2, .075, .07, body, sd * hz); seg(P, c0, c1, .09, .07, body, sd * hz);                    // أعمدة A و C
      seg(P, c1, c2, .06, .07, body, sd * hz); seg(P, c0, c3, .05, .07, 0x15171a, sd * hz);                 // إطار السقف + العتبة
    }
    P.box(.07, hH, cw + .04, 0x101214, cx, cy, 0);                                                          // عمود B
    seg(P, c1, c2, .05, cw, body, 0);                                                                         // السقف
    for (const [a1, b1] of [[c3, c2], [c1, c0]] as [V2, V2][]) {                                              // زجاج أمامي وخلفي شفاف
      const dx = b1[0] - a1[0], dy = b1[1] - a1[1]; GW.box(Math.hypot(dx, dy) * .96, .025, cw - .06, glass, (a1[0] + b1[0]) / 2, (a1[1] + b1[1]) / 2, 0, 0, 0, Math.atan2(dy, dx));
    }
    // داخلية: مقاعد، طبلون، مقود، سواق
    {
      const ic = pick([0x2b2724, 0x8a7a62, 0x4a4540, 0x6b5a44]), cl = c3[0] - c0[0], fxs = cx + cl * .12, rxs = cx - cl * .28, bw = cw * .38;
      P.box(cl * .9, .02, cw, 0x1d1c1b, cx, belt + .005, 0);
      I.box(cl * .9, .06, cw - .06, 0x232120, cx, belt + .02, 0);
      for (const [sx, row] of [[fxs, 0], [rxs, 1]] as [number, number][]) for (const zz of row ? [0] : [-1, 1]) {
        const z0 = row ? 0 : zz * cw * .24, wdt = row ? cw * .8 : bw;
        I.box(.46, .13, wdt, ic, sx, belt + .12, z0); I.box(.09, hH * .6, wdt, ic, sx - .24, belt + hH * .38, z0, 0, 0, -.12);
        if (!row) I.box(.06, .16, .2, ic, sx - .27, belt + hH * .74, z0, 0, 0, -.12);
      }
      I.box(.3, .2, cw - .08, 0x1b1a19, c3[0] - .25, belt + .18, 0);                                          // الطبلون
      const dz = -cw * .24, sxw = fxs + .45;
      I.add(new THREE.TorusGeometry(hH * .33, .018, 6, 16), 0x0f0f10, sxw, belt + hH * .55, dz, 0, Math.PI / 2, 0);   // المقود
      if (kind !== 'tahoe' || rnd() < .6) {
        const shirt = pick([0xf2f2f2, 0x8fb8d8, 0x333842, 0xb0a48a]), sk = pick(SKIN);
        I.box(.2, hH * .42, .3, shirt, fxs - .08, belt + hH * .42, dz); I.add(new THREE.SphereGeometry(hH * .13, 10, 8), sk, fxs - .06, belt + hH * .78, dz);
        if (rnd() < .6) I.add(new THREE.SphereGeometry(hH * .135, 10, 8, 0, Math.PI * 2, 0, Math.PI * .55), pick([0xf5f5f2, 0xf5f5f2, 0xb8362e]), fxs - .07, belt + hH * .82, dz);
      }
    }
    const roofY = Math.max(...D.cab.map(p => p[1]));
    if (kind === 'pickup') {
      const bedC = -1.4;
      P.box(5.2, .35, W - .2, tint(body, .5), 0, .62, 0);
      P.box(2.45, .12, W - .1, tint(body, .6), bedC, .92, 0);
      for (const s of [-1, 1]) P.box(2.45, .5, .08, body, bedC, 1.2, s * (W / 2 - .05));
      P.box(.08, .5, W - .1, body, -.27, 1.2, 0); P.box(.08, .5, W - .1, body, -2.6, 1.2, 0);
      const cg = pick(['crates', 'melons', 'sacks', 'tank', 'mattress', 'none', 'none']);
      if (cg === 'crates') for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const x = bedC - .8 + i * .8, z = (j - .5) * .6; P.box(.7, .3, .52, 0x8a6a3a, x, 1.2, z);
        for (let k = 0; k < 5; k++) P.add(new THREE.SphereGeometry(.1, 5, 4), pick([0xc2301f, 0xe8741a, 0x6aa84f]), x + (rnd() - .5) * .45, 1.4, z + (rnd() - .5) * .32);
      } else if (cg === 'melons') for (let i = 0; i < 12; i++) P.add(new THREE.SphereGeometry(.2, 6, 5), 0x3f8a3d, bedC + (rnd() - .5) * 1.8, 1.2 + (i % 3) * .2, (rnd() - .5) * 1.1);
      else if (cg === 'sacks') for (let i = 0; i < 4; i++) P.box(.55, .32, .85, 0xd8cdb0, bedC - .7 + i * .5, 1.2 + (i % 2) * .3, (rnd() - .5) * .4);
      else if (cg === 'tank') P.add(new THREE.CylinderGeometry(.5, .5, 1.5, 10), 0x2f6fb0, bedC, 1.5, 0, 0, 0, Math.PI / 2);
      else if (cg === 'mattress') P.box(1.9, .24, 1.25, 0xd9a4a0, bedC, 1.12, 0);
    }
    if (kind === 'taxi') {   // لافتة التكسي + سقف أبيض
      P.box(.34, .2, .62, 0xffe08a, -.1, roofY + .13, 0); P.box(1.4, .03, W - .3, WHITE, -.2, roofY + .02, 0); P.box(1.0, .03, W - .35, WHITE, 1.65, 1.0, 0);
    }
    if (old && rnd() < .35) P.box(1.5, .3, 1.15, pick([0xc7a46a, 0xd9a4a0, 0x7a8f6b]), -.2, roofY + .2, 0);
    // مصدّات + شبك + نمرة + مرايا
    const bump = old ? 0x5a5d60 : pick([0x2a2d31, 0xb8bcc0]);
    P.box(.16, .2, W - .05, bump, L / 2 - .02, bot + .1, 0); P.box(.16, .2, W - .05, bump, -L / 2 + .02, bot + .1, 0, 0, 0, old ? .12 : 0);
    P.box(.04, .16, .7, 0x1a1b1d, last[0] + .02, last[1] - .2, 0);
    if (D.door) for (const s of [-1, 1]) P.box(.1, .12, .2, tint(body, .8), D.door.hx + .02, D.door.belt + .1, s * (W / 2 + .1));
    // تفاصيل واقعية: خطوط الأبواب، مقابض خلفية، لوح سفلي، عادم، هوائي، سكة سقف، ضباب
    {
      const sz = (x: number) => (W / 2) * (1 - .09 * Math.pow(Math.abs(x) / (L / 2), 3)) + .006, dk = 0x0b0c0d, dd = D.door;
      if (dd) {
        const y0 = bot + .1, hh = dd.belt - y0, ym = (y0 + dd.belt) / 2, two = kind !== 'pickup';
        const xs = [dd.hx, dd.hx - dd.dw].concat(two ? [dd.hx - dd.dw * 1.95] : []);
        xs.forEach((x, i) => {
          P.box(.012, hh, .012, dk, x, ym, sz(x));
          if (i > 0) P.box(.012, hh, .012, dk, x, ym, -sz(x));
        });
        P.box(Math.abs(xs[xs.length - 1] - xs[0]), .012, .012, dk, (xs[0] + xs[xs.length - 1]) / 2, dd.belt - .01, sz(dd.hx));
        if (two) for (const q of [1, -1]) P.box(.18, .035, .035, 0xcfd3d6, dd.hx - dd.dw * 1.45, dd.belt - .08, q * (sz(dd.hx) + .01));
        P.box(.18, .035, .035, 0xcfd3d6, dd.hx - dd.dw * .6, dd.belt - .08, sz(dd.hx) + .01);
      }
      P.box(L * .5, .1, W + .012, 0x1b1c1e, .1, bot + .03, 0);
      P.add(new THREE.CylinderGeometry(.036, .036, .2, 8), 0x6a6d70, -L / 2 - .06, bot + .04, W * .3, 0, 0, Math.PI / 2);
      if (!old) P.add(new THREE.CylinderGeometry(.007, .007, .5, 5), 0x111111, -.9, roof0 + .24, W * .32);
      if (kind === 'suv' || kind === 'tahoe') for (const q of [-1, 1]) P.box(D.cab[2][0] - D.cab[1][0], .035, .045, 0x15161a, (D.cab[1][0] + D.cab[2][0]) / 2, roof0 + .03, q * W * .36);
      for (const q of [-1, 1]) HL.add(new THREE.CylinderGeometry(.04, .04, .04, 10), 0xffefb0, L / 2 + .01, bot + .12, q * W * .36, 0, 0, Math.PI / 2);
    }
    // أضواء
    for (const s of [-1, 1]) {
      const dead = old && s === 1 && rnd() < .5;
      if (dead) P.box(.06, .15, .34, 0x333333, L / 2 + .02, last[1] - .12, s * (W / 2 - .32));
      else HL.add(new THREE.CylinderGeometry(.088, .088, .05, 16), 0xfff2c4, L / 2 + .012, last[1] - .12, s * (W / 2 - .32), 0, 0, Math.PI / 2);
      C.add(new THREE.CylinderGeometry(.108, .108, .045, 16), 0xd6dadf, L / 2 + .002, last[1] - .12, s * (W / 2 - .32), 0, 0, Math.PI / 2);
      TL.box(.06, .14, .3, 0xc22222, -L / 2 - .02, first[1] - .12, s * (W / 2 - .3));
    }
    // شبك أمامي كروم + مدخل هواء + مرايا
    const fh = Math.max(.25, last[1] - bot);
    P.box(.05, fh * .3, W * .5, 0x101113, L / 2 + .01, bot + fh * .55, 0); P.box(.05, fh * .14, W * .62, 0x0c0d0e, L / 2 + .01, bot + .2, 0);
    for (let i = 0; i < 3; i++) C.box(.055, .018, W * .46, 0xdfe3e6, L / 2 + .02, bot + fh * (.46 + i * .09), 0);
    C.box(.055, .05, W * .5, 0xdfe3e6, L / 2 + .02, bot + fh * .7, 0);
    if (D.door) for (const s of [-1, 1]) {
      P.box(.16, .1, .12, tint(body, .9), D.door.hx - .05, D.door.belt + .16, s * (W / 2 + .1));
      P.box(.04, .04, .1, 0x222222, D.door.hx - .05, D.door.belt + .1, s * (W / 2 + .04));
    }
    // صدأ وخدوش للتعبانة
    if (old) for (let i = 0; i < 5; i++) { const s = rnd() < .5 ? -1 : 1; P.box(.3 + rnd() * .5, .12 + rnd() * .15, .06, pick([0x7a4a2c, 0x5f3a24, 0x8c5a35]), (rnd() - .5) * (L - 1.2), bot + .15 + rnd() * .2, s * (W / 2 + .02)); }
    // الباب (قابل للفتح)
    if (D.door) {
      const d = D.door, dc = old && rnd() < .6 ? tint(fade(pick(DEFS.old!.colors), .3), 1.1) : body, y0 = bot + .08;
      const dp = new Parts(), dg = new Parts();
      dp.box(d.dw, d.belt - y0, .07, dc, -d.dw / 2, (y0 + d.belt) / 2, 0);
      dg.box(d.dw - .14, d.top - d.belt, .075, glass, -d.dw / 2 - .01, (d.belt + d.top) / 2, 0);
      dp.box(.2, .045, .06, 0xcfd3d6, -d.dw + .22, d.belt - .08, -.05);
      pivot = new THREE.Group(); pivot.position.set(d.hx, 0, -W / 2); pivot.add(new THREE.Mesh(dp.merge(), matFor(cond))); m.add(pivot);
      doorX = d.hx - d.dw / 2;
    }
  } else if (kind === 'coaster') {
    L = 6.9; W = 2.0; wr = .4; bot = .45; body = WHITE;
    P.add(prof([[-3.45, bot], [-3.45, 2.75], [2.9, 2.75], [3.45, 1.9], [3.45, bot]], W), body);
    G.box(5.6, .75, W + .02, glass, -.3, 1.95, 0); P.box(6.9, .2, W + .02, pick([0x1d5fa8, 0xb52a2a, 0x2f7a3f, 0xe08a1d]), 0, 1.35, 0);
    slantGlass(G, [3.45, 1.9], [2.9, 2.75], W, glass);
    for (const s of [-1, 1]) { HL.box(.06, .16, .3, 0xfff2c4, 3.46, 1.1, s * .7); TL.box(.06, .16, .3, 0xc22222, -3.46, 1.1, s * .7); }
    P.box(.2, .2, W - .05, 0x333333, 3.4, bot + .1, 0); P.box(.2, .2, W - .05, 0x333333, -3.4, bot + .1, 0);
  } else {   // boxtruck (كيا حمل)
    L = 6.0; W = 2.0; wr = .38; bot = .5; body = pick([0xe9e9e4, 0x3a6ea5, 0xc9a24a, 0x4f7a52]);
    const cabc = pick([WHITE, 0x2d5e9b, 0xb8322a]);
    P.add(prof([[.62, bot], [.62, 2.2], [1.85, 2.25], [2.4, 1.5], [3.0, 1.35], [3.0, bot]], W), cabc);
    G.add(prof([[.7, 1.5], [.7, 2.1], [1.8, 2.15], [2.3, 1.55]].map(([x, y]) => [x, y] as V2), W + .03, .12), glass);
    P.box(3.5, 2.1, W, body, -1.15, 1.6, 0); P.box(5.9, .3, W - .3, 0x2a2a2a, 0, .62, 0);
    P.box(.04, 1.8, W - .2, tint(body, .8), -2.92, 1.6, 0);
    for (const s of [-1, 1]) { HL.box(.06, .16, .3, 0xfff2c4, 3.02, .95, s * .7); TL.box(.06, .16, .3, 0xc22222, -2.92, .85, s * .75); }
  }
  mk(P, matFor(cond)); mk(I, matInt); mk(G, matGlass); { const gw = mk(GW, matWin); if (gw) gw.renderOrder = 2; } mk(C, matChrome); mk(HL, headMat); mk(TL, tail);
  // لوحات الأرقام
  const pg = new THREE.PlaneGeometry(.52, .13), pf = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: plateTex(), roughness: .5 })), pr = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: plateTex(), roughness: .5 }));
  pf.position.set(L / 2 + .045, bot + .17, 0); pf.rotation.y = Math.PI / 2; pr.position.set(-L / 2 - .045, bot + .3, 0); pr.rotation.y = -Math.PI / 2; m.add(pf, pr);
  // عجلات: إطار مطاطي ناعم + جنط ألمنيوم بخمس اذرع + قرص فرامل، وحافة قوس العجلة
  const [tg, rg] = wheelGeos();
  for (const fx of [L * .31, -L * .3]) for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(fx, wr, s * (W / 2 - .06));
    const tire = new THREE.Mesh(tg, matTire), rim = new THREE.Mesh(rg, matRim); tire.scale.setScalar(wr); rim.scale.setScalar(wr); w.add(tire, rim); const stg = new THREE.Group(); stg.position.copy(w.position); w.position.set(0, 0, 0); stg.add(w); m.add(stg); wheels.push(w); if (fx > 0) steer.push(stg);
    const ring = new THREE.Mesh(new THREE.RingGeometry(wr * 1.02, wr * 1.26, 28), std(0x0a0a0b, 1)); ring.position.set(fx, wr, s * (W / 2 + .012)); if (s < 0) ring.rotation.y = Math.PI; m.add(ring);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(wr * 1.27, .022, 6, 30), std(body, .4)); lip.position.set(fx, wr, s * (W / 2 + .012)); m.add(lip);
  }
  g.add(blobMesh(L * 1.18, W * 1.3, .38));
  if (old) m.rotation.x = (rnd() < .5 ? -1 : 1) * .03;
  g.visible = false;
  return { g, kind, L, W, hasDoor: !!pivot, pivot, doorX, doorOpen: 0, wheels, wr, tail, busy: false, steer, body: m, pr: [0, 0], lean: m.rotation.x };
}
let _wt: THREE.BufferGeometry | null = null, _wrm: THREE.BufferGeometry | null = null;
function wheelGeos(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  if (_wt) return [_wt, _wrm!];
  const T = new Parts();
  const pr = [[.6, -.27], [.86, -.3], [.97, -.22], [1, -.1], [1, .1], [.97, .22], [.86, .3], [.6, .27]].map(([r, y]) => new THREE.Vector2(r, y));
  T.add(new THREE.LatheGeometry(pr, 32), 0x141414, 0, 0, 0, Math.PI / 2);
  const R = new Parts();
  R.add(new THREE.CylinderGeometry(.62, .62, .5, 28), 0x23262a, 0, 0, 0, Math.PI / 2);
  R.add(new THREE.CylinderGeometry(.5, .5, .34, 24), 0x5a5f64, 0, 0, 0, Math.PI / 2);       // قرص الفرامل
  for (const z of [-1, 1]) {
    R.add(new THREE.TorusGeometry(.62, .05, 8, 30), 0xcfd3d8, 0, 0, z * .26);
    R.add(new THREE.CylinderGeometry(.15, .15, .07, 14), 0xdadee2, 0, 0, z * .29, Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + .3; R.box(.5, .12, .045, 0xc4c9ce, Math.cos(a) * .36, Math.sin(a) * .36, z * .27, 0, 0, a); }
  }
  _wt = T.merge(); _wrm = R.merge();
  return [_wt, _wrm];
}

// ---------------------------------------------------------------- الناس
type PKind = 'thobe' | 'shirt' | 'abaya';
interface Person { g: THREE.Group; kind: PKind; arms: THREE.Group[]; fores: THREE.Group[]; hands: THREE.Group[]; legs: THREE.Group[]; knees: THREE.Group[]; torso: THREE.Group; head: THREE.Group; ph: number; busy: boolean; bl: number; idle: number; skirt: THREE.Object3D | null }
const SKIN = [0xe0b48a, 0xc99a6e, 0xb8855a, 0xd8a67c, 0xa97550];
const HAIR = [0x16110d, 0x1d1510, 0x2a1d14, 0x0e0b09, 0x3a2a1c];
let _fab: THREE.Texture | null = null; const fabMats = new Map<string, THREE.MeshStandardMaterial>();
const fab = (c: number, rough: number) => {
  if (!_fab) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; g.fillStyle = '#808080'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 2) { g.fillStyle = `rgba(${i % 4 ? 60 : 200},${i % 4 ? 60 : 200},${i % 4 ? 60 : 200},.35)`; g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${rnd() < .5 ? 0 : 255},${rnd() < .5 ? 0 : 255},0,.08)`; g.fillRect(rnd() * 64, rnd() * 64, 2, 2); }
    _fab = new THREE.CanvasTexture(cv); _fab.wrapS = _fab.wrapT = THREE.RepeatWrapping; _fab.repeat.set(5, 6);
  }
  const k = c + '_' + rough; let m = fabMats.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, bumpMap: _fab, bumpScale: 1.4 }); fabMats.set(k, m); }
  return m;
};
/** وجه مرسوم على القماشة: عيون بقزحية وجفون، حواجب، ظلال أنف، شفايف، وخشونة ذقن للرجال */
function faceTex(skin: number, hair: number, female: boolean, stubble: boolean): THREE.Texture {
  const W = 768, H = 384, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, css = (n: number, k = 1) => { const [r, gg, b] = ch(n); return `rgb(${clamp8(r * k)},${clamp8(gg * k)},${clamp8(b * k)})`; };
  g.fillStyle = css(skin); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '90,60,40' : '255,230,200'},${.03 + rnd() * .04})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3); }   // مسام
  const cx = W * .25, ey = H * .44, ex = W * .062;
  const blush = (x: number, y: number, r: number, col: string, a: number) => { const gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, col.replace('A', String(a))); gr.addColorStop(1, col.replace('A', '0')); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (const s of [-1, 1]) {
    const x = cx + s * ex;
    blush(x + s * 14, ey + 34, 34, 'rgba(200,90,80,A)', female ? .22 : .12);                 // خدود
    blush(x, ey + 2, 30, 'rgba(60,35,25,A)', .22);                                            // ظل محجر العين
    g.fillStyle = '#efe9df'; g.beginPath(); g.ellipse(x, ey, 17, 7.5, 0, 0, Math.PI * 2); g.fill();   // بياض
    const ir = g.createRadialGradient(x, ey, 1, x, ey, 7); ir.addColorStop(0, '#1a0f08'); ir.addColorStop(.45, css(pick([0x5a3a22, 0x3d2616, 0x6b4a2a, 0x2a1a10]))); ir.addColorStop(1, '#1b110a');
    g.save(); g.beginPath(); g.ellipse(x, ey, 17, 7.5, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = ir; g.beginPath(); g.arc(x, ey + .5, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#050403'; g.beginPath(); g.arc(x, ey + .5, 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x - 2.2, ey - 2, 1.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(40,25,18,.28)'; g.fillRect(x - 20, ey - 9, 40, 5);                      // ظل الجفن
    g.restore();
    g.strokeStyle = female ? '#120a07' : css(hair, .7); g.lineWidth = female ? 3.4 : 2.6; g.beginPath(); g.ellipse(x, ey, 17, 7.5, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();   // خط الجفن العلوي
    g.strokeStyle = 'rgba(70,40,30,.35)'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(x, ey + 1, 16, 7, 0, .15, Math.PI - .15); g.stroke();
    if (female) { g.strokeStyle = '#0d0706'; g.lineWidth = 1.6; for (let k = 0; k < 7; k++) { const a = Math.PI * (1.12 + k * .13); g.beginPath(); g.moveTo(x + Math.cos(a) * 17, ey + Math.sin(a) * 7.5); g.lineTo(x + Math.cos(a) * 21, ey + Math.sin(a) * 11); g.stroke(); } }
    g.strokeStyle = css(hair, .85); g.lineCap = 'round'; g.lineWidth = female ? 3.4 : 5.2; g.beginPath();   // حاجب
    g.moveTo(x - s * 17, H * .372 + 4); g.quadraticCurveTo(x, H * .372 - (female ? 9 : 5), x + s * 19, H * .372 + 3); g.stroke();
    g.fillStyle = 'rgba(40,20,15,.45)'; g.beginPath(); g.ellipse(cx + s * 7, H * .54, 3.2, 2.2, 0, 0, Math.PI * 2); g.fill();   // فتحة الأنف
    g.strokeStyle = 'rgba(80,45,30,.16)'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx + s * 12, H * .43); g.lineTo(cx + s * 13, H * .53); g.stroke();   // جنب الأنف
    g.strokeStyle = 'rgba(80,45,30,.12)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + s * 22, H * .56); g.quadraticCurveTo(cx + s * 30, H * .62, cx + s * 27, H * .68); g.stroke();   // خط الابتسامة
  }
  const my = H * .645, lipC = female ? pick([0xa83a4a, 0x9a4a52, 0xb0505a]) : 0x9a5a4e;
  g.fillStyle = css(lipC, 1.05); g.beginPath(); g.moveTo(cx - 25, my); g.quadraticCurveTo(cx - 10, my - 8, cx, my - 5); g.quadraticCurveTo(cx + 10, my - 8, cx + 25, my); g.quadraticCurveTo(cx, my + 1.5, cx - 25, my); g.fill();   // الشفة العليا
  g.fillStyle = css(lipC, 1.18); g.beginPath(); g.moveTo(cx - 25, my); g.quadraticCurveTo(cx, my + 3, cx + 25, my); g.quadraticCurveTo(cx, my + 15, cx - 25, my); g.fill();                                                          // السفلى
  g.strokeStyle = 'rgba(50,20,18,.8)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx - 26, my); g.quadraticCurveTo(cx, my + 3, cx + 26, my); g.stroke();
  blush(cx, H * .565, 20, 'rgba(60,30,20,A)', .18);                                              // ظل تحت الأنف
  if (stubble) { g.fillStyle = css(hair, 1); for (let i = 0; i < 2600; i++) { const x = cx + (rnd() - .5) * 190, y = H * (.6 + rnd() * .36); if (Math.abs(x - cx) < 120 - (y - H * .6) * .25) { g.globalAlpha = .12 + rnd() * .2; g.fillRect(x, y, 1.6, 1.6); } } g.globalAlpha = 1; }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}
/** طيّات قماش: تموّج شعاعي على الدشداشة/العباية */
function folds(geo: THREE.BufferGeometry, amp: number, freq: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), k = 1 + amp * Math.sin(a * freq + y * 2.2) + amp * .5 * Math.sin(a * (freq + 3) - y * 3.1);
    pos.setX(i, x * k); pos.setZ(i, z * k);
  }
  geo.computeVertexNormals(); return geo;
}
/** شخص واقعي: رأس بوجه (عيون/حواجب/أنف/أذن/فم)، رقبة، أكتاف، أذرع بمرفق ويد، أرجل بركبة وحذاء */
function makePerson(kind: PKind): Person {
  const g = new THREE.Group(), skin = pick(SKIN), hair = pick(HAIR);
  const M = (par: THREE.Object3D, geo: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0, rough = .85) => { const o = new THREE.Mesh(geo, (c === body || (kind === 'shirt' && c === trouser)) && rough > .7 ? fab(c, rough) : std(c, rough)); o.position.set(x, y, z); par.add(o); return o; };
  const sph = (r: number) => new THREE.SphereGeometry(r, 16, 12);
  const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);
  const torso = new THREE.Group(); g.add(torso);
  const head = new THREE.Group(); head.position.set(0, 1.53, 0); torso.add(head);
  const legs: THREE.Group[] = [], knees: THREE.Group[] = [], arms: THREE.Group[] = [], fores: THREE.Group[] = [], hands: THREE.Group[] = [];

  // ----- ألوان حسب النوع -----
  let skirt: THREE.Object3D | null = null;
  let body: number, longSleeve = true, trouser = 0, shoe = 0x2a1d14, calf = skin;
  if (kind === 'thobe') body = pick([0xf2eee2, 0xf2eee2, 0xe6dfcf, 0xd9cdb4, 0x9a9b9e, 0x6e5b44, 0x3b4a63]);
  else if (kind === 'shirt') { body = pick([0xf2f2f2, 0x8fb8d8, 0xb54a3a, 0x4a7a5a, 0xc9b36a, 0x333842, 0x7a5a8a]); trouser = pick([0x2d3e5c, 0x3a3a3a, 0x6b5a3a, 0x1f2a3a, 0x8a7d62]); shoe = pick([0x222222, 0x222222, 0xe8e8e8, 0x5a3a22]); calf = trouser; longSleeve = rnd() < .4; }
  else { body = 0x141414; shoe = 0x111111; calf = 0x141414; }

  // ----- الوجه -----
  const beardy = kind !== 'abaya' && rnd() < .55;
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex(skin, kind === 'abaya' ? 0x1a1210 : hair, kind === 'abaya', beardy), roughness: .62, metalness: 0 });
  const sk = new THREE.Mesh(new THREE.SphereGeometry(.105, 36, 26), faceMat); head.add(sk); sk.scale.set(.92, 1.12, 1);
  M(head, new THREE.SphereGeometry(.07, 20, 14), skin, 0, -.065, .025, .6).scale.set(1, .9, .95);
  for (const s of [-1, 1]) M(head, sph(.022), skin, s * .098, 0, -.005, .6).scale.set(.5, 1, .8);   // أذن
  M(head, new THREE.ConeGeometry(.017, .04, 8), skin, 0, -.012, .106, .6).rotation.x = Math.PI / 2;   // أنف
  M(torso, new THREE.CylinderGeometry(.04, .046, .1, 10), skin, 0, 1.4, 0, .6);                              // رقبة

  // ----- غطاء الرأس / الشعر -----
  if (kind === 'thobe' && rnd() < .65) {
    const gc = pick([0xf5f5f2, 0xf5f5f2, 0xf5f5f2, 0xb8362e, 0xd9d6cc]);
    M(head, new THREE.SphereGeometry(.125, 18, 12, 0, Math.PI * 2, 0, Math.PI * .42), gc, 0, .043, -.008).scale.set(1.04, .9, 1.08);
    M(head, new THREE.BoxGeometry(.27, .2, .05), gc, 0, -.04, -.115).rotation.x = .1;
    for (const s of [-1, 1]) M(head, new THREE.BoxGeometry(.045, .17, .15), gc, s * .112, -.02, -.035);
    M(head, new THREE.TorusGeometry(.127, .013, 6, 18), 0x111111, 0, .068, -.006).rotation.x = Math.PI / 2;   // العگال
  } else if (kind === 'abaya') {
    const hj = M(head, sph(.128), 0x141414, 0, .015, -.05); hj.scale.set(1, 1.08, 1.02);
    M(torso, new THREE.CylinderGeometry(.13, .21, .24, 14), 0x141414, 0, 1.33, -.01).scale.set(1, 1, .85);
  } else {
    M(head, new THREE.SphereGeometry(.112, 16, 12, 0, Math.PI * 2, 0, Math.PI * .4), hair, 0, .012, -.004, .95).scale.set(.97, 1.12, 1.04);
    M(head, sph(.104), hair, 0, -.002, -.02, .95).scale.set(.95, 1, .9);
    if (rnd() < .3) {   // لحية خفيفة
      M(head, sph(.075), hair, 0, -.07, .03, .95).scale.set(1.05, .8, .95);
      M(head, new THREE.BoxGeometry(.05, .01, .012), hair, 0, -.034, .099, .95);
    }
    if (kind === 'shirt' && rnd() < .25) {   // كاب
      const cc = pick([0x1f2d4a, 0xf2f2f2, 0x333333, 0x6b2a2a]);
      M(head, new THREE.SphereGeometry(.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * .42), cc, 0, .02, -.004).scale.set(1, 1.05, 1.06);
      M(head, new THREE.BoxGeometry(.13, .012, .09), cc, 0, .045, .118);
    }
  }

  // ----- الجذع والملابس -----
  const sh = M(torso, sph(.2), body, 0, 1.28, 0); sh.scale.set(1.15, .42, .62);                                   // أكتاف
  M(torso, folds(new THREE.CylinderGeometry(.215, .175, .52, 28, 5), kind === 'shirt' ? .012 : .008, 11), body, 0, 1.04, 0).scale.set(1, 1, .62);   // صدر
  if (kind === 'thobe') {
    skirt = M(g, folds(new THREE.CylinderGeometry(.175, .31, .86, 36, 8, true), .035, 9), body, 0, .52, 0); skirt.scale.set(1, 1, .8);   // الدشداشة بطيّات
    M(torso, new THREE.CylinderGeometry(.056, .062, .04, 12), body, 0, 1.37, 0);                                    // ياقة
    M(torso, new THREE.BoxGeometry(.022, .34, .01), tint(body, .88), 0, 1.1, .128);                                // الأزرار
  } else if (kind === 'abaya') {
    skirt = M(g, folds(new THREE.CylinderGeometry(.175, .34, .9, 36, 8, true), .045, 7), body, 0, .5, 0); skirt.scale.set(1, 1, .85);
  } else {
    M(torso, new THREE.CylinderGeometry(.178, .178, .04, 16), 0x1a1a1a, 0, .81, 0).scale.set(1, 1, .64);            // حزام
    M(g, new THREE.CylinderGeometry(.18, .172, .17, 16), trouser, 0, .72, 0).scale.set(1, 1, .66);                  // الحوض
    M(torso, new THREE.TorusGeometry(.058, .013, 6, 14), body, 0, 1.38, 0).rotation.x = Math.PI / 2;               // ياقة
  }

  // ----- الأذرع (كتف ← مرفق ← يد) -----
  for (const s of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(s * .255, 1.29, 0); a.rotation.z = s * .07; torso.add(a);
    M(a, sph(.048), body, 0, 0, 0);
    M(a, cap(.042, .17), body, 0, -.13, 0);
    const f = new THREE.Group(); f.position.set(0, -.26, 0); a.add(f);
    M(f, sph(.04), longSleeve || kind !== 'shirt' ? body : skin, 0, 0, 0, longSleeve || kind !== 'shirt' ? .85 : .6);
    M(f, cap(.036, .17), longSleeve || kind !== 'shirt' ? body : skin, 0, -.12, 0, longSleeve || kind !== 'shirt' ? .85 : .6);
    const h = new THREE.Group(); h.position.set(0, -.27, 0); f.add(h);
    M(h, new THREE.BoxGeometry(.07, .08, .028), skin, 0, -.04, 0, .6);   // الكف (أول ابن، العلاگات تنضاف بعدها)
    for (let i = 0; i < 4; i++) M(h, cap(.0095, .055 - Math.abs(i - 1.5) * .004), skin, (i - 1.5) * .0185, -.1, 0, .6).rotation.x = .25;   // الأصابع
    M(h, cap(.011, .04), skin, -s * .04, -.05, .012, .6).rotation.z = s * .5;                                                              // الإبهام
    arms.push(a); fores.push(f); hands.push(h);
  }

  // ----- الأرجل (ورك ← ركبة ← قدم) -----
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * .085, .84, 0); g.add(hip);
    const thighC = kind === 'shirt' ? trouser : body;
    M(hip, cap(.068, .3), thighC, 0, -.21, 0);
    const k = new THREE.Group(); k.position.set(0, -.42, 0); hip.add(k);
    M(k, sph(.058), thighC, 0, 0, 0);
    M(k, cap(.052, .26), calf, 0, -.19, 0, kind === 'shirt' ? .85 : .6);
    const foot = new THREE.Group(); foot.position.set(0, -.38, 0); k.add(foot);
    const sh2 = M(foot, cap(.045, .12), shoe, 0, kind === 'shirt' ? .0 : -.01, .07, .7); sh2.rotation.x = Math.PI / 2; sh2.scale.set(1, 1, .6);
    M(foot, new THREE.BoxGeometry(.1, .018, .27), 0x1a1a1a, 0, -.035, .06, .9);   // نعل
    legs.push(hip); knees.push(k);
  }

  const hh = .94 + rnd() * .12, ww = .94 + rnd() * .14;
  g.add(blobMesh(.75, .6, .4));
  g.scale.set(hh * ww, hh, hh * ww); g.visible = false;
  return { g, kind, arms, fores, hands, legs, knees, torso, head, ph: rnd() * 6, busy: false, bl: 0, idle: rnd() * 20, skirt };
}
const BAGC = [0xf4f4f0, 0x2f6fb0, 0x1d1d1f, 0xc22222, 0xe8c21a, 0x2f8f4f, 0xe8741a, 0xe18ab0];
function clearBags(p: Person) {
  for (const h of p.hands) for (let i = h.children.length - 1; i >= 0; i--) { const c = h.children[i]; if (!c.userData.bag) continue; h.remove(c); c.traverse(o => { const me = o as THREE.Mesh; if (me.geometry) me.geometry.dispose(); }); }
}
/** كل مرة عدد وحجم علاگات مختلف بإيد اللاعب */
function giveBags(p: Person) {
  clearBags(p);
  const n = 1 + ((rnd() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const s = .7 + rnd() * .95, bag = new THREE.Group(); bag.userData.bag = true; const c = pick(BAGC), water = rnd() < .15;
    const w = (water ? .32 : .2) * s, h = (water ? .26 : .28) * s, d = (water ? .2 : .11) * s;
    const mm = (geo: THREE.BufferGeometry, col: number, y: number) => { const o = new THREE.Mesh(geo, std(col, .7)); o.position.y = y; bag.add(o); };
    mm(new THREE.BoxGeometry(.018, .14, .018), 0xdddddd, -.07);
    mm(new THREE.BoxGeometry(w, h, d), water ? 0x9fd3ea : c, -.14 - h / 2);
    if (!water) mm(new THREE.BoxGeometry(w * .45, .05, d * .7), c, -.13);
    bag.position.set((i % 2 ? .04 : -.04) * (1 + i * .3), 0, (i - 1) * .05); bag.rotation.z = (rnd() - .5) * .2;
    p.hands[i % 2].add(bag);
  }
}
function animP(p: Person, dt: number, moving: boolean, speed: number, carry: boolean) {
  p.bl += ((moving ? 1 : 0) - p.bl) * Math.min(1, dt * 7);   // بداية ونهاية مشي ناعمة
  p.idle += dt; const bl = p.bl, I = p.idle;
  if (moving) p.ph += dt * speed * 3.4;
  const robe = p.kind !== 'shirt', k = robe ? .38 : .62;
  p.legs.forEach((l, i) => {
    const f = p.ph + (i ? Math.PI : 0), sw = Math.sin(f);
    l.rotation.x = sw * k * bl; l.rotation.z = (i ? -1 : 1) * .03 * bl;
    p.knees[i].rotation.x = Math.max(0, -Math.cos(f)) * (robe ? .5 : .95) * bl;   // الركبة تنثني وقت رفع الرجل
    const a = p.arms[i];
    a.rotation.x = -sw * (carry ? .18 : .5) * bl + Math.sin(I * 1.3 + i * 2) * .02 * (1 - bl);
    p.fores[i].rotation.x = carry ? -.4 : -(.12 + Math.max(0, -a.rotation.x) * .8) * (.5 + .5 * bl);
  });
  const s0 = Math.sin(p.ph), c0 = Math.cos(p.ph);
  p.torso.rotation.y = s0 * .1 * bl;
  p.torso.rotation.z = c0 * .025 * bl + Math.sin(I * .7) * .012 * (1 - bl);     // ميلان الوركين / تحميل الوزن
  p.torso.rotation.x = .05 * bl + Math.sin(I * 1.6) * .008;                      // انحناءة خفيفة + تنفّس
  p.head.rotation.y = -s0 * .06 * bl + Math.sin(I * .5) * Math.sin(I * .21) * .2 * (1 - bl);   // يلتفت وهو واقف
  p.head.rotation.x = Math.sin(p.ph * 2) * .02 * bl + Math.sin(I * .8) * .02 * (1 - bl);
  p.g.position.y = Math.abs(s0) * .03 * bl;
  if (p.skirt) { p.skirt.rotation.x = s0 * .04 * bl; p.skirt.scale.x = 1 + Math.abs(c0) * .03 * bl; }
}

// ---------------------------------------------------------------- الحالات
interface Agent { id: number; car: Car; curve: THREE.CatmullRomCurve3; len: number; s: number; v: number; vmax: number; yaw: number; fx: number; fz: number; hold: boolean; stopEnd: boolean; done: boolean; fresh: boolean }
type PSt = 'idle' | 'toShop' | 'buying' | 'back' | 'enter' | 'inside';
interface Pers { p: Person; st: PSt; path: THREE.Vector3[]; i: number; t: number; yaw: number; moving: boolean; speed: number; owner: Parker; stand: THREE.Vector3; carry: boolean }
interface Parker { car: Car | null; agent: Agent | null; phase: 'idle' | 'in' | 'parked' | 'out'; stage: number; t: number; bay: number; occ: Pers[]; released: number; wantDoor: boolean; innerL: THREE.Vector3; outL: THREE.Vector3 }

export function createTraffic(o: TrafficOpts) {
  const { scene, ROAD_Z, ROAD_W, WRAP, LANE, LOT_X0, LOT_X1, LOT_Z1, BAYS, BAY_Z, GATE_Z, marketFront } = o;
  const NORTH = ROAD_Z - LANE, SOUTH = ROAD_Z + LANE, CX = (LOT_X0 + LOT_X1) / 2, XC = CX;   // XC = مكان معبر المشاة (مقابل الكراج)
  const mir = ([x, z]: V2): V2 => [2 * CX - x, 2 * ROAD_Z - z];   // الكراج بالجهة المقابلة (انعكاس حول الشارع)
  const blocks: { x0: number; x1: number; z0: number; z1: number; h: number }[] = [];
  const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const mkCurve = (a: V2[]) => { const c = new THREE.CatmullRomCurve3(a.map(([x, z]) => V(x, z)), false, 'centripetal'); c.arcLengthDivisions = 800; return c; };

  // شارع مستقيم بدون فلكة
  const thru = (dir: 1 | -1): V2[] => {
    const zl = ROAD_Z + dir * LANE;
    return dir > 0 ? [[-WRAP, zl], [0, zl], [WRAP, zl]] : [[WRAP, zl], [130, zl], [82, zl], [-WRAP, zl]];
  };
  const curveE = mkCurve(thru(1)), curveW = mkCurve(thru(-1));
  const eastIn: V2[] = [[-WRAP, SOUTH], [-80, SOUTH], [-30, SOUTH]];

  const SHOP = { x: 0, z: 0 };   // (محذوفة) التسوق صار من سوق اللاعب نفسه
  // ---------- مجموعة السيارات والناس ----------
  const pool: Car[] = [];
  const KINDS: Kind[] = ['saipa', 'saipa', 'saipa', 'saipa', 'sedan', 'sedan', 'sedan', 'sedan', 'tahoe', 'tahoe', 'tahoe', 'suv', 'suv', 'suv', 'pickup', 'pickup', 'pickup', 'taxi', 'taxi', 'taxi', 'old', 'old', 'old', 'coaster', 'boxtruck', 'saipa'];
  for (const k of KINDS) {
    const r = rnd(), cond: Cond = k === 'old' ? 'old' : (k === 'coaster' || k === 'boxtruck') ? 'ok' : r < .3 ? 'new' : r < .45 ? 'old' : 'ok';
    const c = buildCar(k, cond); scene.add(c.g); pool.push(c);
  }
  const people: Person[] = []; for (const k of ['thobe', 'thobe', 'thobe', 'thobe', 'shirt', 'shirt', 'shirt', 'shirt', 'abaya', 'abaya'] as PKind[]) { const p = makePerson(k); scene.add(p.g); people.push(p); }
  const takeCar = (needDoor: boolean) => { const f = pool.filter(c => !c.busy && (!needDoor || c.hasDoor)); if (!f.length) return null; const c = pick(f); c.busy = true; return c; };
  const takePerson = () => { const f = people.filter(p => !p.busy); if (!f.length) return null; const p = pick(f); p.busy = true; return p; };

  // ---------- معبر مشاة + إشارة مرور ----------
  type Ph = 'car' | 'carY' | 'walk' | 'clear';
  const sig: { ph: Ph; t: number } = { ph: 'car', t: 10 };
  const DUR: Record<Ph, number> = { car: 16, carY: 2.5, walk: 12, clear: 3 }, NXT: Record<Ph, Ph> = { car: 'carY', carY: 'walk', walk: 'clear', clear: 'car' };
  const walkOk = () => sig.ph === 'walk' && sig.t > DUR.walk - 4.5;
  const lampSet: { m: THREE.Mesh; k: 'R' | 'Y' | 'G' | 'PR' | 'PG'; col: number }[] = [];
  const paint = () => {
    for (const l of lampSet) {
      const on = l.k === 'R' ? (sig.ph === 'walk' || sig.ph === 'clear') : l.k === 'Y' ? sig.ph === 'carY' : l.k === 'G' ? sig.ph === 'car' : l.k === 'PG' ? sig.ph === 'walk' : sig.ph !== 'walk';
      (l.m.material as THREE.MeshBasicMaterial).color.setHex(on ? l.col : tint(l.col, .16));
    }
  };
  {
    const flat = (w: number, d: number, x: number, z: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xf1efe6 })); m.rotation.x = -Math.PI / 2; m.position.set(x, .014, z); scene.add(m); };
    for (let z = ROAD_Z - ROAD_W / 2 + .7; z < ROAD_Z + ROAD_W / 2 - .3; z += .95) flat(3.4, .5, XC, z);   // خطوط العبور (زيبرا)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(6.4, .18, 1.0), std(0xb8b2a4, .9)); pad.position.set(XC, .09, ROAD_Z + ROAD_W / 2 + .5); scene.add(pad);   // رصيف المعبر جهة الكراج
    flat(.3, ROAD_W / 2 - .6, XC - 3.2, SOUTH); flat(.3, ROAD_W / 2 - .6, XC + 3.2, NORTH);                 // خطوط التوقف
    const post = (x: number, z: number, face: number, ped: boolean) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = face; scene.add(g);
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 3.4, 8), std(0x3a3d42, .6, .3)); pl.position.y = 1.7; g.add(pl);
      const hs = new THREE.Mesh(new THREE.BoxGeometry(.3, ped ? .48 : .88, .2), std(0x101214, .7)); hs.position.set(0, 3.2, .12); g.add(hs);
      const ks: ['R' | 'Y' | 'G' | 'PR' | 'PG', number][] = ped ? [['PR', 0xff2a1a], ['PG', 0x2aff5a]] : [['R', 0xff2a1a], ['Y', 0xffc01a], ['G', 0x2aff5a]];
      ks.forEach(([k, col], i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.085, 10, 8), new THREE.MeshBasicMaterial({ color: col })); m.position.set(0, 3.2 + (ped ? .12 - i * .24 : .3 - i * .3), .23); g.add(m); lampSet.push({ m, k, col }); });
    };
    const zs = ROAD_Z + ROAD_W / 2 + .75, zn = ROAD_Z - ROAD_W / 2 - .75;
    post(XC - 3.8, zs, -Math.PI / 2, false); post(XC + 3.8, zn, Math.PI / 2, false);   // إشارة السيارات (شرق/غرب)
    post(XC + 2.3, zn, 0, true); post(XC - 2.3, zs, Math.PI, true);                    // إشارة المشاة على الجهتين
    paint();
  }
  const stepSig = (dt: number) => { sig.t -= dt; if (sig.t <= 0) { sig.ph = NXT[sig.ph]; sig.t = DUR[sig.ph]; paint(); } };

  const agents: Agent[] = []; let nid = 1;
  const newAgent = (car: Car, curve: THREE.CatmullRomCurve3, s: number, vmax: number): Agent => {
    const a: Agent = { id: nid++, car, curve, len: curve.getLength(), s, v: vmax * .7, vmax, yaw: 0, fx: 1, fz: 0, hold: false, stopEnd: false, done: false, fresh: true };
    const p0 = curve.getPointAt(Math.min(1, s / a.len)); car.g.position.set(p0.x, 0, p0.z); car.g.visible = true; agents.push(a); return a;
  };
  const startClear = (x: number, z: number) => !agents.some(a => Math.hypot(a.car.g.position.x - x, a.car.g.position.z - z) < 16);

  // سيارات الشارع العابرة
  interface Slot { dir: 1 | -1; agent: Agent | null; t: number }
  const slots: Slot[] = [];
  for (let i = 0; i < 4; i++) slots.push({ dir: i % 2 ? -1 : 1, agent: null, t: 0 });
  const spawnTraffic = (sl: Slot, seedS?: number) => {
    const cv = sl.dir > 0 ? curveE : curveW;
    if (seedS === undefined && !startClear(sl.dir > 0 ? -WRAP : WRAP, ROAD_Z + sl.dir * LANE)) { sl.t = 1; return; }
    const car = takeCar(false); if (!car) { sl.t = 2; return; }
    sl.agent = newAgent(car, cv, seedS ?? 0, 8 + rnd() * 7);
  };
  slots.forEach((sl, i) => { const k = (i >> 1); spawnTraffic(sl, 20 + k * (curveE.getLength() / 6) + rnd() * 10); });

  // ---------- الكراج ----------
  const bayTaken = BAYS.map(() => false);
  const parkers: Parker[] = [];
  for (let i = 0; i < 2; i++) parkers.push({ car: null, agent: null, phase: 'idle', stage: 0, t: 4 + i * 14, bay: 0, occ: [], released: 0, wantDoor: false, innerL: V(0, 0), outL: V(0, 0) });
  const peds = () => { const r: Pers[] = []; for (const pk of parkers) for (const q of pk.occ) if (q.p.g.visible) r.push(q); return r; };

  const entryPts = (bx: number): V2[] => { const b = 2 * CX - bx; return ([[62, NORTH], [55, NORTH - .4], [51, NORTH - 2.6], [47.5, 60.8], [b + 6, 58.0], [b + 3.0, 54.4], [b + 1.4, 51.9], [b - .2, 51.25], [b - 1.0, 51.2]] as V2[]).map(mir); };
  const exitPts = (bx: number): V2[] => {
    const b = 2 * CX - bx;
    const raw: V2[] = [[b - 2.6, 51.6], [b - 4.6, 53.0], [b - 5.4, 55.2], [Math.max(b - 9.5, 16.2), 58.4], [22, 59.0], [16.2, 60.3], [13.2, 62.4], [9.6, 64.9], [4, 66.8], [-4, NORTH]];
    const out: V2[] = [raw[0]]; for (let i = 1; i < raw.length; i++) if (raw[i][0] <= out[out.length - 1][0] + .3) out.push(raw[i]);
    const m = out.map(mir); m.push([WRAP, SOUTH]); return m;
  };

  const spawnParker = (pk: Parker, seed: boolean) => {
    const free = BAYS.map((_, i) => i).filter(i => !bayTaken[i]);
    if (!free.length) { pk.t = 3; return; }
    const car = takeCar(true); if (!car) { pk.t = 3; return; }
    const n = 1 + (rnd() < .15 ? 1 : 0), ps: Person[] = [];
    for (let i = 0; i < n; i++) { const p = takePerson(); if (p) ps.push(p); }
    if (!ps.length) { car.busy = false; pk.t = 3; return; }
    if (!seed && !startClear(-WRAP, SOUTH)) { car.busy = false; ps.forEach(p => p.busy = false); pk.t = 1.5; return; }
    pk.bay = pick(free); bayTaken[pk.bay] = true; const bx = BAYS[pk.bay];
    const cv = mkCurve([...eastIn, ...entryPts(bx)]);
    pk.car = car; car.doorOpen = 0; pk.agent = newAgent(car, cv, seed ? 100 : 0, 9 + rnd() * 3); pk.agent.stopEnd = true;
    pk.phase = 'in'; pk.stage = 0; pk.released = 0; pk.wantDoor = false;
    const dx = car.doorX; pk.innerL.set(dx, 0, -car.W / 2 + .3); pk.outL.set(dx, 0, -car.W / 2 - .55);
    pk.occ = ps.map((p, i) => ({ p, st: 'idle' as PSt, path: [], i: 0, t: 0, yaw: 0, moving: false, speed: 1.5, owner: pk, stand: V(0, 0), carry: false }));
  };
  spawnParker(parkers[0], true); parkers[0].t = 0;

  const releaseParker = (pk: Parker) => {
    const car = pk.car!; car.g.visible = false; car.busy = false; car.doorOpen = 0; if (car.pivot) car.pivot.rotation.y = 0;
    for (const q of pk.occ) { q.p.g.visible = false; q.p.busy = false; clearBags(q.p); }
    pk.occ = []; pk.car = null; pk.agent = null; pk.phase = 'idle'; pk.t = 22 + rnd() * 25;
  };

  // ---------- حركة السيارة على المسار ----------
  const P = new THREE.Vector3(), T1 = new THREE.Vector3(), T2 = new THREE.Vector3();
  const stepAgent = (a: Agent, dt: number, px: number, pz: number, ped: Pers[]) => {
    const c = a.car;
    if (a.hold) { a.v = 0; c.tail.emissiveIntensity = .3; c.body.rotation.z *= .9; return; }
    const u = Math.min(1, a.s / a.len);
    a.curve.getPointAt(u, P); a.curve.getTangentAt(u, T1);
    const fx = T1.x, fz = T1.z; a.fx = fx; a.fz = fz;
    a.curve.getTangentAt(Math.min(1, (a.s + 5) / a.len), T2);
    const ang = Math.abs(Math.atan2(fx * T2.z - fz * T2.x, fx * T2.x + fz * T2.z));
    let vl = Math.max(Math.min(a.vmax, 2.6), a.vmax / (1 + ang * 3.2));
    if (P.x > LOT_X0 - 8 && P.x < LOT_X1 + 3 && P.z > LOT_Z1 - 1.5) vl = Math.min(vl, 5);
    if (a.stopEnd) vl = Math.min(vl, Math.sqrt(2 * 3 * Math.max(0, a.len - a.s)) + .4);
    for (const b of agents) {
      if (b === a || !b.car.g.visible) continue;
      const dx = b.car.g.position.x - P.x, dz = b.car.g.position.z - P.z, ahead = dx * fx + dz * fz;
      if (ahead < .3 || ahead > 18) continue;
      if (Math.abs(dx * fz - dz * fx) > (c.W + b.car.W) / 2 + .35) continue;
      if (!b.hold && b.fx * fx + b.fz * fz < -.2 && b.id > a.id) continue;   // سيارتين بوجه بعض: الأقدم تمر
      const gap = ahead - (c.L + b.car.L) / 2;
      vl = Math.min(vl, gap < 1.2 ? 0 : Math.min(a.vmax, b.v + (gap - 1.2) * .8));
    }
    for (const q of ped) {   // تتوقف للمشاة
      const g = q.p.g.position, dx = g.x - P.x, dz = g.z - P.z, ahead = dx * fx + dz * fz;
      if (ahead > 0 && ahead < 5.5 && Math.abs(dx * fz - dz * fx) < 1.4) vl = Math.min(vl, ahead < 2.8 ? 0 : (ahead - 2.8) * 1.2);
    }
    { const dx = px - P.x, dz = pz - P.z, ahead = dx * fx + dz * fz;   // وتتوقف للاعب
      if (ahead > 0 && ahead < 9 && Math.abs(dx * fz - dz * fx) < 1.7) vl = Math.min(vl, Math.max(0, (ahead - 3.2) * 1.1)); }
    if (Math.abs(fx) > .6 && Math.abs(P.z - ROAD_Z) < ROAD_W / 2 + .3) {   // إشارة المرور
      const dx = fx > 0 ? 1 : -1, ah = (XC - dx * 3.2 - P.x) * dx - c.L / 2 - .3;
      if (ah > -.3 && ah < 40 && (sig.ph === 'walk' || sig.ph === 'clear' || (sig.ph === 'carY' && ah > 7))) vl = Math.min(vl, Math.sqrt(2 * 3 * Math.max(0, ah)));
    }
    const prev = a.v;
    a.v = a.v > vl ? Math.max(vl, a.v - 9 * dt) : Math.min(vl, a.v + 3.2 * dt);
    a.s += a.v * dt;
    const un = Math.min(1, a.s / a.len); a.curve.getPointAt(un, P); a.curve.getTangentAt(un, T1);
    c.g.position.set(P.x, 0, P.z);
    const want = Math.atan2(-T1.z, T1.x);
    const y0 = a.yaw;
    if (a.fresh) { a.yaw = want; a.fresh = false; } else a.yaw += wrapPi(want - a.yaw) * Math.min(1, dt * 9);
    c.g.rotation.y = a.yaw;
    const ddt = Math.max(dt, 1e-3), yr = wrapPi(a.yaw - y0) / ddt, acc = (a.v - prev) / ddt;
    const stA = Math.atan(Math.max(-.6, Math.min(.6, yr * c.L * .6 / Math.max(a.v, 1.5)))), kk = Math.min(1, dt * 10);
    for (const w of c.steer) w.rotation.y += (stA - w.rotation.y) * kk;                                   // العجلات الأمامية تنعطف
    c.pr[0] += (Math.max(-.04, Math.min(.03, acc * .004)) - c.pr[0]) * Math.min(1, dt * 5);               // الأنف ينزل عند الفرملة
    c.pr[1] += (Math.max(-.05, Math.min(.05, yr * a.v * .003)) - c.pr[1]) * Math.min(1, dt * 4);          // ميلان الجسم بالمنعطف
    c.body.rotation.z = c.pr[0]; c.body.rotation.x = c.pr[1] + c.lean;
    for (const w of c.wheels) w.rotation.z -= a.v * dt / c.wr;
    c.tail.emissiveIntensity += (((prev - a.v) / dt > 1.2 || a.v < .3 ? 1.8 : .3) - c.tail.emissiveIntensity) * Math.min(1, dt * 12);
    if (a.s >= a.len - .02) a.done = true;
  };

  // ---------- حركة الناس ----------
  const stepPers = (q: Pers, dt: number) => {
    const g = q.p.g;
    if (q.st === 'toShop' || q.st === 'back') {
      const tgt = q.path[q.i], dx = tgt.x - g.position.x, dz = tgt.z - g.position.z, d = Math.hypot(dx, dz), sp = q.speed * dt;
      q.moving = true;
      const zsg = (z: number) => z < ROAD_Z - ROAD_W / 2 + .2 ? -1 : z > ROAD_Z + ROAD_W / 2 - .2 ? 1 : 0, zc = zsg(g.position.z);
      if (zc !== 0 && zsg(tgt.z) === -zc && !walkOk()) { q.moving = false; q.yaw = Math.atan2(dx, dz); }   // ينتظر الإشارة الخضراء
      else if (d <= sp) { g.position.x = tgt.x; g.position.z = tgt.z; q.i++; if (q.i >= q.path.length) { if (q.st === 'toShop') { q.st = 'buying'; q.t = 2.5 + rnd() * 2.8; q.yaw = Math.PI; } else { q.st = 'enter'; q.t = .35; } } }
      else { g.position.x += dx / d * sp; g.position.z += dz / d * sp; q.yaw = Math.atan2(dx, dz); }
    } else if (q.st === 'buying') {
      q.moving = false; q.yaw = Math.PI; q.t -= dt;
      if (q.t <= 0) { giveBags(q.p); q.carry = true; q.st = 'back'; q.path = q.path.slice(1, -1).reverse().map(v => v.clone()); q.i = 0; q.speed = 1.8; }
    } else if (q.st === 'enter') {
      q.moving = false;
      const door = q.owner.car!.doorOpen;
      if (door > .85) { q.t -= dt; if (q.t <= 0) { q.st = 'inside'; g.visible = false; clearBags(q.p); q.carry = false; } }
    }
    if (q.st !== 'inside') { g.rotation.y += wrapPi(q.yaw - g.rotation.y) * Math.min(1, dt * 10); animP(q.p, dt, q.moving, q.speed, q.carry); }
  };

  const updateParker = (pk: Parker, dt: number) => {
    const car = pk.car; 
    if (pk.phase === 'idle') { pk.t -= dt; if (pk.t <= 0) spawnParker(pk, false); return; }
    if (!car || !pk.agent) return;
    const ag = pk.agent;
    if (pk.phase === 'in') {
      if (ag.done) { ag.hold = true; ag.v = 0; ag.fx = 1; ag.fz = 0; pk.phase = 'parked'; pk.stage = 0; pk.t = .7; }
    } else if (pk.phase === 'parked') {
      car.g.rotation.y += wrapPi(0 - car.g.rotation.y) * Math.min(1, dt * 5);
      car.g.position.z += (BAY_Z - car.g.position.z) * Math.min(1, dt * 3);
      if (pk.stage === 0) { pk.t -= dt; if (pk.t <= 0) { pk.wantDoor = true; pk.stage = 1; pk.t = .3; car.g.updateMatrixWorld(true); } }
      else if (pk.stage === 1) {
        if (car.doorOpen > .8) {
          pk.t -= dt;
          if (pk.t <= 0 && pk.released < pk.occ.length) {
            car.g.updateMatrixWorld(true); const q = pk.occ[pk.released++], inner = car.g.localToWorld(pk.innerL.clone()), out = car.g.localToWorld(pk.outL.clone());
            // الزبون يمشي على الرصيف لين قدام السوق (برّه الحائط) ويشتري من هناك
            const mf = marketFront(), idx = pk.released - 1, cxo = XC + .6 + idx * .55, zS = ROAD_Z + ROAD_W / 2 + .6, zN = ROAD_Z - ROAD_W / 2 - .6;
            q.stand.set(mf.x + [0, .8, -.8][idx], 0, mf.z);   // الزبون يمشي للمعبر، ينتظر الإشارة، يعبر ويشتري من السوق
            q.path = [inner, out, V(out.x, 79.4 - idx * .5), V(cxo, 78.2 - idx * .3), V(cxo, zS), V(cxo, zN), V(q.stand.x, zN - .8 - idx * .4), q.stand.clone()]; q.i = 1; q.speed = 1.5 + rnd() * .3;
            q.p.g.position.copy(inner); q.yaw = Math.atan2(out.x - inner.x, out.z - inner.z); q.p.g.rotation.y = q.yaw; q.p.g.visible = true; q.st = 'toShop'; pk.t = 1.0;
          }
          if (pk.released >= pk.occ.length) { pk.stage = 2; pk.t = 1.2; }
        }
      } else if (pk.stage >= 2) {
        const near = pk.occ.some(q => q.st === 'enter' || (q.st === 'back' && Math.hypot(q.p.g.position.x - (car.g.localToWorld(pk.outL.clone()).x), q.p.g.position.z - car.g.localToWorld(pk.outL.clone()).z) < 2.4));
        if (pk.stage === 2) { pk.t -= dt; pk.wantDoor = pk.t > 0 || near; if (pk.t <= 0) pk.stage = 3; }
        else if (pk.stage === 3) { pk.wantDoor = near; if (pk.occ.every(q => q.st === 'inside')) { pk.stage = 4; pk.wantDoor = false; pk.t = .6; } }
        else if (pk.stage === 4) {
          pk.wantDoor = false;
          if (car.doorOpen < .03) { pk.t -= dt; if (pk.t <= 0) {
            const bx = BAYS[pk.bay], p0 = car.g.position;
            const cv = mkCurve([[p0.x, p0.z], ...exitPts(bx)]);
            pk.agent = newAgent(car, cv, 0, 8 + rnd() * 3); pk.agent.fresh = false; pk.agent.yaw = car.g.rotation.y; pk.agent.v = 0;
            agents.splice(agents.indexOf(ag), 1); pk.phase = 'out';
          } }
        }
      }
      // فتح وغلق الباب
      if (car.pivot) { const tgt = pk.wantDoor ? 1 : 0; car.doorOpen += Math.sign(tgt - car.doorOpen) * Math.min(Math.abs(tgt - car.doorOpen), dt * 2.2); car.pivot.rotation.y = -car.doorOpen * 1.1; }
    } else if (pk.phase === 'out') {
      if (pk.agent.s > 6 && bayTaken[pk.bay]) bayTaken[pk.bay] = false;
      if (pk.agent.done) { agents.splice(agents.indexOf(pk.agent), 1); bayTaken[pk.bay] = false; releaseParker(pk); }
    }
  };

  const out = { gatePed: false };
  return {
    blocks, get gatePed() { return out.gatePed; },
    update(dt: number, px: number, pz: number) {
      dt = Math.min(dt, .05); stepSig(dt);
      // الانعكاسات تخفت بالليل (حسب سطوع سماء المشهد)
      const bg = scene.background as THREE.Color | null;
      if (bg && (bg as THREE.Color).isColor) { const lum = (bg.r + bg.g + bg.b) / 3, f = Math.max(.07, Math.min(1, (lum - .02) / .4)); for (const [mt, b0] of ENV_BASE) (mt as THREE.MeshStandardMaterial).envMapIntensity = b0 * f; }
      for (const sl of slots) {
        if (sl.agent) { if (sl.agent.done) { agents.splice(agents.indexOf(sl.agent), 1); sl.agent.car.g.visible = false; sl.agent.car.busy = false; sl.agent = null; sl.t = 7 + rnd() * 12; } }
        else { sl.t -= dt; if (sl.t <= 0) spawnTraffic(sl); }
      }
      for (const pk of parkers) updateParker(pk, dt);
      const ped = peds();
      for (const a of agents.slice()) stepAgent(a, dt, px, pz, ped);
      out.gatePed = false;
      for (const pk of parkers) for (const q of pk.occ) { stepPers(q, dt); if (q.st !== 'inside' && q.p.g.visible && Math.abs(q.p.g.position.x) < 8 && Math.abs(q.p.g.position.z - GATE_Z) < 7) out.gatePed = true; }
    }
  };
}
