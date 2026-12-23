// ============================================================================
//  النخيل والخضروات — مجسمات واقعية مبنية بالكود (بدون صور)
//  النخلة: جذع مخروطي بندوب سعف قديمة، تاج من ١٨ سعفة ريشية (عرق منحني + أوراق V على الجانبين)،
//          وعذوق تمر متدلية بلون كل صنف.
//  الخضار: لكل نوع شكله النباتي الحقيقي (طماطم بسناد، ذرة بكيزان، ملفوف برأس، جزر بتيجان ...).
//  كل مجسم يُبنى مرة وحدة ويتشارك بين كل النباتات من نفس الصنف (خفيف على الهاتف).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CropDef } from '../config';
import { windMat } from './trees';

type V3 = THREE.Vector3;
type Col = THREE.Color;
type ColFn = Col | ((x: number, y: number, z: number) => Col);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (h: number) => new THREE.Color(h);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: Col, b: Col, t: number) => a.clone().lerp(b, clamp01(t));
const mul = (a: Col, k: number) => a.clone().multiplyScalar(k);
const sm = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const fract = (v: number) => v - Math.floor(v);
const TAU = Math.PI * 2, GOLD = 2.399963, Y = V(0, 1, 0);

function rngOf(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
//  أداة التجميع: كل الأجزاء تنضم بمجسم واحد بألوان رؤوس
// ---------------------------------------------------------------------------
/** ناعمة مسبقاً: يدمج الرؤوس المتطابقة ويحسب الـ normals مرة وحدة (للكرات الصغيرة الكثيرة) */
function pre(g: THREE.BufferGeometry) {
  let x = g.clone();
  for (const k of Object.keys(x.attributes)) if (k !== 'position') x.deleteAttribute(k);
  if (x.index) x = x.toNonIndexed();
  x = mergeVertices(x, 1e-4); x.computeVertexNormals();
  return x.toNonIndexed();
}
const PRE0 = pre(new THREE.IcosahedronGeometry(1, 0));
const PRE1 = pre(new THREE.IcosahedronGeometry(1, 1));
const PRE2 = pre(new THREE.IcosahedronGeometry(1, 2));

type Mode = 'flat' | 'smooth' | 'pre';
class Part {
  list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: ColFn, mode: Mode = 'flat') {
    let geo = g.clone();
    if (mode === 'smooth') {
      for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
      if (geo.index) geo = geo.toNonIndexed();
      geo = mergeVertices(geo, 1e-4); geo.computeVertexNormals(); geo = geo.toNonIndexed();
    } else if (mode === 'flat') {
      geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
      if (geo.index) geo = geo.toNonIndexed();
    }
    const p = geo.getAttribute('position'), arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const c = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color;
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geo.applyMatrix4(m);
    if (mode === 'flat') geo.computeVertexNormals();
    this.list.push(geo);
  }
  build(): THREE.BufferGeometry | null {
    if (!this.list.length) return null;
    const g = mergeGeometries(this.list, false);
    if (g) g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------------------
//  أشكال أساسية
// ---------------------------------------------------------------------------
function mk(pos: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  return g;
}
/** ورقة: القاعدة عند 0 والطرف عند +Y بطول len، عرق وسطي، تنحني باتجاه -Z، حوافها مرفوعة (طيّة V) */
function blade(len: number, wid: number, bend = 0.25, k = 0.7, fold = 0.18, segs = 3) {
  const rows: number[][] = [], pos: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, w = wid * Math.sin(Math.PI * Math.pow(t, k)), y = len * t, z = -bend * len * t * t;
    rows.push([-w, y, z + fold * w, 0, y, z, w, y, z + fold * w]);
  }
  const P = (r: number[], j: number) => [r[j * 3], r[j * 3 + 1], r[j * 3 + 2]];
  for (let i = 0; i < segs; i++) {
    const a = rows[i], b = rows[i + 1];
    pos.push(...P(a, 0), ...P(a, 1), ...P(b, 0), ...P(a, 1), ...P(b, 1), ...P(b, 0));
    pos.push(...P(a, 1), ...P(a, 2), ...P(b, 1), ...P(a, 2), ...P(b, 2), ...P(b, 1));
  }
  return mk(pos);
}
/** مصفوفة: الموضع p، محور Y المحلي نحو dir، ومحور Z المحلي (وجه الورقة) قريب من hint */
function frame(p: V3, dir: V3, hint: V3, sx = 1, sy = sx, sz = sy) {
  const y = dir.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, hint);
  if (x.lengthSq() < 1e-6) x.crossVectors(y, V(1, 0, 0));
  if (x.lengthSq() < 1e-6) x.crossVectors(y, V(0, 0, 1));
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Matrix4().makeBasis(x.multiplyScalar(sx), y.multiplyScalar(sy), z.multiplyScalar(sz)).setPosition(p);
}
function limb(P: Part, a: V3, b: V3, r0: number, r1: number, col: ColFn, sides = 5) {
  const d = b.clone().sub(a), len = d.length(); if (len < 1e-4) return;
  const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()), V(1, 1, 1));
  P.add(new THREE.CylinderGeometry(r1, r0, len, sides, 1, true), m, col, 'smooth');
}
function tube(P: Part, pts: V3[], r0: number, r1: number, col: ColFn, sides = 5) {
  for (let i = 0; i < pts.length - 1; i++) {
    const f0 = i / (pts.length - 1), f1 = (i + 1) / (pts.length - 1);
    limb(P, pts[i], pts[i + 1], r0 + (r1 - r0) * f0, r0 + (r1 - r0) * f1, col, sides);
  }
}
function along(pts: V3[], t: number) {
  const f = clamp01(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f));
  return pts[i].clone().lerp(pts[i + 1], f - i);
}
function ball(P: Part, p: V3, rx: number, ry: number, rz: number, col: ColFn, dir?: V3, g: THREE.BufferGeometry = PRE1) {
  const q = dir ? new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()) : new THREE.Quaternion();
  P.add(g, new THREE.Matrix4().compose(p, q, V(rx, ry, rz)), col, 'pre');
}
function deformed(fn: (x: number, y: number, z: number) => [number, number, number], detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const r = fn(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, r[0], r[1], r[2]); }
  return g;
}
const noise3 = (x: number, y: number, z: number, s = 1) => fract(Math.sin(x * 91.7 * s + y * 53.1 * s + z * 17.3 * s) * 9631.7);
/** لون ورقة: تدرج من القاعدة للطرف + عرق وسطي فاتح + اختلاف سطوع لكل ورقة */
const leafCol = (c0: Col, c1: Col, v = 1, vein?: Col) => (x: number, y: number) => {
  const base = mix(c0, c1, y);
  const out = vein && Math.abs(x) < 0.03 * (1.1 - y) ? mix(base, vein, 0.55) : base;
  return mul(out, v);
};

// ---------------------------------------------------------------------------
//  المواد (ريح بالشيدر مشتركة مع الأشجار)
// ---------------------------------------------------------------------------
const PALM_TRUNK_MAT = windMat('palm-trunk-static-v1', { bend: 0, flutter: 0, start: 2.0, rough: 0.95 });
const PALM_FROND_MAT = windMat('palm-frond-static-v1', { bend: 0, flutter: 0, start: 2.4, rough: 0.5, sss: 0.4 });
const PALM_DATE_MAT = windMat('palm-date-static-v1', { bend: 0, flutter: 0, start: 2.4, rough: 0.45 });
const VEG_LEAF_MAT = windMat('veg-leaf-v2', { bend: 0.05, flutter: 0.03, start: 0.0, rough: 0.46, sss: 0.55 });
const VEG_FRUIT_MAT = windMat('veg-fruit-v2', { bend: 0.05, flutter: 0, start: 0.0, rough: 0.3, coat: 0.55 });
const VEG_PROP_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });

// ===========================================================================
//  النخلة
// ===========================================================================
const PALM_SHAPES = [
  { H: 3.3, lean: 0.18, lz: 0.05 },
  { H: 3.8, lean: -0.24, lz: 0.12 },
  { H: 3.0, lean: 0.08, lz: -0.1 }
];
const trunkCache = new Map<number, THREE.BufferGeometry>();
const frondCache = new Map<number, THREE.BufferGeometry>();
const dateCache = new Map<string, THREE.BufferGeometry>();

function trunkGeo(v: number) {
  const S = PALM_SHAPES[v], RAD = 24, ROWS = 40;
  const pos: number[] = [], colr: number[] = [], idx: number[] = [];
  const bark0 = C(0x4a3a27), bark1 = C(0x9b8560), crownTone = C(0x7b7a45), foot = C(0x372b1e);
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS, h = t * S.H;
    const cx = S.lean * t * t, cz = S.lz * t * t;
    const rad = 0.2 - 0.03 * t + 0.075 * Math.exp(-t * 16) + 0.035 * sm(0.88, 1, t);
    const amp = 0.1 * sm(0.04, 0.22, t);
    for (let a = 0; a < RAD; a++) {
      const ang = (a / RAD) * TAU;
      const sc = Math.cos(h * 15) * 0.6 + Math.cos(ang * 6 + h * 6) * 0.4;
      const rr = rad * (1 + amp * sc);
      pos.push(cx + Math.cos(ang) * rr, h, cz + Math.sin(ang) * rr);
      let c = mix(bark0, bark1, (0.5 + 0.5 * sc) * 0.9);
      c = mix(c, foot, Math.exp(-t * 10) * 0.55);
      c = mix(c, crownTone, sm(0.86, 1, t) * 0.6);
      c.multiplyScalar(0.93 + (fract(Math.sin(a * 12.9898 + r * 78.233) * 43758.5453)) * 0.14);
      colr.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < ROWS; r++) for (let a = 0; a < RAD; a++) {
    const i0 = r * RAD + a, i1 = r * RAD + ((a + 1) % RAD), i2 = (r + 1) * RAD + a, i3 = (r + 1) * RAD + ((a + 1) % RAD);
    idx.push(i0, i2, i1, i1, i2, i3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colr), 3));
  g.setIndex(idx); g.computeVertexNormals();
  const trunk = g.toNonIndexed();
  const cap = new Part();   // قلب التاج: قاعدة السعف الفتية
  ball(cap, V(S.lean, S.H + 0.03, S.lz), 0.24, 0.16, 0.24, C(0x6e7f3a));
  const parts: THREE.BufferGeometry[] = [trunk];
  const cg = cap.build(); if (cg) parts.push(cg);
  return mergeGeometries(parts, false) as THREE.BufferGeometry;
}

const LEAFLET = blade(1, 0.115, 0.12, 0.8, 0.8, 2);   // وريقات أعرض وأقل عدداً (11 زوج بدل 18) = نفس الكثافة بمثلثات أقل
function addFrond(P: Part, o: { c: V3; az: number; a0: number; bend: number; L: number; old: number; pairs: number }, rnd: () => number) {
  const Rad = V(Math.cos(o.az), 0, Math.sin(o.az)), S = V(-Math.sin(o.az), 0, Math.cos(o.az));
  const N = 12, pts: V3[] = [], tans: V3[] = [];
  let r = 0.06, y = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, al = o.a0 + o.bend * t;
    pts.push(o.c.clone().addScaledVector(Rad, r).addScaledVector(Y, y));
    tans.push(Rad.clone().multiplyScalar(Math.sin(al)).addScaledVector(Y, Math.cos(al)));
    r += Math.sin(al) * o.L / N; y += Math.cos(al) * o.L / N;
  }
  const rach0 = mix(C(0x93a152), C(0xb09a5a), o.old), rach1 = mix(C(0x6f823c), C(0x9c8650), o.old);
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    limb(P, pts[i], pts[i + 1], 0.034 * (1 - t0) + 0.005, 0.034 * (1 - t1) + 0.005, mix(rach0, rach1, t0), 3);
  }
  const c0 = mix(C(0x2c5a22), C(0x6b5a2a), o.old), c1 = mix(C(0x72a055), C(0xb9a35e), o.old);
  for (let j = 0; j < o.pairs; j++) {
    const t = 0.12 + 0.86 * j / (o.pairs - 1), f = t * N, i = Math.min(N - 1, Math.floor(f));
    const p = pts[i].clone().lerp(pts[i + 1], f - i), T = tans[i].clone().lerp(tans[i + 1], f - i).normalize();
    const U = Y.clone().addScaledVector(T, -Y.dot(T)); if (U.lengthSq() < 1e-4) U.copy(Rad); U.normalize();
    const lf = 0.62 * (o.L / 2.4) * (0.5 + 0.5 * Math.sin(Math.PI * (0.08 + 0.92 * t))) * (0.92 + rnd() * 0.16);
    for (const sg of [-1, 1]) {
      const d = S.clone().multiplyScalar(sg * 0.8).addScaledVector(T, 0.35 + 0.5 * t).addScaledVector(U, 0.28);
      d.y -= 0.06 + 0.3 * t * (0.4 + o.old); d.normalize();
      const v = 0.86 + rnd() * 0.26;
      P.add(LEAFLET, frame(p, d, U, lf, lf, lf), (_x, yy) => mul(mix(c0, c1, yy), v));
    }
  }
}
function frondGeo(v: number) {
  const S = PALM_SHAPES[v], rnd = rngOf(900 + v * 31), P = new Part(), c = V(S.lean, S.H + 0.04, S.lz);
  let i = 0;
  const go = (n: number, a0: number, aj: number, bend: number, bj: number, L: number, old: number) => {
    for (let k = 0; k < n; k++, i++) addFrond(P, { c, az: i * GOLD + rnd() * 0.3, a0: a0 + rnd() * aj, bend: bend + rnd() * bj, L: L + rnd() * 0.3, old, pairs: 11 }, rnd);
  };
  go(4, 0.16, 0.14, 0.35, 0.2, 1.7, 0);       // سعف فتي منتصب بالوسط
  go(6, 0.65, 0.3, 0.7, 0.3, 2.1, 0.25);      // سعف متوسط مقوّس
  go(6, 1.15, 0.2, 1.0, 0.35, 2.2, 0.65);     // سعف قديم متدلٍ
  go(2, 1.55, 0.1, 0.8, 0.2, 1.8, 1);          // سعف يابس معلّق تحت التاج
  return P.build() as THREE.BufferGeometry;
}
function datesGeo(def: CropDef, v: number) {
  const S = PALM_SHAPES[v], rnd = rngOf(hash(def.id) + v * 7), P = new Part(), c = V(S.lean, S.H + 0.04, S.lz);
  const base = C(def.color ?? 0xb5651d), stalkC = C(0xb8a058);
  for (let b = 0; b < 3; b++) {
    const az = (b / 3) * TAU + 0.5 + v * 0.4;
    const Rad = V(Math.cos(az), 0, Math.sin(az)), S2 = V(-Math.sin(az), 0, Math.cos(az));
    const s0 = c.clone().addScaledVector(Rad, 0.14).addScaledVector(Y, -0.02);
    const s1 = c.clone().addScaledVector(Rad, 0.42).addScaledVector(Y, -0.06);
    const s2 = c.clone().addScaledVector(Rad, 0.62).addScaledVector(Y, -0.3);
    const s3 = c.clone().addScaledVector(Rad, 0.66).addScaledVector(Y, -0.6);
    tube(P, [s0, s1, s2, s3], 0.016, 0.01, stalkC, 5);
    for (let k = 0; k < 5; k++) {
      const u = k / 4, q0 = s2.clone().lerp(s3, u), sg = k % 2 ? 1 : -1, sp = 0.1 + 0.07 * (1 - Math.abs(u - 0.5) * 1.4);
      const q1 = q0.clone().addScaledVector(S2, sg * sp).addScaledVector(Rad, 0.04).addScaledVector(Y, -0.05);
      const q2 = q1.clone().addScaledVector(S2, sg * 0.05).addScaledVector(Y, -0.2 - 0.06 * rnd());
      const strand = [q0, q1, q2];
      tube(P, strand, 0.005, 0.0035, stalkC, 4);
      const m = 7;
      for (let d = 0; d < m; d++) {
        const f = (d + 0.6) / m, p = f < 0.35 ? q0.clone().lerp(q1, f / 0.35) : q1.clone().lerp(q2, (f - 0.35) / 0.65);
        p.x += (rnd() - 0.5) * 0.02; p.z += (rnd() - 0.5) * 0.02;
        const tint = 0.85 + rnd() * 0.3, sz = 0.9 + rnd() * 0.25;
        const dc = mul(base, tint);
        ball(P, p, 0.04 * sz, 0.06 * sz, 0.04 * sz, (_x, y) => mix(mul(dc, 0.72), mix(dc, C(0xfff0c0), 0.12), (y + 1) / 2), V((rnd() - 0.5) * 0.4, 1, (rnd() - 0.5) * 0.4), PRE0);
      }
    }
  }
  return P.build() as THREE.BufferGeometry;
}
let palmCounter = 0;
export function buildPalm(def: CropDef) {
  const v = palmCounter++ % PALM_SHAPES.length;
  let tg = trunkCache.get(v); if (!tg) { tg = trunkGeo(v); trunkCache.set(v, tg); }
  let fg = frondCache.get(v); if (!fg) { fg = frondGeo(v); frondCache.set(v, fg); }
  const key = def.id + '#' + v;
  let dg = dateCache.get(key); if (!dg) { dg = datesGeo(def, v); dateCache.set(key, dg); }
  const trunk = new THREE.Mesh(tg, PALM_TRUNK_MAT), fronds = new THREE.Mesh(fg, PALM_FROND_MAT), dates = new THREE.Mesh(dg, PALM_DATE_MAT);
  for (const m of [trunk, fronds, dates]) m.castShadow = false;
  fronds.userData.mat = PALM_FROND_MAT;
  return { trunk, fronds, dates };
}

// ===========================================================================
//  الخضروات
// ===========================================================================
interface Ctx { L: Part; F: Part; K: Part; rnd: () => number; col: Col; def: CropDef }
const GROUND = 0.2;   // سطح تلّة الزراعة

const U_OVATE = () => blade(1, 0.4, 0.2, 0.75, 0.15, 3);
const U_NARROW = () => blade(1, 0.14, 0.2, 0.7, 0.15, 2);
const U_BROAD = () => blade(1, 0.55, 0.3, 0.8, 0.12, 3);

/** ورقة مركبة: عنق + أزواج وريقات + وريقة طرفية */
function compound(P: Part, base: V3, dir: V3, size: number, pairs: number, o: { unit: THREE.BufferGeometry; c0: Col; c1: Col; rnd: () => number; petiole?: number; vein?: Col; stem?: Col }) {
  const d = dir.clone().normalize(), pet = size * (o.petiole ?? 0.35), end = base.clone().addScaledVector(d, pet);
  limb(P, base, end, size * 0.018, size * 0.011, o.stem ?? mix(o.c0, C(0x6a8a3a), 0.4), 4);
  const side = new THREE.Vector3().crossVectors(d, Y); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
  const rl = size * 0.55;
  limb(P, end, end.clone().addScaledVector(d, rl), size * 0.011, size * 0.005, o.stem ?? mix(o.c0, C(0x6a8a3a), 0.4), 3);
  for (let j = 0; j < pairs; j++) {
    const s = (j + 0.3) / pairs, p = end.clone().addScaledVector(d, rl * s), len = size * (0.44 - 0.16 * s);
    for (const sg of [-1, 1]) {
      const ld = d.clone().multiplyScalar(0.5).addScaledVector(side, sg * 0.85).add(V(0, 0.14, 0)).normalize();
      P.add(o.unit, frame(p, ld, Y, len, len, len), leafCol(o.c0, o.c1, 0.86 + o.rnd() * 0.28, o.vein));
    }
  }
  const tp = end.clone().addScaledVector(d, rl), tl = size * 0.42;
  P.add(o.unit, frame(tp, d.clone().add(V(0, 0.1, 0)), Y, tl, tl, tl), leafCol(o.c0, o.c1, 0.86 + o.rnd() * 0.28, o.vein));
}
/** ورقة مفصصة أفقية (القرعيات، البامية): ٥ فصوص */
function lobed(P: Part, base: V3, dir: V3, size: number, unit: THREE.BufferGeometry, c0: Col, c1: Col, rnd: () => number, lobes = 5, vein?: Col) {
  const d = dir.clone().setY(0).normalize();
  if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
  const v = 0.86 + rnd() * 0.28;
  for (let i = 0; i < lobes; i++) {
    const f = lobes === 1 ? 0 : (i / (lobes - 1)) * 2 - 1, ang = f * 1.15, k = 1 - 0.38 * Math.abs(f);
    const ld = d.clone().applyAxisAngle(Y, ang); ld.y = 0.12; ld.normalize();
    P.add(unit, frame(base, ld, Y, size * k, size * k, size * k), leafCol(c0, c1, v, vein));
  }
}
function star(P: Part, p: V3, n: number, r: number, c0: Col, c1: Col, up = 0.35, rnd?: () => number) {
  const B = blade(1, 0.45, 0.25, 0.7, 0.1, 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (rnd ? rnd() * 0.3 : 0), d = V(Math.cos(a), up, Math.sin(a));
    P.add(B, frame(p, d, Y, r, r, r), (_x, y) => mix(c0, c1, y));
  }
}
function calyx(P: Part, p: V3, r: number, col: Col, n = 5) {
  const B = blade(1, 0.3, 0.55, 0.8, 0.1, 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, d = V(Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9);
    P.add(B, frame(p, d, Y, r, r, r), (_x, y) => mix(mul(col, 0.8), mul(col, 1.15), y));
  }
}

// ---------- الطماطم ----------
function tomato(c: Ctx) {
  const { L, F, K, rnd } = c, pts: V3[] = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(V(Math.sin(t * 2.4) * 0.05, GROUND - 0.05 + 1.05 * t, Math.cos(t * 1.9) * 0.04 - 0.03)); }
  tube(L, pts, 0.026, 0.01, C(0x6b8a34), 5);
  limb(K, V(0.14, 0.1, 0), V(0.12, 1.4, 0), 0.014, 0.011, C(0xcdb27a), 5);
  for (const yy of [0.4, 0.75, 1.1]) limb(K, V(0.11, yy, 0.0), V(0.0, yy + 0.02, -0.01), 0.004, 0.004, C(0xe8e0c0), 3);
  const U = U_OVATE();
  for (let i = 0; i < 13; i++) {
    const t = 0.1 + 0.9 * i / 12, az = i * GOLD + rnd();
    compound(L, along(pts, t), V(Math.cos(az), 0.5 - 0.3 * t, Math.sin(az)), 0.4 * (1 - 0.3 * t), 3, { unit: U, c0: C(0x2d6626), c1: C(0x5f9a3c), rnd });
  }
  for (const ti of [0.4, 0.62, 0.82]) {
    const b = along(pts, ti), az = ti * 17, out = V(Math.cos(az), 0.12, Math.sin(az));
    const e = b.clone().addScaledVector(out, 0.2).add(V(0, -0.05, 0));
    tube(L, [b, b.clone().lerp(e, 0.5).add(V(0, 0.03, 0)), e], 0.008, 0.005, C(0x6b8a34), 4);
    for (let k = 0; k < 3; k++) {
      const p = e.clone().add(V((rnd() - 0.5) * 0.1, -0.07 - rnd() * 0.05, (rnd() - 0.5) * 0.1));
      const base = mix(C(0xc3200f), C(0xec4a26), rnd());
      ball(F, p, 0.072, 0.064, 0.072, (_x, y) => mix(mul(base, 0.78), mul(base, 1.1), (y + 1) / 2));
      calyx(F, p.clone().add(V(0, 0.058, 0)), 0.045, C(0x3f7a2a));
      limb(F, p.clone().add(V(0, 0.06, 0)), e, 0.004, 0.004, C(0x5f8a30), 3);
    }
  }
}

// ---------- القرعيات: خيار / فقوس / كوسة / قرع / يقطين / رقي ----------
function cucurbit(c: Ctx, o: { fruit: 'cuc' | 'long' | 'zuc' | 'bitter' | 'pumpkin' | 'gourd' | 'melon'; n: number; leaf: number }) {
  const { L, F, rnd, col } = c, U = U_BROAD();
  const lc0 = o.fruit === 'zuc' ? C(0x4a7f35) : C(0x2f6a2a), lc1 = o.fruit === 'zuc' ? C(0x7aa850) : C(0x5e9a3c);
  const vines: V3[][] = [];
  for (let k = 0; k < 3; k++) {
    const a0 = k * 2.1 + rnd(), pts: V3[] = [V(0, GROUND, 0)];
    for (let i = 1; i <= 5; i++) { const a = a0 + Math.sin(i * 0.9 + k) * 0.5, r = i * 0.13; pts.push(V(Math.cos(a) * r, GROUND + 0.02, Math.sin(a) * r)); }
    vines.push(pts);
    tube(L, pts, 0.014, 0.006, C(0x5d8a30), 5);
    for (let i = 1; i <= 5; i++) {
      const a = a0 + i * 1.7, h = 0.2 + rnd() * 0.12, base = pts[i].clone();
      const top = base.clone().add(V(0, h, 0));
      limb(L, base, top, 0.006, 0.004, C(0x5d8a30), 4);
      lobed(L, top, V(Math.cos(a), 0, Math.sin(a)), o.leaf * (0.8 + rnd() * 0.4), U, lc0, lc1, rnd, 5, C(0xa6c878));
    }
  }
  lobed(L, V(0, GROUND + 0.28, 0), V(1, 0, 0.2), o.leaf, U, lc0, lc1, rnd, 5, C(0xa6c878));
  limb(L, V(0, GROUND, 0), V(0, GROUND + 0.28, 0), 0.01, 0.006, C(0x5d8a30), 4);
  const prof = (fn: (x: number, y: number, z: number) => [number, number, number]) => deformed(fn, 2);
  const pumpG = prof((x, y, z) => { const a = Math.atan2(z, x), k = 1 + 0.09 * Math.cos(10 * a); return [x * k, y * 0.8 - Math.sign(y) * 0.1 * Math.max(0, 1 - Math.hypot(x, z) * 3), z * k]; });
  const gourdG = prof((x, y, z) => { const t = (y + 1) / 2, r = 0.38 + 0.62 * Math.exp(-Math.pow((t - 0.3) / 0.28, 2)); return [x * r, y, z * r]; });
  for (let i = 0; i < o.n; i++) {
    const v = vines[i % 3], p = v[2 + (i % 3)].clone(), az = rnd() * TAU, dir = V(Math.cos(az), 0, Math.sin(az));
    if (o.fruit === 'pumpkin') {
      const R = 0.17, base = mix(col, C(0xff8a1f), 0.2);
      F.add(pumpG, new THREE.Matrix4().compose(V(p.x + 0.12, GROUND + R * 0.8, p.z + 0.12), new THREE.Quaternion().setFromAxisAngle(Y, rnd() * TAU), V(R, R, R)),
        (x, _y, z) => { const g = 0.5 + 0.5 * Math.cos(10 * Math.atan2(z, x)); return mix(mul(base, 0.72), base, g); }, 'smooth');
      limb(F, V(p.x + 0.12, GROUND + R * 1.45, p.z + 0.12), V(p.x + 0.13, GROUND + R * 1.65, p.z + 0.11), 0.022, 0.016, C(0x6b7a2a), 5);
    } else if (o.fruit === 'gourd') {
      const R = 0.3;
      F.add(gourdG, new THREE.Matrix4().compose(V(p.x + 0.1, GROUND + 0.12, p.z + 0.1), new THREE.Quaternion().setFromUnitVectors(Y, V(dir.x * 0.9, 0.3, dir.z * 0.9).normalize()), V(R * 0.45, R, R * 0.45)),
        (_x, y) => mix(mul(col, 0.8), mul(col, 1.1), (y + 1) / 2), 'smooth');
    } else if (o.fruit === 'melon') {
      ball(F, V(p.x + 0.1, GROUND + 0.15, p.z + 0.1), 0.17, 0.19, 0.17, (x, y, z) => mix(mul(col, 0.85), mix(col, C(0xd9a62a), 0.4), noise3(x, y, z, 3)), V(rnd() - 0.5, 1, rnd() - 0.5), PRE2);
    } else {
      const spec = o.fruit === 'cuc' ? { r: 0.045, len: 0.2, a: C(0x2f6a2a), b: C(0x73a23a) }
        : o.fruit === 'long' ? { r: 0.04, len: 0.38, a: C(0xa6c878), b: C(0xd6e4a6) }
        : o.fruit === 'zuc' ? { r: 0.052, len: 0.24, a: C(0x4f8a34), b: C(0xa6cb6a) }
        : { r: 0.04, len: 0.2, a: C(0x2c5a1c), b: C(0x6a9a3a) };
      const h = spec.len / 2 + spec.r;
      F.add(new THREE.CapsuleGeometry(spec.r, spec.len, 4, 10),
        new THREE.Matrix4().compose(V(p.x + 0.08, GROUND + spec.r, p.z + 0.08), new THREE.Quaternion().setFromUnitVectors(Y, dir), V(1, 1, 1)),
        (x, y, z) => {
          const ang = Math.atan2(z, x), stripe = Math.max(0, Math.cos(ang * (o.fruit === 'bitter' ? 9 : 6))) * 0.5;
          let cc = mix(spec.a, spec.b, stripe * 0.6 + sm(0.5, 1, Math.abs(y) / h) * 0.3);
          if (y < 0) cc = mix(cc, C(0xd0d878), sm(0.7, 1, -y / h) * 0.5);
          return cc;
        }, 'smooth');
    }
  }
}

// ---------- الباذنجان ----------
function eggplant(c: Ctx) {
  const { L, F, rnd } = c, U = U_BROAD(), stem: V3[] = [];
  for (let i = 0; i <= 4; i++) stem.push(V(Math.sin(i) * 0.02, GROUND - 0.05 + i * 0.2, 0));
  tube(L, stem, 0.032, 0.016, C(0x6a7a3a), 6);
  const tips: V3[] = [];
  for (let b = 0; b < 3; b++) {
    const a = b * 2.1 + rnd(), s = along(stem, 0.55 + b * 0.12), e = s.clone().add(V(Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3));
    tube(L, [s, s.clone().lerp(e, 0.5).add(V(0, 0.04, 0)), e], 0.014, 0.008, C(0x6a7a3a), 5); tips.push(e);
  }
  tips.push(stem[4].clone());
  for (let i = 0; i < 16; i++) {
    const t = i / 15, from = tips[i % 4], a = i * GOLD, d = V(Math.cos(a), 0.45, Math.sin(a));
    const base = from.clone().lerp(stem[1 + (i % 3)], 0.35 * (1 - t));
    const sz = 0.34 * (0.8 + rnd() * 0.4);
    limb(L, base, base.clone().addScaledVector(d, sz * 0.25), 0.008, 0.005, C(0x6a7a3a), 4);
    P_leaf(L, base.clone().addScaledVector(d, sz * 0.2), d, sz, U, C(0x3f7a38), C(0x6a9a52), rnd, C(0x8a6aa8));
  }
  star(L, tips[1].clone().add(V(0, 0.05, 0)), 5, 0.045, C(0xe8d8f2), C(0x9a6ac8), 0.5, rnd);
  const G = deformed((x, y, z) => { const t = (y + 1) / 2, w = 0.55 + 0.45 * Math.pow(1 - t, 0.7); return [x * w, y, z * w]; });
  for (let k = 0; k < 4; k++) {
    const e = tips[k].clone().add(V((rnd() - 0.5) * 0.1, -0.05, (rnd() - 0.5) * 0.1)), ry = 0.15 + rnd() * 0.04;
    const ctr = e.clone().add(V(0, -ry - 0.01, 0));
    F.add(G, new THREE.Matrix4().compose(ctr, new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (rnd() - 0.5) * 0.3), V(0.075, ry, 0.075)),
      (x, y, z) => { const t = (y + 1) / 2, g = mix(C(0x240838), C(0x5c2084), t * 0.55 + 0.25); return mix(g, C(0xb89ad0), Math.pow(clamp01(0.5 + x * 0.5 - z * 0.2), 6) * 0.35); }, 'smooth');
    calyx(F, e.clone().add(V(0, -0.012, 0)), 0.065, C(0x4f7a2f), 6);
  }
}
function P_leaf(P: Part, p: V3, dir: V3, size: number, unit: THREE.BufferGeometry, c0: Col, c1: Col, rnd: () => number, vein?: Col) {
  P.add(unit, frame(p, dir, Y, size, size, size), leafCol(c0, c1, 0.86 + rnd() * 0.28, vein));
}

// ---------- الفلفل ----------
function pepper(c: Ctx, chili: boolean) {
  const { L, F, rnd, col } = c, U = blade(1, 0.38, 0.2, 0.7, 0.15, 2);
  const stem: V3[] = []; for (let i = 0; i <= 3; i++) stem.push(V(Math.sin(i) * 0.015, GROUND - 0.05 + i * 0.17, 0));
  tube(L, stem, 0.022, 0.012, C(0x5d7f34), 5);
  const tips: V3[] = [];
  for (let b = 0; b < 4; b++) {
    const a = b * 1.6 + rnd(), s = along(stem, 0.5 + 0.12 * b), e = s.clone().add(V(Math.cos(a) * 0.26, 0.18, Math.sin(a) * 0.26));
    tube(L, [s, e], 0.011, 0.006, C(0x5d7f34), 4); tips.push(e);
  }
  tips.push(stem[3].clone());
  for (let i = 0; i < 44; i++) {
    const from = tips[i % 5], a = i * GOLD, d = V(Math.cos(a), 0.3 + rnd() * 0.5, Math.sin(a));
    P_leaf(L, from.clone().add(V((rnd() - 0.5) * 0.2, -rnd() * 0.18, (rnd() - 0.5) * 0.2)), d, 0.15 * (0.8 + rnd() * 0.4), U, C(0x1f5a22), C(0x4f8f3a), rnd);
  }
  star(L, tips[0].clone().add(V(0, 0.04, 0)), 5, 0.03, C(0xffffff), C(0xf0f4d0), 0.4, rnd);
  const bell = deformed((x, y, z) => { const t = (y + 1) / 2, a = Math.atan2(z, x), lobe = 1 + 0.09 * Math.cos(4 * a) * (1 - t * 0.5), w = t < 0.25 ? 0.72 + t * 1.1 : 1; return [x * lobe * w, y, z * lobe * w]; });
  const chi = deformed((x, y, z) => { const t = (y + 1) / 2, w = 0.1 + 0.9 * Math.pow(t, 0.8); return [x * w + 0.35 * (1 - t) * (1 - t), y, z * w]; });
  const n = chili ? 9 : 5;
  for (let k = 0; k < n; k++) {
    const e = tips[k % 5].clone().add(V((rnd() - 0.5) * 0.12, -0.05 - rnd() * 0.04, (rnd() - 0.5) * 0.12));
    const base = mix(col, C(0xffffff), 0.0).multiplyScalar(0.9 + rnd() * 0.2);
    if (chili) {
      const ry = 0.11 + rnd() * 0.03;
      F.add(chi, new THREE.Matrix4().compose(e.clone().add(V(0, -ry, 0)), new THREE.Quaternion().setFromAxisAngle(Y, rnd() * TAU), V(0.026, ry, 0.026)),
        (_x, y) => mix(mul(base, 0.78), mul(base, 1.12), (y + 1) / 2), 'smooth');
      calyx(F, e, 0.03, C(0x3f7a2a));
    } else {
      F.add(bell, new THREE.Matrix4().compose(e.clone().add(V(0, -0.085, 0)), new THREE.Quaternion().setFromAxisAngle(Y, rnd() * TAU), V(0.072, 0.09, 0.072)),
        (x, y) => mix(mul(base, 0.8), mul(base, 1.15), (y + 1) / 2 + x * 0.1), 'smooth');
      calyx(F, e.clone().add(V(0, 0.005, 0)), 0.05, C(0x3f7a2a), 5);
    }
  }
}

// ---------- البامية ----------
function okra(c: Ctx) {
  const { L, F, rnd, col } = c, U = blade(1, 0.32, 0.15, 0.8, 0.1, 3), stem: V3[] = [];
  for (let i = 0; i <= 5; i++) stem.push(V(Math.sin(i * 0.7) * 0.02, GROUND - 0.05 + i * 0.2, 0));
  tube(L, stem, 0.022, 0.01, C(0x6f8f3a), 5);
  for (let i = 0; i < 8; i++) {
    const t = 0.2 + 0.8 * i / 7, p = along(stem, t), a = i * GOLD + rnd(), d = V(Math.cos(a), 0.2, Math.sin(a));
    const e = p.clone().addScaledVector(d, 0.2);
    limb(L, p, e, 0.007, 0.004, C(0x6f8f3a), 4);
    lobed(L, e, d, 0.26 * (1 - 0.25 * t), U, C(0x2f6a28), C(0x5f9a3c), rnd, 5, C(0x9ac070));
    if (i > 1 && i < 7) {
      const ps = p.clone().addScaledVector(d, 0.04), pd = V(d.x * 0.25, 1, d.z * 0.25).normalize();
      F.add(new THREE.CylinderGeometry(0.004, 0.017, 0.11, 5, 1, false), new THREE.Matrix4().compose(ps.clone().addScaledVector(pd, 0.06), new THREE.Quaternion().setFromUnitVectors(Y, pd), V(1, 1, 1)),
        (_x, y) => mix(mul(col, 0.8), mul(col, 1.15), y * 8 + 0.5), 'smooth');
    }
  }
  star(L, stem[5].clone().add(V(0, 0.03, 0)), 5, 0.06, C(0x8a1f2a), C(0xfff2a0), 0.55, rnd);
}

// ---------- البقول ----------
function legume(c: Ctx, o: { pod: number; rad: number; climb: boolean; n: number; leaf: number; curve?: number }) {
  const { L, F, K, rnd, col } = c, U = U_OVATE();
  const pts: V3[] = [];
  if (o.climb) {
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3; limb(K, V(Math.cos(a) * 0.35, 0.1, Math.sin(a) * 0.35), V(0, 1.5, 0), 0.012, 0.008, C(0xcdb27a), 5); }
    for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * 14, r = 0.28 * (1 - t * 0.85); pts.push(V(Math.cos(a) * r, GROUND + t * 1.25, Math.sin(a) * r)); }
  } else {
    for (let s = 0; s < 3; s++) { const a = s * 2.1, st: V3[] = []; for (let i = 0; i <= 4; i++) st.push(V(Math.cos(a) * 0.12 + Math.sin(i) * 0.015, GROUND + i * 0.22, Math.sin(a) * 0.12)); tube(L, st, 0.02, 0.01, C(0x6f9a3c), 4); pts.push(...st); }
  }
  const nL = o.climb ? 16 : 14;
  for (let i = 0; i < nL; i++) {
    const p = pts[Math.floor(rnd() * pts.length)].clone(), a = i * GOLD + rnd();
    compound(L, p, V(Math.cos(a), 0.3, Math.sin(a)), o.leaf * (0.8 + rnd() * 0.4), 1, { unit: U, c0: C(0x2f6a2a), c1: C(0x62a040), rnd, petiole: 0.5 });
  }
  if (o.climb) tube(L, pts, 0.008, 0.005, C(0x6f9a3c), 4);
  for (let k = 0; k < o.n; k++) {
    const p = pts[Math.floor(rnd() * pts.length)].clone().add(V((rnd() - 0.5) * 0.08, -0.02, (rnd() - 0.5) * 0.08));
    const dir = o.climb ? V((rnd() - 0.5) * 0.3, -1, (rnd() - 0.5) * 0.3) : V(rnd() - 0.5, 0.5 + rnd(), rnd() - 0.5);
    const len = o.pod * (0.8 + rnd() * 0.4), d = dir.normalize();
    F.add(new THREE.CapsuleGeometry(o.rad, len, 3, 8),
      new THREE.Matrix4().compose(p.clone().addScaledVector(d, len / 2 + o.rad), new THREE.Quaternion().setFromUnitVectors(Y, d), V(1.0, 1.0, 0.8)),
      (x, y, z) => { const m = 0.5 + 0.5 * Math.cos((y / len) * 14); return mix(mul(col, 0.82), mul(col, 1.15), (o.curve ?? 0.3) * m + (z > 0 ? 0.15 : 0)); }, 'smooth');
  }
}

// ---------- الذرة ----------
function corn(c: Ctx) {
  const { L, F, rnd, col } = c, B = blade(1, 0.075, 0.5, 0.85, 0.1, 4);
  for (let k = 0; k < 3; k++) {
    const ox = Math.cos(k * 2.1 + 0.4) * 0.24 * (k ? 1 : 0), oz = Math.sin(k * 2.1 + 0.4) * 0.24 * (k ? 1 : 0), H = 1.7 + rnd() * 0.35, nodes = 8;
    const st: V3[] = []; for (let i = 0; i <= nodes; i++) st.push(V(ox + Math.sin(i * 0.6 + k) * 0.015, GROUND - 0.03 + (H * i) / nodes, oz));
    tube(L, st, 0.032, 0.015, C(0x7aa040), 6);
    for (let i = 1; i <= nodes; i++) {
      const t = i / nodes, a = i * 2.9 + k * 1.3 + rnd() * 0.3, len = 0.95 * (1 - 0.42 * Math.abs(t - 0.55)) * (0.9 + rnd() * 0.2);
      const d = V(Math.cos(a), 0.75 - 0.2 * t, Math.sin(a));
      L.add(B, frame(st[i], d, Y, len, len, len), leafCol(C(0x2f6a22), C(0x66a03e), 0.88 + rnd() * 0.24, C(0xb6d88a)));
    }
    const top = st[nodes];
    for (let s = 0; s < 7; s++) { const a = (s / 7) * TAU, e = top.clone().add(V(Math.cos(a) * 0.14, 0.2 + rnd() * 0.06, Math.sin(a) * 0.14)); limb(L, top, e, 0.007, 0.003, C(0xd9c98a), 3); }
    limb(L, top, top.clone().add(V(0, 0.28, 0)), 0.009, 0.004, C(0xd9c98a), 3);
    for (const ni of [4, 5]) {
      if (ni === 5 && k === 2) continue;
      const a = ni * 2.9 + k, p = st[ni].clone().add(V(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05)), d = V(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize();
      const ctr = p.clone().addScaledVector(d, 0.11);
      ball(F, ctr, 0.045, 0.125, 0.045, (_x, y) => mix(C(0xe8c23a), C(0xf5d84a), (y + 1) / 2), d, PRE1);
      for (let h = 0; h < 4; h++) { const ha = (h / 4) * TAU + a, hd = d.clone().add(V(Math.cos(ha) * 0.22, 0, Math.sin(ha) * 0.22)); F.add(blade(1, 0.2, 0.2, 0.8, 0.1, 2), frame(p, hd, V(Math.cos(ha), 0, Math.sin(ha)), 0.22, 0.22, 0.22), (_x, y) => mix(C(0x6f9a38), C(0xa6c060), y)); }
      for (let s = 0; s < 6; s++) limb(F, ctr.clone().addScaledVector(d, 0.12), ctr.clone().addScaledVector(d, 0.2).add(V((rnd() - 0.5) * 0.06, -0.02, (rnd() - 0.5) * 0.06)), 0.003, 0.0015, C(0xc9a24a), 3);
    }
  }
  void col;
}

// ---------- البطاطا والبطاطا الحلوة ----------
function potato(c: Ctx, sweet: boolean) {
  const { L, F, rnd, col } = c;
  if (sweet) {
    const U = blade(1, 0.5, 0.15, 0.55, 0.08, 3);
    for (let k = 0; k < 4; k++) {
      const a0 = k * 1.6 + rnd(), pts: V3[] = [V(0, GROUND, 0)];
      for (let i = 1; i <= 4; i++) { const a = a0 + Math.sin(i + k) * 0.4, r = i * 0.15; pts.push(V(Math.cos(a) * r, GROUND + 0.02, Math.sin(a) * r)); }
      tube(L, pts, 0.01, 0.005, C(0x7a5a6a), 4);
      for (let i = 1; i <= 4; i++) { const a = a0 + i * 2, top = pts[i].clone().add(V(0, 0.2, 0)); limb(L, pts[i], top, 0.005, 0.004, C(0x7a6a5a), 4); lobed(L, top, V(Math.cos(a), 0, Math.sin(a)), 0.2, U, C(0x2f6a2a), C(0x6a9a3c), rnd, 3, C(0xa6c878)); }
    }
  } else {
    const U = U_OVATE();
    for (let s = 0; s < 5; s++) {
      const a = s * 1.3, st: V3[] = [];
      for (let i = 0; i <= 3; i++) st.push(V(Math.cos(a) * (0.05 + i * 0.07), GROUND + i * 0.16, Math.sin(a) * (0.05 + i * 0.07)));
      tube(L, st, 0.014, 0.008, C(0x6a8a3a), 4);
      for (let i = 0; i < 4; i++) compound(L, st[1 + (i % 3)], V(Math.cos(a + i * 1.7), 0.5, Math.sin(a + i * 1.7)), 0.3, 3, { unit: U, c0: C(0x2a5f24), c1: C(0x56903a), rnd });
    }
    star(L, V(0.05, GROUND + 0.62, 0.03), 5, 0.04, C(0xffffff), C(0xe0d0f0), 0.5, rnd);
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + rnd(), r = 0.18 + rnd() * 0.25;
    const base = col.clone().multiplyScalar(0.9 + rnd() * 0.2);
    ball(F, V(Math.cos(a) * r, GROUND + 0.01, Math.sin(a) * r), sweet ? 0.05 : 0.07, 0.045, sweet ? 0.09 : 0.055, (x, y, z) => mul(base, 0.82 + noise3(x, y, z, 4) * 0.3), V(Math.cos(a), 0.2, Math.sin(a)), PRE2);
  }
}

// ---------- الجذور: جزر / فجل / شوندر / شلغم / لفت ----------
function rootCrop(c: Ctx, o: { kind: 'carrot' | 'radish' | 'beet' | 'turnip'; n: number }) {
  const { L, F, rnd, col } = c;
  const U = o.kind === 'carrot' ? U_NARROW() : blade(1, 0.34, 0.35, 0.8, 0.12, 3);
  for (let k = 0; k < o.n; k++) {
    const a = k * GOLD, r = 0.08 + 0.26 * Math.sqrt(k / o.n), p = V(Math.cos(a) * r, GROUND, Math.sin(a) * r);
    const cnt = o.kind === 'carrot' ? 3 : 4;
    for (let i = 0; i < cnt; i++) {
      const la = a + i * (TAU / cnt) + rnd(), d = V(Math.cos(la) * 0.5, 1, Math.sin(la) * 0.5);
      const size = (o.kind === 'carrot' ? 0.34 : 0.3) * (0.85 + rnd() * 0.3);
      const stalkC = o.kind === 'beet' ? C(0x9a1f3a) : C(0x6a9a3c);
      if (o.kind === 'carrot') compound(L, p, d, size, 5, { unit: U, c0: C(0x3a7a2c), c1: C(0x6aa83e), rnd, petiole: 0.45, stem: stalkC });
      else { const e = p.clone().addScaledVector(d, size * 0.4); limb(L, p, e, 0.01, 0.006, stalkC, 4); L.add(U, frame(e, d.clone().add(V(Math.cos(la) * 0.8, 0, Math.sin(la) * 0.8)), Y, size, size, size), leafCol(o.kind === 'beet' ? C(0x2f5a2a) : C(0x3a7a30), o.kind === 'beet' ? C(0x6a8a4a) : C(0x72a84a), 0.88 + rnd() * 0.24, o.kind === 'beet' ? C(0xb02a4a) : C(0xa6c878))); }
    }
    if (o.kind === 'carrot') ball(F, p.clone().add(V(0, 0.005, 0)), 0.04, 0.02, 0.04, C(0xf07a14));
    else if (o.kind === 'radish') ball(F, p.clone().add(V(0, 0.01, 0)), 0.055, 0.06, 0.055, (_x, y) => mix(mul(col, 0.82), mix(col, C(0xffffff), 0.7), clamp01(-y * 0.8)), undefined, PRE2);
    else if (o.kind === 'beet') ball(F, p.clone().add(V(0, 0.02, 0)), 0.085, 0.075, 0.085, (_x, y) => mix(mul(col, 0.75), mul(col, 1.15), (y + 1) / 2), undefined, PRE2);
    else ball(F, p.clone().add(V(0, 0.02, 0)), 0.085, 0.07, 0.085, (_x, y) => mix(C(0xf4f0f4), mix(C(0x9a5aa8), col, 0.3), sm(-0.1, 0.6, y)), undefined, PRE2);
  }
}

// ---------- الثوميات: بصل / ثوم / كراث ----------
function allium(c: Ctx, kind: 'onion' | 'garlic' | 'leek') {
  const { L, F, rnd, col } = c;
  const flat = blade(1, kind === 'leek' ? 0.07 : 0.04, kind === 'leek' ? 0.45 : 0.3, 0.8, 0.1, 3);
  for (let k = 0; k < 7; k++) {
    const a = k * GOLD, r = 0.07 + 0.27 * Math.sqrt(k / 7), p = V(Math.cos(a) * r, GROUND, Math.sin(a) * r);
    const nL = kind === 'leek' ? 5 : 5;
    for (let i = 0; i < nL; i++) {
      const la = a + i * 1.3 + rnd() * 0.4, len = (kind === 'leek' ? 0.5 : kind === 'garlic' ? 0.42 : 0.5) * (0.75 + rnd() * 0.4);
      const d = V(Math.cos(la) * (0.18 + 0.12 * i), 1, Math.sin(la) * (0.18 + 0.12 * i));
      const base = kind === 'leek' ? p.clone().add(V(0, 0.2, 0)) : p;
      if (kind === 'onion') {
        const e = base.clone().addScaledVector(d.clone().normalize(), len), mid = base.clone().lerp(e, 0.5).add(V(Math.cos(la) * 0.03, 0, Math.sin(la) * 0.03));
        tube(L, [base, mid, e.clone().add(V(Math.cos(la) * 0.08, -0.04, Math.sin(la) * 0.08))], 0.014, 0.003, (_x, y) => mix(C(0x3f7f46), C(0x6aa05a), clamp01(y * 3 + 0.5)), 5);
      } else L.add(flat, frame(base, d, V(Math.cos(la), 0, Math.sin(la)), len, len, len), leafCol(kind === 'leek' ? C(0x2f6a3a) : C(0x3a7a32), kind === 'leek' ? C(0x6a9a7a) : C(0x72a84a), 0.88 + rnd() * 0.24, C(0xa6c878)));
    }
    if (kind === 'leek') limb(F, p.clone().add(V(0, -0.02, 0)), p.clone().add(V(0, 0.24, 0)), 0.03, 0.026, (_x, y) => mix(C(0xf4f4e4), C(0xa6c890), clamp01((y + 0.1) * 3)), 7);
    else if (kind === 'onion') { ball(F, p.clone().add(V(0, 0.04, 0)), 0.075, 0.06, 0.075, (_x, y) => mix(mul(col, 0.8), mul(col, 1.15), (y + 1) / 2), undefined, PRE2); limb(F, p.clone().add(V(0, 0.08, 0)), p.clone().add(V(0.01, 0.15, 0)), 0.014, 0.004, C(0xc9a050), 4); }
    else ball(F, p.clone().add(V(0, 0.04, 0)), 0.055, 0.045, 0.055, (x, y, z) => mix(mul(col, 0.88), mul(col, 1.05), 0.5 + 0.5 * Math.cos(8 * Math.atan2(z, x)) * 0.5 + (y + 1) * 0.1), undefined, PRE2);
  }
}

// ---------- الورقيات: خس / سبانخ / جرجير / سلق ----------
function leafy(c: Ctx, o: { n: number; len: number; wid: number; bend: number; c0: Col; c1: Col; vein?: Col; stalk?: Col; stalkL?: number; ruffle?: boolean; heart?: boolean }) {
  const { L, F, rnd } = c, B = blade(1, o.wid, o.bend, 0.7, 0.2, 3);
  for (let i = 0; i < o.n; i++) {
    const f = i / (o.n - 1), tilt = 1.25 * (1 - f) + 0.18 * f, a = i * GOLD, len = o.len * (1 - 0.4 * f) * (0.9 + rnd() * 0.2);
    const rad = V(Math.cos(a), 0, Math.sin(a)), d = V(rad.x * Math.sin(tilt), Math.cos(tilt), rad.z * Math.sin(tilt));
    let base = V(rad.x * 0.04, GROUND, rad.z * 0.04);
    if (o.stalk) { const e = base.clone().addScaledVector(d, o.stalkL ?? 0.1); limb(L, base, e, 0.014 * (1 - 0.4 * f), 0.008, o.stalk, 5); base = e; }
    const hint = tilt < 0.4 ? rad : Y;
    L.add(B, frame(base, d, hint, len, len, len), leafCol(o.c0, o.c1, 0.88 + rnd() * 0.24, o.vein));
    if (o.ruffle) L.add(B, frame(base, d.clone().applyAxisAngle(Y, (rnd() - 0.5) * 0.7), hint, len * 0.8, len * 0.8, len * 0.8), leafCol(o.c0, o.c1, 0.9 + rnd() * 0.2));
  }
  if (o.heart) for (let i = 0; i < 5; i++) { const a = i * GOLD, d = V(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25); F.add(blade(1, o.wid, 0.5, 0.7, 0.2, 3), frame(V(0, GROUND + 0.01, 0), d, V(Math.cos(a), 0, Math.sin(a)), o.len * 0.5, o.len * 0.5, o.len * 0.5), leafCol(mix(o.c0, C(0xf2f2a0), 0.45), mix(o.c1, C(0xf4f4b8), 0.5), 1)); }
}

// ---------- الأعشاب: بقدونس / كزبرة / شبت / نعناع / ملوخية / كرفس ----------
function herb(c: Ctx, kind: 'parsley' | 'cilantro' | 'dill' | 'mint' | 'molokhia' | 'celery') {
  const { L, F, rnd } = c;
  if (kind === 'dill') {
    const B = blade(1, 0.03, 0.15, 0.9, 0.1, 2);
    for (let s = 0; s < 5; s++) {
      const a = s * 1.3, st: V3[] = []; for (let i = 0; i <= 4; i++) st.push(V(Math.cos(a) * (0.05 + i * 0.012), GROUND + i * 0.14, Math.sin(a) * (0.05 + i * 0.012)));
      tube(L, st, 0.01, 0.005, C(0x7fae52), 4);
      for (let i = 1; i <= 4; i++) for (let k = 0; k < 7; k++) { const la = (k / 7) * TAU + i, d = V(Math.cos(la) * 0.7, 0.45, Math.sin(la) * 0.7); L.add(B, frame(st[i], d, Y, 0.22, 0.22, 0.22), (_x, y) => mix(C(0x4f8a3a), C(0x8fc060), y)); }
      const top = st[4].clone().add(V(0, 0.04, 0));
      for (let k = 0; k < 8; k++) { const la = (k / 8) * TAU, e = top.clone().add(V(Math.cos(la) * 0.08, 0.04, Math.sin(la) * 0.08)); limb(F, top, e, 0.002, 0.002, C(0x9ab04a), 3); ball(F, e, 0.014, 0.01, 0.014, C(0xf0d83a), undefined, PRE0); }
    }
    return;
  }
  if (kind === 'celery') {
    const B = blade(1, 0.3, 0.2, 0.8, 0.15, 2);
    for (let i = 0; i < 9; i++) {
      const f = i / 8, a = i * GOLD, tilt = 0.55 - 0.35 * f, len = 0.5 * (1 - 0.25 * f), rad = V(Math.cos(a), 0, Math.sin(a));
      const d = V(rad.x * Math.sin(tilt), Math.cos(tilt), rad.z * Math.sin(tilt)), s = V(rad.x * 0.04, GROUND, rad.z * 0.04), e = s.clone().addScaledVector(d, len);
      const target = i > 5 ? F : L;
      limb(target, s, e, 0.02, 0.012, (_x, y) => mix(C(0xc8e0a0), C(0x8ac060), clamp01(y * 2 + 0.5)), 5);
      if (i <= 5) for (let k = 0; k < 3; k++) L.add(B, frame(e, d.clone().add(V(Math.cos(a + k - 1) * 0.6, 0.2, Math.sin(a + k - 1) * 0.6)), Y, 0.14, 0.14, 0.14), leafCol(C(0x3a7a30), C(0x72b04a), 0.9 + rnd() * 0.2));
    }
    return;
  }
  if (kind === 'mint' || kind === 'molokhia') {
    const U = kind === 'mint' ? blade(1, 0.45, 0.2, 0.7, 0.2, 2) : blade(1, 0.25, 0.2, 0.75, 0.15, 2);
    const ns = kind === 'mint' ? 8 : 4, H = kind === 'mint' ? 0.4 : 0.65;
    for (let s = 0; s < ns; s++) {
      const a = s * GOLD, lean = kind === 'mint' ? 0.5 : 0.15, st: V3[] = [];
      for (let i = 0; i <= 4; i++) st.push(V(Math.cos(a) * (0.03 + i * 0.045 * lean * 2), GROUND + (H * i) / 4, Math.sin(a) * (0.03 + i * 0.045 * lean * 2)));
      tube(L, st, 0.009, 0.005, kind === 'mint' ? C(0x7a6a5a) : C(0x7a8a4a), 4);
      for (let i = 1; i <= 4; i++) for (const sg of kind === 'mint' ? [-1, 1] : [(i % 2) * 2 - 1]) {
        const la = a + (kind === 'mint' ? (sg > 0 ? 1.57 : -1.57) + i * 0.4 : i * 2.2 + 1.3), d = V(Math.cos(la), 0.4, Math.sin(la)), sz = (kind === 'mint' ? 0.15 : 0.19) * (1 - 0.1 * i);
        L.add(U, frame(st[i], d, Y, sz, sz, sz), leafCol(kind === 'mint' ? C(0x2a7a3a) : C(0x2f6a1f), kind === 'mint' ? C(0x62b060) : C(0x5a9a30), 0.88 + rnd() * 0.24, C(0xa6d080)));
      }
      const tp = st[4].clone();
      for (let k = 0; k < 3; k++) { const la = k * 2.1 + s; L.add(U, frame(tp, V(Math.cos(la) * 0.3, 1, Math.sin(la) * 0.3), Y, 0.1, 0.1, 0.1), leafCol(C(0x4a9a48), C(0x8ad070), 1)); }
    }
    return;
  }
  const U = kind === 'parsley' ? blade(1, 0.5, 0.1, 0.65, 0.4, 2) : blade(1, 0.3, 0.1, 0.65, 0.4, 2);
  for (let i = 0; i < 15; i++) {
    const f = i / 14, a = i * GOLD, tilt = 0.9 - 0.65 * f, rad = V(Math.cos(a), 0, Math.sin(a)), d = V(rad.x * Math.sin(tilt), Math.cos(tilt), rad.z * Math.sin(tilt));
    compound(L, V(rad.x * 0.03, GROUND, rad.z * 0.03), d, (kind === 'parsley' ? 0.24 : 0.28) * (1 - 0.35 * f) * (0.85 + rnd() * 0.3), kind === 'parsley' ? 3 : 2,
      { unit: U, c0: kind === 'parsley' ? C(0x1f5a22) : C(0x3a8a3a), c1: kind === 'parsley' ? C(0x4a9a3a) : C(0x7ac060), rnd, petiole: 0.55, stem: C(0x6a9a46) });
  }
  for (let i = 0; i < 4; i++) { const a = i * 1.7; F.add(U, frame(V(0, GROUND, 0), V(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3), Y, 0.12, 0.12, 0.12), leafCol(C(0x5aa040), C(0xa0d870), 1)); }
}

// ---------- الرؤوس: ملفوف / قرنابيط / بروكلي ----------
function head(c: Ctx, kind: 'cabbage' | 'cauli' | 'broccoli') {
  const { L, F, rnd, col } = c;
  const B = blade(1, kind === 'cabbage' ? 0.62 : 0.28, kind === 'cabbage' ? 0.65 : 0.4, 0.8, 0.2, 3);
  const n = kind === 'cabbage' ? 9 : 8, c0 = kind === 'cabbage' ? C(0x3f7a4a) : kind === 'cauli' ? C(0x4f8a3a) : C(0x3a6a4a), c1 = kind === 'cabbage' ? C(0x82b090) : C(0x78aa58);
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), a = i * GOLD, tilt = (kind === 'cabbage' ? 1.0 : 0.85) - 0.45 * f, rad = V(Math.cos(a), 0, Math.sin(a));
    const len = (kind === 'cabbage' ? 0.42 : 0.4) * (1 - 0.2 * f), d = V(rad.x * Math.sin(tilt), Math.cos(tilt), rad.z * Math.sin(tilt));
    L.add(B, frame(V(rad.x * 0.03, GROUND + 0.04 + 0.05 * f, rad.z * 0.03), d, tilt < 0.9 ? rad : Y, len, len, len), leafCol(c0, c1, 0.88 + rnd() * 0.24, C(0xd8e8c0)));
  }
  if (kind === 'cabbage') {
    ball(F, V(0, GROUND + 0.15, 0), 0.17, 0.15, 0.17, (x, y, z) => { const v = 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 5 + y * 7); return mix(C(0x9ac08a), C(0xdaecc8), v * 0.6 + (y + 1) * 0.15); }, undefined, PRE2);
  } else if (kind === 'cauli') {
    ball(F, V(0, GROUND + 0.14, 0), 0.13, 0.1, 0.13, C(0xe4e4cc), undefined, PRE2);
    for (let i = 0; i < 16; i++) { const a = i * GOLD, r = 0.1 * Math.sqrt(i / 16), y = 0.1 - r * 0.6; ball(F, V(Math.cos(a) * r * 1.2, GROUND + 0.14 + y * 0.8, Math.sin(a) * r * 1.2), 0.045, 0.04, 0.045, (_x, yy) => mix(C(0xf0eedc), C(0xfffff0), (yy + 1) / 2), undefined, PRE1); }
  } else {
    limb(F, V(0, GROUND, 0), V(0, GROUND + 0.18, 0), 0.035, 0.025, C(0x7aa850), 6);
    for (let i = 0; i < 26; i++) {
      const a = i * GOLD, r = 0.13 * Math.sqrt(i / 26), y = 0.18 + 0.12 * Math.sqrt(1 - Math.pow(r / 0.15, 2));
      ball(F, V(Math.cos(a) * r, GROUND + y, Math.sin(a) * r), 0.05, 0.045, 0.05, (_x, yy) => mix(C(0x1f5a30), C(0x4f9040), (yy + 1) / 2 * 0.8 + rnd() * 0.2), undefined, PRE1);
    }
  }
  void col;
}

// ---------- الخرشوف / الهليون / الفطر ----------
function artichoke(c: Ctx) {
  const { L, F, rnd } = c, U = blade(1, 0.2, 0.3, 0.85, 0.2, 3);
  for (let i = 0; i < 9; i++) { const a = i * GOLD, d = V(Math.cos(a) * 0.8, 0.65, Math.sin(a) * 0.8); compound(L, V(0, GROUND, 0), d, 0.62 * (0.8 + rnd() * 0.3), 4, { unit: U, c0: C(0x4a6a40), c1: C(0x9db88a), rnd, petiole: 0.3, vein: C(0xdce8cc) }); }
  const st = [V(0, GROUND, 0), V(0.02, GROUND + 0.5, 0), V(0.05, GROUND + 0.95, 0.03)];
  tube(L, st, 0.025, 0.014, C(0x6d8b4a), 5);
  const B = blade(1, 0.35, 0.45, 0.8, 0.15, 2);
  for (const [p, s] of [[st[2], 1], [V(0.2, GROUND + 0.72, -0.05), 0.8]] as [V3, number][]) {
    ball(F, p.clone().add(V(0, 0.07 * s, 0)), 0.08 * s, 0.08 * s, 0.08 * s, C(0x7a9a56), undefined, PRE2);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + r * 0.4, d = V(Math.cos(a) * (0.9 - r * 0.2), 0.7 + r * 0.5, Math.sin(a) * (0.9 - r * 0.2)); F.add(B, frame(p.clone().add(V(0, 0.02 + r * 0.04, 0)).multiplyScalar(1), d, Y, 0.12 * s, 0.12 * s, 0.12 * s), (_x, y) => mix(C(0x5a7a46), mix(C(0x8aa86a), C(0x8a5a8a), 0.25), y)); }
  }
}
function asparagus(c: Ctx) {
  const { L, F, rnd } = c, B = blade(1, 0.04, 0.2, 0.9, 0.1, 2);
  for (let s = 0; s < 6; s++) {
    const a = s * GOLD, r = 0.12 + 0.12 * rnd(), p = V(Math.cos(a) * r, GROUND, Math.sin(a) * r);
    const st = [p, p.clone().add(V(Math.cos(a) * 0.06, 0.4, Math.sin(a) * 0.06)), p.clone().add(V(Math.cos(a) * 0.12, 0.8, Math.sin(a) * 0.12))];
    tube(L, st, 0.008, 0.004, C(0x7aa040), 4);
    for (let i = 1; i <= 2; i++) for (let k = 0; k < 9; k++) { const la = (k / 9) * TAU + i, d = V(Math.cos(la) * 0.8, 0.5, Math.sin(la) * 0.8); L.add(B, frame(st[i], d, Y, 0.26, 0.26, 0.26), (_x, y) => mix(C(0x5a9a3a), C(0xa0d070), y)); }
  }
  for (let s = 0; s < 6; s++) {
    const a = s * 1.1 + 0.5, p = V(Math.cos(a) * 0.33, GROUND, Math.sin(a) * 0.33), t = p.clone().add(V(0, 0.3, 0));
    limb(F, p, t, 0.016, 0.012, (_x, y) => mix(C(0x6a9a40), C(0x9ac060), clamp01(y * 2)), 6);
    ball(F, t.clone().add(V(0, 0.02, 0)), 0.014, 0.036, 0.014, C(0x6a5a7a), undefined, PRE1);
  }
  void rnd;
}
function mushroom(c: Ctx) {
  const { F, rnd } = c, capG = deformed((x, y, z) => [x, Math.max(0, y) * 0.75, z], 2);
  for (let k = 0; k < 8; k++) {
    const a = k * GOLD, r = 0.05 + 0.3 * Math.sqrt(k / 8), s = 0.65 + rnd() * 0.7, p = V(Math.cos(a) * r, GROUND, Math.sin(a) * r), h = 0.09 * s;
    limb(F, p, p.clone().add(V(0.01, h, 0)), 0.018 * s, 0.013 * s, C(0xf0e8e0), 6);
    F.add(capG, new THREE.Matrix4().compose(p.clone().add(V(0.01, h * 0.9, 0)), new THREE.Quaternion(), V(0.06 * s, 0.07 * s, 0.06 * s)), (x, y, z) => mix(C(0xc9b8a6), C(0xefe6dc), clamp01(0.4 + y * 0.5 + noise3(x, y, z) * 0.1)), 'smooth');
  }
}

// ---------- احتياط: نبتة عامة ----------
function generic(c: Ctx) {
  const { L, rnd } = c, U = U_OVATE();
  for (let i = 0; i < 12; i++) { const a = i * GOLD; compound(L, V(0, GROUND, 0), V(Math.cos(a), 0.7, Math.sin(a)), 0.5, 3, { unit: U, c0: C(0x2f6a2a), c1: C(0x62a040), rnd }); }
}

// ---------------------------------------------------------------------------
//  اختيار الشكل حسب اسم الخضرة
// ---------------------------------------------------------------------------
function dispatch(c: Ctx) {
  const n = c.def.name.replace(/^ال/, ''), col = c.col;
  const has = (s: string) => n.includes(s);
  if (has('طماطم')) return tomato(c);
  if (has('خيار المر')) return cucurbit(c, { fruit: 'bitter', n: 4, leaf: 0.28 });
  if (has('خيار')) return cucurbit(c, { fruit: 'cuc', n: 5, leaf: 0.3 });
  if (has('فقوس')) return cucurbit(c, { fruit: 'long', n: 4, leaf: 0.3 });
  if (has('كوسة')) return cucurbit(c, { fruit: 'zuc', n: 4, leaf: 0.34 });
  if (has('قرع')) return cucurbit(c, { fruit: 'gourd', n: 2, leaf: 0.34 });
  if (has('يقطين')) return cucurbit(c, { fruit: 'pumpkin', n: 2, leaf: 0.36 });
  if (has('رقي')) return cucurbit(c, { fruit: 'melon', n: 2, leaf: 0.36 });
  if (has('باذنجان')) return eggplant(c);
  if (has('فلفل')) return pepper(c, has('حار'));
  if (has('بامية')) return okra(c);
  if (has('باقلاء')) return legume(c, { pod: 0.16, rad: 0.022, climb: false, n: 6, leaf: 0.3, curve: 0.2 });
  if (has('لوبيا')) return legume(c, { pod: 0.3, rad: 0.008, climb: true, n: 9, leaf: 0.22, curve: 0.1 });
  if (has('فاصوليا')) return legume(c, { pod: 0.18, rad: 0.011, climb: true, n: 10, leaf: 0.22, curve: 0.2 });
  if (has('بازلاء')) return legume(c, { pod: 0.07, rad: 0.015, climb: true, n: 10, leaf: 0.18, curve: 0.3 });
  if (has('ذرة')) return corn(c);
  if (has('بطاطا الحلوة') || has('بطاطا حلوة')) return potato(c, true);
  if (has('بطاطا')) return potato(c, false);
  if (has('جزر')) return rootCrop(c, { kind: 'carrot', n: 8 });
  if (has('فجل')) return rootCrop(c, { kind: 'radish', n: 9 });
  if (has('شوندر')) return rootCrop(c, { kind: 'beet', n: 6 });
  if (has('شلغم') || has('لفت')) return rootCrop(c, { kind: 'turnip', n: 6 });
  if (has('بصل')) return allium(c, 'onion');
  if (has('ثوم')) return allium(c, 'garlic');
  if (has('كراث')) return allium(c, 'leek');
  if (has('خس')) return leafy(c, { n: 26, len: 0.26, wid: 0.5, bend: 0.5, c0: C(0x5a9a36), c1: mix(col, C(0xd0ec90), 0.4), vein: C(0xe8f4c0), ruffle: true, heart: true });
  if (has('سبانخ')) return leafy(c, { n: 16, len: 0.24, wid: 0.34, bend: 0.4, c0: C(0x1f5a2a), c1: C(0x3f8a3a), stalk: C(0x7aa850), stalkL: 0.08, heart: true });
  if (has('جرجير')) return herb(c, 'cilantro');
  if (has('سلق')) return leafy(c, { n: 10, len: 0.4, wid: 0.34, bend: 0.5, c0: C(0x3a7a3a), c1: C(0x6aa85a), vein: C(0xf0f0e0), stalk: C(0xf0f0dc), stalkL: 0.16, heart: true });
  if (has('بقدونس')) return herb(c, 'parsley');
  if (has('كزبرة')) return herb(c, 'cilantro');
  if (has('شبت')) return herb(c, 'dill');
  if (has('نعناع')) return herb(c, 'mint');
  if (has('ملوخية')) return herb(c, 'molokhia');
  if (has('كرفس')) return herb(c, 'celery');
  if (has('ملفوف')) return head(c, 'cabbage');
  if (has('قرنابيط')) return head(c, 'cauli');
  if (has('بروكلي')) return head(c, 'broccoli');
  if (has('خرشوف')) return artichoke(c);
  if (has('هليون')) return asparagus(c);
  if (has('فطر')) return mushroom(c);
  return generic(c);
}

const vegCache = new Map<string, { L: THREE.BufferGeometry | null; F: THREE.BufferGeometry | null; K: THREE.BufferGeometry | null }>();
/** يبني مجسم الخضرة: foliage (يتحول لون الجفاف) + fruit (يختفي عند الحصاد) + prop (سناد/قصب). يرجع null عند الفشل فيستعمل farm.ts الشكل القديم */
export function buildVeg(def: CropDef) {
  try {
    let g = vegCache.get(def.id);
    if (!g) {
      const ctx: Ctx = { L: new Part(), F: new Part(), K: new Part(), rnd: rngOf(hash(def.id)), col: C(def.color ?? 0x66aa44), def };
      dispatch(ctx);
      g = { L: ctx.L.build(), F: ctx.F.build(), K: ctx.K.build() };
      vegCache.set(def.id, g);
    }
    const out: { foliage?: THREE.Mesh; fruit?: THREE.Mesh; prop?: THREE.Mesh } = {};
    if (g.L) { out.foliage = new THREE.Mesh(g.L, VEG_LEAF_MAT); out.foliage.userData.mat = VEG_LEAF_MAT; }
    if (g.F) out.fruit = new THREE.Mesh(g.F, VEG_FRUIT_MAT);
    if (g.K) out.prop = new THREE.Mesh(g.K, VEG_PROP_MAT);
    for (const m of Object.values(out)) m.castShadow = false;
    return out;
  } catch (e) {
    console.warn('crops: فشل بناء الخضرة، نستعمل الشكل البسيط', def.id, e);
    return null;
  }
}
