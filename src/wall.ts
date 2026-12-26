import * as THREE from 'three';
// الحائط بلوكة بلوكة (مثل كلاش): 177 بلوكة × 10 لفلات
export const WALL_BLOCKS = 177, WALL_MAX = 10;
// price: سعر البلوكة (اللفل 10 بالجواهر)
export const WALL_LV = [
  { name: 'طين مرصوص', price: 0, h: 1.2 },
  { name: 'لبن مفخور وخشب', price: 6000, h: 1.35 },
  { name: 'حجر جبلي', price: 10000, h: 1.5 },
  { name: 'طابوق بغدادي', price: 16000, h: 1.7 },
  { name: 'رخام وذهب', price: 24000, h: 1.85 },
  { name: 'قاشاني أزرق', price: 36000, h: 2.05 },
  { name: 'قلعة العقيق', price: 50000, h: 2.2 },
  { name: 'بازلت وذهب', price: 70000, h: 2.35 },
  { name: 'قصر السلطان', price: 100000, h: 2.55 },
  { name: 'الذهب العباسي', price: 150000, h: 2.75 },
  { name: 'الألماس الأسطوري', price: 100, h: 3.1 },
];
/** القيمة المخزونة بـ estate.wall: ‏1000+عدد الترقيات. القيم القديمة 0..3 تتحول للفل نفسه كامل */
export const wallCount = (v: number) => Math.min(WALL_BLOCKS * WALL_MAX, v >= 1000 ? Math.floor(v) - 1000 : Math.max(0, Math.min(3, Math.floor(v) || 0)) * WALL_BLOCKS);
export const wallFlagLv = (v: number) => Math.floor(wallCount(v) / WALL_BLOCKS);
// ---------- أشكال اللفلات (0..10) ----------
// [اللوح, العرق, العمود, الإطار, الراية, الجوهرة]
const ST: string[][] = [
  ['#b08d5c', '#7d613d', '#9a784b', '#8a6c43', '', ''],
  ['#8a4a20', '#3d1f0c', '#aaa6a2', '#8d8985', '', ''],
  ['#b4b1ae', '#6c6966', '#c4c0bc', '#d8d5d0', '#173a9c', ''],
  ['#35333a', '#0f0e12', '#b5aca0', '#d9ae3a', '#17161c', '#dfe6f0'],
  ['#e8ddcc', '#a8987c', '#efdfb8', '#efb422', '#173a9c', '#2a9dff'],
  ['#1d1c22', '#a8842c', '#eed9a4', '#f5b81c', '#17161c', '#ffd23c'],
  ['#0f6b45', '#8fd9a8', '#eed9a4', '#f5b81c', '#0d5236', '#35c8ff'],
  ['#9c101c', '#ee8a70', '#eed9a4', '#f5b81c', '#a3101c', '#ff4a5a'],
  ['#57209e', '#d29cff', '#d9cbe8', '#e8b640', '#2c1a8a', '#d04cff'],
  ['#10397e', '#7fbcff', '#f3dc9c', '#ffbe1c', '#173a9c', '#35b8ff'],
  ['#efe7d6', '#c9a040', '#ffe0a0', '#ffc21c', '#173a9c', '#35b8ff']];
const mats = new Map<string, THREE.MeshStandardMaterial>();
function solid(c: string, metal = 0, rough = .8, glow = 0) {
  const key = [c, metal, rough, glow].join(); let m = mats.get(key);
  if (!m) mats.set(key, m = new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough, emissive: c, emissiveIntensity: glow, flatShading: true }));
  return m;
}
function panel(lv: number) {
  const key = 'p' + lv; let m = mats.get(key); if (m) return m;
  const [c, line] = ST[lv];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!;
  let seed = lv * 97 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = c; g.fillRect(0, 0, 256, 256); g.strokeStyle = line; g.lineWidth = 4;
  if (lv === 1) for (let y = 0; y < 256; y += 42) { g.strokeRect(-4, y, 264, 42); g.fillStyle = 'rgba(255,190,110,.18)'; g.fillRect(0, y + 5, 256, 6); }
  else if (lv <= 3) for (let r = 0; r < 5; r++) for (let k = -1; k < 4; k++) g.strokeRect(k * 72 + (r % 2) * 36, r * 52, 72, 52);
  else for (let i = 0; i < 16; i++) {               // عروق المرمر
    g.lineWidth = 1 + rnd() * 2.5; let x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 4; j++) g.lineTo(x += rnd() * 70 - 35, y += rnd() * 70 - 35);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: t, roughness: lv >= 5 ? .35 : .8 });
  mats.set(key, m); return m;
}
function plate(pts: [number, number][], depth: number) {
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
/** صور لفل 10 (مقصوصة من تصميم صاحب اللعبة) بألوانها الأصلية */
const imgs = new Map<string, THREE.MeshBasicMaterial>();
export function lv10Mat(name: 'gate' | 'door' | 'wall') {
  let m = imgs.get(name); if (m) return m;
  const t = new THREE.TextureLoader().load(`lv10/${name}.png`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  imgs.set(name, m = new THREE.MeshBasicMaterial({ map: t, alphaTest: .5, toneMapped: false }));
  return m;
}
lv10Mat('gate'); lv10Mat('door'); lv10Mat('wall');   // تحميل مسبق حتى تطلع صور المتجر
/** يبني بلوكة وحدة ويرجع أجزاءها (كل جزء مع خامته) */
export function buildBlock(lv: number, x: number, z: number, alongX: boolean, add: (m: THREE.Material, g: THREE.BufferGeometry) => void) {
  const h = WALL_LV[lv].h;
  const [, , pil, tr, ban, gemC] = ST[lv];
  const put = (m: THREE.Material, g: THREE.BufferGeometry, u: number, y: number, v = 0) => {
    g.translate(u, y, v); if (!alongX) g.rotateY(-Math.PI / 2); add(m, g.translate(x, 0, z));
  };
  const box = (m: THREE.Material, w: number, hh: number, d: number, u: number, y: number, v = 0) => put(m, new THREE.BoxGeometry(w, hh, d), u, y, v);
  if (lv === 10) {                                   // كل 4 بلوكات = لوحة الصورة كاملة
    const j = ((Math.round((alongX ? x : z) / 2) % 4) + 4) % 4;
    for (const s of [1, -1]) {
      const g = new THREE.PlaneGeometry(2, 3.84), uv = g.attributes.uv, q = s > 0 ? j : 3 - j;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (q + uv.getX(i)) / 4);
      if (s < 0) g.rotateY(Math.PI);
      put(lv10Mat('wall'), g, 0, 1.92, s * .27);
    }
    box(solid('#2a2118'), 2, 2.6, .5, 0, 1.35);
    return;
  }
  if (lv === 0) { box(panel(0), 1.94, h, .5, 0, h / 2); box(solid(tr), 2, .18, .66, 0, h + .08); return; }

  const trim = solid(tr, lv >= 3 ? .45 : 0, lv >= 3 ? .35 : .8), stone = solid(pil, lv >= 9 ? .3 : 0, .6);
  const PU = -.74, MU = .26, top = h + .36;
  box(panel(lv), 1.94, h, .4, 0, h / 2);
  box(trim, 2, .14, .56, 0, h + .05); box(trim, 2, .18, .6, 0, .09);
  box(stone, .46, top, .7, PU, top / 2);
  box(trim, .6, .13, .82, PU, top + .05); box(trim, .58, .2, .8, PU, .1);
  put(lv >= 4 ? trim : stone, new THREE.ConeGeometry(.4, .3, 4).rotateY(Math.PI / 4), PU, top + .26);
  if (lv >= 6) put(solid(gemC, .2, .15, lv === 7 ? .2 : .55), new THREE.OctahedronGeometry(.13).scale(1, 1.4, 1), PU, top + .55);
  const k = Math.round((alongX ? x : z) / 2);
  const gem = gemC ? solid(gemC, .2, .15, .55) : null;
  for (const s of [-1, 1]) {
    const flat = (m: THREE.Material, pts: [number, number][], u: number, y: number, v: number, d = .05) => put(m, plate(pts, d), u, y, s * v);
    const shield = (m: THREE.Material, w: number, hh: number, v: number, y: number) => flat(m, [[-w / 2, 0], [w / 2, 0], [w / 2, -hh * .75], [0, -hh], [-w / 2, -hh * .75]], PU, y, v);
    if (ban && k % 2 === 0) {                        // راية زرقاء/ملونة بتاج
      shield(trim, .4, h * .82, .37, h * .93); shield(solid(ban, 0, .7, .12), .3, h * .72, .4, h * .89);
      flat(solid('#ffc62a', .4, .35, .15), [[-.1, -.07], [.1, -.07], [.12, .09], [.05, .02], [0, .11], [-.05, .02], [-.12, .09]], PU, h * .58, .44, .03);
    } else box(trim, .08, h * .65, .04, PU, h * .52, s * .37);
    if (lv < 3 || k % 5) continue;                   // الشعار الوسطي كل 5 بلوكات
    const e = h * .6, v = s * .27, big = lv >= 5 ? 1.15 : 1;
    if (lv === 5 || lv === 7 || lv === 10) {
      put(trim, new THREE.TorusGeometry(.46 * big, .06, 6, 20), MU, e, v);
      if (lv === 10) {                               // أسد ذهبي
        put(solid('#d98a0c', .4, .4, .15), new THREE.IcosahedronGeometry(.42, 0).scale(1, 1, .3), MU, e, v);
        put(trim, new THREE.SphereGeometry(.24, 10, 8).scale(1, 1.1, .6), MU, e - .02, s * .37);
        for (const d of [-1, 1]) { put(trim, new THREE.SphereGeometry(.08, 6, 6), MU + d * .2, e + .22, s * .34); box(solid('#3a2406'), .06, .04, .03, MU + d * .09, e + .06, s * .52); }
        box(solid('#3a2406'), .1, .07, .04, MU, e - .09, s * .53);
      } else flat(trim, [[-.34, -.22], [.34, -.22], [.42, .24], [.17, .04], [0, .34], [-.17, .04], [-.42, .24]], MU, e, .3, .1);
    } else {
      put(trim, new THREE.OctahedronGeometry(.48).scale(1, 1.1, .2), MU, e, v);
      put(gem!, new THREE.OctahedronGeometry(.28).scale(1, 1.1, .4), MU, e, s * .34);
      if (lv === 9) for (const d of [-1, 1]) for (let j = 0; j < 3; j++) flat(trim, [[0, 0], [d * (.75 - j * .12), .42 - j * .1], [d * (.55 - j * .1), .08 - j * .1]], MU, e + .12, .3, .08);
    }
  }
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
      for (const bx of l === 10 ? [0, 2, 4, 6] : [0]) buildBlock(l, bx, 0, true, (m, g) => sc.add(new THREE.Mesh(g, m)));
      if (l === 10) { cam.position.set(3, 2.4, 13.5); cam.lookAt(3, 1.9, 0); }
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
