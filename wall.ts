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
export const wallFlagLv = (v: number) => Math.min(3, Math.floor(wallCount(v) / WALL_BLOCKS));
// ---------- خامات مرسومة: طوب/حجر/رخام/قاشاني ----------
// [لون, لون ثاني, مفصل/زخرفة, صفوف, أعمدة, خشونة, معدن, توهج]
const TX: [string, string, string, number, number, number, number, number][] = [
  ['#b08d5c', '#9a784b', '#7d613d', 5, 3, 1, 0, 0], ['#b9774a', '#9d5c36', '#d8c4a0', 7, 3, .95, 0, 0], ['#96938b', '#6f6d68', '#3f3d39', 4, 3, .9, 0, 0],
  ['#cf9a55', '#b57c3c', '#ead9b5', 9, 4, .85, 0, 0], ['#f3efe6', '#e2dccd', '#c9a23c', 3, 2, .25, .1, 0], ['#14539a', '#0f7f9e', '#f1e6c4', 4, 4, .2, .15, .08],
  ['#8e1f24', '#62121a', '#d9ab45', 5, 3, .35, .2, .08], ['#2b2b30', '#17171b', '#e3b64b', 5, 3, .3, .35, 0], ['#40206e', '#2a1452', '#f0c65a', 4, 4, .25, .3, .15],
  ['#e6b93a', '#c4901f', '#fff0b0', 4, 3, .28, .45, .18], ['#e8fbff', '#9fdcf5', '#ffffff', 5, 4, .08, .3, .4]];
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(lv: number, part: 'w' | 'c' | 't'): THREE.MeshStandardMaterial {
  const key = lv + part; let m = mats.get(key); if (m) return m;
  const [c1, c2, line, rows, cols, rough, metal, glow] = TX[lv];
  if (part === 't') m = new THREE.MeshStandardMaterial({ color: line, roughness: .35, metalness: .4, emissive: line, emissiveIntensity: lv >= 8 ? .25 : .05 });
  else {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!;
    let seed = lv * 97 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = line; g.fillRect(0, 0, 256, 256);
    const rh = 256 / rows, cw = 256 / cols, gap = lv === 2 ? 7 : 4;
    for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
      const x = k * cw + (r % 2 ? cw / 2 : 0) + gap / 2, y = r * rh + gap / 2, w = cw - gap, h = rh - gap;
      const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, rnd() > .5 ? c1 : c2); gr.addColorStop(1, c2);
      g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, w, h, lv <= 2 ? 10 : 3); g.fill();
      g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + 2, y + 1, w - 4, 3);
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 2, y + h - 4, w - 4, 3);
      if (lv === 5 || lv === 8) { g.fillStyle = line; const cx = x + w / 2, cy = y + h / 2, q = h * .24;   // نجمة ثمانية
        g.fillRect(cx - q, cy - q, q * 2, q * 2); g.save(); g.translate(cx, cy); g.rotate(Math.PI / 4); g.fillRect(-q, -q, q * 2, q * 2); g.restore(); }
      if (lv === 10) { g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * rnd(), y + h); g.lineTo(x + w, y + h * rnd()); g.fill(); }
    }
    for (let i = 0; i < 1800; i++) { g.fillStyle = rnd() > .5 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.13)'; const d = lv <= 3 ? 1 + rnd() * 3 : 1.5; g.fillRect(rnd() * 256, rnd() * 256, d, d); }
    if (lv === 4) { g.strokeStyle = 'rgba(110,105,100,.35)'; for (let i = 0; i < 14; i++) { let x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) g.lineTo(x += rnd() * 36 - 12, y += rnd() * 30 - 8); g.stroke(); } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    m = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 2, roughness: rough, metalness: metal, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow, color: part === 'c' ? 0xbdbdbd : 0xffffff });
  }
  mats.set(key, m); return m;
}
/** يبني بلوكة وحدة ويرجع أجزاءها (كل جزء مع خامته) */
export function buildBlock(lv: number, x: number, z: number, alongX: boolean, add: (m: THREE.Material, g: THREE.BufferGeometry) => void) {
  const h = WALL_LV[lv].h;
  const put = (part: 'w' | 'c' | 't', g: THREE.BufferGeometry, u: number, y: number) => { g.translate(alongX ? x + u : x, y, alongX ? z : z + u); add(mat(lv, part), g); };
  const bx = (part: 'w' | 'c' | 't', len: number, hh: number, th: number, y: number, u = 0) => put(part, new THREE.BoxGeometry(alongX ? len : th, hh, alongX ? th : len), u, y);
  bx('w', 1.94, h, .56, h / 2);
  if (lv >= 2) bx('c', 2, .28, .78, .14);                                  // قاعدة
  bx('c', 2, .16, .74, h + .08);                                           // تاج
  if (lv >= 4) { bx('w', .34, h + .25, .74, (h + .25) / 2, -.84); bx('t', .46, .1, .86, h + .3, -.84); }   // عمود
  if (lv >= 6) { bx('t', 1.96, .07, .62, h * .78); bx('t', 1.96, .07, .62, h * .3); }
  const y = h + .16;
  if (lv === 1) for (const u of [-.6, 0, .6]) put('c', new THREE.CylinderGeometry(.07, .09, .4, 7), u, y + .2);
  if (lv === 2 || lv === 3) for (const u of [-.55, .35]) bx(lv === 2 ? 'w' : 'c', .5, .32, .6, y + .16, u);
  if (lv === 4) put('t', new THREE.SphereGeometry(.2, 12, 8), -.84, y + .4);
  if (lv === 5 || lv >= 8) { put('w', new THREE.SphereGeometry(lv >= 8 ? .36 : .28, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), .15, y); put('t', new THREE.ConeGeometry(.06, lv * .06, 8), .15, y + .3 + lv * .03); }
  if (lv === 6 || lv === 7) { for (const u of [-.35, .2, .75]) put('t', new THREE.ConeGeometry(.11, .5, 4), u, y + .25); put('t', new THREE.OctahedronGeometry(.2), -.84, y + .45); }
  if (lv >= 9) put('t', new THREE.TorusGeometry(.19, .045, 8, 16, Math.PI * 1.5), -.84, y + .5);
  if (lv === 10) { put('w', new THREE.OctahedronGeometry(.34).scale(1, 1.8, 1), -.84, y + 1.15); for (const u of [-.3, .65]) put('w', new THREE.OctahedronGeometry(.2).scale(1, 2, 1), u, y + .4); }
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
    const cam = new THREE.PerspectiveCamera(35, 1, .1, 50); cam.position.set(2.6, 3.2, 5); cam.lookAt(0, 1.6, 0);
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
