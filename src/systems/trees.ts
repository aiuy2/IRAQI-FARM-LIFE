// ============================================================================
//  الأشجار الكبيرة (الجهنمية، الجاكراندا، الصفصاف، السرو ...) — مجسمات مبنية بالكود (بدون صور)
//  كل شجرة: جذع منحني متفرع (أغصان تتفرع وتنحني وتتدلى) + تاج من كتل ورقية مجسّمة بتدرج ظل
//  + مئات الأوراق الصغيرة فوق الكتل + الزهور الحقيقية لكل نوع:
//    الجهنمية = قنابات ورقية (bracts) ملوّنة حول زهرة بيضاء صغيرة، الجاكراندا = أجراس متدلية،
//    البونسيانا = نجوم حمراء، الكاسيا = سلاسل صفراء متدلية، الفرانجيباني = خمس بتلات ملتفة ...
//  المجسم يُبنى مرة وحدة لكل صنف ويتشارك بين كل الأشجار المزروعة منه (خفيف على الهاتف).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CropDef } from '../config';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (h: number) => new THREE.Color(h);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const mul = (a: THREE.Color, k: number) => a.clone().multiplyScalar(k);
const TAU = Math.PI * 2, Y = V(0, 1, 0);
const fract = (v: number) => v - Math.floor(v);

function rngOf(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** مصفوفة: الموضع p، ومحور Y المحلي يتجه إلى dir، مع لفّ roll وحجم s */
const place = (p: THREE.Vector3, dir: THREE.Vector3, s: number | THREE.Vector3 = 1, roll = 0) => {
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize());
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, roll));
  return new THREE.Matrix4().compose(p, q, typeof s === 'number' ? V(s, s, s) : s);
};
const at = (p: THREE.Vector3) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
/** يميّل المتجه n بزاوية ang حول محور عمودي عليه باتجاه az */
const tilt = (n: THREE.Vector3, ang: number, az: number) => {
  const ref = Math.abs(n.y) < 0.9 ? Y : V(1, 0, 0);
  const axis = new THREE.Vector3().crossVectors(n, ref).normalize().applyAxisAngle(n, az);
  return n.clone().applyAxisAngle(axis, ang).normalize();
};

type ColFn = THREE.Color | ((x: number, y: number, z: number) => THREE.Color);
class Acc {
  parts: Record<string, THREE.BufferGeometry[]> = {};
  bucket = 'all';   // all | wood | leaf | fruit — لتفصيل المجسم إلى أجزاء (الحمضيات)
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color?: ColFn, smooth = false) {
    let geo = g.clone();
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    if (smooth) {   // ظلال ناعمة: ندمج الرؤوس المتطابقة ثم نحسب normals ثم نفكّ الفهرسة
      for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
      geo = mergeVertices(geo, 1e-4); geo.computeVertexNormals(); geo = geo.toNonIndexed();
    } else if (geo.index) geo = geo.toNonIndexed();
    if (color) {
      const p = geo.getAttribute('position'), arr = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const c = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color;
        arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    geo.applyMatrix4(m);
    if (!smooth) geo.computeVertexNormals();   // أوراق وبتلات: وجه مسطح
    (this.parts[this.bucket] ??= []).push(geo);
  }
}

// ---------------------------------------------------------------------------
//  أشكال أساسية
// ---------------------------------------------------------------------------
const ICO = new THREE.IcosahedronGeometry(1, 1);
/** كتلة ورقية غير منتظمة (تشويه ثابت بالموضع حتى ما تتشقق الأوجه) */
function blobGeo(R: number, flat: number, rough: number, off: number) {
  const g = ICO.clone(), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (fract(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + off) * 43758.5453) - 0.5) * 2 * rough;
    p.setXYZ(i, x * k * R, y * k * R * flat, z * k * R);
  }
  return g;
}
function mk(pos: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  return g;
}
/** ورقة: قاعدة عند 0 وطرف عند +Y، عرق وسطي بارز (٤ مثلثات) */
function leafGeo(len: number, wid: number, fold = 0.18) {
  const f = wid * fold, B = [0, 0, 0], L = [-wid, len * 0.42, 0], R = [wid, len * 0.42, 0], T = [0, len, -f * 0.5], M = [0, len * 0.5, f];
  if (len < 0.3) return mk([...B, ...L, ...R, ...L, ...T, ...R]);   // ورقة صغيرة: مثلثان فقط (خفيفة)
  return mk([...B, ...L, ...M, ...B, ...M, ...R, ...L, ...T, ...M, ...M, ...T, ...R]);
}
/** قنابة الجهنمية: ورقة ملوّنة رقيقة مقعّرة (٤ مثلثات) */
function bractGeo(len: number, wid: number) {
  const B = [0, 0, 0], L = [-wid, len * 0.5, wid * 0.25], R = [wid, len * 0.5, wid * 0.25], T = [0, len, -wid * 0.1];
  return mk([...B, ...L, ...R, ...L, ...T, ...R]);
}
/** زهرة نجمية (n بتلات) مبنية مرة وحدة بألوانها: قاعدة c0 وحافة c1 */
function starGeo(n: number, len: number, wid: number, c0: THREE.Color, c1: THREE.Color, open = 1.15) {
  const a = new Acc(), pet = leafGeo(len, wid, 0.35);
  for (let k = 0; k < n; k++) {
    const az = (k / n) * TAU, d = V(Math.cos(az) * Math.sin(open), Math.cos(open), Math.sin(az) * Math.sin(open));
    a.add(pet, place(V(), d, 1, 0), (_x, y) => mix(c0, c1, y / len));
  }
  return mergeGeometries(a.parts.all, false) as THREE.BufferGeometry;
}

// ---------------------------------------------------------------------------
//  أنماط الأشجار
// ---------------------------------------------------------------------------
type BloomKind = 'bract' | 'trumpet' | 'star' | 'chain';
interface Bloom { kind: BloomKind; per: number; size?: number; cols: number[]; c0?: number; hang?: boolean; n?: number }
interface Style {
  h: number;                       // الارتفاع النهائي (متر)
  bark: number; trunkH: number; trunkR: number; nTrunks: number; trunkSpread: number; lean: number; twist: number;
  depth: number; kids: number[]; spread: number; lenTop: number; lenK: number; rK: number; wob: number; lift: number; droop: number; fill: boolean;
  blobR: number; flat: number; push: number; rough: number; core: number; sub: number;
  leafA: number; leafB: number; leafLen: number; leafWid: number; leafN: number; leafDroop: number; leafUp: number;
  column?: { n: number; h: number };
  split?: boolean;                 // جذع / أوراق / ثمار كمجسمات منفصلة (الحمضيات)
  bloom?: Bloom;
}
const DEF: Style = {
  h: 5, bark: 0x6b4a2f, trunkH: 1.6, trunkR: 0.14, nTrunks: 1, trunkSpread: 0, lean: 0.08, twist: 0.25,
  depth: 3, kids: [3, 3, 2], spread: 0.8, lenTop: 1.5, lenK: 0.7, rK: 0.62, wob: 0.35, lift: 0.06, droop: 0, fill: false,
  blobR: 0.7, flat: 0.8, push: 0.3, rough: 0.14, core: 0, sub: 1,
  leafA: 0x3f8f3f, leafB: 0x6dbb4f, leafLen: 0.16, leafWid: 0.06, leafN: 14, leafDroop: 0, leafUp: 0.25
};

/** الجهنمية: جذوع ملتوية، أغصان تصعد وتنحني وتتدلى، وتاج مغطى بالقنابات الملونة */
const BG = (cols: number[]): Partial<Style> => ({
  h: 4.3, bark: 0x7a5b3c, nTrunks: 2, trunkSpread: 0.12, trunkH: 1.5, trunkR: 0.1, lean: 0.16, twist: 0.5,
  kids: [3, 3, 2], spread: 0.85, lenTop: 1.5, lenK: 0.72, wob: 0.45, lift: 0.08, droop: 0.55, fill: false,
  blobR: 0.68, flat: 0.75, push: 0.35, core: 0.5, sub: 2, rough: 0.2, leafA: 0x2e7d32, leafB: 0x558b2f, leafLen: 0.16, leafWid: 0.085, leafN: 14,
  bloom: { kind: 'bract', per: 26, size: 1, cols }
});
const STYLES: Record<string, Partial<Style>> = {
  bg_pink: BG([0xf06292, 0xec407a, 0xf48fb1]),
  bg_purple: BG([0xb2158b, 0x9c1a7f, 0xc2185b]),
  bg_red: BG([0xd32f2f, 0xc62828, 0xe53935]),
  bg_orange: BG([0xff7043, 0xff8a3d, 0xf4511e]),
  bg_white: BG([0xf7f7f0, 0xeeeee4, 0xfffff8]),
  bg_gold: BG([0xffb300, 0xffc107, 0xff9f00]),
  bg_royal: BG([0xe91e8c, 0xf8f8f2, 0xf06292, 0xfdf3f8]),   // ثنائية اللون: وردي فوشيا + أبيض
  jacaranda: {
    h: 5.6, bark: 0x6e5a48, trunkH: 2.0, trunkR: 0.17, spread: 0.7, lenTop: 1.6, lift: 0.1, droop: 0.1, blobR: 0.7, flat: 0.7, sub: 2, core: 0.25,
    leafA: 0x5a9e4a, leafB: 0x86c166, leafLen: 0.14, leafWid: 0.045, leafN: 30,
    bloom: { kind: 'trumpet', per: 16, cols: [0x9575cd, 0xb39ddb, 0x7e57c2] }
  },
  flame: {
    h: 5, bark: 0x7b6650, trunkH: 1.7, trunkR: 0.19, spread: 1.0, lenTop: 1.9, lenK: 0.75, lift: 0.05, droop: 0.08, blobR: 0.8, flat: 0.42, sub: 2, core: 0.2,
    leafA: 0x43a047, leafB: 0x8bc34a, leafLen: 0.13, leafWid: 0.04, leafN: 30,
    bloom: { kind: 'star', per: 22, size: 1.5, cols: [0xe53935, 0xff5722, 0xd32f2f], c0: 0xffd54f, n: 5 }
  },
  cassia: {
    h: 5, bark: 0x6a5642, trunkH: 1.8, trunkR: 0.15, spread: 0.8, blobR: 0.66, flat: 0.7, leafA: 0x4f9a3a, leafB: 0x7cb342, leafLen: 0.24, leafWid: 0.1, leafN: 22, sub: 2,
    bloom: { kind: 'chain', per: 6, cols: [0xffd600, 0xffc400, 0xffea00], hang: true }
  },
  oleander: {
    h: 3.8, bark: 0x7a6a58, nTrunks: 4, trunkSpread: 0.15, trunkH: 1.3, trunkR: 0.05, lean: 0.3, depth: 2, kids: [3, 2], lenTop: 1.2, blobR: 0.5, flat: 0.85,
    leafA: 0x2f6f33, leafB: 0x4f9145, leafLen: 0.34, leafWid: 0.045, leafN: 34, leafDroop: 0.4, sub: 2,
    bloom: { kind: 'star', per: 14, size: 1.2, cols: [0xf06292, 0xec407a, 0xf48fb1], c0: 0xfff0f5, n: 5 }
  },
  frangi_white: {
    h: 3.6, bark: 0x9e9a8a, trunkH: 1.0, trunkR: 0.2, lean: 0.1, twist: 0.6, depth: 2, kids: [3, 2], spread: 0.9, lenTop: 1.0, lenK: 0.6, rK: 0.65, wob: 0.3, lift: 0.15,
    blobR: 0.3, flat: 0.6, leafA: 0x3d8a3d, leafB: 0x62a84a, leafLen: 0.6, leafWid: 0.14, leafN: 16, leafDroop: 0.5,
    bloom: { kind: 'star', per: 5, size: 1.5, cols: [0xffffff, 0xfffdf0], c0: 0xffc928, n: 5 }
  },
  frangi_pink: {
    h: 3.6, bark: 0x9a9484, trunkH: 1.0, trunkR: 0.2, lean: 0.1, twist: 0.6, depth: 2, kids: [3, 2], spread: 0.9, lenTop: 1.0, lenK: 0.6, rK: 0.65, wob: 0.3, lift: 0.15,
    blobR: 0.3, flat: 0.6, leafA: 0x3d8a3d, leafB: 0x62a84a, leafLen: 0.6, leafWid: 0.14, leafN: 16, leafDroop: 0.5,
    bloom: { kind: 'star', per: 5, size: 1.5, cols: [0xf48fb1, 0xec407a], c0: 0xffd54f, n: 5 }
  },
  willow: {
    h: 5.6, bark: 0x5b4a38, trunkH: 1.8, trunkR: 0.2, spread: 0.9, lenTop: 1.5, lenK: 0.8, lift: 0.05, droop: 0.5, blobR: 0.38, flat: 1,
    leafA: 0x7fa84a, leafB: 0xa3c75a, leafLen: 0.85, leafWid: 0.04, leafN: 44, leafDroop: 1.8, leafUp: 0.1
  },
  cypress: {
    h: 6, bark: 0x4a3a2a, trunkH: 0.5, trunkR: 0.1, blobR: 0.62, flat: 1.4, push: 0, column: { n: 10, h: 4.2 },
    leafA: 0x1f4d2b, leafB: 0x2e6b3a, leafLen: 0.14, leafWid: 0.05, leafN: 22
  },
  eucalyptus: {
    h: 6.2, bark: 0xcfc3ab, trunkH: 3.0, trunkR: 0.13, lean: 0.1, twist: 0.3, spread: 0.55, lenTop: 1.4, lenK: 0.65, droop: 0.25, blobR: 0.5, flat: 0.8,
    leafA: 0x5f8f80, leafB: 0x86b0a0, leafLen: 0.45, leafWid: 0.055, leafN: 34, leafDroop: 1.0, sub: 2
  },
  ficus: {
    h: 4.8, bark: 0x6a5a48, trunkH: 1.3, trunkR: 0.26, kids: [4, 3, 2], spread: 1.0, blobR: 0.95, flat: 0.8,
    leafA: 0x1f6a2f, leafB: 0x2f8a3f, leafLen: 0.24, leafWid: 0.11, leafN: 30, sub: 2
  },
  sidr: {
    h: 4.4, bark: 0x7a6248, trunkH: 1.4, trunkR: 0.17, twist: 0.5, spread: 1.05, lenTop: 1.5, lenK: 0.75, lift: 0.02, droop: 0.12, blobR: 0.6, flat: 0.5,
    leafA: 0x7cb342, leafB: 0xa5c85a, leafLen: 0.12, leafWid: 0.08, leafN: 30, sub: 2
  },
  olive: {
    h: 3.8, bark: 0x6e6a5a, nTrunks: 2, trunkSpread: 0.1, trunkH: 1.2, trunkR: 0.13, twist: 0.9, lean: 0.25, spread: 0.85, lenTop: 1.1, blobR: 0.55, flat: 0.65,
    leafA: 0x8c9a6a, leafB: 0xb2bc90, leafLen: 0.18, leafWid: 0.035, leafN: 36, sub: 2
  },
  tamarisk: {
    h: 4.2, bark: 0x7a5a4a, trunkH: 1.4, trunkR: 0.11, lean: 0.15, spread: 0.8, lenTop: 1.3, lift: 0.08, droop: 0.2, blobR: 0.5, flat: 0.9,
    leafA: 0x93b49f, leafB: 0xb5cfb8, leafLen: 0.14, leafWid: 0.025, leafN: 40, leafDroop: 0.5, sub: 2,
    bloom: { kind: 'star', per: 12, size: 0.5, cols: [0xf8bbd0, 0xf48fb1], c0: 0xffffff, n: 5 }
  }
};

/** شجرة حمضيات: جذع ملتوي قصير + أغصان متعرجة + أوراق لامعة كثيفة */
const CIT: Partial<Style> = {
  split: true, h: 2.6, bark: 0x6a4a30, trunkH: 0.8, trunkR: 0.1, lean: 0.18, twist: 0.8, depth: 3, kids: [3, 3, 2], spread: 1.0, lenTop: 0.8, lenK: 0.72,
  rK: 0.6, wob: 0.6, lift: 0.12, droop: 0.12, fill: true, blobR: 0.36, flat: 0.85, push: 0.3, rough: 0.18, sub: 1,
  leafA: 0x1b5e2a, leafB: 0x3f8f3a, leafLen: 0.2, leafWid: 0.085, leafN: 34, leafUp: 0.1, leafDroop: 0.15
};
type FruitKind = 'round' | 'lemon' | 'flat' | 'lime';
const FRUIT_KIND: Record<string, FruitKind> = { lemon: 'lemon', turunj: 'lemon', sweetlemon: 'lemon', lime: 'lime', yousfi: 'flat', mandarin: 'flat' };
/** ثمرة حمضيات: كرة ناعمة بتشويه خفيف + حلمة الليمون + انخفاض عند العنق + مسام الجلد */
function fruitGeo(kind: FruitKind, R: number) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position');
  const sc = kind === 'lemon' ? [0.8, 1.12, 0.8] : kind === 'flat' ? [1.08, 0.82, 1.08] : kind === 'lime' ? [0.92, 1.0, 0.92] : [1, 0.94, 1];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y, pore = 1 + (fract(Math.sin(x * 91.3 + y * 47.7 + z * 63.1) * 4375.5) - 0.5) * 0.035;
    if (kind === 'lemon') { if (ny > 0.86) y += (ny - 0.86) * 1.1; if (ny < -0.9) y -= (-0.9 - ny) * 0.5; }
    if (ny > 0.85) { const d = 1 - (ny - 0.85) * 0.5; x *= d; z *= d; y -= (ny - 0.85) * 0.25; }   // انخفاض صغير عند العنق
    p.setXYZ(i, x * sc[0] * pore * R, y * sc[1] * pore * R, z * sc[2] * pore * R);
  }
  return g;
}

interface Tip { p: THREE.Vector3; d: THREE.Vector3; R?: number }

function makeGeometry(def: CropDef): Record<string, THREE.BufferGeometry> {
  const key = def.id.replace(/^tree_/, '');
  const isCit = def.kind === 'citrus';
  const S: Style = { ...DEF, ...(isCit ? CIT : (STYLES[key] ?? {})) };
  if (isCit) { const sh = (hash(def.id) % 7) / 7; S.leafA = C(S.leafA).lerp(C(0x2a7a35), sh * 0.4).getHex(); S.leafB = C(S.leafB).lerp(C(0x6fae45), sh * 0.5).getHex(); }
  const fruitKind: FruitKind = FRUIT_KIND[key.replace(/^citrus_/, '')] ?? 'round';
  const fruitAnchors: { pos: THREE.Vector3; n: THREE.Vector3 }[] = [];
  const rnd = rngOf(hash(def.id)), acc = new Acc(), tips: Tip[] = [];
  const barkA = C(S.bark), barkB = mix(barkA, C(0x20150d), 0.5);
  if (S.split) acc.bucket = 'wood';
  const rUnit = () => { const u = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - u * u); return V(s * Math.cos(a), u, s * Math.sin(a)); };

  // ----- الجذع والأغصان -----
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const d = b.clone().sub(a), len = d.length(); if (len < 0.01) return;
    acc.add(new THREE.CylinderGeometry(r1, r0, len, 8, 1, true), place(a.clone().addScaledVector(d, 0.5), d),
      (_x, y) => mix(barkB, barkA, 0.5 + (y / len) * 0.7), true);
  };
  const branch = (p: THREE.Vector3, d: THREE.Vector3, len: number, r: number, depth: number) => {
    const segs = depth === 0 ? 4 : 3, step = len / segs;
    let cur = p.clone(); const dir = d.clone().normalize();
    for (let s = 0; s < segs; s++) {
      const k = depth === 0 ? S.twist : S.wob;
      dir.x += (rnd() - 0.5) * k; dir.z += (rnd() - 0.5) * k;
      dir.y += (depth === 0 ? 0 : S.lift) - S.droop * depth * 0.18;
      dir.normalize();
      const nxt = cur.clone().addScaledVector(dir, step); if (nxt.y < 0.25) nxt.y = 0.25;
      const f0 = 1 - 0.45 * (s / segs), f1 = 1 - 0.45 * ((s + 1) / segs);
      limb(cur, nxt, r * f0 * (depth === 0 && s === 0 ? 1.3 : 1), r * f1);
      cur = nxt;
      if (S.fill && depth === S.depth && s === 1) tips.push({ p: cur.clone(), d: dir.clone() });   // كتلة إضافية بنص الغصن الأخير
    }
    if (depth >= S.depth) { tips.push({ p: cur.clone(), d: dir.clone() }); return; }
    const n = S.kids[depth] ?? 2;
    for (let i = 0; i < n; i++) {
      const az = (i / n) * TAU + rnd() * 1.0 + depth, ang = S.spread * (0.7 + rnd() * 0.6);
      const nd = tilt(dir, ang, az);
      branch(cur, nd, (depth === 0 ? S.lenTop : len * S.lenK) * (0.8 + rnd() * 0.4), r * S.rK, depth + 1);
    }
  };

  if (S.column) {
    // سرو: جذع قصير + أعمدة كتل مرصوصة بشكل شعلة
    branch(V(), Y, S.trunkH, S.trunkR, S.depth);
    tips.length = 0;
    for (let i = 0; i < S.column.n; i++) {
      const t = i / (S.column.n - 1), R = S.blobR * Math.max(0.14, 1 - Math.pow(t, 1.7) * 0.92) * (0.92 + rnd() * 0.16);
      tips.push({ p: V((rnd() - 0.5) * 0.1, S.trunkH * 0.7 + t * S.column.h, (rnd() - 0.5) * 0.1), d: Y, R });
    }
  } else {
    for (let i = 0; i < S.nTrunks; i++) {
      const a = (i / S.nTrunks) * TAU + rnd() * 0.6;
      branch(V(Math.cos(a) * S.trunkSpread, 0, Math.sin(a) * S.trunkSpread), V(Math.cos(a) * S.lean, 1, Math.sin(a) * S.lean), S.trunkH, S.trunkR, 0);
    }
  }

  // ----- التاج: كتل ورقية + أوراق + زهور -----
  const leafA = C(S.leafA), leafB = C(S.leafB), LEAF = leafGeo(S.leafLen, S.leafWid);
  const bl = S.bloom;
  let BRACT: THREE.BufferGeometry | undefined, TRUM: THREE.BufferGeometry | undefined, TETRA: THREE.BufferGeometry | undefined, STICK: THREE.BufferGeometry | undefined;
  const stars: THREE.BufferGeometry[] = [];
  if (bl) {
    const sz = bl.size ?? 1;
    if (bl.kind === 'bract') { BRACT = bractGeo(0.2 * sz, 0.12 * sz); }
    if (bl.kind === 'trumpet') TRUM = new THREE.CylinderGeometry(0.05, 0.012, 0.15, 5, 1, true);
    if (bl.kind === 'star') for (const c of bl.cols) stars.push(starGeo(bl.n ?? 5, 0.1 * sz, 0.055 * sz, C(bl.c0 ?? c), C(c), 1.2));
    if (bl.kind === 'chain') { TETRA = new THREE.TetrahedronGeometry(0.055, 0); STICK = new THREE.CylinderGeometry(0.005, 0.005, 1, 3, 1, true); }
  }

  if (S.split) acc.bucket = 'leaf';
  tips.forEach((t, ti) => {
    const R0 = (t.R ?? S.blobR) * (0.85 + rnd() * 0.35);
    const tone = rnd(), base0 = mix(leafA, leafB, tone);
    const base = bl && S.core ? mix(base0, C(bl.cols[0]), S.core) : base0;
    // كتلة التاج (ناعمة الظل) + كتل فرعية صغيرة تكسر الاستدارة
    for (let sb = 0; sb < S.sub; sb++) {
      const R = sb === 0 ? R0 : R0 * (0.5 + rnd() * 0.25);
      const off = sb === 0 ? V() : rUnit().multiplyScalar(R0 * 0.7);
      const center = t.p.clone().addScaledVector(t.d, R0 * S.push).add(off);
      const sur = (n: THREE.Vector3, k = 1) => center.clone().add(V(n.x * R * k, n.y * R * S.flat * k, n.z * R * k));
      const dark = mul(base, 0.42), light = mix(base, C(0xe8ffb8), 0.1);
      acc.add(blobGeo(R, S.flat, S.rough, ti * 7.13 + sb), at(center), (x, y, z) => {
        const h = y / (R * S.flat), n = fract(Math.sin(x * 91.7 + y * 53.1 + z * 17.3) * 9631.7);
        return mix(dark, light, 0.42 + h * 0.5 + (n - 0.5) * 0.18);
      }, true);
      // أوراق كثيفة تبرز خارج الكتلة (حافة ممزقة مثل الشجر الحقيقي)
      const nl = Math.round(S.leafN * (sb === 0 ? 1 : 0.6));
      for (let i = 0; i < nl; i++) {
        const n = rUnit(); n.y = n.y * 0.7 + S.leafUp; n.normalize();
        const dir = tilt(n, (rnd() - 0.5) * 0.9, rnd() * TAU); dir.y -= S.leafDroop; dir.normalize();
        const c0 = mix(mul(base0, 0.6), mul(base0, 1.35), rnd()), c1 = mul(mix(c0, C(0xd8f5a0), 0.15), 1.2);
        acc.add(LEAF, place(sur(n, 0.9 + rnd() * 0.4), dir, 0.8 + rnd() * 0.6, rnd() * TAU), (_x, y) => mix(c0, c1, y / S.leafLen));
      }
      if (isCit && sb === 0) for (let q = 0; q < 2; q++) {
        const n = rUnit(); n.y = n.y * 0.6 - 0.12; n.normalize();
        const pos = sur(n, 0.74 + rnd() * 0.16); if (pos.y > 0.55) fruitAnchors.push({ pos, n });
      }
      if (!bl) continue;
      const per = Math.round(bl.per * (sb === 0 ? 1 : 0.6));
      for (let i = 0; i < per; i++) {
        const n = rUnit(); n.y = n.y * 0.8 + (bl.hang ? -0.1 : 0.25); n.normalize();
        const pos = sur(n, 1.0 + (bl.kind === 'bract' ? 0.1 : 0.04));
        const c = C(bl.cols[(rnd() * bl.cols.length) | 0]);
        if (bl.kind === 'bract') {
          // عنقود قنابات ورقية رقيقة تتفتح كالمروحة حول الزهرة الصغيرة
          const len = 0.2 * (bl.size ?? 1);
          for (let j = 0; j < 3; j++) {
            const d = tilt(n, 0.3 + rnd() * 0.7, (j / 3) * TAU + rnd() * 0.8), br = 0.85 + rnd() * 0.3;
            acc.add(BRACT!, place(pos, d, 0.8 + rnd() * 0.6, rnd() * TAU), (_x, y) => mix(mul(c, 0.7 * br), mul(mix(c, C(0xffffff), 0.12), 1.1 * br), y / len));
          }
        } else if (bl.kind === 'trumpet') {
          for (let j = 0; j < 5; j++) {
            const d = V(n.x * 0.4 + (rnd() - 0.5) * 0.6, -1, n.z * 0.4 + (rnd() - 0.5) * 0.6);
            acc.add(TRUM!, place(pos.clone().add(V((rnd() - 0.5) * 0.14, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.14)), d, 0.8 + rnd() * 0.6),
              (_x, y) => mix(mul(c, 0.78), mix(c, C(0xffffff), 0.4), y / 0.15 + 0.5));
          }
        } else if (bl.kind === 'star') {
          acc.add(stars[(rnd() * stars.length) | 0], place(pos, n, 0.85 + rnd() * 0.5, rnd() * TAU));
        } else {
          const L = 0.55 + rnd() * 0.3, top = pos.clone();
          acc.add(STICK!, place(top.clone().add(V(0, -L / 2, 0)), Y, V(1, L, 1)), C(0x8a9a4a));
          for (let j = 0; j < 8; j++) {
            const q = top.clone().add(V((rnd() - 0.5) * 0.06, -L * (j / 7.5) - 0.02, (rnd() - 0.5) * 0.06));
            acc.add(TETRA!, place(q, rUnit(), 0.7 + rnd() * 0.7, rnd() * TAU), mix(c, C(0xfff59d), rnd() * 0.3));
          }
        }
      }
    }
  });

  // ----- ثمار الحمضيات: معلّقة داخل الأوراق، لونها من الصنف، مع كأس أخضر وعنق -----
  if (isCit && fruitAnchors.length) {
    acc.bucket = 'fruit';
    const R = 0.115 * (def.fruitScale ?? 1) * (fruitKind === 'lime' ? 0.82 : 1), FG = fruitGeo(fruitKind, R);
    const cBase = C(def.color ?? 0xf5a623), green = C(0x6f9a2a), CAL = starGeo(5, R * 0.55, R * 0.26, C(0x2f5f22), C(0x4f8a2f), 1.5);
    const STEM = new THREE.CylinderGeometry(0.007, 0.01, 0.08, 4, 1, true);
    const pool = fruitAnchors.sort(() => rnd() - 0.5).slice(0, 22);
    for (const a of pool) {
      const dir = tilt(Y, rnd() * 0.9, rnd() * TAU), up = dir.clone();
      const c = mix(cBase, cBase.clone().offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.08), 1);
      const center = a.pos.clone().addScaledVector(up, -R * 1.05);
      acc.add(FG, place(center, dir, 0.9 + rnd() * 0.2, rnd() * TAU), (x, y, z) => {
        const u = y / R, n = fract(Math.sin(x * 211.7 + y * 97.1 + z * 53.3) * 9631.7);
        const k = mix(c, green, Math.max(0, (u - 0.55) * 0.9) * (fruitKind === 'lime' ? 0.2 : 0.45));
        return mul(k, 0.9 + n * 0.16 + (u < -0.3 ? 0.04 : 0));
      }, true);
      acc.add(CAL, place(center.clone().addScaledVector(up, R * 0.9), up, 1, rnd() * TAU));
      acc.add(STEM, place(center.clone().addScaledVector(up, R * 1.05 + 0.03), up), C(0x5a6a2a));
    }
  }

  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [k, v] of Object.entries(acc.parts)) if (v.length) out[k] = mergeGeometries(v, false) as THREE.BufferGeometry;
  // ضبط الحجم: الارتفاع المطلوب، وعرض التاج ضمن نصف القطر المسموح (حتى ما تتداخل الأشجار)
  const box = new THREE.Box3(), geos = Object.values(out);
  for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  const k = S.h / (box.max.y - box.min.y);
  let rH = 0;
  for (const g of geos) { const pos = g.getAttribute('position'); for (let i = 0; i < pos.count; i++) rH = Math.max(rH, Math.hypot(pos.getX(i), pos.getZ(i))); }
  const maxR = (def.spread ?? (isCit ? 1.15 : 2)) * 1.1, kx = Math.min(k, maxR / Math.max(rH, 0.01));
  for (const g of geos) { g.translate(0, -box.min.y, 0); g.scale(kx, k, kx); g.computeBoundingSphere(); }
  return out;
}

function fallbackGeometry(def: CropDef): THREE.BufferGeometry {
  const a = new Acc(), c = new THREE.Color(def.color ?? 0xf06292);
  a.add(new THREE.CylinderGeometry(0.12, 0.2, 2, 6), at(V(0, 1, 0)), C(0x6b4a2f));
  a.add(new THREE.IcosahedronGeometry(1.3, 1), at(V(0, 2.8, 0)), C(0x2e7d32));
  for (let i = 0; i < 10; i++) a.add(new THREE.IcosahedronGeometry(0.25, 0), at(V(Math.cos(i) * 1.1, 2.6 + (i % 3) * 0.4, Math.sin(i) * 1.1)), c);
  return mergeGeometries(a.parts.all, false) as THREE.BufferGeometry;
}

// ---------------------------------------------------------------------------
//  المادة + ريح ناعمة بالشيدر (الأغصان العالية تتمايل أكثر، والأوراق ترفرف)
// ---------------------------------------------------------------------------
const windTime = { value: 0 };
/** مادة بألوان رؤوس + ريح بالشيدر: الأغصان العالية تنحني، والأوراق ترفرف بطور مختلف لكل ورقة */
function windMat(key: string, o: { bend: number; flutter: number; start: number; rough: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough, metalness: 0, side: THREE.DoubleSide });
  const f = (v: number) => v.toFixed(5);
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = windTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
    float wv = (modelMatrix[3][0] * 0.8 + modelMatrix[3][2] * 0.6) * 0.35;
    float th = max(transformed.y - ${f(o.start)}, 0.0);
    float gst = 0.6 + 0.4 * sin(uTime * 0.45 + wv * 0.6);
    float mw = sin(uTime * 1.1 - wv) + 0.4 * sin(uTime * 1.9 - wv * 1.7 + 1.3);
    float bnd = th * th * ${f(o.bend)} * gst;
    float lp = transformed.x * 9.0 + transformed.y * 6.0 + transformed.z * 8.0;
    float fx = sin(uTime * 3.1 + lp + wv);
    float fz = sin(uTime * 2.6 + lp * 1.3 + wv * 1.2 + 1.7);
    transformed.x += (mw * 0.8 + 0.4) * bnd + fx * ${f(o.flutter)} * th * gst;
    transformed.z += mw * 0.4 * bnd + fz * ${f(o.flutter)} * th * gst;
    transformed.y += fx * fz * ${f(o.flutter * 0.4)} * th;`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
const TREE_MAT = windMat('tree-wind-v2', { bend: 0.0045, flutter: 0.012, start: 0.8, rough: 0.78 });
const CIT_LEAF_MAT = windMat('cit-leaf-wind-v1', { bend: 0.016, flutter: 0.022, start: 0.3, rough: 0.5 });
const CIT_FRUIT_MAT = windMat('cit-fruit-wind-v1', { bend: 0.016, flutter: 0, start: 0.3, rough: 0.4 });
const CIT_WOOD_MAT = windMat('cit-wood-wind-v1', { bend: 0.016, flutter: 0, start: 0.3, rough: 0.9 });
/** يُستدعى كل فريم من FarmSystems.update */
export function setTreeWindTime(t: number) { windTime.value = t; }

const cache = new Map<string, Record<string, THREE.BufferGeometry>>();
function geometries(def: CropDef) {
  let g = cache.get(def.id);
  if (!g) {
    try {
      g = makeGeometry(def);
      const first = Object.values(g)[0], p = first.getAttribute('position');
      if (!p || !Number.isFinite(p.getX(0)) || !Number.isFinite(first.boundingSphere?.radius ?? NaN)) throw new Error('هندسة غير صالحة');
    } catch (e) { console.warn('trees: فشل بناء الشجرة، نستعمل شجرة بسيطة', def.id, e); g = { all: fallbackGeometry(def) }; }
    cache.set(def.id, g);
  }
  return g;
}
/** يبني مجسم الشجرة الكبيرة لهذا الصنف (جذرها عند y=0) */
export function buildTree(def: CropDef): THREE.Mesh {
  const m = new THREE.Mesh(geometries(def).all ?? Object.values(geometries(def))[0], TREE_MAT);
  m.castShadow = false;
  return m;
}
/** شجرة حمضيات: جذع ملتوي + أوراق تتحرك بالريح + ثمار حقيقية (تُخفى عند الحصاد) */
export function buildCitrus(def: CropDef) {
  const g = geometries(def);
  if (!g.wood || !g.leaf) {   // احتياط: مجسم بسيط
    const all = new THREE.Mesh(g.all ?? Object.values(g)[0], TREE_MAT);
    return { wood: all, leaf: new THREE.Mesh(new THREE.BufferGeometry(), TREE_MAT), fruit: new THREE.Mesh(new THREE.BufferGeometry(), TREE_MAT) };
  }
  const wood = new THREE.Mesh(g.wood, CIT_WOOD_MAT), leaf = new THREE.Mesh(g.leaf, CIT_LEAF_MAT);
  const fruit = new THREE.Mesh(g.fruit ?? new THREE.BufferGeometry(), CIT_FRUIT_MAT);
  leaf.userData.mat = CIT_LEAF_MAT;   // يرجّعها farm.ts بعد الجفاف
  for (const m of [wood, leaf, fruit]) m.castShadow = false;
  return { wood, leaf, fruit };
}
