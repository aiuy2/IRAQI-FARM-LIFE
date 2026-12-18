// ============================================================================
//  مجسمات الورد والزهور والنباتات العطرية — أشكال واقعية مبنية بالكود (بدون صور)
//  كل صنف له تركيبه النباتي الحقيقي: بتلات متراصة بالتسلسل الحلزوني (الورد)،
//  أوراق مركبة مسننة وأشواك، أقراص وبتلات (الأقحوان/عباد الشمس)، كؤوس (التوليب)،
//  أبواق (البتونيا)، سنابل (اللافندر/الجلاديولس)... الخ.
//  كل نبتة تنضم بمجسم واحد (Mesh) وبمادة واحدة، والمجسم يتشارك بين كل النباتات من نفس الصنف
//  حتى تبقى اللعبة خفيفة على الهواتف.
// ============================================================================
import * as THREE from 'three';
import { addTranslucency } from './trees';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CropDef } from '../config';

type Col = THREE.Color;
const col = (h: number) => new THREE.Color(h);
const mix = (a: Col, b: Col, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const mul = (a: Col, k: number) => a.clone().multiplyScalar(k);
const Y = new THREE.Vector3(0, 1, 0);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, GOLD = 2.399963;

function rngOf(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** مصفوفة: موضع + دوران حول Y (az) ثم ميلان للخارج (pitch) + حجم */
const xf = (p: THREE.Vector3, az = 0, pitch = 0, s = 1) =>
  new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, az, 0, 'YXZ')), v3(s, s, s));
/** مصفوفة: محور Y المحلي يتجه إلى dir */
const aim = (p: THREE.Vector3, dir: THREE.Vector3, roll = 0, s = 1) => {
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize());
  q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, roll));
  return new THREE.Matrix4().compose(p, q, v3(s, s, s));
};

// ---------------------------------------------------------------------------
//  أداة التجميع: كل الأجزاء تنضم بمجسم واحد بألوان رؤوس (vertex colors)
// ---------------------------------------------------------------------------
class B {
  parts: THREE.BufferGeometry[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private get m() { return this.stack[this.stack.length - 1]; }
  at(m: THREE.Matrix4, fn: () => void) { this.stack.push(this.m.clone().multiply(m)); fn(); this.stack.pop(); }
  add(g: THREE.BufferGeometry, local?: THREE.Matrix4, color?: Col) {
    const geo = g.index ? g.toNonIndexed() : g.clone();
    geo.deleteAttribute('uv');
    if (local) geo.applyMatrix4(local);
    geo.applyMatrix4(this.m);
    if (!geo.getAttribute('color')) {
      const n = geo.getAttribute('position').count, c = color ?? col(0xff00ff), arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    this.parts.push(geo);
  }
}
interface Ctx { b: B; rnd: () => number; c: Col }

function paint(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => Col) {
  const p = g.getAttribute('position'), arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = fn(p.getX(i), p.getY(i), p.getZ(i)); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// ---------------------------------------------------------------------------
//  البتلة / الورقة: شبكة منحنية (قاعدة ضيقة، أعرض نقطة قرب الرأس، تقوّس، تجعيد، تسنين)
//  القاعدة عند (0,0,0) وتمتد على +Y. bend>0 = تنحني للداخل (نحو -Z)، bend<0 = تنقلب للخارج
// ---------------------------------------------------------------------------
interface PetalO {
  len: number; wid: number; c0: Col; c1: Col;
  bend?: number; cross?: number; ruf?: number; fold?: number; serr?: number;
  exp?: number; pw?: number; sw?: number; sh?: number; edge?: Col; twist?: number;
}
function petal(o: PetalO) {
  const sw = o.sw ?? 2, sh = o.sh ?? 3, bend = o.bend ?? 0;
  const pos: number[] = [], cols: number[] = [], idx: number[] = [];
  for (let j = 0; j <= sh; j++) {
    const t = j / sh;
    let wd = (o.wid / 2) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, o.exp ?? 1.3))), o.pw ?? 0.5);
    if (o.serr) wd *= 1 + o.serr * Math.sin(t * 46);
    const a = bend * t, R = Math.abs(bend) > 1e-3 ? o.len / bend : 0;
    const y = R ? R * Math.sin(a) : o.len * t;
    const z0 = R ? -R * (1 - Math.cos(a)) : 0;
    const base = mix(o.c0, o.c1, t);
    for (let i = 0; i <= sw; i++) {
      const u = (i / sw) * 2 - 1, x = u * wd;
      let z = z0 - (o.cross ?? 0) * u * u * wd - (o.fold ?? 0) * Math.abs(u) * wd;
      if (o.ruf) z += o.ruf * Math.sin(u * 6 + t * 5) * t * t * wd;
      const tw = o.twist ? o.twist * t * u * wd : 0;
      pos.push(x, y + tw, z);
      const c = o.edge ? mix(base, o.edge, Math.abs(u) * t * 0.8) : mul(base, 1 - 0.1 * Math.abs(u));
      cols.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
    const a = j * (sw + 1) + i, bb = a + 1, c = a + sw + 1, d = c + 1;
    idx.push(a, c, bb, bb, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

const stemTube = (b: B, curve: THREE.CatmullRomCurve3, r: number, c: Col, seg = 6) =>
  b.add(new THREE.TubeGeometry(curve, seg, r, 5, false), undefined, c);

// ألوان النبات
const LEAF0 = col(0x2a5e27), LEAF1 = col(0x4f9a3d), LEAFD = col(0x1d4a24), LEAFL = col(0x6bb04a);
const SAGE0 = col(0x6f8f6b), SAGE1 = col(0x9bb59a), STEMC = col(0x4f7a33), STEMD = col(0x5b6b2c), WOOD = col(0x6d5a3a);
const SEPAL = col(0x3f7a35), YELLOW = col(0xf2c230), POLLEN = col(0xe8a317);

// ---------------------------------------------------------------------------
//  أوراق
// ---------------------------------------------------------------------------
const leafSimple = (o: Partial<PetalO> & { len: number; wid: number }, c0 = LEAF0, c1 = LEAF1) => (x: Ctx) =>
  x.b.add(petal({ bend: -0.35, fold: 0.25, exp: 1.0, pw: 0.6, sw: 2, sh: 4, ...o, c0, c1 }));

/** ورقة مركبة ريشية (الورد، الياسمين، القطيفة...) */
const leafCompound = (o: { pairs: number; len: number; ll: number; lw: number; serr?: number; fold?: number; c0?: Col; c1?: Col; term?: boolean }) => (x: Ctx) => {
  const { b } = x, c0 = o.c0 ?? LEAF0, c1 = o.c1 ?? LEAF1;
  b.add(new THREE.CylinderGeometry(0.004, 0.006, o.len, 4), xf(v3(0, o.len / 2, 0)), STEMC);
  const lf = (s: number) => petal({ len: o.ll * s, wid: o.lw * s, c0, c1, serr: o.serr ?? 0.05, fold: o.fold ?? 0.3, bend: -0.25, exp: 1.0, pw: 0.6, sw: 2, sh: 4 });
  for (let k = 0; k < o.pairs; k++) {
    const y = o.len * (0.3 + 0.6 * (k / Math.max(1, o.pairs - 1 || 1))), s = 1 - 0.18 * (k / o.pairs);
    b.add(lf(s), xf(v3(0, y, 0), 1.25, 1.0));
    b.add(lf(s), xf(v3(0, y, 0), -1.25, 1.0));
  }
  if (o.term !== false) b.add(lf(1.1), xf(v3(0, o.len, 0), 0, 0.25));
};

const leafNeedle = (len: number, c0 = col(0x35603a), c1 = col(0x5f8a55)) => (x: Ctx) => {
  for (let i = 0; i < 4; i++) x.b.add(petal({ len, wid: 0.018, c0, c1, sw: 1, sh: 2, exp: 0.9, pw: 0.5, bend: -0.1 }), xf(v3(), i * 1.57 + 0.4, 0.55 + 0.1 * (i % 2)));
};

// ---------------------------------------------------------------------------
//  الورود: بتلات متراصة بتسلسل حلزوني (زاوية 137.5°) من القلب إلى الخارج
// ---------------------------------------------------------------------------
interface Layered {
  n: number; R: number; open: number; w: number; inner: Col; outer: Col; tip?: Col;
  bendIn?: number; curlOut?: number; ruf?: number; serr?: number; exp?: number; pw?: number;
  sw?: number; sh?: number; stamens?: boolean; lenK?: number; cross?: number; lift?: number;
}
function layered(x: Ctx, o: Layered) {
  const { b, rnd } = x;
  for (let i = 0; i < o.n; i++) {
    const t = o.n > 1 ? i / (o.n - 1) : 1;
    const az = i * GOLD + rnd() * 0.18;
    const len = o.R * (o.lenK ?? 1) * (0.48 + 0.64 * Math.pow(t, 0.75));
    const wid = len * o.w * (0.9 + 0.35 * t);
    const pitch = 0.05 + o.open * 1.35 * Math.pow(t, 1.15);
    const bend = (o.bendIn ?? 1.0) * (1 - t * 0.6) - (t > 0.7 ? (t - 0.7) * 3.2 * (o.curlOut ?? 1) * o.open : 0);
    const r0 = o.R * (0.03 + 0.3 * t * o.open + 0.05 * t);
    const y0 = o.R * (o.lift ?? 0.1) * (1 - t);
    const base = mix(o.inner, o.outer, Math.pow(t, 0.6)), k = 0.94 + rnd() * 0.12;
    b.add(petal({
      len, wid, bend, cross: o.cross ?? 0.3, ruf: o.ruf, serr: o.serr, exp: o.exp ?? 1.3, pw: o.pw ?? 0.5,
      c0: mul(mul(base, 0.8), k), c1: mul(mix(base, o.tip ?? base, 0.6), k * 1.04), sw: o.sw ?? 2, sh: o.sh ?? 3
    }), xf(v3(Math.sin(az) * r0, y0, Math.cos(az) * r0), az, pitch));
  }
  if (o.stamens) {   // الورد البلدي المفتوح: تظهر الأسدية الصفراء بالقلب
    for (let i = 0; i < 14; i++) {
      const a = i * GOLD, r = o.R * 0.14 * Math.sqrt((i + 1) / 14);
      b.add(new THREE.SphereGeometry(o.R * 0.022, 4, 3), xf(v3(Math.sin(a) * r, o.R * 0.12, Math.cos(a) * r)), POLLEN);
    }
  }
}

/** كأس الوردة + السبلات الخضراء تحت الزهرة */
function calyx(x: Ctx, R: number) {
  const { b } = x;
  b.add(new THREE.SphereGeometry(R * 0.2, 6, 4), xf(v3(0, -R * 0.12, 0)).scale(v3(1, 1.2, 1)), SEPAL);
  for (let i = 0; i < 5; i++)
    b.add(petal({ len: R * 0.75, wid: R * 0.14, c0: SEPAL, c1: mul(SEPAL, 1.2), bend: 0.35, exp: 0.9, pw: 0.5, sw: 1, sh: 3, serr: 0.15 }), xf(v3(0, -R * 0.1, 0), i * (TAU / 5) + 0.3, 1.95));
}

interface RoseP {
  n: number; R: number; open: number; w: number; inner: Col; outer: Col; tip?: Col;
  blooms: number; buds: number; canes: number; h: number; spread: number;
  bendIn?: number; curlOut?: number; ruf?: number; stamens?: boolean; climbing?: boolean;
  leafK?: number; leaves?: number; cane?: Col; lenK?: number; lift?: number; sw?: number; sh?: number;
}
function roseBush(x: Ctx, p: RoseP) {
  const { b, rnd } = x;
  const leafFn = leafCompound({ pairs: 2, len: 0.12 * (p.leafK ?? 1), ll: 0.08 * (p.leafK ?? 1), lw: 0.05 * (p.leafK ?? 1), serr: 0.1, c0: LEAFD, c1: LEAF1 });
  let placed = 0;
  for (let k = 0; k < p.canes; k++) {
    const a = (k / p.canes) * TAU + rnd() * 0.5;
    const sp = p.spread * (0.55 + 0.5 * rnd()), top = v3(Math.cos(a) * sp, p.h * (0.82 + 0.3 * rnd()), Math.sin(a) * sp);
    const base = v3(Math.cos(a) * 0.03, 0.15, Math.sin(a) * 0.03);
    const mid = base.clone().lerp(top, 0.5).add(v3(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06 + (rnd() - 0.5) * 0.08));
    const curve = new THREE.CatmullRomCurve3([base, mid, top]);
    stemTube(b, curve, p.climbing ? 0.012 : 0.018, p.cane ?? STEMD);
    // أشواك
    for (let j = 1; j <= 5; j++) {
      const t = j / 6, pt = curve.getPoint(t), side = rnd() * TAU;
      b.add(new THREE.ConeGeometry(0.011, 0.034, 4), aim(pt, v3(Math.cos(side), -0.15, Math.sin(side))), col(0x7a3b2a));
    }
    // أوراق مركبة على طول الساق
    const nl = p.leaves ?? 5;
    for (let j = 1; j <= nl; j++) {
      const t = 0.18 + 0.78 * (j / (nl + 1)), pt = curve.getPoint(t);
      b.at(xf(pt, j * GOLD + a, 1.05 + 0.25 * rnd()), () => leafFn(x));
      placed++;
    }
    // الزهرة بنهاية الساق
    const tan = curve.getTangent(1).normalize().add(v3(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35));
    const bloomsHere = k < p.blooms ? 1 : 0;
    if (bloomsHere) b.at(aim(top, tan, rnd() * TAU), () => { calyx(x, p.R); layered(x, { ...p, stamens: p.stamens }); });
    else b.at(aim(top, tan, rnd() * TAU), () => { calyx(x, p.R * 0.6); layered(x, { ...p, n: 7, R: p.R * 0.5, open: 0.05, stamens: false }); });
  }
  // براعم جانبية صغيرة + زهور إضافية على أفرع قصيرة
  const extra = Math.max(0, p.blooms - p.canes) + p.buds;
  for (let k = 0; k < extra; k++) {
    const a = rnd() * TAU, r = 0.1 + rnd() * p.spread * 0.9, h = p.h * (0.45 + 0.4 * rnd());
    const base = v3(Math.cos(a) * 0.05, 0.15, Math.sin(a) * 0.05), top = v3(Math.cos(a) * r, h, Math.sin(a) * r);
    const curve = new THREE.CatmullRomCurve3([base, base.clone().lerp(top, 0.55).add(v3(0, 0.04, 0)), top]);
    stemTube(b, curve, 0.011, STEMC);
    const isBloom = k < Math.max(0, p.blooms - p.canes), tan = curve.getTangent(1).normalize().add(v3(Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3));
    b.at(aim(top, tan, rnd() * TAU), () => {
      if (isBloom) { calyx(x, p.R * 0.9); layered(x, { ...p, R: p.R * 0.9, stamens: p.stamens }); }
      else { calyx(x, p.R * 0.55); layered(x, { ...p, n: 8, R: p.R * 0.5, open: 0.04, stamens: false }); }   // برعم مغلق
    });
    const pt = curve.getPoint(0.5);
    b.at(xf(pt, a + 1, 1.1), () => leafFn(x));
  }
  void placed;
}

const ROSE_STYLES: Record<string, (c: Col) => RoseP> = {
  mini: c => ({ n: 22, R: 0.062, open: 0.7, w: 0.95, inner: mul(c, 0.8), outer: c, tip: mix(c, col(0xffffff), 0.25), blooms: 9, buds: 3, canes: 6, h: 0.62, spread: 0.36, leafK: 0.65, leaves: 4, lenK: 1, lift: 0.1 }),
  baladi: c => ({ n: 13, R: 0.105, open: 1.0, w: 1.15, inner: mix(c, col(0xffd1e0), 0.15), outer: mix(c, col(0xffb3cc), 0.25), tip: mix(c, col(0xffffff), 0.3), blooms: 7, buds: 3, canes: 5, h: 0.85, spread: 0.45, stamens: true, bendIn: 0.55, ruf: 0.3, lift: 0.04 }),
  climbing: c => ({ n: 18, R: 0.072, open: 0.75, w: 1.05, inner: mul(c, 0.85), outer: c, tip: mix(c, col(0xffffff), 0.2), blooms: 10, buds: 3, canes: 6, h: 1.25, spread: 0.5, climbing: true, leaves: 6, ruf: 0.2 }),
  red: c => ({ n: 32, R: 0.115, open: 0.5, w: 1.0, inner: mul(c, 0.55), outer: c, tip: mix(c, col(0x8a0f1a), 0.3), blooms: 5, buds: 2, canes: 5, h: 0.95, spread: 0.42, bendIn: 1.05, curlOut: 1.2 }),
  pink: c => ({ n: 30, R: 0.112, open: 0.58, w: 1.0, inner: mul(c, 0.78), outer: c, tip: mix(c, col(0xffffff), 0.35), blooms: 5, buds: 2, canes: 5, h: 0.95, spread: 0.42, bendIn: 1.0, curlOut: 1.2 }),
  yellow: c => ({ n: 30, R: 0.112, open: 0.62, w: 1.0, inner: mix(c, col(0xe08a10), 0.4), outer: c, tip: mix(c, col(0xfff3a0), 0.4), blooms: 5, buds: 2, canes: 5, h: 0.95, spread: 0.42, bendIn: 1.0, curlOut: 1.2 }),
  orange: c => ({ n: 30, R: 0.112, open: 0.6, w: 1.0, inner: mix(c, col(0xd94010), 0.55), outer: c, tip: mix(c, col(0xffd070), 0.4), blooms: 5, buds: 2, canes: 5, h: 0.95, spread: 0.42, bendIn: 1.0, curlOut: 1.2 }),
  white: c => ({ n: 30, R: 0.112, open: 0.6, w: 1.0, inner: mix(c, col(0xe6efc8), 0.7), outer: mix(c, col(0xffffff), 0.5), tip: col(0xffffff), blooms: 5, buds: 2, canes: 5, h: 0.95, spread: 0.42, bendIn: 1.0, curlOut: 1.2 }),
  damask: c => ({ n: 48, R: 0.115, open: 0.95, w: 1.05, inner: mix(c, col(0xff9fc0), 0.5), outer: mix(c, col(0xff7fa8), 0.2), tip: mix(c, col(0xffffff), 0.3), blooms: 6, buds: 3, canes: 6, h: 1.0, spread: 0.5, bendIn: 0.75, ruf: 0.35, curlOut: 0.8, leaves: 6, leafK: 1.1 }),
  '3d': c => ({ n: 60, R: 0.135, open: 0.5, w: 0.98, inner: mul(c, 0.5), outer: c, tip: mix(c, col(0xff5050), 0.2), blooms: 4, buds: 2, canes: 5, h: 1.0, spread: 0.42, bendIn: 1.1, curlOut: 1.0, sw: 3, sh: 4, lift: 0.16 })
};

// ---------------------------------------------------------------------------
//  الزهور: رسامو الأزهار الأساسية
// ---------------------------------------------------------------------------
function dome(r: number, h: number, cIn: Col, cOut: Col, spiral = false) {
  const g = new THREE.SphereGeometry(r, 14, 4, 0, TAU, 0, Math.PI / 2);
  g.scale(1, h / r, 1);
  return paint(g, (x, _y, z) => {
    const rr = Math.hypot(x, z) / r, ang = Math.atan2(z, x);
    const k = spiral ? 0.82 + 0.18 * Math.sin(ang * 13 + rr * 22) : 1;
    return mul(mix(cIn, cOut, Math.pow(rr, 1.5)), k);
  });
}

interface DaisyO {
  n: number; rows: number; len: number; wid: number; pitch: number; discR: number; disc: Col; disc2?: Col;
  c0: Col; c1: Col; droop?: number; spiral?: boolean; ruf?: number; serr?: number; bracts?: boolean; discH?: number; pitchStep?: number;
}
function daisy(x: Ctx, o: DaisyO) {
  const { b, rnd } = x;
  for (let r = 0; r < o.rows; r++) for (let i = 0; i < o.n; i++) {
    const az = (i / o.n) * TAU + r * (TAU / o.n / 2) + (rnd() - 0.5) * 0.08;
    const s = 1 - r * 0.1 + (rnd() - 0.5) * 0.08;
    b.add(petal({
      len: o.len * s, wid: o.wid, c0: mul(o.c0, 1 - r * 0.07), c1: o.c1, bend: -(o.droop ?? 0.2), cross: 0.25, ruf: o.ruf, serr: o.serr,
      exp: 1.1, pw: 0.5, sw: 2, sh: 3
    }), xf(v3(Math.sin(az) * o.discR * 0.8, r * 0.004, Math.cos(az) * o.discR * 0.8), az, o.pitch + r * (o.pitchStep ?? 0.12) + (rnd() - 0.5) * 0.1));
  }
  b.add(dome(o.discR, o.discH ?? o.discR * 0.5, o.disc, o.disc2 ?? mul(o.disc, 0.8), o.spiral), xf(v3(0, 0.002, 0)));
  if (o.bracts) for (let i = 0; i < 14; i++)
    b.add(petal({ len: o.discR * 1.5, wid: o.discR * 0.5, c0: SEPAL, c1: mul(SEPAL, 1.1), bend: -0.3, sw: 1, sh: 2, exp: 0.9 }), xf(v3(0, -0.01, 0), i * (TAU / 14), 2.1));
}

function cupFlower(x: Ctx, o: { n: number; len: number; wid: number; pitch: number; bend: number; c0: Col; c1: Col; edge?: Col }) {
  const { b, rnd } = x;
  for (let i = 0; i < o.n; i++) {
    const inner = i >= o.n / 2, az = (i % (o.n / 2)) * (TAU / (o.n / 2)) + (inner ? TAU / o.n : 0);
    b.add(petal({
      len: o.len * (inner ? 0.95 : 1), wid: o.wid * (inner ? 0.95 : 1), c0: o.c0, c1: o.c1, edge: o.edge, bend: o.bend, cross: 0.55, exp: 1.2, pw: 0.45, sw: 2, sh: 4
    }), xf(v3(Math.sin(az) * 0.012, 0, Math.cos(az) * 0.012), az, o.pitch + (inner ? -0.04 : 0.03) + rnd() * 0.04));
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    b.add(new THREE.CylinderGeometry(0.003, 0.003, o.len * 0.5, 3), xf(v3(Math.sin(a) * 0.01, o.len * 0.26, Math.cos(a) * 0.01)), col(0xefe6c0));
    b.add(new THREE.SphereGeometry(0.008, 4, 3), xf(v3(Math.sin(a) * 0.01, o.len * 0.5, Math.cos(a) * 0.01)), col(0x2b2320));
  }
}

function starFlower(x: Ctx, o: {
  n: number; len: number; wid: number; pitch: number; bend?: number; c0: Col; c1: Col; tube?: { len: number; r: number; c: Col };
  stamens?: number; corona?: { len: number; r: number; c0: Col; c1: Col }; layers?: number; ruf?: number; sw?: number; sh?: number;
}) {
  const { b } = x;
  const layers = o.layers ?? 1;
  for (let l = 0; l < layers; l++) for (let i = 0; i < o.n; i++) {
    const az = (i / o.n) * TAU + l * (TAU / o.n / 2);
    b.add(petal({
      len: o.len * (1 - l * 0.15), wid: o.wid, c0: o.c0, c1: o.c1, bend: o.bend ?? -0.2, cross: 0.2, ruf: o.ruf, exp: 1.2, pw: 0.5, sw: o.sw ?? 2, sh: o.sh ?? 3
    }), xf(v3(0, l * 0.004, 0), az, o.pitch - l * 0.12));
  }
  if (o.tube) b.add(new THREE.CylinderGeometry(o.tube.r, o.tube.r * 0.7, o.tube.len, 6, 1, true), xf(v3(0, -o.tube.len / 2, 0)), o.tube.c);
  if (o.corona) b.add(paint(new THREE.CylinderGeometry(o.corona.r * 1.25, o.corona.r * 0.8, o.corona.len, 10, 1, true), (_x, y) => mix(o.corona!.c0, o.corona!.c1, (y + o.corona!.len / 2) / o.corona!.len)), xf(v3(0, o.corona.len / 2, 0)));
  for (let i = 0; i < (o.stamens ?? 0); i++) {
    const a = (i / (o.stamens ?? 1)) * TAU, tilt = 0.28;
    b.add(new THREE.CylinderGeometry(0.0025, 0.0025, o.len * 0.85, 3), xf(v3(0, 0, 0), a, tilt).multiply(xf(v3(0, o.len * 0.42, 0))), col(0xe9e4b0));
    b.add(new THREE.SphereGeometry(0.007, 4, 3), xf(v3(0, 0, 0), a, tilt).multiply(xf(v3(0, o.len * 0.85, 0))), col(0x8a3a10));
  }
}

function funnelFlower(x: Ctx, o: { h: number; R: number; lobes: number; throat: Col; rim: Col; ruf?: number; vein?: Col; tube?: Col }) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.008, 0), new THREE.Vector2(0.012, o.h * 0.4), new THREE.Vector2(o.R * 0.35, o.h * 0.75), new THREE.Vector2(o.R * 0.75, o.h * 0.93), new THREE.Vector2(o.R, o.h)];
  const g = new THREE.LatheGeometry(pts, 16);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), pz = p.getZ(i), py = p.getY(i), th = Math.atan2(pz, px), t = py / o.h;
    if (t > 0.9) { const k = 1 + 0.1 * Math.cos(th * o.lobes); p.setX(i, px * k); p.setZ(i, pz * k); p.setY(i, py + (o.ruf ?? 0.012) * Math.sin(th * o.lobes * 2)); }
  }
  g.computeVertexNormals();
  paint(g, (px, py, pz) => {
    const t = py / o.h, th = Math.atan2(pz, px);
    const base = mix(o.throat, o.rim, Math.pow(t, 1.4));
    return o.vein ? mix(base, o.vein, 0.25 * Math.pow(Math.abs(Math.cos(th * o.lobes * 0.5)), 8) * t) : base;
  });
  x.b.add(g);
  for (let i = 0; i < 4; i++) x.b.add(new THREE.SphereGeometry(0.006, 4, 3), xf(v3(Math.sin(i * 1.6) * 0.012, o.h * 0.7, Math.cos(i * 1.6) * 0.012)), col(0xf4e7a0));
}

function hibiscus(x: Ctx, o: { R: number; eye: Col; c1: Col; c2: Col; ruf?: number; column?: Col; n?: number }) {
  const { b } = x, n = o.n ?? 5;
  for (let i = 0; i < n; i++)
    b.add(petal({ len: o.R, wid: o.R * 1.15, c0: o.eye, c1: o.c1, edge: o.c2, bend: 0.25, cross: 0.25, ruf: o.ruf ?? 0.35, exp: 1.1, pw: 0.6, sw: 3, sh: 4, twist: 0.05 }),
      xf(v3(0, 0, 0), i * (TAU / n) + 0.2, 1.0 + (i % 2) * 0.05));
  b.add(new THREE.CylinderGeometry(0.008, 0.01, o.R * 0.95, 5), xf(v3(0, o.R * 0.45, 0), 0, 0).multiply(new THREE.Matrix4().makeRotationX(0.12)), o.column ?? o.c2);
  for (let i = 0; i < 7; i++) {
    const a = i * GOLD, y = o.R * (0.6 + 0.08 * (i % 3));
    b.add(new THREE.SphereGeometry(0.0085, 4, 3), xf(v3(Math.sin(a) * 0.022, y, Math.cos(a) * 0.022 + 0.05)), YELLOW);
  }
  b.add(new THREE.SphereGeometry(0.011, 5, 4), xf(v3(0, o.R * 0.97, 0.11)), col(0xc0183a));
}

function irisFlower(x: Ctx, o: { c0: Col; c1: Col; fall: Col; beard: Col }) {
  const { b } = x;
  for (let i = 0; i < 3; i++)
    b.add(petal({ len: 0.17, wid: 0.095, c0: o.c0, c1: o.c1, bend: 0.5, cross: 0.4, ruf: 0.2, exp: 1.0, pw: 0.55, sw: 2, sh: 4 }), xf(v3(0, 0, 0), i * (TAU / 3) + 0.5, 0.2));
  for (let i = 0; i < 3; i++) {
    const az = i * (TAU / 3);
    b.add(petal({ len: 0.18, wid: 0.105, c0: mix(o.fall, col(0xffffff), 0.4), c1: o.fall, bend: -0.5, cross: 0.15, ruf: 0.3, exp: 1.0, pw: 0.55, sw: 2, sh: 4 }), xf(v3(0, 0.01, 0), az, 1.3));
    b.add(new THREE.BoxGeometry(0.014, 0.012, 0.09), xf(v3(Math.sin(az) * 0.045, 0.03, Math.cos(az) * 0.045), az, 0), o.beard);
  }
}

function orchidFlower(x: Ctx, o: { sepal: Col; petal: Col; lip: Col }) {
  const { b } = x;
  const sp = (az: number, len: number, wid: number, c: Col, pitch = 1.25) => b.add(petal({ len, wid, c0: mul(c, 0.85), c1: c, bend: 0.2, cross: 0.2, exp: 0.9, pw: 0.5, sw: 2, sh: 4 }), xf(v3(), az, pitch));
  sp(0, 0.12, 0.075, o.sepal, 1.0); sp(2.4, 0.11, 0.07, o.sepal); sp(-2.4, 0.11, 0.07, o.sepal);
  sp(1.45, 0.125, 0.15, o.petal, 1.25); sp(-1.45, 0.125, 0.15, o.petal, 1.25);
  b.add(petal({ len: 0.075, wid: 0.06, c0: mix(o.lip, col(0xffffff), 0.3), c1: o.lip, bend: -0.5, exp: 0.8, pw: 0.6, sw: 2, sh: 3 }), xf(v3(0, 0, 0.01), Math.PI, 1.15));
  b.add(new THREE.SphereGeometry(0.014, 5, 4), xf(v3(0, 0.012, 0.015)), col(0xfff2c8));
}

/** يرسم زهرة على طول محور (سنبلة): كل زهيرة محورها +Y المحلي ومائلة للخارج */
function spikeAlong(x: Ctx, o: { len: number; n: number; stalk: Col; floret: (x: Ctx, t: number, i: number) => void; shrink?: number; oneSided?: boolean; pitch?: number; whorl?: number; start?: number }) {
  const { b } = x;
  b.add(new THREE.CylinderGeometry(0.006, 0.009, o.len, 5), xf(v3(0, o.len / 2, 0)), o.stalk);
  for (let i = 0; i < o.n; i++) {
    const t = i / Math.max(1, o.n - 1), y = o.len * ((o.start ?? 0.05) + (1 - (o.start ?? 0.05)) * t), w = o.whorl ?? 1;
    for (let k = 0; k < w; k++) {
      const az = o.oneSided ? (i % 2 ? 0.45 : -0.45) + (k * 0.3) : i * GOLD + (k / w) * TAU;
      const s = 1 - (o.shrink ?? 0.4) * t * t;
      b.at(xf(v3(0, y, 0), az, o.pitch ?? 1.15, s), () => o.floret(x, t, i));
    }
  }
}

// ---------------------------------------------------------------------------
//  هيكل النبتة: سيقان + أوراق + زهور بالنهايات
// ---------------------------------------------------------------------------
interface BushO {
  stems: number; h: number; spread: number; hv?: number; stemR?: number; stemCol?: Col;
  leaf?: (x: Ctx) => void; leaves?: number; leafT0?: number; opposite?: boolean;
  bloom: (x: Ctx, i: number) => void; lean?: number;
  basal?: (x: Ctx) => void; nBasal?: number; basalPitch?: number; basalR?: number;
  side?: number; woody?: boolean;
}
function bushy(x: Ctx, o: BushO) {
  const { b, rnd } = x;
  const nStems = o.stems >= 4 ? Math.ceil(o.stems * 1.3) : o.stems;   // نباتات أكثف وأغنى
  o = { ...o, nBasal: o.nBasal ? Math.ceil(o.nBasal * 1.25) : o.nBasal };
  for (let i = 0; i < (o.nBasal ?? 0); i++) {
    const az = (i / (o.nBasal ?? 1)) * TAU + rnd() * 0.4;
    b.at(xf(v3(Math.sin(az) * (o.basalR ?? 0.03), 0.14, Math.cos(az) * (o.basalR ?? 0.03)), az, (o.basalPitch ?? 0.9) + (rnd() - 0.5) * 0.3), () => o.basal!(x));
  }
  for (let k = 0; k < nStems; k++) {
    const a = (k / nStems) * TAU + rnd() * 0.6;
    const sp = o.spread * (0.4 + 0.7 * rnd()), h = o.h * (1 - (o.hv ?? 0.25) * rnd());
    const base = v3(Math.cos(a) * 0.03, 0.14, Math.sin(a) * 0.03), top = v3(Math.cos(a) * sp, h, Math.sin(a) * sp);
    const curve = new THREE.CatmullRomCurve3([base, base.clone().lerp(top, 0.5).add(v3(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04)), top]);
    stemTube(b, curve, o.stemR ?? 0.012, o.stemCol ?? STEMC);
    if (o.leaf) {
      const nl = o.leaves ?? 5;
      for (let j = 0; j < nl; j++) {
        const t = (o.leafT0 ?? 0.15) + (0.92 - (o.leafT0 ?? 0.15)) * (j / Math.max(1, nl - 1)), pt = curve.getPoint(t);
        const az = o.opposite ? a + Math.PI / 2 + (j % 2) * 0.35 : j * GOLD + a, pitch = 1.0 + (rnd() - 0.5) * 0.3, sc = 1 - 0.35 * t;
        b.at(xf(pt, az, pitch, sc), () => o.leaf!(x));
        if (o.opposite) b.at(xf(pt, az + Math.PI, pitch, sc), () => o.leaf!(x));
      }
    }
    const tan = curve.getTangent(1).normalize().add(v3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(o.lean ?? 0.25));
    b.at(aim(top, tan, rnd() * TAU), () => o.bloom(x, k));
    for (let s = 0; s < (o.side ?? 0); s++) {
      const t = 0.5 + 0.18 * s, pt = curve.getPoint(t), sa = a + (s % 2 ? 1 : -1) * 1.2, end = pt.clone().add(v3(Math.cos(sa) * 0.13, 0.14, Math.sin(sa) * 0.13));
      stemTube(b, new THREE.CatmullRomCurve3([pt, pt.clone().lerp(end, 0.5).add(v3(0, 0.03, 0)), end]), (o.stemR ?? 0.012) * 0.7, o.stemCol ?? STEMC, 4);
      b.at(aim(end, end.clone().sub(pt).add(v3(0, 0.3, 0)), rnd() * TAU, 0.85), () => o.bloom(x, k + 10 + s));
    }
  }
}

// ---------------------------------------------------------------------------
//  وصفة كل صنف زهرة / نبتة عطرية (بالاسم العربي المعتمد بالمتجر)
// ---------------------------------------------------------------------------
type Maker = (x: Ctx) => void;
const white = col(0xffffff);

const lanceLeaf = (len: number, wid: number, c0 = LEAF0, c1 = LEAF1, extra: Partial<PetalO> = {}) => leafSimple({ len, wid, ...extra }, c0, c1);
const cutLeaf = leafCompound({ pairs: 4, len: 0.16, ll: 0.075, lw: 0.022, serr: 0.15, fold: 0.15 });   // أوراق مقطّعة ناعمة

const FLOWERS: Record<string, Maker> = {
  // ---- العائلة المركّبة (أقراص وبتلات) ----
  'القطيفة': x => bushy(x, {
    stems: 6, h: 0.62, spread: 0.32, leaf: cutLeaf, leaves: 5, side: 1, lean: 0.3,
    bloom: x2 => layered(x2, { n: 46, R: 0.075, open: 0.95, w: 0.7, inner: col(0xf0a800), outer: x.c, tip: mix(x.c, col(0xffc233), 0.5), bendIn: 0.35, ruf: 0.6, curlOut: 0.4, lift: 0.2 })
  }),
  'الأقحوان': x => bushy(x, {
    stems: 8, h: 0.6, spread: 0.3, leaf: cutLeaf, leaves: 4, lean: 0.3, side: 1,
    bloom: x2 => daisy(x2, { n: 22, rows: 1, len: 0.075, wid: 0.022, pitch: 1.5, discR: 0.032, disc: col(0xf4c20d), disc2: col(0xe0a000), c0: white, c1: col(0xf2f2ee), droop: 0.1 })
  }),
  'زهرة الآذريون': x => bushy(x, {
    stems: 6, h: 0.55, spread: 0.3, leaf: lanceLeaf(0.14, 0.04, LEAF0, LEAFL), leaves: 5, lean: 0.3, side: 1,
    bloom: x2 => daisy(x2, { n: 26, rows: 2, len: 0.07, wid: 0.02, pitch: 1.4, discR: 0.03, disc: col(0x8a4a10), disc2: col(0xd57a10), c0: mix(x.c, col(0xff8c00), 0.4), c1: col(0xffc233), droop: 0.12 })
  }),
  'الزينيا': x => bushy(x, {
    stems: 5, h: 0.78, spread: 0.26, leaf: lanceLeaf(0.15, 0.075, LEAF0, LEAF1, { fold: 0.15 }), leaves: 5, opposite: true, lean: 0.2, hv: 0.35,
    bloom: x2 => daisy(x2, { n: 14, rows: 4, len: 0.09, wid: 0.045, pitch: 1.35, pitchStep: 0.05, discR: 0.03, disc: col(0xd8a010), disc2: col(0xb86a10), c0: mul(x.c, 0.85), c1: mix(x.c, white, 0.2), droop: 0.15, ruf: 0.2 })
  }),
  'زهرة القرنفل الهندي': x => bushy(x, {
    stems: 7, h: 0.5, spread: 0.3, leaf: cutLeaf, leaves: 5, lean: 0.3, side: 1,
    bloom: x2 => layered(x2, { n: 40, R: 0.06, open: 0.9, w: 0.75, inner: mix(x.c, col(0x5a1a00), 0.45), outer: x.c, tip: col(0xffb300), bendIn: 0.3, ruf: 0.5, curlOut: 0.4, lift: 0.2 })
  }),
  'عباد الشمس': x => bushy(x, {
    stems: 1, h: 1.15, spread: 0.0, hv: 0.0, stemR: 0.03, leaf: lanceLeaf(0.2, 0.17, LEAF0, LEAF1, { exp: 0.75, pw: 0.7, serr: 0.06, bend: -0.5, fold: 0.15 }), leaves: 6, lean: 0.0,
    bloom: x2 => { x2.b.at(xf(v3(0, 0, 0.0), 0, 0.5), () => daisy(x2, { n: 34, rows: 2, len: 0.12, wid: 0.04, pitch: 1.3, discR: 0.1, disc: col(0x3b2412), disc2: col(0x7a5a18), c0: col(0xe69a00), c1: col(0xffd01a), droop: 0.2, spiral: true, bracts: true, discH: 0.03 })); }
  }),
  'دوار الشمس': x => bushy(x, {
    stems: 3, h: 0.85, spread: 0.2, hv: 0.3, stemR: 0.02, leaf: lanceLeaf(0.14, 0.12, LEAF0, LEAF1, { exp: 0.75, pw: 0.7, serr: 0.06, bend: -0.5 }), leaves: 5, lean: 0.15,
    bloom: x2 => { x2.b.at(xf(v3(), 0, 0.45), () => daisy(x2, { n: 24, rows: 2, len: 0.085, wid: 0.032, pitch: 1.3, discR: 0.065, disc: col(0x4a2a12), disc2: col(0x8a6a1a), c0: col(0xf0b000), c1: col(0xffd84a), droop: 0.2, spiral: true, bracts: true, discH: 0.022 })); }
  }),
  'الجربيرا': x => bushy(x, {
    stems: 4, h: 0.62, spread: 0.2, hv: 0.2, stemR: 0.009, lean: 0.1, nBasal: 8, basalPitch: 1.15, basalR: 0.06,
    basal: leafSimple({ len: 0.26, wid: 0.1, serr: 0.18, bend: -0.55, fold: 0.2, exp: 0.9, pw: 0.7 }, LEAF0, LEAF1),
    bloom: x2 => daisy(x2, { n: 26, rows: 2, len: 0.11, wid: 0.028, pitch: 1.45, discR: 0.04, disc: col(0x2a1a14), disc2: col(0x6a5a20), c0: mul(x.c, 0.9), c1: mix(x.c, col(0xffe0a0), 0.3), droop: 0.08, pitchStep: 0.1 })
  }),
  'الداليا': x => bushy(x, {
    stems: 4, h: 0.78, spread: 0.26, leaf: leafCompound({ pairs: 2, len: 0.14, ll: 0.1, lw: 0.06, serr: 0.1 }), leaves: 5, opposite: true, lean: 0.2, hv: 0.3,
    bloom: x2 => layered(x2, { n: 64, R: 0.1, open: 0.8, w: 0.45, inner: mul(x.c, 0.6), outer: x.c, tip: mix(x.c, col(0xffa0c8), 0.4), bendIn: 0.35, curlOut: 0.5, exp: 1.0, pw: 0.45, sw: 2, sh: 3, lift: 0.3, lenK: 1.05 })
  }),

  // ---- الأبواق ----
  'البيتونيا': x => bushy(x, {
    stems: 7, h: 0.4, spread: 0.36, leaf: lanceLeaf(0.07, 0.045, col(0x3a7a35), col(0x6aa84a), { exp: 0.8 }), leaves: 5, lean: 0.8, hv: 0.4, side: 1,
    bloom: x2 => funnelFlower(x2, { h: 0.09, R: 0.07, lobes: 5, throat: mix(x.c, col(0x2a0a3a), 0.7), rim: x.c, vein: mix(x.c, col(0x300040), 0.6) })
  }),
  'زهرة البتونيا المتدلية': x => bushy(x, {
    stems: 9, h: 0.3, spread: 0.5, leaf: lanceLeaf(0.06, 0.04, col(0x3a7a35), col(0x6aa84a), { exp: 0.8 }), leaves: 5, lean: 1.2, hv: 0.3, side: 1,
    bloom: x2 => funnelFlower(x2, { h: 0.075, R: 0.06, lobes: 5, throat: mix(x.c, col(0xffffff), 0.5), rim: x.c, vein: mix(x.c, col(0x200030), 0.5) })
  }),
  'زهرة الدفلى': x => bushy(x, {
    stems: 5, h: 0.95, spread: 0.3, leaf: lanceLeaf(0.2, 0.04, LEAFD, LEAF1, { exp: 0.9, pw: 0.5, fold: 0.15, bend: -0.2 }), leaves: 7, opposite: true, lean: 0.2, side: 1,
    bloom: x2 => { starFlower(x2, { n: 5, len: 0.065, wid: 0.075, pitch: 1.3, bend: -0.1, c0: mix(x.c, white, 0.35), c1: x.c, ruf: 0.2, tube: { len: 0.07, r: 0.012, c: mul(x.c, 0.8) } }); starFlower(x2, { n: 5, len: 0.025, wid: 0.02, pitch: 1.0, c0: mix(x.c, white, 0.6), c1: mix(x.c, white, 0.4) }); }
  }),
  'زهرة الكركديه': x => bushy(x, {
    stems: 4, h: 0.95, spread: 0.3, stemCol: col(0x8a3a3a), stemR: 0.016, leaf: lanceLeaf(0.17, 0.13, LEAF0, LEAF1, { exp: 0.8, pw: 0.7, serr: 0.1, fold: 0.2 }), leaves: 5, lean: 0.4, side: 1,
    bloom: x2 => { x2.b.at(xf(v3(), 0, 0.55), () => hibiscus(x2, { R: 0.11, eye: col(0x500010), c1: x.c, c2: mix(x.c, col(0xff5050), 0.3) })); }
  }),
  'الفريزيا': x => bushy(x, {
    stems: 4, h: 0.7, spread: 0.2, stemR: 0.007, nBasal: 7, basalPitch: 0.35, basalR: 0.03,
    basal: leafSimple({ len: 0.4, wid: 0.03, bend: -0.55, exp: 0.9, pw: 0.5, fold: 0.1 }, LEAF0, LEAFL),
    bloom: x2 => spikeAlong(x2, { len: 0.13, n: 5, stalk: STEMC, oneSided: true, shrink: 0.5, pitch: 1.2, floret: x3 => funnelFlower(x3, { h: 0.06, R: 0.034, lobes: 6, throat: mix(x.c, col(0xffffff), 0.5), rim: x.c }) })
  }),

  // ---- الأكواب والنجوم ----
  'التوليب': x => bushy(x, {
    stems: 4, h: 0.62, spread: 0.1, stemR: 0.013, hv: 0.2, nBasal: 4, basalPitch: 0.5, basalR: 0.03,
    basal: leafSimple({ len: 0.4, wid: 0.1, bend: -0.5, exp: 0.9, pw: 0.45, fold: 0.1 }, col(0x3a7a4a), col(0x7ab07a)),
    bloom: x2 => cupFlower(x2, { n: 6, len: 0.15, wid: 0.1, pitch: 0.2, bend: 0.65, c0: mul(x.c, 0.8), c1: x.c, edge: mix(x.c, col(0xffe0a0), 0.4) })
  }),
  'الليليوم': x => bushy(x, {
    stems: 3, h: 0.95, spread: 0.1, stemR: 0.013, hv: 0.15, leaf: lanceLeaf(0.17, 0.035, LEAF0, LEAF1, { fold: 0.1, bend: -0.3 }), leaves: 9, leafT0: 0.1, lean: 0.1,
    bloom: x2 => { x2.b.at(xf(v3(), 0, 0.5), () => starFlower(x2, { n: 6, len: 0.15, wid: 0.065, pitch: 1.0, bend: -0.55, c0: mix(x.c, col(0xd8e8b0), 0.4), c1: mix(x.c, white, 0.5), stamens: 6 })); }
  }),
  'النرجس': x => bushy(x, {
    stems: 5, h: 0.5, spread: 0.12, stemR: 0.008, nBasal: 6, basalPitch: 0.3, basalR: 0.03,
    basal: leafSimple({ len: 0.38, wid: 0.035, bend: -0.45, exp: 0.9, pw: 0.45, fold: 0.1 }, LEAF0, LEAFL),
    bloom: x2 => { x2.b.at(xf(v3(), 0, 1.15), () => starFlower(x2, { n: 6, len: 0.085, wid: 0.065, pitch: 1.5, bend: -0.1, c0: mix(x.c, white, 0.5), c1: mix(x.c, white, 0.2), corona: { len: 0.04, r: 0.026, c0: col(0xf3c32a), c1: col(0xe8851a) }, tube: { len: 0.08, r: 0.012, c: col(0x9ac060) } })); }
  }),
  'الفل': x => bushy(x, {
    stems: 6, h: 0.7, spread: 0.3, stemR: 0.01, leaf: lanceLeaf(0.09, 0.065, LEAFD, LEAF1, { exp: 0.8, pw: 0.6, fold: 0.1 }), leaves: 7, opposite: true, lean: 0.4, side: 1,
    bloom: x2 => { layered(x2, { n: 24, R: 0.04, open: 0.8, w: 0.9, inner: col(0xfdfbe8), outer: mix(x.c, white, 0.5), tip: white, bendIn: 0.4, curlOut: 0.5, ruf: 0.1, lift: 0.1 }); x2.b.add(new THREE.CylinderGeometry(0.008, 0.01, 0.05, 5), xf(v3(0, -0.025, 0)), col(0x9ac060)); }
  }),
  'الياسمين': x => bushy(x, {
    stems: 6, h: 0.8, spread: 0.35, stemR: 0.008, stemCol: col(0x4a7a30), leaf: leafCompound({ pairs: 3, len: 0.1, ll: 0.045, lw: 0.028, serr: 0.02, fold: 0.1 }), leaves: 6, opposite: true, lean: 0.5, side: 2,
    bloom: x2 => starFlower(x2, { n: 5, len: 0.06, wid: 0.032, pitch: 1.35, bend: -0.15, c0: mix(x.c, white, 0.3), c1: white, tube: { len: 0.09, r: 0.007, c: col(0xe9dfd0) }, sw: 1, sh: 3 })
  }),
  'القرنفل': x => bushy(x, {
    stems: 6, h: 0.65, spread: 0.2, stemR: 0.007, stemCol: col(0x6f9a74), nBasal: 5, basalPitch: 0.5, basalR: 0.03,
    basal: leafSimple({ len: 0.28, wid: 0.02, bend: -0.3, exp: 0.9, pw: 0.5 }, col(0x5f8a6a), col(0x8fb89a)),
    leaf: leafSimple({ len: 0.11, wid: 0.016, bend: -0.2, exp: 0.9, pw: 0.5 }, col(0x5f8a6a), col(0x8fb89a)), leaves: 6, opposite: true, lean: 0.2,
    bloom: x2 => { x2.b.add(new THREE.CylinderGeometry(0.018, 0.012, 0.07, 6, 1, true), xf(v3(0, -0.02, 0)), col(0x6f9a5a)); layered(x2, { n: 34, R: 0.062, open: 0.85, w: 0.7, inner: mul(x.c, 0.75), outer: x.c, tip: mix(x.c, white, 0.35), bendIn: 0.4, serr: 0.55, ruf: 0.5, curlOut: 0.4, lift: 0.2 }); }
  }),
  'زهرة المنثور': x => bushy(x, {
    stems: 4, h: 0.65, spread: 0.12, stemR: 0.011, nBasal: 8, basalPitch: 0.95, basalR: 0.04,
    basal: leafSimple({ len: 0.2, wid: 0.045, bend: -0.4, exp: 0.9, pw: 0.5, serr: 0.1 }, col(0x7a9a7a), col(0xa6c0a6)),
    bloom: x2 => spikeAlong(x2, { len: 0.2, n: 12, stalk: col(0x6f9a5a), shrink: 0.5, pitch: 1.25, whorl: 2, floret: x3 => starFlower(x3, { n: 4, len: 0.04, wid: 0.032, pitch: 1.45, c0: mix(x.c, white, 0.2), c1: mix(x.c, white, 0.5), sw: 1, sh: 2 }) })
  }),
  'البنفسج': x => bushy(x, {
    stems: 8, h: 0.2, spread: 0.3, stemR: 0.005, lean: 1.4, hv: 0.3, nBasal: 8, basalPitch: 0.95, basalR: 0.04,
    basal: x2 => { x2.b.add(petal({ len: 0.11, wid: 0.12, c0: LEAFD, c1: LEAF1, exp: 0.55, pw: 0.7, bend: -0.25, fold: 0.2, serr: 0.04, sw: 3, sh: 4 })); },
    bloom: x2 => { x2.b.at(xf(v3(), 0, 1.0), () => {
      const p = (az: number, len: number, wid: number, c: Col) => x2.b.add(petal({ len, wid, c0: mul(c, 0.75), c1: c, bend: 0.1, cross: 0.1, exp: 0.8, pw: 0.5, sw: 2, sh: 3 }), xf(v3(), az, 1.3));
      p(0.5, 0.045, 0.045, x.c); p(-0.5, 0.045, 0.045, x.c); p(1.6, 0.045, 0.04, x.c); p(-1.6, 0.045, 0.04, x.c); p(Math.PI, 0.05, 0.055, mix(x.c, white, 0.2));
      x2.b.add(new THREE.SphereGeometry(0.008, 4, 3), xf(v3(0, 0.005, 0)), YELLOW);
    }); }
  }),
  'الجوري الصغير': x => roseBush(x, ROSE_STYLES.mini(x.c)),
  'الكاميليا': x => bushy(x, {
    stems: 5, h: 0.75, spread: 0.3, stemR: 0.014, stemCol: col(0x6a5a3a), leaf: lanceLeaf(0.13, 0.07, col(0x1a4a20), col(0x3a7a30), { exp: 0.9, pw: 0.6, serr: 0.08, fold: 0.15 }), leaves: 7, lean: 0.3, side: 1,
    bloom: x2 => { layered(x2, { n: 26, R: 0.075, open: 0.95, w: 1.0, inner: mix(x.c, col(0xffffff), 0.4), outer: x.c, tip: mix(x.c, white, 0.4), bendIn: 0.3, ruf: 0.12, curlOut: 0.2, lift: 0.04 });
      for (let i = 0; i < 16; i++) { const a = i * GOLD, r = 0.02 * Math.sqrt((i + 1) / 16); x2.b.add(new THREE.SphereGeometry(0.006, 4, 3), xf(v3(Math.sin(a) * r, 0.015, Math.cos(a) * r)), YELLOW); } }
  }),
  'زهرة الجلاديولس': x => bushy(x, {
    stems: 3, h: 0.9, spread: 0.1, stemR: 0.011, nBasal: 6, basalPitch: 0.2, basalR: 0.03,
    basal: leafSimple({ len: 0.55, wid: 0.045, bend: -0.25, exp: 0.9, pw: 0.45, fold: 0.15 }, col(0x2a6a30), col(0x5aa050)),
    bloom: x2 => spikeAlong(x2, { len: 0.34, n: 9, stalk: STEMC, oneSided: true, shrink: 0.7, pitch: 1.2, start: 0.0, floret: x3 => starFlower(x3, { n: 6, len: 0.08, wid: 0.05, pitch: 0.95, bend: -0.25, c0: mul(x.c, 0.85), c1: mix(x.c, col(0xffb0a0), 0.3), tube: { len: 0.04, r: 0.01, c: mul(x.c, 0.8) }, sw: 1, sh: 3 }) })
  }),
  'الزنبق': x => bushy(x, {
    stems: 3, h: 0.75, spread: 0.12, stemR: 0.01, nBasal: 7, basalPitch: 0.2, basalR: 0.03,
    basal: leafSimple({ len: 0.5, wid: 0.04, bend: -0.2, exp: 0.9, pw: 0.45, fold: 0.15 }, col(0x3a7a40), col(0x70a860)),
    bloom: x2 => irisFlower(x2, { c0: mul(x.c, 0.85), c1: mix(x.c, white, 0.2), fall: mix(x.c, col(0x6a2a8a), 0.5), beard: YELLOW })
  }),
  'الغاردينيا': x => bushy(x, {
    stems: 5, h: 0.7, spread: 0.3, stemR: 0.012, stemCol: col(0x5a5a30), leaf: lanceLeaf(0.12, 0.065, col(0x153f1c), col(0x3a7a30), { exp: 0.9, pw: 0.6, fold: 0.1 }), leaves: 8, opposite: true, lean: 0.3, side: 1,
    bloom: x2 => layered(x2, { n: 26, R: 0.068, open: 0.8, w: 1.0, inner: col(0xf3ecc8), outer: mix(x.c, white, 0.5), tip: white, bendIn: 0.55, ruf: 0.2, curlOut: 0.6, lift: 0.08 })
  }),
  'الأوركيد': x => bushy(x, {
    stems: 1, h: 0.62, spread: 0.0, stemR: 0.007, hv: 0, lean: 0.9, nBasal: 5, basalPitch: 1.1, basalR: 0.04,
    basal: leafSimple({ len: 0.3, wid: 0.11, bend: -0.7, exp: 0.9, pw: 0.5, fold: 0.1 }, col(0x1f5a28), col(0x3f8a3a)),
    bloom: x2 => spikeAlong(x2, { len: 0.2, n: 4, stalk: col(0x6a8a50), shrink: 0.5, pitch: 1.55, start: 0.1, floret: x3 => { x3.b.at(xf(v3(), 0, 0), () => x3.b.at(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.3), () => orchidFlower(x3, { sepal: mix(x.c, white, 0.5), petal: mix(x.c, white, 0.35), lip: mix(x.c, col(0x700070), 0.5) }))); } })
  })
};

const HERBS: Record<string, Maker> = {
  'النعناع المزهر': x => bushy(x, {
    stems: 8, h: 0.62, spread: 0.2, stemCol: col(0x7a5a6a), stemR: 0.008, leaf: lanceLeaf(0.1, 0.065, col(0x2a6a30), col(0x5aa048), { exp: 0.85, pw: 0.6, serr: 0.12, fold: 0.3, bend: -0.2 }), leaves: 6, opposite: true, lean: 0.1,
    bloom: x2 => spikeAlong(x2, { len: 0.12, n: 3, stalk: col(0x7a5a6a), whorl: 5, shrink: 0.3, pitch: 1.2, floret: x3 => starFlower(x3, { n: 4, len: 0.02, wid: 0.016, pitch: 1.3, c0: mix(x.c, col(0xd8b0e8), 0.6), c1: mix(x.c, col(0xe8d0f0), 0.6), sw: 1, sh: 2 }) })
  }),
  'الريحان': x => bushy(x, {
    stems: 6, h: 0.58, spread: 0.2, stemR: 0.009, leaf: lanceLeaf(0.12, 0.085, col(0x206a28), col(0x4aa840), { exp: 0.8, pw: 0.65, fold: 0.4, bend: -0.45, serr: 0.03, sw: 3, sh: 4 }), leaves: 6, opposite: true, lean: 0.1,
    bloom: x2 => spikeAlong(x2, { len: 0.14, n: 4, stalk: STEMC, whorl: 4, shrink: 0.25, pitch: 1.2, floret: x3 => starFlower(x3, { n: 4, len: 0.022, wid: 0.018, pitch: 1.3, c0: col(0xf1f1ea), c1: white, sw: 1, sh: 2 }) })
  }),
  'المردقوش': x => bushy(x, {
    stems: 10, h: 0.45, spread: 0.25, stemR: 0.007, stemCol: col(0x8a7a5a), leaf: lanceLeaf(0.06, 0.045, SAGE0, SAGE1, { exp: 0.7, pw: 0.7, fold: 0.15 }), leaves: 6, opposite: true, lean: 0.3, side: 1,
    bloom: x2 => { for (let i = 0; i < 3; i++) { const a = i * 2.1; x2.b.add(dome(0.026, 0.03, col(0x6a8a5a), col(0x8aa878)), xf(v3(Math.sin(a) * 0.03, 0.0, Math.cos(a) * 0.03))); for (let k = 0; k < 4; k++) x2.b.add(new THREE.SphereGeometry(0.008, 4, 3), xf(v3(Math.sin(a + k) * 0.032, 0.02, Math.cos(a + k) * 0.032)), mix(x.c, white, 0.7)); } }
  }),
  'الزعتر المزهر': x => bushy(x, {
    stems: 14, h: 0.22, spread: 0.42, stemCol: col(0x6a5a3a), stemR: 0.005, leaf: lanceLeaf(0.035, 0.025, col(0x3a5a34), col(0x6a8a5a), { exp: 0.8 }), leaves: 5, opposite: true, lean: 0.9, hv: 0.5,
    bloom: x2 => { for (let i = 0; i < 6; i++) { const a = i * GOLD; x2.b.at(xf(v3(Math.sin(a) * 0.022, 0.012, Math.cos(a) * 0.022), a, 1.1), () => starFlower(x2, { n: 4, len: 0.022, wid: 0.015, pitch: 1.2, c0: col(0xe8a8c8), c1: col(0xf6d0e4), sw: 1, sh: 2 })); } }
  }),
  'ورد الساعة': x => bushy(x, {
    stems: 6, h: 0.5, spread: 0.3, stemR: 0.008, leaf: lanceLeaf(0.1, 0.07, col(0x2a6a30), col(0x5aa048), { exp: 0.8, serr: 0.18, fold: 0.15 }), leaves: 5, lean: 0.5, side: 1,
    bloom: x2 => { x2.b.at(xf(v3(), 0, 0.5), () => hibiscus(x2, { R: 0.055, eye: col(0x4a0a3a), c1: mix(x.c, col(0xfff0c0), 0.5), c2: mix(x.c, col(0xfff6d8), 0.6), ruf: 0.2, column: col(0xe9c040) })); }
  }),
  'الميرمية': x => bushy(x, {
    stems: 7, h: 0.55, spread: 0.22, stemR: 0.009, stemCol: col(0x8a8a6a), nBasal: 6, basalPitch: 1.0, basalR: 0.04,
    basal: leafSimple({ len: 0.16, wid: 0.075, exp: 0.8, pw: 0.65, bend: -0.4, fold: 0.3, serr: 0.08, sw: 3, sh: 4 }, SAGE0, SAGE1),
    leaf: leafSimple({ len: 0.11, wid: 0.05, exp: 0.8, pw: 0.65, bend: -0.3, fold: 0.3, serr: 0.08 }, SAGE0, SAGE1), leaves: 4, opposite: true, lean: 0.1,
    bloom: x2 => spikeAlong(x2, { len: 0.2, n: 5, stalk: col(0x8a8a7a), whorl: 3, shrink: 0.2, pitch: 1.1, floret: x3 => funnelFlower(x3, { h: 0.045, R: 0.02, lobes: 2, throat: mix(x.c, col(0x302060), 0.4), rim: x.c }) })
  }),
  'إكليل الجبل': x => bushy(x, {
    stems: 9, h: 0.8, spread: 0.24, stemCol: col(0x6d5a3a), stemR: 0.009, leaf: leafNeedle(0.075), leaves: 11, leafT0: 0.12, lean: 0.1, side: 0,
    bloom: x2 => { for (let i = 0; i < 4; i++) { const a = i * 1.6; x2.b.at(xf(v3(Math.sin(a) * 0.01, -0.02 * i, Math.cos(a) * 0.01), a, 1.1), () => starFlower(x2, { n: 3, len: 0.028, wid: 0.02, pitch: 1.25, c0: col(0x7aa0d8), c1: col(0xb0c8ec), sw: 1, sh: 2 })); } }
  }),
  'الفل العربي': x => bushy(x, {
    stems: 6, h: 0.65, spread: 0.3, stemR: 0.01, leaf: lanceLeaf(0.085, 0.065, LEAFD, LEAF1, { exp: 0.8, pw: 0.6, fold: 0.1 }), leaves: 7, opposite: true, lean: 0.4, side: 1,
    bloom: x2 => starFlower(x2, { n: 8, len: 0.05, wid: 0.034, pitch: 1.4, bend: -0.1, c0: mix(x.c, white, 0.5), c1: white, tube: { len: 0.07, r: 0.008, c: col(0xb0c890) }, layers: 1 })
  }),
  'مسك الليل': x => bushy(x, {
    stems: 5, h: 0.85, spread: 0.2, stemR: 0.01, leaf: lanceLeaf(0.15, 0.04, col(0x4a7a45), col(0x7aa86a), { exp: 0.9, pw: 0.5, fold: 0.15, bend: -0.3 }), leaves: 8, lean: 0.2, side: 1,
    bloom: x2 => spikeAlong(x2, { len: 0.2, n: 10, stalk: col(0x7a9a60), whorl: 2, shrink: 0.4, pitch: 1.3, floret: x3 => starFlower(x3, { n: 4, len: 0.032, wid: 0.022, pitch: 1.4, c0: mix(x.c, col(0xa0a8e0), 0.4), c1: mix(x.c, white, 0.4), tube: { len: 0.05, r: 0.005, c: col(0xb0c0a0) }, sw: 1, sh: 2 }) })
  }),
  'اللافندر': x => bushy(x, {
    stems: 12, h: 0.78, spread: 0.3, stemR: 0.005, stemCol: col(0x7a9a6a), hv: 0.3, nBasal: 10, basalPitch: 0.7, basalR: 0.06,
    basal: leafSimple({ len: 0.26, wid: 0.018, bend: -0.45, exp: 0.9, pw: 0.5, fold: 0.1 }, SAGE0, SAGE1), lean: 0.15,
    bloom: x2 => spikeAlong(x2, { len: 0.2, n: 9, stalk: col(0x7a9a6a), whorl: 4, shrink: 0.35, pitch: 0.7, start: 0.1, floret: x3 => {
      x3.b.add(new THREE.CylinderGeometry(0.008, 0.012, 0.03, 5), xf(v3(0, 0.015, 0)), col(0x7a8a8a));
      x3.b.add(new THREE.SphereGeometry(0.014, 5, 4), xf(v3(0, 0.04, 0)).scale(v3(1, 1.5, 1)), mix(x.c, col(0x6a3ab0), 0.3));
    } })
  })
};

// زهرة الثالوث (تراديسكانيا): ثلاث بتلات مدوّرة مع أسدية شعرية
FLOWERS['زهرة الثالوث'] = x => bushy(x, {
  stems: 7, h: 0.42, spread: 0.3, stemR: 0.008, leaf: lanceLeaf(0.2, 0.04, LEAF0, LEAF1, { exp: 0.9, pw: 0.5, fold: 0.2, bend: -0.5 }), leaves: 4, lean: 0.8, hv: 0.4, side: 1,
  bloom: x2 => { x2.b.at(xf(v3(), 0, 0.6), () => starFlower(x2, { n: 3, len: 0.055, wid: 0.075, pitch: 1.5, bend: -0.05, c0: mul(x.c, 0.9), c1: mix(x.c, white, 0.2), stamens: 6 })); }
});
// الخزامى بقسم الزهور: نفس شجيرة اللافندر
FLOWERS['الخزامى'] = x => HERBS['اللافندر'](x);

// ---------------------------------------------------------------------------
//  التجميع النهائي: مجسم واحد لكل صنف (يتشارك بين كل النباتات المزروعة منه)
// ---------------------------------------------------------------------------
const FLORA_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide });
const cache = new Map<string, THREE.BufferGeometry>();

// ---------------------------------------------------------------------------
//  الريح: تتحرك الأغصان والأوراق والبتلات بالشيدر (بدون تكلفة على المعالج)
//  الانحناء يزيد مع الارتفاع (الأطراف تتمايل أكثر من القاعدة) + هبّات + رفرفة خفيفة بالأوراق
// ---------------------------------------------------------------------------
const windTime = { value: 0 };
FLORA_MAT.onBeforeCompile = sh => {
  sh.uniforms.uTime = windTime;
  addTranslucency(sh, 0.6);   // البتلات والأوراق تسمح بنفاذ الضوء
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    // موجة ريح تعبر الحقل: كل نبتة تتمايل بتوقيت يتبع مكانها فتبين الحركة متصلة وانسيابية
    float wave = (modelMatrix[3][0] * 0.8 + modelMatrix[3][2] * 0.6) * 0.35;
    float wh = max(transformed.y - 0.1, 0.0);
    float rad = length(transformed.xz);
    float gust = 0.6 + 0.4 * sin(uTime * 0.5 + wave * 0.6);
    float mainW = sin(uTime * 1.4 - wave) + 0.45 * sin(uTime * 2.3 - wave * 1.7 + 1.3);
    float bend = wh * wh * 0.33 * gust;
    // حركة ثانوية: الأغصان الجانبية والأوراق والبتلات تتموج بتأخير عن الساق الرئيسية
    float sx = sin(uTime * 2.1 + transformed.x * 9.0 + transformed.z * 7.0 + wave);
    float sz = sin(uTime * 1.8 + transformed.z * 8.0 - transformed.x * 6.0 + wave * 1.2 + 1.7);
    transformed.x += (mainW * 0.8 + 0.5) * bend + sx * 0.045 * (wh + rad);
    transformed.z += mainW * 0.4 * bend + sz * 0.045 * (wh + rad);
    transformed.y -= abs(mainW) * bend * 0.12;`);
};
FLORA_MAT.customProgramCacheKey = () => 'flora-wind-v3';
/** يُستدعى كل فريم من FarmSystems.update */
export function setWindTime(t: number) { windTime.value = t; }

// أطوال خاصة للأصناف الطويلة
const TALL: Record<string, number> = {
  'عباد الشمس': 1.3, 'دوار الشمس': 1.2, 'زهرة الجلاديولس': 1.25, 'الليليوم': 1.2, 'زهرة الدفلى': 1.2, 'زهرة الكركديه': 1.15,
  'اللافندر': 1.2, 'الخزامى': 1.2, 'مسك الليل': 1.2, 'الزينيا': 1.15, 'الداليا': 1.15, 'التوليب': 1.15, 'الزنبق': 1.2, 'إكليل الجبل': 1.15
};

function makeGeometry(def: CropDef): THREE.BufferGeometry {
  const b = new B(), rnd = rngOf(hash(def.id)), c = new THREE.Color(def.color ?? 0xff4080);
  const x: Ctx = { b, rnd, c };
  if (def.kind === 'rose') {
    const style = ROSE_STYLES[def.id.replace(/^rose_/, '')] ?? ROSE_STYLES.red;
    roseBush(x, style(c));
  } else {
    const fn = (def.kind === 'herb' ? HERBS : FLOWERS)[def.name] ?? FLOWERS['الأقحوان'];
    fn(x);
  }
  const g = mergeGeometries(b.parts, false) as THREE.BufferGeometry;
  g.computeBoundingSphere();
  return g;
}

/** احتياطي بسيط: لو صار خطأ ببناء المجسم الواقعي ما تتعطل اللعبة */
function fallbackGeometry(def: CropDef): THREE.BufferGeometry {
  const b = new B(), c = new THREE.Color(def.color ?? 0xff4080);
  b.add(new THREE.CylinderGeometry(0.02, 0.03, 0.7, 5), xf(v3(0, 0.45, 0)), STEMC);
  b.add(new THREE.SphereGeometry(0.4, 8, 6), xf(v3(0, 0.6, 0)).scale(v3(1, 0.7, 1)), LEAF0);
  for (let i = 0; i < 6; i++) b.add(new THREE.SphereGeometry(0.08, 6, 5), xf(v3(Math.cos(i) * 0.3, 0.7 + (i % 2) * 0.2, Math.sin(i) * 0.3)), c);
  return mergeGeometries(b.parts, false) as THREE.BufferGeometry;
}

/** يبني مجسم الورد/الزهرة الواقعي لهذا الصنف (جذره عند y=0 فوق الكومة) */
export function buildBloomPlant(def: CropDef): THREE.Mesh {
  let g = cache.get(def.id);
  if (!g) {
    try { g = makeGeometry(def); }
    catch (e) { console.warn('flowers: فشل بناء المجسم، نستعمل شجيرة بسيطة', def.id, e); g = fallbackGeometry(def); }
    cache.set(def.id, g);
  }
  const m = new THREE.Mesh(g, FLORA_MAT);
  const tall = def.kind === 'rose' ? 1.2 : (TALL[def.name] ?? 1.1);
  m.scale.set(1.18, 1.18 * tall, 1.18);   // أكبر وأقوى حضوراً، والطويلة أطول
  m.castShadow = false;
  return m;
}
