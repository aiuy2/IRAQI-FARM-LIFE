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
/** تنعيم إضاءة الأوراق: الوجه يُوجَّه للخارج وتُمزج normal الورقة مع الاتجاه الشعاعي من مركز التاج، فتظهر الشجرة كتلة مجسّمة ناعمة بدل أوجه حادة */
function softenNormals(geo: THREE.BufferGeometry, c: THREE.Vector3, k: number) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute | undefined, uvA = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const nrm = new Float32Array(pos.count * 3), a = V(), b = V(), d = V(), fn = V(), o = V(), r = V();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); d.fromBufferAttribute(pos, i + 2);
    fn.crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
    o.copy(a).add(b).add(d).multiplyScalar(1 / 3).sub(c);
    if (fn.dot(o) < 0) {   // اقلب اتجاه المثلث ليواجه الخارج
      pos.setXYZ(i + 1, d.x, d.y, d.z); pos.setXYZ(i + 2, b.x, b.y, b.z);
      if (col) { const cr = col.getX(i + 1), cg = col.getY(i + 1), cb = col.getZ(i + 1); col.setXYZ(i + 1, col.getX(i + 2), col.getY(i + 2), col.getZ(i + 2)); col.setXYZ(i + 2, cr, cg, cb); }
      if (uvA) { const u1 = uvA.getX(i + 1), v1 = uvA.getY(i + 1); uvA.setXY(i + 1, uvA.getX(i + 2), uvA.getY(i + 2)); uvA.setXY(i + 2, u1, v1); }
      fn.negate();
    }
    for (let j = 0; j < 3; j++) {
      r.set(pos.getX(i + j) - c.x, pos.getY(i + j) - c.y, pos.getZ(i + j) - c.z).normalize();
      r.multiplyScalar(k).addScaledVector(fn, 1 - k).normalize();
      nrm[(i + j) * 3] = r.x; nrm[(i + j) * 3 + 1] = r.y; nrm[(i + j) * 3 + 2] = r.z;
    }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
}

class Acc {
  parts: Record<string, THREE.BufferGeometry[]> = {};
  soft: { c: THREE.Vector3; k: number } | null = null;   // تنعيم الإضاءة للأوراق (مركز التاج)
  bucket = 'all';   // all | wood | leaf | fruit — لتفصيل المجسم إلى أجزاء (الحمضيات)
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color?: ColFn, smooth = false, keepUv = false) {
    let geo = g.clone();
    if (!(keepUv && geo.getAttribute('uv'))) geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    if (smooth) {   // ظلال ناعمة: ندمج الرؤوس المتطابقة ثم نحسب normals ثم نفكّ الفهرسة
      for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
      geo = mergeVertices(geo, 1e-4); geo.computeVertexNormals(); geo = geo.toNonIndexed();
    } else if (geo.index) geo = geo.toNonIndexed();
    if (!geo.getAttribute('uv')) {   // كل الأجزاء غير الورقية تأخذ uv ثابت (وسط النسيج: معتم بالكامل)
      const nv = geo.getAttribute('position').count; geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2).fill(0.5), 2));
    }
    if (color) {
      const p = geo.getAttribute('position'), arr = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const c = typeof color === 'function' ? color(p.getX(i), p.getY(i), p.getZ(i)) : color;
        arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    geo.applyMatrix4(m);
    if (!smooth) { geo.computeVertexNormals(); if (this.soft) softenNormals(geo, this.soft.c, this.soft.k); }   // أوراق وبتلات: وجه مسطح (أو منعّم للأوراق)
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
  const f = wid * fold * 1.25, B = [0, 0, 0], L = [-wid, len * 0.42, -f * 0.3], R = [wid, len * 0.42, -f * 0.3], T = [0, len, -f * 0.5 - len * 0.14], M = [0, len * 0.5, f];
  if (len < 0.15) return mk([...B, ...L, ...R, ...L, ...T, ...R]);   // ورقة صغيرة جداً: مثلثان فقط (خفيفة)
  return mk([...B, ...L, ...M, ...B, ...M, ...R, ...L, ...T, ...M, ...M, ...T, ...R]);
}
/** ورقة بنسيج (كرت): ٣ أعمدة × صفّين = ٤ مثلثات، مطوية على العرق الوسطي ومنحنية الطرف؛ الشكل الحقيقي (بيضوي/رمحي) والعروق من النسيج */
function leafCardGeo(len: number, wid: number) {
  const f = wid * 0.28, cur = len * 0.16;
  const P = [[-wid, 0, -f * 0.4], [0, 0, 0], [wid, 0, -f * 0.4], [-wid, len, -f * 0.4 - cur], [0, len, f * 0.2 - cur], [wid, len, -f * 0.4 - cur]];
  const U = [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]];
  const idx = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4], pos: number[] = [], uv: number[] = [];
  for (const i of idx) { pos.push(...P[i]); uv.push(...U[i]); }
  const g = mk(pos); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); return g;
}
let _leafTex: { map: THREE.CanvasTexture; alpha: THREE.CanvasTexture } | null = null;
/** نسيج الورقة: خريطة لون رمادية (عرق وسطي + عروق جانبية + بقع) + خريطة شفافية بشكل الورقة الحقيقي بحافة ناعمة */
function leafTextures() {
  if (_leafTex) return _leafTex;
  const W = 128, H = 256, mkc = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const shape = (cx: CanvasRenderingContext2D, inset = 0) => {
    cx.beginPath(); cx.moveTo(64, H - 4 - inset);
    cx.bezierCurveTo(64 + 66 - inset, 190, 64 + 60 - inset, 70, 64, 4 + inset * 2);
    cx.bezierCurveTo(64 - 60 + inset, 70, 64 - 66 + inset, 190, 64, H - 4 - inset); cx.closePath();
  };
  const ac = mkc(), ax = ac.getContext('2d')!;
  ax.fillStyle = '#000'; ax.fillRect(0, 0, W, H); ax.fillStyle = '#fff'; shape(ax); ax.fill();
  const mc = mkc(), mx = mc.getContext('2d')!;
  const gr = mx.createLinearGradient(0, H, 0, 0); gr.addColorStop(0, '#bdbdbd'); gr.addColorStop(0.5, '#dcdcdc'); gr.addColorStop(1, '#ececec');
  mx.fillStyle = gr; mx.fillRect(0, 0, W, H);
  mx.save(); shape(mx); mx.clip();
  let sd = 7; const rr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let i = 0; i < 26; i++) { mx.fillStyle = `rgba(${rr() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + rr() * 0.07})`; mx.beginPath(); mx.ellipse(rr() * W, rr() * H, 6 + rr() * 16, 8 + rr() * 22, rr() * 3, 0, 7); mx.fill(); }
  mx.strokeStyle = 'rgba(255,255,255,0.5)'; mx.lineWidth = 1.6;   // عروق جانبية
  for (let i = 1; i <= 9; i++) {
    const y = H - 18 - i * 23;
    for (const sg of [-1, 1]) { mx.beginPath(); mx.moveTo(64, y + 8); mx.quadraticCurveTo(64 + sg * 22, y - 2, 64 + sg * 52, y - 22); mx.stroke(); }
  }
  mx.strokeStyle = '#ffffff'; mx.lineWidth = 4; mx.beginPath(); mx.moveTo(64, H - 6); mx.lineTo(64, 18); mx.stroke();   // عرق وسطي
  mx.restore();
  mx.strokeStyle = 'rgba(0,0,0,0.22)'; mx.lineWidth = 3; shape(mx, 1); mx.stroke();   // حافة أغمق
  mx.globalCompositeOperation = 'destination-in'; mx.fillStyle = '#fff'; shape(mx); mx.fill();   // قصّ شكل الورقة بالشفافية (قناة ألفا بنفس النسيج)
  const map = new THREE.CanvasTexture(mc), alpha = map; void ac;
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 1;
  return (_leafTex = { map, alpha });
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
  leafA: 0x1b5e2a, leafB: 0x3f8f3a, leafLen: 0.26, leafWid: 0.11, leafN: 20, leafUp: 0.1, leafDroop: 0.15
};
type FruitKind = 'round' | 'lemon' | 'flat' | 'lime' | 'fig' | 'pear' | 'pomegranate' | 'plum' | 'apricot' | 'grape';
const FRUIT_KIND: Record<string, FruitKind> = { lemon: 'lemon', turunj: 'lemon', sweetlemon: 'lemon', lime: 'lime', yousfi: 'flat', mandarin: 'flat' };

/** أشجار الفواكه: كل نوع له هيئته الحقيقية (التين عريض الأوراق ومتفرع من الأرض، الرمان شجيرة، العرموط هرمي، العنب كرمة متدلية ...) */
const FRUIT_STYLES: Record<string, Partial<Style> & { nFruit: number }> = {
  fig: {   // تين: جذوع رمادية ملساء، تاج عريض مفلطح، أوراق كبيرة مفصصة
    h: 3.0, bark: 0x9a8f80, nTrunks: 3, trunkSpread: 0.14, trunkH: 0.55, trunkR: 0.075, lean: 0.3, twist: 0.5, spread: 1.15, lenTop: 0.75, lenK: 0.8, lift: 0.04, droop: 0.2,
    blobR: 0.42, flat: 0.7, push: 0.2, leafA: 0x3e7a28, leafB: 0x6fae3c, leafLen: 0.34, leafWid: 0.17, leafN: 18, leafDroop: 0.35, nFruit: 16
  },
  grape: {   // عنب: كرمة بجذع ملتوي وأذرع تمتد وتتدلى، أوراق كبيرة فاتحة، عناقيد معلّقة
    h: 2.2, bark: 0x6b5a48, nTrunks: 2, trunkSpread: 0.1, trunkH: 0.8, trunkR: 0.06, lean: 0.4, twist: 1.0, spread: 1.35, lenTop: 0.8, lenK: 0.8, lift: 0.0, droop: 0.45, wob: 0.7,
    blobR: 0.4, flat: 0.5, push: 0.15, leafA: 0x4a9535, leafB: 0x8cc650, leafLen: 0.3, leafWid: 0.19, leafN: 22, leafDroop: 0.5, leafUp: 0.0, nFruit: 14
  },
  plum: {   // كوجه: شجرة متوسطة بتاج مستدير، لحاء داكن، أوراق خضراء غامقة
    h: 3.2, bark: 0x5a4a44, trunkH: 0.95, trunkR: 0.1, lean: 0.12, spread: 0.9, lenTop: 0.85, blobR: 0.37, flat: 0.85,
    leafA: 0x2f6e2f, leafB: 0x5d9e3d, leafLen: 0.19, leafWid: 0.085, leafN: 34, nFruit: 26
  },
  apricot: {   // مشمش: تاج مستدير مفتوح، لحاء بني، أوراق قلبية فاتحة
    h: 3.4, bark: 0x6e5848, trunkH: 1.05, trunkR: 0.11, lean: 0.14, spread: 1.0, lenTop: 0.9, blobR: 0.4, flat: 0.8,
    leafA: 0x4a8f38, leafB: 0x7fb84c, leafLen: 0.18, leafWid: 0.1, leafN: 32, nFruit: 24
  },
  pomegranate: {   // رمان: شجيرة متعددة السيقان، أوراق صغيرة لامعة ضيقة
    h: 2.5, bark: 0x7a5a42, nTrunks: 4, trunkSpread: 0.13, trunkH: 0.55, trunkR: 0.045, lean: 0.32, twist: 0.7, spread: 0.85, lenTop: 0.7, lenK: 0.75, rK: 0.62, lift: 0.1,
    blobR: 0.3, flat: 0.95, push: 0.3, leafA: 0x2c7a2e, leafB: 0x6cc04a, leafLen: 0.15, leafWid: 0.04, leafN: 44, leafUp: 0.15, nFruit: 16
  },
  pear: {   // عرموط: شجرة هرمية منتصبة، أوراق داكنة لامعة بيضاوية
    h: 3.7, bark: 0x6a5a4a, trunkH: 1.2, trunkR: 0.09, lean: 0.04, twist: 0.3, spread: 0.55, lenTop: 0.95, lenK: 0.75, lift: 0.14, droop: 0.04,
    blobR: 0.34, flat: 1.05, push: 0.3, leafA: 0x1e5a26, leafB: 0x43893c, leafLen: 0.2, leafWid: 0.085, leafN: 34, nFruit: 22
  }
};
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** ثمرة: كرة ناعمة بتشويه حسب النوع (حمضيات: حلمة الليمون · كمثرى العرموط · دمعة التين · تاج الرمان · عنقود العنب) */
function fruitGeo(kind: FruitKind, R: number) {
  if (kind === 'grape') {   // عنقود: ~30 حبة مرصوصة على شكل مخروط معكوس، معلّق من القمة
    const parts: THREE.BufferGeometry[] = [], rr = rngOf(777), r = R * 0.34;
    const layers = [[1, 0], [5, 0.26], [6, 0.46], [6, 0.5], [5, 0.4], [4, 0.28], [2, 0.14], [1, 0]];
    layers.forEach(([n, rad], li) => {
      for (let k = 0; k < n; k++) {
        const a = (k / Math.max(1, n)) * TAU + li * 0.7 + rr() * 0.3, y = R * 1.5 - li * r * 1.5;
        const g = new THREE.IcosahedronGeometry(r * (0.92 + rr() * 0.16), 1);
        g.translate(Math.cos(a) * rad * R * 1.05, y + (rr() - 0.5) * r * 0.3, Math.sin(a) * rad * R * 1.05);
        g.deleteAttribute('uv'); g.deleteAttribute('normal'); parts.push(g.index ? g.toNonIndexed() : g);
      }
    });
    return mergeGeometries(parts, false) as THREE.BufferGeometry;
  }
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.getAttribute('position');
  const sc = kind === 'lemon' ? [0.8, 1.12, 0.8] : kind === 'flat' ? [1.08, 0.82, 1.08] : kind === 'lime' ? [0.92, 1.0, 0.92]
    : kind === 'pear' ? [0.95, 1.3, 0.95] : kind === 'fig' ? [0.92, 1.1, 0.92] : kind === 'pomegranate' ? [1.04, 0.96, 1.04]
    : kind === 'plum' ? [0.95, 1.02, 0.95] : kind === 'apricot' ? [1.0, 0.95, 1.0] : [1, 0.94, 1];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y, pore = 1 + (fract(Math.sin(x * 91.3 + y * 47.7 + z * 63.1) * 4375.5) - 0.5) * (kind === 'plum' || kind === 'apricot' ? 0.012 : 0.035);
    if (kind === 'lemon') { if (ny > 0.86) y += (ny - 0.86) * 1.1; if (ny < -0.9) y -= (-0.9 - ny) * 0.5; }
    if (kind === 'pear') {   // كمثرى: قاعدة عريضة وعنق ضيق ممدود
      const t = smooth(-0.1, 1, ny), w = 1 - 0.62 * t * t; x *= w; z *= w; if (ny > 0.35) y += (ny - 0.35) * 0.55;
    }
    if (kind === 'fig') {    // تينة: دمعة مقلوبة، الجزء السفلي ممتلئ والعنق مدبب
      const w = 1 - 0.5 * smooth(0, 1, ny); x *= w; z *= w; if (ny < -0.88) y += (ny + 0.88) * 0.8;   // «عين» التينة تحت
    }
    if (kind === 'pomegranate') {   // كتفان مسطحان أعلى الرمانة تحمل التاج
      if (ny > 0.78) { y = 0.78 + (ny - 0.78) * 0.35; const d = 1 - (ny - 0.78) * 0.5; x *= d; z *= d; }
    }
    if (kind === 'plum') {   // خط التحام خفيف على جانب الثمرة
      const d = Math.abs(x) < 0.12 && z > 0 ? 0.035 * (1 - Math.abs(x) / 0.12) : 0; x *= 1 - d; z *= 1 - d * 1.5;
    }
    if (kind === 'apricot' && Math.abs(x) < 0.1 && z > 0) { const d = 0.04 * (1 - Math.abs(x) / 0.1); z *= 1 - d; }
    if (kind !== 'pear' && kind !== 'fig' && kind !== 'pomegranate' && ny > 0.85) { const d = 1 - (ny - 0.85) * 0.5; x *= d; z *= d; y -= (ny - 0.85) * 0.25; }   // انخفاض صغير عند العنق
    p.setXYZ(i, x * sc[0] * pore * R, y * sc[1] * pore * R, z * sc[2] * pore * R);
  }
  return g;
}
/** لون الثمرة حسب النوع: تدرجات حقيقية (احمرار جانب المشمش، زهر الكوجه البودري، عنق التين الأخضر ...) */
function fruitColor(kind: FruitKind, base: THREE.Color, x: number, y: number, z: number, R: number, n: number): THREE.Color {
  const u = y / R, green = C(0x6f9a2a);
  switch (kind) {
    case 'fig': return mul(mix(mix(base, C(0x8a7a3a), smooth(0.1, 0.95, u) * 0.75), C(0x2a1424), smooth(-0.2, -0.95, u) * 0.4), 0.9 + n * 0.2);
    case 'pear': return mul(mix(mix(base, C(0xe8d84a), smooth(-1, 0.4, u) * 0.35), C(0xc0603a), smooth(0.2, 1, x / R) * 0.28 * smooth(-0.6, 0.2, u)), 0.92 + n * 0.14);
    case 'pomegranate': return mul(mix(mix(base, C(0xe85a2a), smooth(0.2, 1, x / R + 0.2) * 0.4), C(0x6a1810), smooth(0.3, 1, -u) * 0.35), 0.92 + n * 0.16);
    case 'plum': return mul(mix(mix(base, C(0x9aa8d0), 0.22 * (0.6 + n * 0.8)), C(0x3a0f2a), smooth(0.2, 1, -u) * 0.3), 0.95 + n * 0.1);
    case 'apricot': return mul(mix(mix(base, C(0xffc860), smooth(-1, 0.5, -x / R) * 0.55), C(0xd9442a), smooth(0.1, 1, x / R) * 0.5), 0.95 + n * 0.1);
    case 'grape': return mul(mix(base, C(0x8b7ab8), 0.2 + n * 0.25 + smooth(0.2, 1, (x + z) / R) * 0.15), 0.9 + n * 0.25);
    default: return mul(mix(base, green, Math.max(0, (u - 0.55) * 0.9) * (kind === 'lime' ? 0.2 : 0.45)), 0.9 + n * 0.16 + (u < -0.3 ? 0.04 : 0));
  }
}

interface Tip { p: THREE.Vector3; d: THREE.Vector3; R?: number }

function makeGeometry(def: CropDef): Record<string, THREE.BufferGeometry> {
  const key = def.id.replace(/^tree_/, '');
  const isFruitSp = def.kind === 'fruit', spKey = def.id.replace(/^fruit_/, '');
  const isCit = def.kind === 'citrus' || isFruitSp;   // شجرة مثمرة (حمضيات أو فواكه)
  const S: Style = { ...DEF, ...(isFruitSp ? { ...CIT, ...(FRUIT_STYLES[spKey] ?? {}) } : isCit ? CIT : (STYLES[key] ?? {})) };
  const nFruit = isFruitSp ? (FRUIT_STYLES[spKey]?.nFruit ?? 22) : 22;
  if (isCit) { const sh = (hash(def.id) % 7) / 7; S.leafA = C(S.leafA).lerp(C(0x2a7a35), sh * 0.4).getHex(); S.leafB = C(S.leafB).lerp(C(0x6fae45), sh * 0.5).getHex(); }
  const fruitKind: FruitKind = isFruitSp ? (spKey as FruitKind) : (FRUIT_KIND[key.replace(/^citrus_/, '')] ?? 'round');
  const fruitAnchors: { pos: THREE.Vector3; n: THREE.Vector3 }[] = [];
  const rnd = rngOf(hash(def.id)), acc = new Acc(), tips: Tip[] = [];
  const barkA = C(S.bark), barkB = mix(barkA, C(0x20150d), 0.5);
  if (S.split) acc.bucket = 'wood';
  const rUnit = () => { const u = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - u * u); return V(s * Math.cos(a), u, s * Math.sin(a)); };

  // ----- الجذع والأغصان -----
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, trunk = false) => {
    const d = b.clone().sub(a), len = d.length(); if (len < 0.01) return;
    const tint = 0.9 + 0.2 * fract(Math.sin(a.x * 12.9898 + a.y * 78.233 + a.z * 37.719) * 43758.5453);
    const fr = trunk ? 9 : 5;
    acc.add(new THREE.CylinderGeometry(r1, r0, len, trunk ? 8 : 6, trunk ? 2 : 1, true), place(a.clone().addScaledVector(d, 0.5), d),
      (x, y, z) => {   // لحاء: أخاديد طولية + تفاوت لون + عتمة عند القاعدة
        const ang = Math.atan2(z, x), t = y / len, groove = 0.8 + 0.28 * (0.5 + 0.5 * Math.sin(ang * fr + t * 2.5 + a.x * 3));
        const n = 0.93 + 0.14 * fract(Math.sin(ang * 31.7 + t * 57.3 + a.z * 9.1) * 9631.7);
        return mul(mix(barkB, barkA, 0.5 + t * 0.7), groove * n * tint);
      }, true);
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
      limb(cur, nxt, r * f0 * (depth === 0 && s === 0 ? 1.3 : 1), r * f1, depth === 0);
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
  const leafA = C(S.leafA), leafB = C(S.leafB), LEAF = leafCardGeo(S.leafLen, S.leafWid * 1.25);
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
      const dark = mul(base, 0.6), light = mix(base, C(0xe8ffb8), 0.05);
      acc.add(blobGeo(R * 0.86, S.flat, S.rough, ti * 7.13 + sb), at(center), (x, y, z) => {
        const h = y / (R * S.flat), n = fract(Math.sin(x * 91.7 + y * 53.1 + z * 17.3) * 9631.7);
        return mix(dark, light, 0.45 + h * 0.3 + (n - 0.5) * 0.25);
      }, true);
      // أوراق كثيفة تبرز خارج الكتلة (حافة ممزقة مثل الشجر الحقيقي)
      const nl = Math.round(S.leafN * (S.leafLen < 0.3 ? 0.45 : 0.8) * (sb === 0 ? 1 : 0.6));
      acc.soft = { c: center.clone(), k: 0.6 };
      for (let i = 0; i < nl; i++) {
        const n = rUnit(); n.y = n.y * 0.7 + S.leafUp; n.normalize();
        const dir = tilt(n, (rnd() - 0.5) * 0.9, rnd() * TAU); dir.y -= S.leafDroop; dir.normalize();
        const ao = 0.74 + 0.4 * smooth(-0.7, 0.8, n.y), yel = rnd() < 0.12 ? C(0xb7b84a) : null;   // الأوراق السفلية أغمق، وقليل منها مصفرّ
        let c0 = mix(mul(base0, 0.6), mul(base0, 1.35), rnd()); if (yel) c0 = mix(c0, yel, 0.45); c0 = mul(c0, ao);
        const c1 = mul(mix(c0, C(0xd8f5a0), 0.18), 1.22);
        acc.add(LEAF, place(sur(n, 0.9 + rnd() * 0.4), dir, (0.8 + rnd() * 0.6) * (S.leafLen < 0.3 ? 1.15 : 1.05), rnd() * TAU), (_x, y) => mix(c0, c1, y / S.leafLen), false, true);
      }
      acc.soft = null;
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

  // ----- الثمار: معلّقة داخل الأوراق، لونها من الصنف، مع كأس وعنق حسب النوع -----
  if (isCit && fruitAnchors.length) {
    acc.bucket = 'fruit';
    const R = 0.115 * (def.fruitScale ?? 1) * (fruitKind === 'lime' ? 0.82 : 1), FG = fruitGeo(fruitKind, R);
    const cBase = C(def.color ?? 0xf5a623);
    const crown = fruitKind === 'pomegranate';
    const hasCalyx = !isFruitSp || crown;   // الحمضيات والرمان لهم كأس؛ التين/الكمثرى/الكوجه/المشمش بعنق فقط
    const CAL = hasCalyx ? (crown ? starGeo(6, R * 0.5, R * 0.17, C(0x7a2a14), C(0xa83a1c), 0.5) : starGeo(5, R * 0.55, R * 0.26, C(0x2f5f22), C(0x4f8a2f), 1.5)) : undefined;
    const STEM = new THREE.CylinderGeometry(0.007, 0.01, fruitKind === 'grape' ? 0.14 : 0.08, 4, 1, true);
    const pool = fruitAnchors.sort(() => rnd() - 0.5).slice(0, nFruit);
    const hang = fruitKind === 'grape' ? 0.25 : fruitKind === 'fig' || fruitKind === 'pear' ? 0.5 : 0.9;
    for (const a of pool) {
      const dir = tilt(Y, rnd() * hang, rnd() * TAU), up = dir.clone();
      const c = mix(cBase, cBase.clone().offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.08), 1);
      const center = a.pos.clone().addScaledVector(up, fruitKind === 'grape' ? -R * 1.55 : -R * 1.05);
      acc.add(FG, place(center, dir, 0.9 + rnd() * 0.2, rnd() * TAU), (x, y, z) => {
        const n = fract(Math.sin(x * 211.7 + y * 97.1 + z * 53.3) * 9631.7);
        return fruitColor(fruitKind, c, x, y, z, R, n);
      }, true);
      if (CAL) acc.add(CAL, place(center.clone().addScaledVector(up, R * (crown ? 0.78 : 0.9)), up, 1, rnd() * TAU));
      acc.add(STEM, place(center.clone().addScaledVector(up, fruitKind === 'grape' ? R * 1.75 : R * 1.05 + 0.03), up), C(isFruitSp && fruitKind !== 'pomegranate' ? 0x6a5a30 : 0x5a6a2a));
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
/** شدة ضوء النهار (0 ليلاً … 1 نهاراً) لتوهّج الأوراق الشفافة — يضبطها main.ts كل فريم */
export const foliageLight = { value: 1 };
export function setFoliageLight(v: number) { foliageLight.value = Math.max(0, Math.min(1, v)); }
/** مادة بألوان رؤوس + ريح بالشيدر: الأغصان العالية تنحني، والأوراق ترفرف بطور مختلف لكل ورقة */
export function windMat(key: string, o: { bend: number; flutter: number; start: number; rough: number; sss?: number; coat?: number; leaf?: boolean }) {
  const base: THREE.MeshStandardMaterialParameters = { vertexColors: true, roughness: o.coat ? Math.min(o.rough, 0.3) : o.rough, metalness: 0, side: THREE.DoubleSide };
  if (o.leaf) { const t = leafTextures(); base.map = t.map; base.alphaTest = 0.5; }
  const m = new THREE.MeshStandardMaterial(base);   // (coat = لمعة خفيفة بخفض الخشونة فقط، بدون MeshPhysical الثقيل)
  const f = (v: number) => v.toFixed(5);
  m.onBeforeCompile = sh => {
    if (o.sss) addTranslucency(sh, o.sss);
    sh.uniforms.uTime = windTime;
    if (!o.bend && !o.flutter) return;   // بدون ريح: شيدر عادي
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
  m.customProgramCacheKey = () => `${key}-s${o.sss ?? 0}-c${o.coat ?? 0}-l${o.leaf ? 1 : 0}`;
  return m;
}
/** شفافية الأوراق والبتلات (ضوء ينفذ منها): توهّج أخضر دافئ عند الحواف وفي الجهة المظلمة، يخفت ليلاً */
export function addTranslucency(sh: any, k: number) {
  sh.uniforms.uSss = foliageLight;
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uSss;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    float sssD = 1.0 - abs(dot(normalize(vViewPosition), normal)); float sssF = sssD * sssD;
    totalEmissiveRadiance += diffuseColor.rgb * uSss * (${(k * 0.3).toFixed(4)} + ${k.toFixed(4)} * sssF);`);
}
/** ظل تلامس ناعم تحت الشجرة/النبتة (قرص شعاعي شفاف) — يثبّت النبات بالأرض */
let _csTex: THREE.CanvasTexture | null = null, _csMat: THREE.MeshBasicMaterial | null = null, _csGeo: THREE.PlaneGeometry | null = null;
export function contactShadow(radius: number, opacity = 0.42): THREE.Mesh {
  if (!_csTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx = cv.getContext('2d')!, g = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
    _csTex = new THREE.CanvasTexture(cv);
    _csMat = new THREE.MeshBasicMaterial({ map: _csTex, transparent: true, depthWrite: false, opacity, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    _csGeo = new THREE.PlaneGeometry(1, 1); _csGeo.rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(_csGeo!, _csMat!);
  m.scale.set(radius * 2, 1, radius * 2); m.position.y = 0.03; m.renderOrder = 1; m.userData.noShadow = true;
  return m;
}
const TREE_MAT = windMat('tree-wind-v4', { bend: 0.0045, flutter: 0.012, start: 0.8, rough: 0.74, sss: 0.4, leaf: true });
const CIT_LEAF_MAT = windMat('cit-leaf-static-v1', { bend: 0, flutter: 0, start: 0.3, rough: 0.42, sss: 0.25, leaf: true });
const CIT_FRUIT_MAT = windMat('cit-fruit-static-v1', { bend: 0, flutter: 0, start: 0.3, rough: 0.34, coat: 0.45 });
const CIT_WOOD_MAT = windMat('cit-wood-static-v1', { bend: 0, flutter: 0, start: 0.3, rough: 0.9 });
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
