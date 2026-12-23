import * as THREE from 'three';
// الحائط بلوكة بلوكة (مثل كلاش): 177 بلوكة × 10 لفلات
export const WALL_BLOCKS = 177, WALL_MAX = 10;
// price: سعر البلوكة (اللفل 10 بالجواهر)
export const WALL_LV = [
  { name: 'طين مرصوص', price: 0, h: 1.2 },
  { name: 'لبن مفخور وخشب', price: 3000, h: 1.35 },
  { name: 'حجر جبلي', price: 5000, h: 1.5 },
  { name: 'طابوق بغدادي', price: 8000, h: 1.7 },
  { name: 'رخام وذهب', price: 12000, h: 1.85 },
  { name: 'قاشاني أزرق', price: 18000, h: 2.05 },
  { name: 'قلعة العقيق', price: 25000, h: 2.2 },
  { name: 'بازلت وذهب', price: 35000, h: 2.35 },
  { name: 'قصر السلطان', price: 50000, h: 2.55 },
  { name: 'الذهب العباسي', price: 75000, h: 2.75 },
  { name: 'الألماس الأسطوري', price: 100, h: 3.1 },
];
/** القيمة المخزونة بـ estate.wall: ‏1000+عدد الترقيات. القيم القديمة 0..3 تتحول للفل نفسه كامل */
export const wallCount = (v: number) => Math.min(WALL_BLOCKS * WALL_MAX, v >= 1000 ? Math.floor(v) - 1000 : Math.max(0, Math.min(3, Math.floor(v) || 0)) * WALL_BLOCKS);
export const wallFlagLv = (v: number) => Math.floor(wallCount(v) / WALL_BLOCKS);
// ---------- أشكال اللفلات (0..10) ----------
// [طابوق1, طابوق2, المفصل, العمود, رأس العمود, الزخرفة, الراية, الجوهرة, توهج]
const ST: [string, string, string, string, string, string, string, string, number][] = [
  ['#b08d5c', '#9a784b', '#7d613d', '#9a784b', '#9a784b', '#8a6c43', '', '', 0],
  ['#a8632c', '#7c441c', '#5a3014', '#8f5222', '#e8b96a', '#aeb4bd', '', '', 0],          // جذوع خشب
  ['#a3a3a8', '#86868d', '#55555c', '#96969d', '#b9b9bf', '#a8a8ae', '', '', 0],          // حجر رمادي
  ['#e0b266', '#c8944a', '#8d6530', '#d6a558', '#efcd8a', '#e8c07a', '', '', 0],          // حجر رملي
  ['#d9d2c4', '#bdb5a6', '#8a8274', '#d8b978', '#f2b824', '#e6e0d2', '#173a8c', '', 0],
  ['#dcb878', '#c29a58', '#8a6a34', '#e6c27a', '#f5bd22', '#f5bd22', '#1c46b0', '#35b8ff', 0],
  ['#e4e6ee', '#c4c8d6', '#8d93a8', '#eef0f6', '#cfd4e2', '#f4f5fa', '#1f55d8', '#28c8ff', 0],
  ['#46434c', '#302e36', '#17161b', '#3a3741', '#55515d', '#77727f', '#b01722', '#e81f3c', 0],
  ['#7a3cc4', '#57279a', '#2c1258', '#6a30b4', '#8e52d8', '#b58be6', '#3d1580', '#b43cff', .12],
  ['#ece3cc', '#d5c8a8', '#9c8a62', '#f0d99a', '#f8c11c', '#f8c11c', '#1a47b8', '#2aa8ff', .06],
  ['#ffd14a', '#e0a012', '#8a5c00', '#ffc62a', '#ffd23c', '#ffdc5a', '#1238b0', '#2ab4ff', .22]];
const mats = new Map<string, THREE.MeshStandardMaterial>();
function solid(c: string, metal = 0, rough = .8, glow = 0) {
  const key = [c, metal, rough, glow].join(); let m = mats.get(key);
  if (!m) mats.set(key, m = new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough, emissive: c, emissiveIntensity: glow, flatShading: true }));
  return m;
}
function brick(lv: number) {
  const key = 'b' + lv; let m = mats.get(key); if (m) return m;
  const [c1, c2, line, , , , , , glow] = ST[lv];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!;
  let seed = lv * 97 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = line; g.fillRect(0, 0, 256, 256);
  if (lv === 1) for (let x = 0; x < 256; x += 8) { g.fillStyle = rnd() > .5 ? c1 : c2; g.fillRect(x, 0, 4 + rnd() * 4, 256); }
  else for (let r = 0; r < 5; r++) for (let k = -1; k < 3; k++) {
    const x = k * 85 + (r % 2 ? 42 : 0) + 3, y = r * 51 + 3;
    g.fillStyle = rnd() > .5 ? c1 : c2; g.beginPath(); g.roundRect(x, y, 79, 45, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + 4, y + 2, 71, 5);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x + 4, y + 38, 71, 5);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: t, roughness: .7, metalness: lv === 10 ? .3 : 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow });
  mats.set(key, m); return m;
}
function plate(pts: [number, number][], depth: number) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
/** يبني بلوكة وحدة ويرجع أجزاءها (كل جزء مع خامته) */
export function buildBlock(lv: number, x: number, z: number, alongX: boolean, add: (m: THREE.Material, g: THREE.BufferGeometry) => void) {
  const h = WALL_LV[lv].h;
  const [, , , pil, capC, trimC, ban, gemC] = ST[lv];
  const gold = lv === 4 || lv === 5 || lv >= 9;
  const put = (m: THREE.Material, g: THREE.BufferGeometry, u: number, y: number, v = 0) => {
    g.translate(u, y, v); if (!alongX) g.rotateY(-Math.PI / 2); add(m, g.translate(x, 0, z));
  };
  const box = (m: THREE.Material, w: number, hh: number, d: number, u: number, y: number, v = 0) => put(m, new THREE.BoxGeometry(w, hh, d), u, y, v);

  if (lv === 1) {                                   // صف جذوع بحزام حديد
    [-.8, -.4, 0, .4, .8].forEach((u, i) => {
      const hh = h + (i % 2 ? -.2 : .15), r = i % 2 ? .19 : .23;
      put(brick(1), new THREE.CylinderGeometry(r, r, hh, 10), u, hh / 2);
      put(solid(capC), new THREE.CylinderGeometry(r * .88, r * .95, .08, 10), u, hh + .03);
      put(solid(trimC, .6, .35), new THREE.CylinderGeometry(r + .025, r + .025, .16, 10), u, h * .58);
    });
    return;
  }
  box(brick(lv), 1.94, h, .5, 0, h / 2);
  const trim = solid(trimC, gold ? .45 : 0, gold ? .35 : .8, lv === 10 ? .2 : 0);
  box(trim, 2, .18, .66, 0, h + .08);                // تاج
  if (lv === 0) return;
  box(trim, 2, .2, .68, 0, .1);                      // قاعدة
  const PU = -.74, MU = .26, top = h + .42;
  box(solid(pil, gold ? .3 : 0, .6), .5, top, .74, PU, top / 2);     // العمود
  box(trim, .62, .16, .86, PU, top + .06);
  box(trim, .6, .18, .84, PU, .12);
  if (lv <= 3) { box(solid(capC), .56, .2, .8, PU, top + .23); return; }

  const cap = solid(capC, gold ? .5 : .1, .35, lv === 10 ? .25 : 0);
  const gem = gemC ? solid(gemC, .2, .15, .55) : null;
  if (lv >= 6 && lv <= 8) {                          // بلورة فوق العمود
    put(gem!, new THREE.OctahedronGeometry(.27).scale(1, 1.5, 1), PU, top + .55);
    put(solid(trimC, .2, .25, .1), new THREE.ConeGeometry(.17, .34, 4), MU, h + .34);
  } else {                                           // هرم ذهبي
    put(cap, new THREE.ConeGeometry(.4, .46, 4).rotateY(Math.PI / 4), PU, top + .37);
    if (lv >= 5) put(cap, new THREE.ConeGeometry(.24, .28, 4).rotateY(Math.PI / 4), MU, h + .31);
  }
  const flag = solid(ban, 0, .7, .1), bh = h * .66, by = h * .9;
  for (const s of [-1, 1]) {                         // الزخرفة على الوجهين
    const shield = (m: THREE.Material, u: number, y: number, v: number, w: number, hh: number, d = .05) =>
      put(m, plate([[-w / 2, 0], [w / 2, 0], [w / 2, -hh * .75], [0, -hh], [-w / 2, -hh * .75]], d), u, y, s * v);
    shield(trim, PU, by + .05, .38, .36, bh + .1);
    shield(flag, PU, by, .41, .26, bh);
    if (lv === 4) continue;
    if (lv === 5 || lv === 9) { shield(flag, -.2, by, .27, .28, bh); shield(flag, .72, by, .27, .28, bh); }
    if (lv === 7) shield(flag, MU, by, .27, .42, bh);
    const k = lv === 10 ? 1.3 : lv === 9 ? 1.15 : .9, ey = h * .62;
    if (lv === 6 || lv === 10) shield(flag, MU, h * .78, .29, .72 * k, h * .7);
    if (lv !== 7) {                                  // شعار معيّن بوسطه جوهرة
      put(trim, new THREE.OctahedronGeometry(.34 * k).scale(1, 1.1, .2), MU, ey, s * .31);
      put(flag, new THREE.OctahedronGeometry(.23 * k).scale(1, 1.1, .3), MU, ey, s * .35);
    }
    put(gem!, new THREE.OctahedronGeometry(.13 * k).scale(1, 1.2, .6), MU, ey, s * .4);
  }
  if (lv === 10) for (const u of [-.2, .72]) box(trim, .14, h, .6, u, h / 2);
}
/** مكان البلوكة رقم i */
export function wallPos(i: number): [number, number, boolean] {
  if (i < 21) return [4 + i * 2, 45, true];
  if (i < 66) return [45, 44 - (i - 21) * 2, false];
  if (i < 111) return [44 - (i - 66) * 2, -45, true];
  if (i < 156) return [-45, -44 + (i - 111) * 2, false];
  return [-44 + (i - 156) * 2, 45, true];
}
// ---------- صور المتجر: تصوير حقيقي لنفس البلوكة ----------
const thumbs: string[] = [];
export function wallThumb(lv: number) {
  if (!thumbs.length) {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(160, 160);
    const cam = new THREE.PerspectiveCamera(35, 1, .1, 50); cam.position.set(2.8, 3.7, 5.9); cam.lookAt(0, 1.7, 0);
    for (let l = 0; l <= WALL_MAX; l++) {
      const sc = new THREE.Scene(); sc.background = new THREE.Color(0xa9d6ee);
      const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 5, 4); sc.add(sun, new THREE.HemisphereLight(0xffffff, 0x7a6a50, 1.4));
      buildBlock(l, 0, 0, true, (m, g) => sc.add(new THREE.Mesh(g, m)));
      r.render(sc, cam); thumbs.push(r.domElement.toDataURL());
      sc.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    }
    r.dispose(); r.forceContextLoss();
  }
  return thumbs[lv];
}
// ---------- الكاميرا تروح على البلوكة اللي تطورت ----------
let peek: { t: number; x: number; z: number; d: number; ring: THREE.Mesh; done: () => void } | null = null;
export function startPeek(scene: THREE.Scene, first: number, last: number, done: () => void) {
  if (peek) { peek.ring.removeFromParent(); peek.done(); }
  const [x, z] = wallPos(Math.floor((first + last) / 2));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, .08, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  ring.position.set(x, .2, z); ring.rotation.x = Math.PI / 2; scene.add(ring);
  peek = { t: performance.now(), x, z, d: 6 + Math.min(16, (last - first) * .5), ring, done };
}
export function peekCamera(camera: THREE.Camera) {
  if (!peek) return;
  const k = (performance.now() - peek.t) / 2800, { x, z, d, ring } = peek;
  if (k >= 1) { ring.removeFromParent(); ring.geometry.dispose(); const f = peek.done; peek = null; return f(); }
  const side = Math.abs(x) === 45;
  camera.position.set(side ? x - Math.sign(x) * d : x + 2.5, 3.5 + d * .35, side ? z + 2.5 : z - Math.sign(z) * d);
  camera.lookAt(x, 1.4, z); ring.position.y = .2 + ((k * 3) % 1) * 3.4;
}
