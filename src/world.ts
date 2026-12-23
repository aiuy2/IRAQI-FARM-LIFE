import * as THREE from 'three';
import { HOUSE_COSTS, TV_ALBUMS } from './config';
import { createTraffic } from './systems/traffic';
import { makeRealisticCow, setCowShadowOpacity } from './systems/cow';
import { makeRealisticAnimal, setAnimalShadowOpacity } from './systems/animals';
import { WALL_BLOCKS, wallCount, buildBlock, wallPos } from './wall';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type PlaceKind = 'house' | 'well' | 'tank' | 'tower' | 'market' | 'coop' | 'goatpen' | 'cowpen' | 'rest';
export const PLACE_KINDS: PlaceKind[] = ['house', 'well', 'tank', 'tower', 'market', 'coop', 'goatpen', 'cowpen', 'rest'];
export type PenKind = 'coop' | 'goatpen' | 'cowpen';
export const PEN_KINDS: PenKind[] = ['coop', 'goatpen', 'cowpen'];
const isPen = (k: PlaceKind): k is PenKind => k === 'coop' || k === 'goatpen' || k === 'cowpen';
// أبعاد الحظائر (عرض × عمق) بالمتر
const PEN_DIM: Record<PenKind, { w: number; d: number }> = { coop: { w: 8, d: 6 }, goatpen: { w: 10, d: 8 }, cowpen: { w: 12, d: 9 } };
// العائق مربوط بمرساة (موقع البيت/البئر/السوق) حتى يتحرك معها عند النقل
type Rect = { kind: PlaceKind; cx: number; cz: number; hw: number; hd: number; active?: () => boolean; h?: number };

// حدود كل مبنى (نسبة لمرساته) لفحص التداخل والحدود وعرض مربع التحديد
const EXT: Record<PlaceKind, { minX: number; maxX: number; minZ: number; maxZ: number }> = {
  house:  { minX: -7.7, maxX: 12.2, minZ: -3.05, maxZ: 9.2 },   // يشمل الغرفة الإضافية والحوش
  well:   { minX: -1.6, maxX: 2.8,  minZ: -1.6,  maxZ: 2.4 },   // البئر + المضخة (الخزان صار قطعة مستقلة)
  tank:   { minX: -2.2, maxX: 2.2,  minZ: -2.2,  maxZ: 2.2 },   // يتحدّث حسب مستوى الخزان (buildTank)
  tower:  { minX: -2.4, maxX: 3.6,  minZ: -2.4,  maxZ: 2.4 },   // برج القنص + السلم (شرقي)
  market: { minX: -2.8, maxX: 2.8,  minZ: -1.4,  maxZ: 1.4 },
  coop:    { minX: -4,  maxX: 4,  minZ: -3,   maxZ: 3 },
  goatpen: { minX: -5,  maxX: 5,  minZ: -4,   maxZ: 4 },
  cowpen:  { minX: -6,  maxX: 6,  minZ: -4.5, maxZ: 4.5 },
  rest:    { minX: -2.4, maxX: 2.6, minZ: -2.0, maxZ: 2.0 }   // استراحة العامل (جربايه + سقيفة)
};
const FIELD_LIMIT = 44.9;
/** مقاس الحظيرة الفعلي الحالي (لإخفاء العشب تحتها بس) — بينما EXT للحظيرة = مساحة المستوى الأخير المحجوزة */
const PEN_ACT: Partial<Record<PlaceKind, { minX: number; maxX: number; minZ: number; maxZ: number }>> = {};
/** كل مستوى يكبّر الحظيرة بهالنسبة */
const PEN_SCALE_PER_LV = 0.14;

const matCache = new Map<number, THREE.MeshStandardMaterial>();
function material(color: number) {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 1 }); matCache.set(color, m); }
  return m;
}
function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
  mesh.position.set(x, y, z); return mesh;
}
function cyl(rt: number, rb: number, h: number, color: number, x: number, y: number, z: number, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material(color));
  mesh.position.set(x, y, z); return mesh;
}

/** صف سياج خشبي: أعمدة كل ~1.3م + عارضتين */
function fenceRun(g: THREE.Group, x0: number, z0: number, x1: number, z1: number, h = 1.1, postC = 0x5b3d22, railC = 0x7a5a34) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
  const n = Math.max(1, Math.ceil(L / 1.3)), ang = Math.atan2(z1 - z0, x1 - x0);
  for (let i = 0; i <= n; i++) { const t = i / n; g.add(box(0.13, h, 0.13, postC, x0 + (x1 - x0) * t, h / 2, z0 + (z1 - z0) * t)); }
  for (const y of [h * 0.42, h * 0.82]) { const rail = box(L, 0.07, 0.06, railC, (x0 + x1) / 2, y, (z0 + z1) / 2); rail.rotation.y = -ang; g.add(rail); }
}

export const WELL_POS = new THREE.Vector3(-21, 0, -40);
export const PUMP_POS = new THREE.Vector3(-19.2, 0, -38.6);
export const TANK_POS = new THREE.Vector3(-17, 0, -40);
export const HOUSE_POS = new THREE.Vector3(-35, 0, -41.74);
// السوق برّه الحائط بصف الحائط الخارجي، وجهه للشارع حيث يوقف الزبائن
export const MARKET_DEFAULT: [number, number] = [40, 47.85];   // زاوية المزرعة الأمامية من برّه، قريب من المعبر
const MARKET_Z_GRAND = 50;                                    // السوق الكبير أعمق فيبعد شوي عن الحائط
export const MARKET_POS = new THREE.Vector3(MARKET_DEFAULT[0], 0, MARKET_DEFAULT[1]);

// ---------- بضاعة السوق: سلات بلاستيك واقعية + خضروات وحمضيات وتمر من المزرعة ----------
export type FruitKind = 'tomato' | 'cucumber' | 'eggplant' | 'orange' | 'lemon' | 'mandarin' | 'grapefruit' | 'dates' | 'barhi' | 'lettuce' | 'cabbage' | 'pepper' | 'potato' | 'onion' | 'carrot';
interface FruitDef { label: string; emoji: string; colors: number[]; geo: () => THREE.BufferGeometry; cx: number; cz: number; r: number; layers: number; lay?: boolean; rough: number }
const sph = (rx: number, ry: number, rz: number, w = 8, h = 6) => () => { const g = new THREE.SphereGeometry(1, w, h); g.scale(rx, ry, rz); return g; };
const ico = (r: number, sy: number) => () => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, sy, 1); return g; };
const FRUIT: Record<FruitKind, FruitDef> = {
  tomato:     { label: 'طماطم', emoji: '🍅', colors: [0xd62828, 0xc92a2a, 0xe03a2e, 0xb91f1f], geo: sph(.052, .045, .052), cx: .105, cz: .105, r: .045, layers: 3, rough: .35 },
  cucumber:   { label: 'خيار', emoji: '🥒', colors: [0x3f7d2a, 0x4b8b32, 0x356b24], geo: () => { const g = new THREE.CylinderGeometry(.026, .024, .2, 7); g.rotateZ(Math.PI / 2); return g; }, cx: .2, cz: .06, r: .026, layers: 3, lay: true, rough: .45 },
  eggplant:   { label: 'باذنجان', emoji: '🍆', colors: [0x4b1d5c, 0x3d1650, 0x5a2a6b], geo: sph(.11, .045, .045), cx: .16, cz: .1, r: .045, layers: 3, lay: true, rough: .3 },
  orange:     { label: 'برتقال', emoji: '🍊', colors: [0xf5a623, 0xf08a24, 0xffa94d], geo: sph(.055, .055, .055), cx: .11, cz: .11, r: .055, layers: 3, rough: .6 },
  lemon:      { label: 'ليمون', emoji: '🍋', colors: [0xf4d03f, 0xe8c52f, 0xf7dc5a], geo: sph(.062, .042, .042), cx: .1, cz: .085, r: .042, layers: 3, rough: .55 },
  mandarin:   { label: 'يوسفي', emoji: '🍊', colors: [0xff9d3a, 0xff8c1a, 0xffb347], geo: sph(.047, .043, .047), cx: .095, cz: .095, r: .043, layers: 3, rough: .6 },
  grapefruit: { label: 'كريب فروت', emoji: '🍊', colors: [0xf0b24a, 0xe8a03a, 0xef9c6a], geo: sph(.08, .075, .08), cx: .165, cz: .165, r: .075, layers: 2, rough: .6 },
  dates:      { label: 'تمر خستاوي', emoji: '🌴', colors: [0x6b3a1e, 0x5a2f17, 0x7a4423, 0x4b2812], geo: sph(.036, .018, .018, 6, 4), cx: .08, cz: .06, r: .02, layers: 3, rough: .3 },
  barhi:      { label: 'تمر برحي', emoji: '🌴', colors: [0xe0a82e, 0xd49a22, 0xecbc40], geo: sph(.036, .02, .02, 6, 4), cx: .08, cz: .06, r: .02, layers: 3, rough: .3 },
  lettuce:    { label: 'خس', emoji: '🥬', colors: [0x7cb342, 0x8bc34a, 0x689f38], geo: ico(.09, .85), cx: .18, cz: .18, r: .07, layers: 2, rough: .8 },
  cabbage:    { label: 'ملفوف', emoji: '🥬', colors: [0xb5d99c, 0xa5cf8a], geo: ico(.11, .9), cx: .22, cz: .22, r: .09, layers: 2, rough: .8 },
  pepper:     { label: 'فلفل', emoji: '🫑', colors: [0xd32f2f, 0xf0b429, 0x4caf50, 0xd32f2f], geo: sph(.042, .055, .042), cx: .09, cz: .09, r: .05, layers: 3, rough: .3 },
  potato:     { label: 'بطاطا', emoji: '🥔', colors: [0xc9a46a, 0xb8935a, 0xd2b078], geo: sph(.058, .045, .045), cx: .12, cz: .1, r: .045, layers: 3, rough: 1 },
  onion:      { label: 'بصل', emoji: '🧅', colors: [0xd9a85b, 0xc8923f, 0xe0b872], geo: sph(.052, .045, .052), cx: .105, cz: .105, r: .045, layers: 3, rough: .7 },
  carrot:     { label: 'جزر', emoji: '🥕', colors: [0xff8c1a, 0xf47c10], geo: () => { const g = new THREE.ConeGeometry(.024, .19, 6); g.rotateZ(-Math.PI / 2); return g; }, cx: .2, cz: .055, r: .024, layers: 3, lay: true, rough: .6 }
};
const crateMatCache = new Map<number, THREE.MeshStandardMaterial>();
const crateMat = (hex: number) => {   // سلة بلاستيك بفتحات حقيقية (alphaTest)
  let m = crateMatCache.get(hex); if (m) return m;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d')!;
  g.fillStyle = '#' + hex.toString(16).padStart(6, '0'); g.fillRect(0, 0, 128, 64);
  for (const y of [11, 39]) for (let i = 0; i < 6; i++) g.clearRect(9 + i * 19, y, 13, 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide, roughness: .42 });
  crateMatCache.set(hex, m); return m;
};
const crateGeoCache = new Map<string, THREE.BufferGeometry>();
const crateGeo = (w: number, h: number, d: number) => {
  const key = `${w}|${h}|${d}`; let geo = crateGeoCache.get(key); if (geo) return geo;
  const t = .022, walls: THREE.BufferGeometry[] = [], frame: THREE.BufferGeometry[] = [];
  const bx = (arr: THREE.BufferGeometry[], sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.translate(x, y, z); arr.push(b); };
  bx(walls, w, t, d, 0, t / 2, 0);
  bx(walls, w, h, t, 0, h / 2, d / 2 - t / 2); bx(walls, w, h, t, 0, h / 2, -d / 2 + t / 2);
  bx(walls, t, h, d, w / 2 - t / 2, h / 2, 0); bx(walls, t, h, d, -w / 2 + t / 2, h / 2, 0);
  bx(frame, w + .02, .03, .04, 0, h - .015, d / 2 + .005); bx(frame, w + .02, .03, .04, 0, h - .015, -d / 2 - .005);
  bx(frame, .04, .03, d + .02, w / 2 + .005, h - .015, 0); bx(frame, .04, .03, d + .02, -w / 2 - .005, h - .015, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(frame, .05, h, .05, sx * (w / 2 - .025), h / 2, sz * (d / 2 - .025));
  for (const f of frame) { const uv = f.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, .01, .01); }   // الإطار والزوايا: جزء صلب بالخامة
  geo = mergeGeometries([...walls, ...frame])!; crateGeoCache.set(key, geo); return geo;
};
const tagCache = new Map<FruitKind, THREE.CanvasTexture>();
const tagTex = (k: FruitKind) => {
  let t = tagCache.get(k); if (t) return t;
  const c = document.createElement('canvas'); c.width = 256; c.height = 90; const g = c.getContext('2d')!;
  g.fillStyle = '#f1e6c8'; g.fillRect(0, 0, 256, 90); g.strokeStyle = '#7a5a37'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 84);
  g.fillStyle = '#3a2410'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = 'bold 40px sans-serif';
  g.fillText(`${FRUIT[k].emoji} ${FRUIT[k].label}`, 128, 48);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; tagCache.set(k, t); return t;
};
const CRATE_COLORS = [0x2e8b57, 0x2a6fb0, 0xc62828, 0xe6b422, 0x2b2b2b, 0xd9d9d9, 0xe67e22];
function produceKit() {
  const dummy = new THREE.Object3D();
  const batch = new Map<FruitKind, { m: THREE.Matrix4; c: number }[]>();
  let n = 0;
  const crate = (parent: THREE.Object3D, o: { kind: FruitKind; x: number; y: number; z: number; w?: number; d?: number; h?: number; ry?: number; color?: number; tag?: boolean; layers?: number }) => {
    const w = o.w ?? .95, d = o.d ?? .58, h = o.h ?? .27, ry = o.ry ?? 0, F = FRUIT[o.kind];
    const grp = new THREE.Group(); grp.position.set(o.x, o.y, o.z); grp.rotation.y = ry;
    grp.add(new THREE.Mesh(crateGeo(w, h, d), crateMat(o.color ?? CRATE_COLORS[n++ % CRATE_COLORS.length])));
    if (o.tag) { const tg = new THREE.Mesh(new THREE.PlaneGeometry(.36, .126), new THREE.MeshStandardMaterial({ map: tagTex(o.kind), roughness: 1 })); tg.position.set(0, h * .5, d / 2 + .02); tg.rotation.x = -.08; grp.add(tg); }
    parent.add(grp);
    const iw = w - .07, id = d - .07, cols = Math.max(1, Math.floor(iw / F.cx)), rows = Math.max(1, Math.floor(id / F.cz)), list = batch.get(o.kind) ?? [];
    const cs = Math.cos(ry), sn = Math.sin(ry), layers = Math.min(F.layers, o.layers ?? F.layers);
    for (let L = 0; L < layers; L++) {
      const cl = Math.max(1, cols - L), rw = Math.max(1, rows - L), ly = .03 + F.r + L * F.r * (F.lay ? 1.8 : 1.5);
      for (let i = 0; i < cl; i++) for (let j = 0; j < rw; j++) {
        const lx = (i - (cl - 1) / 2) * F.cx + (Math.random() - .5) * .02, lz = (j - (rw - 1) / 2) * F.cz + (Math.random() - .5) * .02;
        dummy.position.set(o.x + lx * cs + lz * sn, o.y + ly, o.z - lx * sn + lz * cs);
        dummy.rotation.set(0, ry + (F.lay ? (Math.random() - .5) * .5 : Math.random() * 6.28), 0);
        dummy.scale.setScalar(.93 + Math.random() * .14); dummy.updateMatrix();
        list.push({ m: dummy.matrix.clone(), c: F.colors[Math.floor(Math.random() * F.colors.length)] });
      }
    }
    batch.set(o.kind, list);
  };
  const flush = (parent: THREE.Object3D) => {
    for (const [k, list] of batch) {
      const F = FRUIT[k], im = new THREE.InstancedMesh(F.geo(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: F.rough }), list.length), col = new THREE.Color();
      list.forEach((e, i) => { im.setMatrixAt(i, e.m); im.setColorAt(i, col.setHex(e.c)); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      parent.add(im);
    }
    batch.clear();
  };
  return { crate, flush };
}

export function createWorld(scene: THREE.Scene) {
  const obstacles: Rect[] = [];
  let extraBlock: ((x: number, z: number, r: number, y?: number) => boolean) | null = null;   // عائق إضافي من خارج العالم (برج القنص)
  let moving: PlaceKind | null = null;   // المبنى الذي يُنقل الآن (عوائقه معطّلة)
  let towerLv = 0, towerLvCb: ((lv: number) => void) | null = null;   // مستوى برج القنص (0..6)
  let towerCb: ((x: number, z: number) => void) | null = null;   // يُستدعى لمن ينتقل برج القنص (يربطه main.ts بنظام القنص)
  const anchors: Record<PlaceKind, THREE.Vector3> = { house: HOUSE_POS, well: WELL_POS, market: MARKET_POS,
    tank: new THREE.Vector3(WELL_POS.x + 4, 0, WELL_POS.z),   // الخزان: قطعة مستقلة (الأصل بجنب البئر)
    tower: new THREE.Vector3(-40.5, 0, 10),   // نفس TOWER الافتراضي بـ systems/hunting.ts

    coop: new THREE.Vector3(14, 0, -38), goatpen: new THREE.Vector3(27, 0, -38), cowpen: new THREE.Vector3(38, 0, -37),
    rest: new THREE.Vector3(-40, 0, -22) };
  let restOwned = false, restCb: ((x: number, z: number) => void) | null = null;   // استراحة العامل: تظهر بس إذا اشترى العامل
  const penLv: Record<PenKind, number> = { coop: 0, goatpen: 0, cowpen: 0 };   // 0 = غير مبنية، 1..7 = مستوى الحظيرة
  const placed = (k: PlaceKind) => k === 'market' ? false : k === 'rest' ? restOwned : (!isPen(k) || penLv[k] >= 1);
  // h = ارتفاع العائق (تستعمله الكاميرا حتى تعرف تمرّ من فوق الجدران القصيرة)
  // الإحداثيات نسبة لمرساة المبنى
  const block = (kind: PlaceKind, dx: number, dz: number, hw: number, hd: number, active?: () => boolean, h = 3.4) =>
    obstacles.push({ kind, cx: dx, cz: dz, hw, hd, active, h });
  const hit = (o: Rect, x: number, z: number, r: number) => {
    const a = anchors[o.kind], cx = a.x + o.cx, cz = a.z + o.cz;
    return x > cx - o.hw - r && x < cx + o.hw + r && z > cz - o.hd - r && z < cz + o.hd + r;
  };

  // ---------- الأرض ----------
  // أرقام عشوائية ثابتة حتى تبقى الأرض نفسها كل مرة
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // خامة أرض مرسومة بالكود: لون أساس + بقع + حصى
  const soil = (base: string, spots: string[], repeat: number) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    const dot = (color: string, r: number, alpha: number) => {
      const x = rnd() * 256, y = rnd() * 256;
      g.fillStyle = color; g.globalAlpha = alpha;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill();
      }
    };
    for (let i = 0; i < 90; i++) dot(spots[i % spots.length], 6 + rnd() * 18, 0.22);
    for (let i = 0; i < 1200; i++) dot(i % 2 ? '#4d3b24' : '#c9b183', 0.6 + rnd() * 1.4, 0.7);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat, repeat);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
  };
  // ---------- ثيل أخضر واقعي (مثل الثيل الإيطالي) ----------
  // مربع ثيل متكرر: آلاف الشفرات الدقيقة بدرجات خضرة مختلفة + ظلال عند الجذور
  const turfMat = (repeat: number) => {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2e6a1b'; g.fillRect(0, 0, S, S);
    const wrap = (x: number, y: number, m: number, fn: (ox: number, oy: number) => void) => {
      for (const ox of x < m ? [0, S] : x > S - m ? [-S, 0] : [0])
        for (const oy of y < m ? [0, S] : y > S - m ? [-S, 0] : [0]) fn(ox, oy);
    };
    // بقع ناعمة بدرجات مختلفة (تكسر التكرار)
    const patch = ['#3f7d24', '#265c16', '#4f9030', '#356f1f'];
    for (let i = 0; i < 70; i++) {
      const x = rnd() * S, y = rnd() * S, r = 25 + rnd() * 55, col = patch[i % patch.length];
      wrap(x, y, r, (ox, oy) => {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, col + '88'); gr.addColorStop(1, col + '00');
        g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      });
    }
    // شفرات العشب
    const blades = ['#3b7a20', '#4a8c28', '#5a9e30', '#2a5f17', '#6bae38', '#7db23c', '#97bb45'];
    const W = [3, 4, 5, 3, 3, 2, 1];   // الأصفر الفاتح قليل
    const pool: string[] = []; blades.forEach((b, i) => { for (let k = 0; k < W[i]; k++) pool.push(b); });
    g.lineCap = 'round';
    for (let i = 0; i < 11000; i++) {
      const x = rnd() * S, y = rnd() * S, len = 4 + rnd() * 9, lean = (rnd() - .5) * 0.9;
      const col = pool[Math.floor(rnd() * pool.length)];
      wrap(x, y, 14, (ox, oy) => {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + lean * len, y + oy - len);
        g.strokeStyle = col; g.globalAlpha = .55 + rnd() * .4; g.lineWidth = .8 + rnd() * 1.1; g.stroke();
      });
    }
    // ظلال داكنة عند جذور الشفرات (عمق)
    for (let i = 0; i < 1800; i++) {
      const x = rnd() * S, y = rnd() * S;
      wrap(x, y, 6, (ox, oy) => {
        g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + (rnd() - .5) * 2, y + oy - 2 - rnd() * 3);
        g.strokeStyle = '#173f0c'; g.globalAlpha = .45; g.lineWidth = 1; g.stroke();
      });
    }
    g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat, repeat);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
  };
  // طبقة شفافة كبيرة غير متكررة: تدرجات ضوء/ظل + خطوط قصّ العشب (مثل ملاعب الثيل)
  const turfOverlay = (blotch: [number, number], stripes: number) => {
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? 'rgba(190,235,110,.10)' : 'rgba(10,50,10,.09)';
      g.fillRect(0, i * S / stripes, S, S / stripes + 1);
    }
    for (let i = 0; i < 90; i++) {
      const x = rnd() * S, y = rnd() * S, r = blotch[0] + rnd() * (blotch[1] - blotch[0]);
      const light = i % 2 === 0, col = light ? '170,215,80' : '12,52,12';
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${col},${light ? .16 : .22})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    return new THREE.MeshStandardMaterial({
      map: tex, transparent: true, roughness: 1, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
  };
  const flat = (size: number, mat: THREE.Material, y: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m;
  };
  flat(400, soil('#b8a47a', ['#a58f66', '#c9b68c'], 30), -0.12);   // الأرض الخارجية: رمل مثل أول
  flat(90, turfMat(40), -0.08);                 // أرض المزرعة المملوكة فقط: أخضر
  flat(90, turfOverlay([35, 120], 18), -0.075);                // خطوط قصّ + تدرج

  // خصلات عشب (Instanced حتى ما تثقل الموبايل)
  const bladeGeo = new THREE.ConeGeometry(0.035, 0.5, 3); bladeGeo.translate(0, 0.22, 0);
  const TUFTS = 1100, BLADES = 5;
  const grass = new THREE.InstancedMesh(bladeGeo, material(0xffffff), TUFTS * BLADES);
  const g = new THREE.Object3D(), tint = new THREE.Color();
  const tufts: [number, number][] = [];
  for (let i = 0; i < TUFTS; i++) {
    let x = 0, z = 0;
    // بعيداً عن الممر والبيت والبئر والنهر
    do { x = rnd() * 86 - 43; z = rnd() * 86 - 43; }
    while (Math.abs(x) < 3 || (x < -13 && z < -29));
    tufts.push([x, z]);
    tint.set([0x4a8a2a, 0x5da032, 0x78ae3c, 0x3b7a22][i % 4]);
    for (let j = 0; j < BLADES; j++) {
      g.position.set(x + rnd() * 0.3 - 0.15, -0.08, z + rnd() * 0.3 - 0.15);
      g.rotation.set(rnd() * 0.7 - 0.35, rnd() * 3, rnd() * 0.7 - 0.35);
      g.scale.setScalar(0.6 + rnd() * 0.8); g.updateMatrix();
      grass.setMatrixAt(i * BLADES + j, g.matrix); grass.setColorAt(i * BLADES + j, tint);
    }
  }
  scene.add(grass);
  const grassBase = (grass.instanceMatrix.array as Float32Array).slice();
  // إخفاء العشب تحت المباني (حتى لا يطلع من الأرضية بعد النقل)
  // خلايا الأرصفة (1م×1م): العشب ما يطلع فوقها
  let paverCells = new Set<string>();
  const cellKey = (x: number, z: number) => Math.floor(x) + ',' + Math.floor(z);
  const onPaver = (x: number, z: number) => paverCells.size > 0 &&
    [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3], [0, 0]].some(([a, b]) => paverCells.has(cellKey(x + a, z + b)));
  function refreshGrass() {
    const boxes = PLACE_KINDS.filter(k => k === 'house' ? houseLevel >= 1 : placed(k)).map(k => {
      const a = anchors[k], e = k === 'house'
        ? { minX: -4.4, maxX: houseLevel >= 3 ? 12.2 : houseLevel >= 2 ? 9.4 : 4.4, minZ: -3.4, maxZ: houseLevel >= 3 ? 9.2 : 3.6 }
        : (PEN_ACT[k] ?? EXT[k]);
      return [a.x + e.minX - 0.4, a.x + e.maxX + 0.4, a.z + e.minZ - 0.4, a.z + e.maxZ + 0.4];
    });
    const arr = grass.instanceMatrix.array as Float32Array;
    for (let i = 0; i < TUFTS; i++) {
      const [x, z] = tufts[i];
      const hide = boxes.some(b => x > b[0] && x < b[1] && z > b[2] && z < b[3]) || onPaver(x, z);
      for (let j = 0; j < BLADES; j++) {
        const idx = (i * BLADES + j) * 16;
        if (hide) arr.fill(0, idx, idx + 16); else arr.set(grassBase.subarray(idx, idx + 16), idx);
      }
    }
    grass.instanceMatrix.needsUpdate = true;
  }

  // خطوط الري والممر الترابي
  // الممر الترابي القديم: من آخر المزرعة (z=-45) إلى باب المزرعة (z=45) — لون ثابت ما يتغير بالثلج/الموسم
  const TRACK_COLOR = 0xb9a27a;
  const trackMat = new THREE.MeshStandardMaterial({ color: TRACK_COLOR, roughness: 1 });
  trackMat.userData.snowPatched = true;   // يمنع الثلج من تغيير لونه
  const track = new THREE.Mesh(new THREE.PlaneGeometry(5, 90), trackMat);
  track.rotation.x = -Math.PI / 2; track.position.set(0, 0.015, 0); track.receiveShadow = true; scene.add(track);

  // ---------- البوابة الكبيرة (بنهاية الممر) ----------
  const GATE_Z = 45, GATE_HALF = 3;
  const brick = 0xa88c5e, brickDark = 0x8c7249, wood = 0x4a2f1b, iron = 0x24262a;
  const baseParts: THREE.Object3D[] = [];   // أجزاء البوابة الأصلية (تُخفى بالمستويات الملكية)
  const keep = <T extends THREE.Object3D>(o: T): T => { scene.add(o); baseParts.push(o); return o; };
  for (const s of [-1, 1]) {
    keep(box(1.1, 4.6, 1.3, brick, s * (GATE_HALF + 0.55), 2.3, GATE_Z));      // العمود
    keep(box(1.5, 0.35, 1.7, brickDark, s * (GATE_HALF + 0.55), 4.75, GATE_Z)); // تاج العمود
    keep(box(1.3, 0.4, 1.5, brickDark, s * (GATE_HALF + 0.55), 0.2, GATE_Z));   // قاعدة
  }
  keep(box(2 * GATE_HALF + 2.2, 0.7, 1.1, brick, 0, 4.25, GATE_Z));            // العتبة العلوية
  keep(box(2 * GATE_HALF + 2.6, 0.25, 1.4, brickDark, 0, 4.7, GATE_Z));
  keep(box(3.6, 0.9, 0.12, 0x2f5a3a, 0, 5.3, GATE_Z));                         // لوحة خضراء
  keep(box(3.8, 0.08, 0.14, 0xd4a83a, 0, 5.78, GATE_Z)); keep(box(3.8, 0.08, 0.14, 0xd4a83a, 0, 4.82, GATE_Z));
  // مصراعا الباب (يفتحان للخارج تلقائياً)
  const leaves: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group(); leaf.position.set(s * GATE_HALF, 0, GATE_Z); scene.add(leaf);
    const w = GATE_HALF - 0.05;
    leaf.add(box(w, 3.6, 0.14, wood, -s * w / 2, 1.8, 0));
    for (const y of [0.6, 1.8, 3.0]) leaf.add(box(w, 0.14, 0.18, iron, -s * w / 2, y, 0));  // أحزمة حديد
    for (const k of [0.25, 0.5, 0.75]) leaf.add(box(0.1, 3.6, 0.18, 0x5c3b22, -s * w * k, 1.8, 0));
    leaf.add(cyl(0.12, 0.12, 0.2, 0xd4a83a, -s * (w - 0.35), 1.7, 0.1, 10));
    leaves.push(leaf);
  }
  const trackExt = box(2 * GATE_HALF, 0.02, 19, TRACK_COLOR, 0, 0.03, GATE_Z + 9.5);   // امتداد الممر حتى الرصيف (نفس اللون الثابت)
  trackExt.material = trackMat; scene.add(trackExt);

  // السجادة تظهر فقط بالبوابات 4 و5 و6 (رقم داخلي 3 وما فوق)
  const carpetG = new THREE.Group(); carpetG.visible = false; scene.add(carpetG);
  let carpetCv: HTMLCanvasElement | null = null, carpetTop: THREE.MeshStandardMaterial | null = null, carpetEdge: THREE.Mesh | null = null, carpetRope: THREE.MeshStandardMaterial | null = null;
  let carpetTex0: THREE.CanvasTexture | null = null;
  // ---------- السجادة الحمراء الملكية: من الشارع إلى باب المزرعة ----------
  {
    const CW = 3.4, Z0 = 44, Z1 = 64.2, CL = Z1 - Z0, CZ = (Z0 + Z1) / 2;
    const PX = 150, FR = 36;                                   // بكسل لكل متر + طول الأهداب بالبكسل
    const cw = Math.round(CW * PX), body = Math.round(CL * PX), ch = body + FR * 2;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d')!;
    const R = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const T = FR;                                              // بداية جسم السجادة
    R(0, T, cw, body, '#8a0d18');
    // نسيج الخيوط
    for (let x = 0; x < cw; x += 3) R(x, T, 1, body, 'rgba(0,0,0,.07)');
    for (let y = T; y < T + body; y += 3) R(0, y, cw, 1, 'rgba(255,255,255,.02)');
    // حقل داخلي + شبكة معينات ذهبية خفيفة
    R(92, T, cw - 184, body, '#9c1321');
    g.strokeStyle = 'rgba(224,180,70,.22)'; g.lineWidth = 2;
    for (let y = T - 200; y < T + body + 200; y += 110) {
      g.beginPath(); g.moveTo(92, y); g.lineTo(cw / 2, y + 110); g.lineTo(cw - 92, y); g.moveTo(92, y + 110); g.lineTo(cw / 2, y); g.lineTo(cw - 92, y + 110); g.stroke();
    }
    g.save(); g.beginPath(); g.rect(0, T, cw, body); g.clip();
    // أطر الحاشية (يمين ويسار)
    for (const side of [0, 1]) {
      const X = (x: number, w: number) => side ? cw - x - w : x;
      R(X(0, 12), T, 12, body, '#d9ae3a'); R(X(12, 6), T, 6, body, '#4a050c');
      R(X(18, 52), T, 52, body, '#7a0a15'); R(X(70, 6), T, 6, body, '#4a050c');
      R(X(76, 8), T, 8, body, '#d9ae3a'); R(X(84, 8), T, 8, body, '#4a050c');
      for (let y = T + 22; y < T + body; y += 44) {                // سلسلة معينات ذهبية
        const cx = side ? cw - 44 : 44;
        g.fillStyle = '#e2b84a'; g.beginPath(); g.moveTo(cx, y - 15); g.lineTo(cx + 12, y); g.lineTo(cx, y + 15); g.lineTo(cx - 12, y); g.closePath(); g.fill();
        g.fillStyle = '#7a0a15'; g.beginPath(); g.arc(cx, y, 4.5, 0, 7); g.fill();
        g.fillStyle = '#f0d27a'; g.beginPath(); g.arc(cx, y + 22, 3, 0, 7); g.fill();
      }
    }
    // ميداليات مركزية
    const mx = cw / 2, step = 505, n = Math.floor(body / step);
    for (let k = 0; k < n; k++) {
      const my = T + (k + .5) * (body / n);
      for (let i = 0; i < 16; i++) {                             // بتلات ذهبية حول الميدالية
        const a = i * Math.PI / 8; g.save(); g.translate(mx, my); g.rotate(a);
        g.fillStyle = '#d9ae3a'; g.beginPath(); g.ellipse(0, -138, 9, 22, 0, 0, 7); g.fill(); g.restore();
      }
      g.fillStyle = '#e2b84a'; g.beginPath(); g.arc(mx, my, 122, 0, 7); g.fill();
      g.fillStyle = '#5a0710'; g.beginPath(); g.arc(mx, my, 114, 0, 7); g.fill();
      const rg = g.createRadialGradient(mx, my, 10, mx, my, 104); rg.addColorStop(0, '#e0293b'); rg.addColorStop(1, '#a3121f');
      g.fillStyle = rg; g.beginPath(); g.arc(mx, my, 104, 0, 7); g.fill();
      g.fillStyle = '#e2b84a';                                   // نجمة ثمانية
      g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 40 : 88, a = i * Math.PI / 8 - Math.PI / 2; g.lineTo(mx + Math.cos(a) * r, my + Math.sin(a) * r); } g.closePath(); g.fill();
      g.fillStyle = '#7a0a15'; g.beginPath(); g.arc(mx, my, 34, 0, 7); g.fill();
      g.fillStyle = '#f0d27a'; g.beginPath(); g.arc(mx, my, 20, 0, 7); g.fill();
      g.fillStyle = '#b3121f'; g.beginPath(); g.arc(mx, my, 9, 0, 7); g.fill();
      // زخرفة بين الميداليات
      const by = my + body / n / 2;
      for (const dx of [-60, 0, 60]) {
        g.fillStyle = '#e2b84a'; g.beginPath(); g.moveTo(mx + dx, by - 26); g.lineTo(mx + dx + 18, by); g.lineTo(mx + dx, by + 26); g.lineTo(mx + dx - 18, by); g.closePath(); g.fill();
        g.fillStyle = '#7a0a15'; g.beginPath(); g.arc(mx + dx, by, 6, 0, 7); g.fill();
      }
    }
    g.restore();
    // تظليل الحواف (عمق)
    const eg = g.createLinearGradient(0, 0, cw, 0);
    eg.addColorStop(0, 'rgba(0,0,0,.28)'); eg.addColorStop(.12, 'rgba(0,0,0,0)'); eg.addColorStop(.88, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,.28)');
    g.fillStyle = eg; g.fillRect(0, T, cw, body);
    // الأهداب (الأطراف)
    g.lineCap = 'round'; g.strokeStyle = '#f3e7c6'; g.lineWidth = 4;
    for (let x = 6; x < cw - 3; x += 9) {
      g.beginPath(); g.moveTo(x, T + 1); g.quadraticCurveTo(x + 4, T - FR * .5, x + 1, 2); g.stroke();
      g.beginPath(); g.moveTo(x, T + body - 1); g.quadraticCurveTo(x + 4, T + body + FR * .5, x + 1, ch - 2); g.stroke();
    }
    const ctex = new THREE.CanvasTexture(cv); ctex.colorSpace = THREE.SRGBColorSpace; ctex.anisotropy = 8;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(CW, ch / PX), new THREE.MeshStandardMaterial({
      map: ctex, roughness: .92, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    }));
    top.rotation.x = -Math.PI / 2; top.position.set(0, .0915, CZ); carpetG.add(top);
    carpetCv = cv; carpetTop = top.material as THREE.MeshStandardMaterial; carpetTex0 = ctex;
    carpetEdge = box(CW, .05, CL, 0x6e0a14, 0, .065, CZ); carpetEdge.material = new THREE.MeshStandardMaterial({ color: 0x6e0a14, roughness: 1 }); carpetG.add(carpetEdge);   // سمك السجادة

    // أعمدة ذهبية وحبال مخمل أحمر على الجانبين، مع كرات مضيئة
    const goldM = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: .3, metalness: .6, emissive: 0x3a2a05, emissiveIntensity: .3 });
    const ropeM = new THREE.MeshStandardMaterial({ color: 0xb3121f, roughness: .75, emissive: 0x330305, emissiveIntensity: .4 }); carpetRope = ropeM;
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe6a8, roughness: .3, emissive: 0xffb84a, emissiveIntensity: .9 });
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gg = gc.getContext('2d')!;
    const gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,205,110,.9)'); gr.addColorStop(1, 'rgba(255,205,110,0)');
    gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
    const glowM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .3 });
    const PXs = CW / 2 + .55, zs = [46, 50, 54, 58, 62];
    for (const sx of [-1, 1]) {
      for (const z of zs) {
        const x = sx * PXs, y0 = .04;
        const base = new THREE.Mesh(new THREE.CylinderGeometry(.22, .25, .05, 16), goldM); base.position.set(x, y0 + .025, z); carpetG.add(base);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(.04, .05, 1.0, 10), goldM); post.position.set(x, y0 + .55, z); carpetG.add(post);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(.07, .02, 6, 12), goldM); ring.rotation.x = Math.PI / 2; ring.position.set(x, y0 + .85, z); carpetG.add(ring);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(.1, 14, 10), lampM); ball.position.set(x, y0 + 1.12, z); carpetG.add(ball);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), glowM); gl.rotation.x = -Math.PI / 2; gl.position.set(x, .1, z); carpetG.add(gl);
      }
      for (let i = 0; i < zs.length - 1; i++) {                  // حبل مخمل متدلّي
        const a = zs[i], b = zs[i + 1], x = sx * PXs;
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, .9, a), new THREE.Vector3(x, .74, (a + b) / 2), new THREE.Vector3(x, .9, b)]);
        carpetG.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, .035, 6), ropeM));
      }
    }
  }
  // لون السجادة والحبال يتبدل مع كل بوابة: 4 أحمر ملكي · 5 كحلي · 6 بنفسجي
  const carpetLook: Record<number, { deg: number; rope: number; edge: number }> = {
    3: { deg: 0, rope: 0xb3121f, edge: 0x6e0a14 }, 4: { deg: 222, rope: 0x16327a, edge: 0x0c1c44 }, 5: { deg: 288, rope: 0x6a1f9a, edge: 0x34104f }
  };
  const carpetTexCache = new Map<number, THREE.CanvasTexture>();
  const setCarpetColor = (lv: number) => {
    const look = carpetLook[Math.min(5, lv)]; if (!look || !carpetCv || !carpetTop || !carpetTex0) return;
    let t = carpetTexCache.get(look.deg);
    if (!t) {
      if (look.deg === 0) t = carpetTex0;
      else {
        const c = document.createElement('canvas'); c.width = carpetCv.width; c.height = carpetCv.height;
        const g = c.getContext('2d')!; g.filter = `hue-rotate(${look.deg}deg) saturate(1.15)`; g.drawImage(carpetCv, 0, 0);
        t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      }
      carpetTexCache.set(look.deg, t);
    }
    carpetTop.map = t; carpetTop.needsUpdate = true;
    carpetRope?.color.set(look.rope); (carpetEdge?.material as THREE.MeshStandardMaterial | undefined)?.color.set(look.edge);
  };
  let gateOpen = 0;                                                                  // 0 مغلق .. 1 مفتوح

  const clearG = (g: THREE.Object3D) => { for (const c of [...g.children]) { g.remove(c); c.traverse(o => (o as THREE.Mesh).geometry?.dispose()); } };

  // ---------- سياج/جدار المزرعة (يتطور بالمتجر: 0..3) ----------
  const wallG = new THREE.Group(); scene.add(wallG);
  const setWall = (v: number) => {
    clearG(wallG);
    const n = wallCount(v), base = Math.floor(n / WALL_BLOCKS), done = n % WALL_BLOCKS;
    const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();   // دمج حسب الخامة
    for (let i = 0; i < WALL_BLOCKS; i++) buildBlock(base + (i < done ? 1 : 0), ...wallPos(i), (m, g) => {
      (parts.get(m) ?? parts.set(m, []).get(m)!).push(g.index ? g.toNonIndexed() : g);
    });
    for (const [m, list] of parts) { wallG.add(new THREE.Mesh(mergeGeometries(list)!, m)); list.forEach(g => g.dispose()); }
  };
  setWall(0);

  // ---------- زخارف بوابة المزرعة (0..3) ----------
  const gateG = new THREE.Group(); scene.add(gateG);
  const woodParts: THREE.Object3D[] = leaves.flatMap(l => [...l.children]);   // خشب المصراعين الأصلي
  const leafX = [new THREE.Group(), new THREE.Group()]; leaves.forEach((l, i) => l.add(leafX[i]));
  const setGate = (lv: number) => {
    clearG(gateG); leafX.forEach(clearG);
    carpetG.visible = lv >= 3;   // السجادة الحمراء: المستوى 4 وما فوق
    const gold = 0xd4af37, px = GATE_HALF + .55;
    baseParts.forEach(o => (o.visible = lv < 2)); woodParts.forEach(o => (o.visible = lv < 2));
    if (lv === 1) buildGate2(); else if (lv === 2) buildGate3();
    if (lv === 3) buildGate4(); else if (lv === 4) buildGate5(); else if (lv >= 5) { buildGate6(lv - 5); if (lv > 5) gateExtras(lv - 5); }
    setCarpetColor(lv);
    if (lv >= 5) carpetG.visible = false;   // لفل 6 عنده ممشى مرمر
  };
  // ---- أدوات البوابات الملكية (المستويات 4 و5 و6) ----
  const mm = (color: number, rough = .6, metal = 0, emi = 0, emiI = 0) => {
    const k = `${color}|${rough}|${metal}|${emi}|${emiI}`; let m = gateMatCache.get(k);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emi, emissiveIntensity: emiI }); gateMatCache.set(k, m); }
    return m;
  };
  const gateMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const GOLD = () => mm(0xd4af37, .35, .5, 0x3a2a05, .3);
  const IRON = () => mm(0x1b1c1f, .45, .55);
  const SAND = 0xe0cfa8, SAND_D = 0xcdbf9f, TEAL = 0x1b8f9e, TEAL_D = 0x0f4c57;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = gateG) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o;
  };
  const bx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  const torus = (r: number, t: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, arc = Math.PI * 2) => mesh(new THREE.TorusGeometry(r, t, 6, 20, arc), m, x, y, z, parent);
  /** نجمة ثمانية من مربعين */
  const star = (size: number, m: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) => {
    bx(size, size, .05, m, x, y, z, parent); bx(size, size, .05, m, x, y, z, parent).rotation.z = Math.PI / 4;
  };
  /** هلال + نجمة */
  const crescent = (x: number, y: number, z: number, r: number) => {
    torus(r, r * .2, GOLD(), x, y, z, gateG, Math.PI * 1.5).rotation.z = Math.PI * .75;
    mesh(new THREE.SphereGeometry(r * .22, 10, 8), GOLD(), x, y + r * .15, z);
  };
  /** حدود القوس المدبّب (مقوّس إسلامي): نقاط من الركيزة اليسرى للقمة لليمنى، y نسبة لخط الانطلاق */
  const archPts = (a: number, c: number, n = 22): [number, number][] => {
    const R = a + c, f1 = Math.acos(-c / R), left: [number, number][] = [];
    for (let i = 0; i <= n; i++) { const f = Math.PI + (f1 - Math.PI) * i / n; left.push([c + R * Math.cos(f), R * Math.sin(f)]); }
    return [...left, ...[...left].reverse().slice(1).map(([x, y]) => [-x, y] as [number, number])];
  };
  const extrude = (pts: [number, number][], depth: number, m: THREE.Material, x: number, y: number, z: number) => {
    const sh = new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(px, py)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2);
    return mesh(g, m, x, y, z);
  };
  const archRing = (a: number, c: number, t0: number, t1: number, depth: number, m: THREE.Material, y: number) => {
    const o = archPts(a + t1, c), i = archPts(a + t0, c);
    return extrude([...o, ...[...i].reverse()], depth, m, 0, y, GATE_Z);
  };
  const lantern = (x: number, y: number, z: number, k = 1) => {
    bx(.34 * k, .08 * k, .34 * k, GOLD(), x, y, z);
    bx(.28 * k, .5 * k, .28 * k, mm(0xffe9a0, .3, 0, 0xffc860, .8), x, y + .3 * k, z);
    mesh(new THREE.ConeGeometry(.3 * k, .3 * k, 4).rotateY(Math.PI / 4), GOLD(), x, y + .7 * k, z);
    mesh(new THREE.SphereGeometry(.06 * k, 8, 6), GOLD(), x, y + .9 * k, z);
  };
  const urn = (x: number, z: number) => {
    mesh(new THREE.CylinderGeometry(.5, .32, .75, 12), mm(0x8a5a3a, .8), x, .38, z);
    torus(.5, .05, GOLD(), x, .75, z).rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(.07, .09, 1.6, 6), mm(0x6b4a2b, .9), x, 1.5, z);
    for (let a = 0; a < 6; a++) { const f = new THREE.Group(); f.position.set(x, 2.3, z); f.rotation.y = a * 1.05; gateG.add(f); bx(1, .05, .22, mm(0x3f7a32, .8), .5, -.05, 0, f).rotation.z = -.4; }
  };
  const urns = (xs: number[]) => { for (const x of xs) for (const dz of [-1.7, 1.7]) urn(x, GATE_Z + dz); };

  // ======================================================================
  //  بوابات المستوى 4 و5 و6: كل واحدة بخامات وألوان وتصميم مختلف جذرياً
  //   4) طابوق بغدادي + نحاس + جوز منقوش + مشربية   (دافئ: برتقالي/بني/نحاسي)
  //   5) رخام أبيض وأسود + حديد مشغول + ذهب + تاج   (فخم: أبيض/أسود/ذهبي)
  //   6) إيوان سلطاني بالقاشاني + مقرنصات + مئذنتان + أجنحة + نافورتان (فيروزي/كوبالت/ذهبي)
  // ======================================================================
  const rngSeed = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gTexCache = new Map<string, THREE.CanvasTexture>();
  const ptex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    let t = gTexCache.get(key);
    if (!t) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h);
      t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      gTexCache.set(key, t);
    }
    return t;
  };
  const texRep = (key: string, base: THREE.CanvasTexture, rx: number, ry: number) => {
    let t = gTexCache.get(key);
    if (!t) { t = base.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; gTexCache.set(key, t); }
    return t;
  };
  const tmatCache = new Map<string, THREE.MeshStandardMaterial>();
  const tmat = (t: THREE.Texture, rough = .8, metal = 0, emi = 0, emiI = 0) => {
    const k = `${t.uuid}|${rough}|${metal}|${emi}|${emiI}`; let m = tmatCache.get(k);
    if (!m) { m = new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: metal, emissive: emi, emissiveIntensity: emiI }); tmatCache.set(k, m); }
    return m;
  };
  /** طابوق بغدادي: صفوف متعاقبة بألوان متفاوتة ومونة فاتحة */
  const brickTex = () => ptex('brick', 256, 256, (g, w, h) => {
    const r = rngSeed(11); g.fillStyle = '#cdb98f'; g.fillRect(0, 0, w, h);
    const bw = 64, bh = 32;
    for (let row = 0; row < h / bh; row++) for (let col = -1; col <= w / bw; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0) + 2, y = row * bh + 2;
      g.fillStyle = `hsl(${18 + r() * 12},${48 + r() * 14}%,${36 + r() * 14}%)`; g.fillRect(x, y, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,225,170,.14)'; g.fillRect(x, y, bw - 4, 3);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x, y + bh - 7, bw - 4, 3);
    }
    for (let i = 0; i < 1600; i++) { g.fillStyle = r() > .5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)'; g.fillRect(r() * w, r() * h, 2, 2); }
  });
  /** خشب جوز بعروق طولية وفواصل ألواح */
  const woodTex = () => ptex('wood', 256, 256, (g, w, h) => {
    const r = rngSeed(5);
    for (let x = 0; x < w; x++) { g.fillStyle = `hsl(24,48%,${21 + Math.sin(x * .35) * 3 + r() * 6}%)`; g.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 80; i++) {
      const x = r() * w; g.strokeStyle = `rgba(${r() > .5 ? '20,10,3' : '140,85,40'},${.15 + r() * .22})`; g.lineWidth = 1 + r() * 1.6;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 10 - 5, h * .3, x + r() * 10 - 5, h * .6, x + r() * 6 - 3, h); g.stroke();
    }
    for (const x of [0, 128]) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, 0, 2, h); }
  });
  /** رخام: أبيض بعروق رمادية، أو أسود بعروق ذهبية */
  const marbleTex = (dark: boolean) => ptex(dark ? 'marD' : 'marW', 512, 512, (g, w, h) => {
    const r = rngSeed(dark ? 3 : 9), gr = g.createLinearGradient(0, 0, w, h);
    if (dark) { gr.addColorStop(0, '#0c0c0e'); gr.addColorStop(1, '#232327'); } else { gr.addColorStop(0, '#f6f3ec'); gr.addColorStop(1, '#dad6cc'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i++) {
      let x = r() * w, y = r() * h, a = r() * 6.28; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 42; k++) { a += (r() - .5) * .9; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
      g.strokeStyle = dark ? `rgba(222,178,72,${.25 + r() * .4})` : `rgba(105,110,122,${.14 + r() * .26})`; g.lineWidth = .6 + r() * 1.8; g.stroke();
    }
  });
  /** حجر جيري بكتل منتظمة */
  const limeTex = () => ptex('lime', 256, 256, (g, w, h) => {
    const r = rngSeed(21); g.fillStyle = '#b9a67a'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 4; row++) for (let col = 0; col < 2; col++) {
      const x = col * 128 + (row % 2 ? 64 : 0) - (row % 2 ? 128 : 0) * 0, y = row * 64;
      for (const xx of [x, x - 128, x + 128]) { g.fillStyle = `hsl(41,${34 + r() * 10}%,${78 + r() * 8}%)`; g.fillRect(xx + 2, y + 2, 124, 60); }
    }
    for (let i = 0; i < 1500; i++) { g.fillStyle = r() > .5 ? 'rgba(90,70,30,.07)' : 'rgba(255,255,255,.08)'; g.fillRect(r() * w, r() * h, 2, 2); }
  });
  /** قاشاني: نجمة ثمانية فيروزية على أرضية كوبالت بحدود ذهبية */
  const tileTex = () => ptex('tile', 256, 256, (g, w, h) => {
    g.fillStyle = '#0b3a8f'; g.fillRect(0, 0, w, h);
    const cell = 128;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const cx = i * cell + cell / 2, cy = j * cell + cell / 2;
      g.fillStyle = '#17a9b8'; g.beginPath();
      for (let k = 0; k < 16; k++) { const rr = k % 2 ? 33 : 58, a = k * Math.PI / 8; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.closePath(); g.fill(); g.strokeStyle = '#e8c75a'; g.lineWidth = 2.5; g.stroke();
      g.fillStyle = '#f4efe0'; g.beginPath(); g.arc(cx, cy, 19, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#0b3a8f'; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
      g.strokeStyle = 'rgba(232,199,90,.9)'; g.lineWidth = 2; g.strokeRect(i * cell + 1, j * cell + 1, cell - 2, cell - 2);
    }
    for (const x of [0, 128, 256]) for (const y of [0, 128, 256]) {
      g.fillStyle = '#f4efe0'; g.beginPath(); g.moveTo(x, y - 17); g.lineTo(x + 17, y); g.lineTo(x, y + 17); g.lineTo(x - 17, y); g.closePath(); g.fill();
      g.fillStyle = '#17a9b8'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
    }
  });
  /** صندوق بإحداثيات خامة متناسبة مع الأبعاد (لا تتمدد الخامة) */
  const tbx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, tile = 1, parent?: THREE.Object3D) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
    return mesh(g, m, x, y, z, parent);
  };
  /** تجميع الأجزاء الصغيرة بمجسّم واحد لكل خامة (أداء أفضل على الجوال) */
  const mkBatch = (parent: THREE.Object3D) => {
    const map = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4();
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      g.applyMatrix4(m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one));
      const a = map.get(m); if (a) a.push(g); else map.set(m, [g]);
    };
    return {
      box: (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz),
      cyl: (rt: number, rb: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 12, rx = 0, ry = 0, rz = 0) => put(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, rx, ry, rz),
      cone: (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 6, rx = 0, ry = 0, rz = 0) => put(new THREE.ConeGeometry(r, h, seg), m, x, y, z, rx, ry, rz),
      sph: (r: number, m: THREE.Material, x: number, y: number, z: number) => put(new THREE.SphereGeometry(r, 10, 8), m, x, y, z),
      tor: (r: number, t: number, m: THREE.Material, x: number, y: number, z: number, arc = Math.PI * 2, rx = 0, ry = 0, rz = 0) => put(new THREE.TorusGeometry(r, t, 6, 20, arc), m, x, y, z, rx, ry, rz),
      flush: () => {
        for (const [m, a] of map) { const g = mergeGeometries(a, false); if (g) parent.add(new THREE.Mesh(g, m)); a.forEach(x => x.dispose()); }
        map.clear();
      }
    };
  };
  const signPlates = (w: number, h: number, y: number, zOff: number) => {
    for (const zf of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: gateSignTex(), transparent: true }));
      pl.position.set(0, y, GATE_Z + zf * zOff); if (zf < 0) pl.rotation.y = Math.PI; gateG.add(pl);
    }
  };

  // ============ المستوى 4: البوابة الملكية — طابوق بغدادي ونحاس وجوز منقوش ============
  const buildGate4 = () => {
    const B = mkBatch(gateG), gold = GOLD();
    const brass = mm(0xb8873a, .35, .7, 0x2a1a05, .2), stone = mm(0xd6c8a6, .9), brickD = mm(0x5e2f1a, .95), woodD = mm(0x24140a, .7);
    const brick = tmat(brickTex(), .95), wood = tmat(woodTex(), .55);
    const px = GATE_HALF + .8, W = GATE_HALF - .05;
    bx(2 * GATE_HALF + 1.6, .12, 2.6, stone, 0, .06, GATE_Z);
    for (const s of [-1, 1]) {
      const x = s * px;
      bx(2.1, .5, 2.2, stone, x, .25, GATE_Z);
      tbx(1.6, 3.9, 1.8, brick, x, 2.45, GATE_Z, 1);
      for (const zf of [-1, 1]) {                                   // حشوة غائرة بإطار نحاسي
        const z = GATE_Z + zf * .915;
        bx(.95, 2.3, .05, brickD, x, 2.0, z);
        for (const dy of [-1.18, 1.18]) B.box(1.05, .06, .07, brass, x, 2.0 + dy, z);
        for (const dx of [-.5, .5]) B.box(.06, 2.42, .07, brass, x + dx, 2.0, z);
        star(.5, gold, x, 2.0, z + zf * .04);
      }
      bx(1.75, .16, 1.95, gold, x, 3.0, GATE_Z);
      bx(1.95, .25, 2.15, stone, x, 4.52, GATE_Z); bx(2.15, .22, 2.35, stone, x, 4.76, GATE_Z); bx(2.0, .1, 2.2, gold, x, 4.92, GATE_Z);
      mesh(new THREE.CylinderGeometry(.75, .85, .35, 20), stone, x, 5.1, GATE_Z);
      for (let a = 0; a < 8; a++) {
        const t = a * Math.PI / 4, px = x + Math.sin(t) * .65, pz = GATE_Z + Math.cos(t) * .65;
        bx(.32, .26, .18, stone, px, 5.4, pz).rotation.y = t; bx(.18, .18, .18, gold, px, 5.62, pz).rotation.y = t;
      }
    }
    const lw = 2 * (px - .8) + .4;
    tbx(lw, .8, 1.5, brick, 0, 3.95, GATE_Z, 1);
    bx(lw + .1, .1, 1.7, gold, 0, 3.58, GATE_Z); bx(lw + .1, .1, 1.7, gold, 0, 4.38, GATE_Z);
    for (let k = -14; k <= 14; k++) for (const zf of [-1, 1]) B.box(.15, .15, .15, brass, k * .22, 4.5, GATE_Z + zf * .74, 0, 0, Math.PI / 4);
    bx(4.8, 1.25, .22, woodD, 0, 5.1, GATE_Z);                       // لوحة جوز باسم المزرعة
    for (const y of [4.46, 5.74]) bx(5.0, .1, .3, gold, 0, y, GATE_Z);
    for (const x of [-2.45, 2.45]) bx(.1, 1.4, .3, gold, x, 5.1, GATE_Z);
    signPlates(4.4, 1.16, 5.1, .125);
    mesh(new THREE.CylinderGeometry(.03, .05, .5, 6), gold, 0, 6.0, GATE_Z); crescent(0, 6.45, GATE_Z, .32);
    for (let i = 0; i < 2; i++) {                                     // مصراعا جوز منقوش مع مشربية
      const s = i ? 1 : -1, L = leafX[i], X = (u: number) => -s * u, BL = mkBatch(L);
      tbx(W, 3.6, .14, wood, X(W / 2), 1.8, 0, .8, L);
      for (const zf of [-1, 1]) {
        const z = zf * .1, cx = X(W / 2);
        tbx(W - .5, 1.5, .07, wood, cx, .95, z, .45, L);
        for (const dy of [-.78, .78]) BL.box(W - .4, .07, .09, brass, cx, .95 + dy, z);
        for (const dx of [-1, 1]) BL.box(.07, 1.58, .09, brass, cx + dx * (W - .5) / 2, .95, z);
        bx(W - .5, 1.25, .05, woodD, cx, 2.6, z, L);
        for (let k = 0; k <= 8; k++) BL.box(.04, 1.25, .07, brass, X(.25 + (W - .5) * k / 8), 2.6, z + zf * .02);
        for (let k = 0; k <= 4; k++) BL.box(W - .5, .04, .07, brass, cx, 2.0 + k * .3125, z + zf * .02);
        for (let k = 0; k <= 8; k++) for (let j = 0; j <= 4; j++) BL.sph(.032, gold, X(.25 + (W - .5) * k / 8), 2.0 + j * .3125, z + zf * .04);
        for (const y of [.3, 1.6, 3.35]) for (const u of [.18, W - .18]) BL.sph(.065, brass, X(u), y, z + zf * .04);
      }
      for (const u of [.07, W - .07]) BL.box(.14, 3.6, .2, woodD, X(u), 1.8, 0);
      BL.tor(.2, .035, brass, X(W - .5), 1.5, .17, Math.PI * 2); BL.cyl(.12, .12, .04, brass, X(W - .5), 1.5, .135, 12, Math.PI / 2);
      BL.flush();
    }
    urns([-(px + 1.9), px + 1.9]);
    B.flush();
  };

  // ============ المستوى 5: بوابة القصر الحديدية — رخام أبيض/أسود + حديد مشغول + ذهب ============
  const buildGate5 = () => {
    const B = mkBatch(gateG), gold = GOLD(), iron = IRON();
    const mar = tmat(marbleTex(false), .22, .05), marD = tmat(marbleTex(true), .2, .1), rib = mm(0xd9d5cb, .3);
    const W = GATE_HALF - .05, px = GATE_HALF + .7, fy = 3.7;
    bx(2 * px + 3, .1, 3.2, marD, 0, .05, GATE_Z);
    for (const s of [-1, 1]) {
      const x = s * px;
      bx(2.5, .2, 2.5, marD, x, .1, GATE_Z); bx(2.1, .2, 2.1, mar, x, .3, GATE_Z);
      tbx(1.7, .8, 1.7, marD, x, .8, GATE_Z, 1.2);
      B.box(1.85, .1, 1.85, gold, x, 1.25, GATE_Z);
      mesh(new THREE.CylinderGeometry(.62, .7, 4.2, 28), mar, x, 3.4, GATE_Z);
      for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; B.cyl(.04, .04, 4.0, rib, x + Math.cos(a) * .67, 3.4, GATE_Z + Math.sin(a) * .67, 6); }
      B.tor(.72, .05, gold, x, 1.45, GATE_Z, Math.PI * 2, Math.PI / 2); B.tor(.66, .05, gold, x, 5.3, GATE_Z, Math.PI * 2, Math.PI / 2);
      mesh(new THREE.CylinderGeometry(.95, .68, .45, 28), mar, x, 5.72, GATE_Z);
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; B.cone(.12, .5, rib, x + Math.cos(a) * .8, 5.72, GATE_Z + Math.sin(a) * .8, 5); }
      bx(1.9, .25, 1.9, mar, x, 6.05, GATE_Z); bx(2.1, .16, 2.1, gold, x, 6.25, GATE_Z);
      bx(1.5, .5, 1.5, marD, x, 6.58, GATE_Z);
      lantern(x, 6.83, GATE_Z, 1.7);
    }
    // مروحة حديد مزخرفة (نصف دائرة) فوق المصراعين
    archRing(3.0, 0, 0, .24, .34, iron, fy);
    archRing(3.0, 0, -.14, 0, .38, gold, fy);
    bx(6.2, .16, .34, iron, 0, fy - .02, GATE_Z); bx(6.2, .05, .38, gold, 0, fy + .08, GATE_Z);
    for (let k = 1; k <= 17; k++) {
      const t = k * Math.PI / 18, r = 2.0;
      B.box(.045, 1.9, .07, iron, Math.cos(t) * (1.15 + r / 2 + .0), fy + Math.sin(t) * (1.15 + r / 2), GATE_Z, 0, 0, t - Math.PI / 2);
      B.sph(.05, gold, Math.cos(t) * 1.95, fy + Math.sin(t) * 1.95, GATE_Z);
      B.sph(.045, gold, Math.cos(t) * 2.7, fy + Math.sin(t) * 2.7, GATE_Z);
    }
    B.tor(1.15, .035, iron, 0, fy, GATE_Z, Math.PI); B.tor(1.95, .03, iron, 0, fy, GATE_Z, Math.PI); B.tor(2.7, .035, gold, 0, fy, GATE_Z, Math.PI);
    B.cyl(.5, .5, .1, gold, 0, fy + .55, GATE_Z, 28, Math.PI / 2); B.tor(.56, .045, gold, 0, fy + .55, GATE_Z);
    star(.62, iron, 0, fy + .55, GATE_Z + .07); star(.62, iron, 0, fy + .55, GATE_Z - .07);
    // تاج ذهبي
    B.cyl(.4, .34, .18, gold, 0, 7.05, GATE_Z, 16);
    for (let k = 0; k < 5; k++) { const x = (k - 2) * .17; B.cone(.07, .34 + (k === 2 ? .12 : 0), gold, x, 7.28 + (k === 2 ? .06 : 0), GATE_Z, 6); B.sph(.045, gold, x, 7.5 + (k === 2 ? .12 : 0), GATE_Z); }
    // مصراعا الحديد المشغول
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, L = leafX[i], X = (u: number) => -s * u, BL = mkBatch(L);
      BL.box(W, .95, .12, iron, X(W / 2), .52, 0);                       // لوح سفلي مصمت
      for (const y of [1.02, 3.3]) BL.box(W, .16, .2, iron, X(W / 2), y, 0);
      BL.box(W, .06, .24, gold, X(W / 2), 1.12, 0); BL.box(W, .06, .24, gold, X(W / 2), 3.2, 0);
      for (const u of [.07, W - .07]) BL.box(.14, 3.6, .22, iron, X(u), 1.8, 0);
      for (let k = 1; k <= 12; k++) {
        const u = W * k / 13;
        BL.box(.05, 2.3, .1, iron, X(u), 2.17, 0);
        BL.cone(.075, .4, gold, X(u), 3.55, 0, 6); BL.sph(.05, gold, X(u), 3.34, 0);
      }
      for (let k = 0; k < 5; k++) {                                     // دوائر وأقواس زخرفية
        const cx = X(W * (k + .5) / 5);
        BL.tor(.24, .03, iron, cx, 2.15, 0); BL.sph(.045, gold, cx, 2.15, .02); BL.box(.17, .17, .04, gold, cx, 2.15, 0, 0, 0, Math.PI / 4);
        BL.tor(.2, .028, gold, cx, .52, .075); BL.tor(.2, .028, gold, cx, .52, -.075);
        BL.tor(.12, .025, iron, cx, 1.55, 0, Math.PI * 1.5, 0, 0, k % 2 ? 0 : Math.PI);
      }
      for (const zf of [-1, 1]) {                                       // ميدالية الأسد الذهبية عند الالتقاء
        const z = zf * .12, ux = X(W - .55);
        BL.cyl(.46, .46, .06, gold, ux, 2.05, z, 28, Math.PI / 2); BL.tor(.5, .04, gold, ux, 2.05, z);
        BL.sph(.2, iron, ux, 2.05, z + zf * .05); BL.tor(.3, .025, iron, ux, 2.05, z + zf * .04);
      }
      BL.tor(.2, .035, gold, X(W - .25), 1.35, .16);
      BL.flush();
    }
    B.flush();
  };

  // ============ المستوى 6: البوابة الملكية — مرمر أسود وكريمي وذهب ============
  const g6Cache = new Map<string, THREE.MeshStandardMaterial>();
  const paint = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, glow = 0, rep = 0) => {
    let m = g6Cache.get(key);
    if (!m) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
      m = new THREE.MeshStandardMaterial({ map: t, roughness: .3, metalness: .15, alphaTest: .5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow });
      g6Cache.set(key, m);
    }
    return m;
  };
  const G = '#e8bc4e';
  const marblePaint = (g: CanvasRenderingContext2D, w: number, h: number, base: string, vein: string) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); g.strokeStyle = vein;
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 14; i++) {
      let x = r() * w, y = r() * h; g.lineWidth = .5 + r() * 1.6; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (r() - .35) * w * .13; y += (r() - .5) * h * .13; g.lineTo(x, y); }
      g.stroke();
    }
  };
  const lattice = (g: CanvasRenderingContext2D, w: number, h: number, c = 64) => {
    g.strokeStyle = G; g.lineWidth = 5;
    for (let y = 0; y <= h; y += c) for (let x = 0; x <= w; x += c) {
      for (const a of [0, Math.PI / 4]) { g.save(); g.translate(x, y); g.rotate(a); g.strokeRect(-c * .3, -c * .3, c * .6, c * .6); g.restore(); }
      g.beginPath(); g.moveTo(x, y + c * .42); g.lineTo(x, y + c * .58); g.moveTo(x + c * .42, y); g.lineTo(x + c * .58, y); g.stroke();
    }
  };
  /** نخلة وسيفين متقاطعين */
  const emblem = (g: CanvasRenderingContext2D, x: number, y: number, k: number) => {
    g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = g.fillStyle = G; g.lineCap = 'round';
    g.lineWidth = 9; g.beginPath(); g.moveTo(0, 15); g.lineTo(0, -40); g.stroke();
    g.lineWidth = 6; for (const [ex, ey] of [[-48, -28], [-40, -58], [-18, -76], [0, -82], [18, -76], [40, -58], [48, -28]]) { g.beginPath(); g.moveTo(0, -40); g.quadraticCurveTo(ex * .6, ey - 14, ex, ey); g.stroke(); }
    for (const d of [-1, 1]) {
      g.lineWidth = 7; g.beginPath(); g.moveTo(d * 52, 22); g.quadraticCurveTo(0, 54, -d * 40, 56); g.stroke();
      g.beginPath(); g.moveTo(d * 34, 22); g.lineTo(d * 48, 44); g.stroke();
    }
    g.restore();
  };
  // ثيمات المستويات 6..10: [مرمر غامق, عرقه, مرمر فاتح, عرقه, الراية, القبة/البلور]
  const ROYAL: [string, string, string, string, string, number][] = [
    ['#141212', '#a8802e', '#eadfc6', '#c9b48c', '#0c2478', 0xd4af37],
    ['#3d0a12', '#d9a441', '#f3e6d4', '#c9a06a', '#8c0f1f', 0xc81e3a],
    ['#06301f', '#d9b04a', '#eef0dc', '#a9bd8c', '#0a6b45', 0x12a06a],
    ['#0b1a55', '#d9b85a', '#f6f7fb', '#aab6d8', '#1a3fb0', 0x2a7de0],
    ['#b8860b', '#fff0b0', '#fffaf0', '#e3c56a', '#10278a', 0xffc933]];
  /** إضافات المستويات 7..10: قباب، أبراج خارجية، نوافير، وألماسة */
  const gateExtras = (n: number) => {
    const B = mkBatch(gateG), gold = GOLD(), c = ROYAL[n][5];
    const dm = mm(c, .25, .45, c, .25), stone = mm(n === 4 ? 0xfffaf0 : 0xeadfc6, .5), water = mm(0x5cc8ee, .15, .2, 0x1b6c99, .5);
    const dome = (x: number, y: number, r: number) => {
      B.cyl(r * .9, r, r * .5, stone, x, y + r * .25, GATE_Z, 16); B.cyl(r * 1.04, r * 1.04, .16, gold, x, y + r * .52, GATE_Z, 16);
      mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), dm, x, y + r * .55, GATE_Z).scale.y = 1.25;
      B.cone(r * .14, r * .9, gold, x, y + r * 2.15, GATE_Z, 8); B.sph(r * .14, gold, x, y + r * 1.85, GATE_Z);
    };
    for (const s of [-1, 1]) {
      dome(s * 5.4, 10.6, 1.25);
      if (n >= 2) {                                                   // برج خارجي
        const x = s * 13.3, h = 6.5 + n;
        B.cyl(.95, 1.1, h, stone, x, h / 2, GATE_Z, 12);
        for (const y of [1, h * .55, h]) B.cyl(1.2, 1.2, .25, gold, x, y, GATE_Z, 12);
        dome(x, h, .95);
      }
      if (n >= 3) {                                                   // نافورة
        const x = s * 8.8, z = GATE_Z + 5.5;
        B.cyl(1.5, 1.6, .5, stone, x, .25, z, 20); B.cyl(1.3, 1.3, .1, water, x, .52, z, 20);
        B.cyl(.18, .25, 1.5, gold, x, 1.2, z, 8); B.cyl(.7, .4, .22, stone, x, 1.9, z, 16); B.sph(.26, water, x, 2.25, z);
      }
      for (const zf of [-1, 1]) mesh(new THREE.OctahedronGeometry(.3), dm, s * 3.45, 4.85, GATE_Z + zf * .5).scale.y = 1.6;
    }
    if (n >= 2) dome(0, 12.5, n >= 3 ? 1.5 : 1.1);
    if (n === 4) {                                                    // ألماسة وتاج ذهبي
      const gem = mm(0x6fe0ff, .1, .3, 0x2ab4ff, .8);
      mesh(new THREE.OctahedronGeometry(.8), gem, 0, 17.1, GATE_Z).scale.y = 1.35;
      mesh(new THREE.TorusGeometry(1.15, .1, 8, 32), gold, 0, 17.1, GATE_Z);
      for (const x of [-13.3, -5.4, 5.4, 13.3]) mesh(new THREE.OctahedronGeometry(.35), gem, x, Math.abs(x) > 6 ? 13.4 : 14.2, GATE_Z);
    }
    B.flush();
  };
  const buildGate6 = (t: number) => {
    const [dk, dkV, lt, ltV, ban] = ROYAL[t];
    const B = mkBatch(gateG), gold = GOLD();
    const black = paint('black' + t, 512, 512, g => marblePaint(g, 512, 512, dk, dkV), 0, 1);
    const cream = paint('cream' + t, 512, 512, g => marblePaint(g, 512, 512, lt, ltV), .08, 1);
    const glow = mm(0xffd978, .3, .2, 0xffb733, .9), lamp = mm(0xfff0b8, .3, 0, 0xffc45a, 1), leaf = mm(0x2f6b2c, .8), pink = mm(0xf28fbd, .8), pink2 = mm(0xffc1da, .8);
    const band = paint('band', 1024, 128, g => { g.fillStyle = '#161211'; g.fillRect(0, 0, 1024, 128); lattice(g, 1024, 128); }, .25);
    const tymp = paint('tymp', 256, 256, g => { g.fillStyle = '#161211'; g.fillRect(0, 0, 256, 256); lattice(g, 256, 256); }, .3, .8);
    const win = paint('win', 128, 384, g => {
      g.beginPath(); g.moveTo(0, 384); g.lineTo(0, 70); g.lineTo(64, 0); g.lineTo(128, 70); g.lineTo(128, 384); g.closePath(); g.clip();
      g.fillStyle = '#161211'; g.fillRect(0, 0, 128, 384); lattice(g, 128, 384, 42); g.lineWidth = 14; g.stroke();
    }, .3);
    const banner = paint('banner' + t, 256, 640, g => {
      g.beginPath(); g.moveTo(6, 6); g.lineTo(250, 6); g.lineTo(250, 530); g.lineTo(128, 634); g.lineTo(6, 530); g.closePath();
      g.fillStyle = ban; g.fill(); g.strokeStyle = G; g.lineWidth = 12; g.stroke(); emblem(g, 128, 270, 1.6);
    }, .25);
    const seal = paint('seal', 256, 256, g => {
      g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fillStyle = '#1c1512'; g.fill(); g.strokeStyle = G; g.lineWidth = 16; g.stroke(); emblem(g, 128, 130, 1.45);
    }, .3);
    const door = paint('door', 512, 768, g => {
      marblePaint(g, 512, 768, '#131010', '#7d5f22'); g.strokeStyle = G;
      for (const [m, lw] of [[10, 16], [48, 6], [78, 10]]) { g.lineWidth = lw; g.strokeRect(m, m, 512 - 2 * m, 768 - 2 * m); }
      g.lineWidth = 5;
      for (const fx of [-1, 1]) for (const fy of [-1, 1]) {
        g.save(); g.translate(256, 384); g.scale(fx, fy);
        for (const [x, y] of [[30, 120], [110, 180], [40, 250], [120, 300]]) { g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 90, y - 50, x + 60, y + 70, x + 15, y + 30); g.moveTo(x, y); g.quadraticCurveTo(x - 30, y + 50, x + 30, y + 55); g.stroke(); }
        g.restore();
      }
      g.fillStyle = G; g.beginPath(); g.arc(256, 384, 82, 0, 7); g.fill(); g.strokeStyle = '#5a4012';
      for (const r of [68, 42, 16]) { g.beginPath(); g.arc(256, 384, r, 0, 7); g.stroke(); }
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(256, 384); g.lineTo(256 + 68 * Math.cos(i * .5236), 384 + 68 * Math.sin(i * .5236)); g.stroke(); }
    }, .2);
    const flat = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, zf = 1, parent?: THREE.Object3D) => {
      const o = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, parent); if (zf < 0) o.rotation.y = Math.PI; return o;
    };
    const merlons = (x: number, w: number, y: number, d: number) => {
      bx(w, .45, d, black, x, y + .22, GATE_Z);
      const n = Math.max(2, Math.round(w / .62));
      for (let i = 0; i < n; i++) for (const zf of [-1, 1]) {
        const px = x - w / 2 + w / n * (i + .5), z = GATE_Z + zf * (d / 2 - .14);
        B.box(.36, .38, .28, black, px, y + .64, z); B.box(.4, .12, .32, gold, px, y + .89, z);
      }
    };
    const finial = (x: number, y: number, z: number) => { B.box(.3, .3, .3, gold, x, y + .15, z); B.sph(.19, lamp, x, y + .45, z); B.cone(.13, .5, gold, x, y + .82, z, 8); };
    const lantern6 = (x: number, y: number, z: number, k: number) => {
      B.box(.42 * k, .9 * k, .42 * k, lamp, x, y, z);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) B.box(.06 * k, .98 * k, .06 * k, gold, x + dx * .21 * k, y, z + dz * .21 * k);
      for (const dy of [-.48, 0, .48]) B.box(.5 * k, .07 * k, .5 * k, gold, x, y + dy * k, z);
      B.cone(.38 * k, .34 * k, gold, x, y + .68 * k, z, 4, 0, Math.PI / 4); B.cone(.3 * k, .3 * k, gold, x, y - .66 * k, z, 4, Math.PI, Math.PI / 4);
    };
    bx(25, .14, 3.2, cream, 0, .07, GATE_Z);
    // الأبراج
    for (const s of [-1, 1]) {
      const x = s * 5.4;
      tbx(3, 10.2, 1.9, black, x, 5.1, GATE_Z, 3);
      for (const e of [-1.18, 1.18]) { tbx(.66, 10, 2.2, cream, x + e, 5, GATE_Z, 2); bx(.8, .2, 2.34, gold, x + e, 1.65, GATE_Z); tbx(.85, 1.4, 2.4, e * s > 0 ? black : cream, x + e, .7, GATE_Z, 2); }
      bx(3.3, .22, 2.35, gold, x, 10.1, GATE_Z); merlons(x, 3.2, 10.2, 2.25);
      for (const e of [-1.4, 1.4]) finial(x + e, 11.1, GATE_Z);
      for (const zf of [-1, 1]) {
        const z = GATE_Z + zf * 1.2;
        flat(1.6, 4.4, banner, x, 7.55, z, zf); bx(1.75, .1, .12, gold, x, 9.8, z);
        for (const e of [-1.18, 1.18]) lantern6(x + e, 6.4, z + zf * .14, 1.1);
        lantern6(x, 3.5, z, 1.2);
      }
      // السور الجانبي
      const wx = s * 9.6;
      tbx(5.4, 5.2, 1.4, cream, wx, 2.6, GATE_Z, 2.5); tbx(1.1, 4.6, 1.5, black, wx, 2.6, GATE_Z, 2);
      bx(5.6, .18, 1.65, gold, wx, 5.25, GATE_Z); merlons(wx, 5.4, 5.3, 1.55); finial(s * 12.1, 6.2, GATE_Z);
      for (const zf of [-1, 1]) {
        for (const e of [-1.6, 1.6]) flat(.95, 2.9, win, wx + e, 2.6, GATE_Z + zf * .72, zf);
        lantern6(wx, 2.6, GATE_Z + zf * .9, .8);
      }
      // أعمدة الباب
      tbx(.9, 4.2, 1.5, black, s * 3.45, 2.1, GATE_Z, 2);
      for (const zf of [-1, 1]) { const z = GATE_Z + zf * .88; B.cyl(.14, .14, 3, cream, s * 3.45, 2.5, z, 12); for (const y of [1, 4]) B.cyl(.24, .2, .24, gold, s * 3.45, y, z, 12); tbx(.62, .9, .5, cream, s * 3.45, .45, z, 1); }
      bx(1.1, .22, 2, gold, s * 3.45, 4.2, GATE_Z);
    }
    // القوس المدبّب والواجهة
    const C = .6, SPY = 4.2, top = archPts(3.9, C, 30);
    const half = top.length >> 1;
    extrude([...top.slice(0, half + 1), [0, 5.2], [-3.9, 5.2]], 1.5, black, 0, SPY, GATE_Z);
    extrude([...top.slice(half), [3.9, 5.2], [0, 5.2]], 1.5, black, 0, SPY, GATE_Z);
    archRing(3, C, 0, .12, 1.72, gold, SPY); archRing(3, C, .12, .36, 1.62, cream, SPY); archRing(3, C, .36, .46, 1.76, glow, SPY); archRing(3, C, .46, .9, 1.68, cream, SPY);
    extrude(archPts(3, C, 30), .16, tymp, 0, SPY, GATE_Z); bx(6, .14, .3, gold, 0, SPY, GATE_Z);
    bx(7.8, 1, 1.6, black, 0, 9.7, GATE_Z);
    for (const zf of [-1, 1]) flat(7.6, .8, band, 0, 9.65, GATE_Z + zf * .82, zf);
    for (const y of [9.17, 10.16]) bx(7.9, .14, 1.75, gold, 0, y, GATE_Z);
    merlons(0, 7.6, 10.2, 1.6);
    mesh(new THREE.CylinderGeometry(1.2, 1.2, .3, 32), gold, 0, 11.45, GATE_Z).rotation.x = Math.PI / 2;
    for (const zf of [-1, 1]) flat(2.3, 2.3, seal, 0, 11.45, GATE_Z + zf * .17, zf);
    // الممشى والفوانيس والأشجار الوردية (جهة الشارع)
    tbx(5.4, .06, 9, cream, 0, .15, GATE_Z + 6, 3);
    for (const s of [-1, 1]) {
      bx(.3, .08, 9, black, s * 2.85, .16, GATE_Z + 6); bx(.08, .1, 9, gold, s * 2.65, .17, GATE_Z + 6);
      for (const dz of [3, 6, 9]) { B.box(.55, .35, .55, black, s * 3.4, .18, GATE_Z + dz); lantern6(s * 3.4, .72, GATE_Z + dz, .65); }
      for (const [tx, dz] of [[6.2, 2.7], [11.2, 2.4]]) {
        const x = s * tx, z = GATE_Z + dz;
        bx(2.2, .4, 1.4, black, x, .2, z); B.cyl(.1, .16, 1.5, mm(0x6b4a2b, .9), x, 1.1, z, 8);
        for (let i = 0; i < 26; i++) { const f = i * 2.4, r = .95 * Math.sqrt((i % 13 + 1) / 13); B.sph(.36, i % 3 ? pink : pink2, x + Math.cos(f) * r, 2.2 + Math.sin(i * 1.7) * .55, z + Math.sin(f) * r * .7); }
        for (const e of [-1.5, 1.5]) B.cone(.35, 1.3, leaf, x + e, .8, z, 8);
      }
    }
    for (let i = 0; i < 2; i++) {                                       // مصراعان أسود وذهب
      const s = i ? 1 : -1, L = leafX[i], X = -s * 1.5;
      tbx(3, 4.2, .14, black, X, 2.1, 0, 2, L);
      for (const zf of [-1, 1]) {
        flat(2.92, 4.12, door, X, 2.1, zf * .08, zf, L);
        bx(.07, 1.1, .1, gold, -s * 2.78, 2.1, zf * .15, L);
      }
    }
    B.flush();
  };

  // ============ المستوى 2: بوابة بفوانيس — خشب وطابوق دافئ وفوانيس وأعمدة إنارة ============
  const buildGate2 = () => {
    const B = mkBatch(gateG), gold = GOLD(), iron = mm(0x24262a, .5, .5), glass = mm(0xffe9a0, .3, 0, 0xffc860, .9), W = GATE_HALF - .05, px = GATE_HALF + .55;
    const brass = mm(0xb8873a, .35, .7), cap = mm(0x8c7249, .9), wood = tmat(woodTex(), .6);
    for (const s of [-1, 1]) {
      const x = s * px;
      bx(1.2, .14, 1.4, gold, x, 2.4, GATE_Z);
      mesh(new THREE.ConeGeometry(.95, .7, 4).rotateY(Math.PI / 4), cap, x, 5.3, GATE_Z);   // قلنسوة حجرية
      B.cyl(.05, .05, .5, iron, x, 5.85, GATE_Z, 8);
      B.cyl(.24, .24, .55, glass, x, 6.3, GATE_Z, 10); B.cyl(.3, .08, .2, gold, x, 6.7, GATE_Z, 10); B.cyl(.3, .3, .08, gold, x, 6.0, GATE_Z, 10);
      const lx = s * (px + 1.5);                                                           // عمود إنارة حديد على الجانب
      B.cyl(.07, .1, 3.4, iron, lx, 1.7, GATE_Z, 8); B.cyl(.2, .26, .3, iron, lx, .15, GATE_Z, 8);
      B.tor(.2, .03, iron, lx, 3.0, GATE_Z, Math.PI * 2, Math.PI / 2);
      B.cyl(.2, .2, .5, glass, lx, 3.65, GATE_Z, 10); B.cone(.3, .3, gold, lx, 4.05, GATE_Z, 4, 0, Math.PI / 4); B.sph(.07, gold, lx, 4.25, GATE_Z);
    }
    for (let i = 0; i < 2; i++) {                                                           // لمسات نحاسية على الخشب
      const s = i ? 1 : -1, L = leafX[i], X = (u: number) => -s * u, BL = mkBatch(L);
      for (const zf of [-1, 1]) for (const y of [.5, 1.8, 3.1]) for (let k = 1; k <= 5; k++) BL.sph(.05, brass, X(W * k / 6), y, zf * .1);
      BL.tor(.18, .03, brass, X(W - .3), 1.5, .13); BL.flush();
    }
    B.flush(); void wood;
  };

  // ============ المستوى 3: حديد مزخرف — حجر فحمي وحديد أسود وكرات ذهبية (مختلف تماماً عن 2) ============
  const buildGate3 = () => {
    const B = mkBatch(gateG), gold = GOLD(), iron = mm(0x101113, .4, .6), stoneC = mm(0x5a5d62, .9), stoneD = mm(0x3c3f44, .9), W = GATE_HALF - .05, px = GATE_HALF + .6;
    bx(2 * GATE_HALF + 1.4, .1, 2.4, stoneD, 0, .05, GATE_Z);
    for (const s of [-1, 1]) {
      const x = s * px;
      bx(1.7, .5, 1.8, stoneD, x, .25, GATE_Z); bx(1.2, 4.4, 1.35, stoneC, x, 2.7, GATE_Z);
      for (const zf of [-1, 1]) { B.box(.7, 2.6, .05, stoneD, x, 2.6, GATE_Z + zf * .69); B.box(.8, .06, .07, gold, x, 3.95, GATE_Z + zf * .7); B.box(.8, .06, .07, gold, x, 1.25, GATE_Z + zf * .7); }
      bx(1.5, .3, 1.65, stoneD, x, 5.0, GATE_Z); bx(1.2, .2, 1.35, gold, x, 5.25, GATE_Z);
      mesh(new THREE.SphereGeometry(.42, 16, 12), gold, x, 5.78, GATE_Z); B.cone(.07, .5, gold, x, 6.3, GATE_Z, 6);
    }
    bx(2 * GATE_HALF + .2, .16, .3, iron, 0, 4.3, GATE_Z);                                  // عارضة حديد علوية
    for (let k = 0; k <= 12; k++) { const x = -GATE_HALF + k * GATE_HALF / 6; B.cone(.06, .3, gold, x, 4.53, GATE_Z, 5); if (k % 2 === 0) B.tor(.28, .025, iron, x + GATE_HALF / 12 * 0, 4.0, GATE_Z, Math.PI, 0, 0, 0); }
    B.cyl(.45, .45, .08, gold, 0, 4.85, GATE_Z, 24, Math.PI / 2); B.tor(.5, .04, gold, 0, 4.85, GATE_Z); star(.5, iron, 0, 4.85, GATE_Z + .06);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, L = leafX[i], X = (u: number) => -s * u, BL = mkBatch(L);
      for (const y of [.3, 1.0, 2.7, 3.45]) BL.box(W, y === .3 || y === 3.45 ? .22 : .12, .18, iron, X(W / 2), y, 0);
      for (const u of [.07, W - .07]) BL.box(.14, 3.6, .2, iron, X(u), 1.8, 0);
      for (let k = 1; k <= 11; k++) { const u = W * k / 12; BL.box(.05, 3.3, .09, iron, X(u), 1.85, 0); BL.cone(.07, .34, iron, X(u), 3.77, 0, 4); BL.sph(.045, gold, X(u), 3.58, 0); }
      for (let k = 0; k < 4; k++) { const cx = X(W * (k + .5) / 4); BL.tor(.3, .03, iron, cx, 1.85, 0); BL.tor(.15, .025, gold, cx, 1.85, .01); BL.sph(.05, gold, cx, 1.85, .03); }
      BL.cyl(.25, .25, .06, gold, X(W - .45), 2.15, .1, 20, Math.PI / 2); BL.tor(.15, .03, gold, X(W - .3), 1.3, .12);
      BL.flush();
    }
    B.flush();
  };
  let gateSignTexCache: THREE.CanvasTexture | null = null;
  const gateSignTex = () => {
    if (gateSignTexCache) return gateSignTexCache;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 270; const g = c.getContext('2d')!;
    g.fillStyle = '#ffe9a0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = 'bold 120px sans-serif';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8; g.fillText('حياة المزارع العراقي', 512, 140);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (gateSignTexCache = t);
  };
  setGate(0);

  // ---------- الشارع الطويل (ذهاب وإياب) ----------
  const ROAD_Z = 70, ROAD_W = 12, ROAD_LEN = 400;
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_LEN, ROAD_W), material(0x3b3e42));
  asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(0, 0.0, ROAD_Z); scene.add(asphalt);
  const walk = (x0: number, x1: number, z: number) => scene.add(box(x1 - x0, 0.18, 1.0, 0xb8b2a4, (x0 + x1) / 2, 0.09, z));
  const sz = ROAD_Z + ROAD_W / 2 + 0.5;
  walk(-200, 200, sz);                             // رصيف الجنوب
  const nz = ROAD_Z - ROAD_W / 2 - 0.5;
  walk(-200, -GATE_HALF, nz); walk(GATE_HALF, 200, nz);
  for (const s of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_LEN, 0.15), material(0xf1efe6));         // خط الحافة
    edge.rotation.x = -Math.PI / 2; edge.position.set(0, 0.012, ROAD_Z + s * (ROAD_W / 2 - 0.4)); scene.add(edge);
  }
  const midY = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_LEN, 0.12), material(0xe0b92a));           // خط مزدوج وسط الشارع
  midY.rotation.x = -Math.PI / 2; midY.position.set(0, 0.012, ROAD_Z - 0.12); scene.add(midY);
  const midY2 = midY.clone(); midY2.position.z = ROAD_Z + 0.12; scene.add(midY2);
  // أعمدة إنارة
  for (let x = -180; x <= 180; x += 30) {
    scene.add(cyl(0.07, 0.09, 5, 0x44484d, x, 2.5, ROAD_Z + ROAD_W / 2 + 0.9, 8));
    scene.add(box(1.4, 0.1, 0.1, 0x44484d, x, 5.0, ROAD_Z + ROAD_W / 2 + 0.3));
    scene.add(box(0.5, 0.12, 0.3, 0xfff1b8, x, 4.93, ROAD_Z + ROAD_W / 2 - 0.3));
  }

  const LANE_OFF = 3.0, WRAP = 190;
  // سيارات: مسار الذهاب (+x) على الجانب الأيمن، والإياب (-x) على الجهة الأخرى
  const LANE = LANE_OFF;
  // ---------- شاحنة المحاصيل (systems/traffic.ts) ----------
  const traffic = createTraffic({ scene, ROAD_Z, ROAD_W, WRAP, LANE, GATE_Z, marketFront: () => new THREE.Vector3(MARKET_POS.x, 0, MARKET_POS.z + (marketLv >= 4 ? 5.4 : 2.6)) });

  // ---------- البئر والمضخة (قطعة) · الخزان (قطعة مستقلة تنتقل لحالها) ----------
  const wellG = new THREE.Group(); wellG.position.copy(WELL_POS); scene.add(wellG);
  {   // بئر حجري بسقف خشب بجملون قرميدي وبكرة ودلو
    const stoneA = 0xbdb198, stoneB = 0x978b72, stoneC = 0xd6ccb4, woodC = 0x5b3d22, roofC = 0xa0452f;
    wellG.add(cyl(2.0, 2.06, 0.08, 0xa89f8a, 0, 0.04, 0, 28));                                   // بلاطة حول البئر
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.3; wellG.add(box(0.34, 0.1, 0.24, i % 2 ? stoneB : stoneA, Math.cos(a) * 1.78, 0.1, Math.sin(a) * 1.78)); }   // حجارة الحافة
    wellG.add(cyl(1.12, 1.24, 1.1, stoneA, 0, 0.55, 0, 24));                                      // جسم البئر
    for (const y of [0.28, 0.55, 0.82]) wellG.add(cyl(1.16 + (1.1 - y) * 0.03, 1.2 + (1.1 - y) * 0.03, 0.05, stoneB, 0, y, 0, 24));   // صفوف الحجر
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.2, 8, 28), material(stoneC)); rim.rotation.x = Math.PI / 2; rim.position.y = 1.12; wellG.add(rim);   // حلقة الفوهة
    wellG.add(cyl(0.9, 0.9, 0.04, 0x143247, 0, 1.0, 0, 24));                                      // الماي
    for (const sx of [-1, 1]) {                                                                   // عمودان وكتفان
      wellG.add(box(0.2, 2.4, 0.2, woodC, sx * 1.35, 1.2, 0));
      wellG.add(box(0.34, 0.12, 0.34, 0x3e2a18, sx * 1.35, 0.06, 0));
    }
    wellG.add(box(2.9, 0.16, 0.16, woodC, 0, 2.3, 0));                                            // العارضة
    const th = 0.5, Lb = 1.7 / Math.cos(th);
    for (const sx of [-1, 1]) { const rf = box(Lb, 0.08, 2.1, roofC, sx * 0.85, 2.87, 0); rf.rotation.z = -sx * th; wellG.add(rf); }   // جملون القرميد
    wellG.add(box(0.16, 0.12, 2.16, 0x7d2f22, 0, 3.34, 0));                                       // عارضة القمة
    for (const sz of [-1, 1]) wellG.add(box(0.1, 0.1, 0.1, 0x3e2a18, 0, 3.36, sz * 1.1));
    const pul = cyl(0.24, 0.24, 0.08, 0x3b3f44, 0, 1.95, 0); pul.rotation.x = Math.PI / 2; wellG.add(pul);   // البكرة
    wellG.add(box(0.06, 0.34, 0.06, 0x3b3f44, 0, 2.15, 0.0));
    wellG.add(cyl(0.022, 0.022, 0.5, 0xc9b27a, 0.0, 1.62, 0.0, 6));                              // الحبل
    wellG.add(cyl(0.17, 0.14, 0.28, 0x7a5230, 0, 1.3, 0, 12));                                    // الدلو
    wellG.add(cyl(0.175, 0.175, 0.03, 0x3b3f44, 0, 1.38, 0, 12));
  }
  block('well', 0, 0, 1.4, 1.4, undefined, 3.4);

  // ---------- خزان الماء: 4 مستويات، كل واحد أعرض وأطول (يتبدل فوراً عند الشراء) ----------
  const TANK_LOOK = [
    { r: 1.5, h: 2.7 },    // 10,000 لتر
    { r: 1.9, h: 5.6 },    // 50,000 لتر
    { r: 2.3, h: 8.4 },    // 100,000 لتر
    { r: 2.8, h: 12.5 }    // 250,000 لتر
  ];
  const tankRoot = new THREE.Group(); tankRoot.position.copy(anchors.tank); scene.add(tankRoot);   // مرساة الخزان (مستقلة عن البئر)
  const tankG = new THREE.Group(); tankRoot.add(tankG);
  block('tank', 0, 0, 1.7, 1.7, undefined, 2.8);
  const tankObstacle = obstacles[obstacles.length - 1];
  let tankLevel = 0, tankFrac = 0;
  let tankColor: number | null = null;
  const darken = (c: number, k: number) => (((c >> 16) & 255) * k << 16) | (((c >> 8) & 255) * k << 8) | ((c & 255) * k);
  let fill: THREE.Mesh;
  // ---- عداد الماء العائم فوق الخزان (بدل ما يكون على الشاشة) ----
  const lblCv = document.createElement('canvas'); lblCv.width = 512; lblCv.height = 176;
  const lblTex = new THREE.CanvasTexture(lblCv); lblTex.colorSpace = THREE.SRGBColorSpace; lblTex.anisotropy = 4;
  const tankLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: lblTex, transparent: true, depthWrite: false }));
  tankLabel.renderOrder = 20;
  let lblKey = '';
  const drawTankLabel = (liters: number, cap: number, pump: boolean) => {
    const L = Math.round(liters), C = Math.round(cap);
    const key = `${L}|${C}|${pump}`; if (key === lblKey) return; lblKey = key;
    const c = lblCv.getContext('2d')!, W = lblCv.width, H = lblCv.height;
    const rr = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    c.clearRect(0, 0, W, H);
    rr(4, 4, W - 8, H - 8, 34); c.fillStyle = 'rgba(8,24,40,.88)'; c.fill(); c.lineWidth = 5; c.strokeStyle = 'rgba(110,190,255,.85)'; c.stroke();
    // الشريط
    const bx = 26, by = 98, bw = W - 52, bh = 50, f = Math.max(0, Math.min(1, L / Math.max(1, C)));
    rr(bx, by, bw, bh, 25); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill();
    if (f > 0.005) {
      c.save(); rr(bx, by, bw, bh, 25); c.clip();
      const g = c.createLinearGradient(0, by, 0, by + bh);
      if (f < 0.15) { g.addColorStop(0, '#ff9a7a'); g.addColorStop(1, '#e0452a'); } else { g.addColorStop(0, '#6fd0ff'); g.addColorStop(1, '#1f8fe0'); }
      c.fillStyle = g; c.fillRect(bx + bw * (1 - f), by, bw * f, bh); c.restore();
    }
    // النص
    c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 6;
    c.font = '700 44px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText(`💧 ${L.toLocaleString('en-US')} / ${C.toLocaleString('en-US')} لتر${pump ? ' 🔌' : ''}`, W / 2, 52);
    c.font = '700 30px system-ui, sans-serif'; c.fillText(`${Math.round(f * 100)}%`, W / 2, by + bh / 2 + 1);
    lblTex.needsUpdate = true;
  };
  drawTankLabel(0, 10000, false);
  const fillMat = new THREE.MeshStandardMaterial({ color: 0x4cc3ff, emissive: 0x0a3a5a, roughness: 0.6 });
  // سياج الخزان: مربع خشبي قريب جداً من الخزان (يتبدل حجمه مع مستوى الخزان)
  let fenceLv = 0;
  const fenceG = new THREE.Group(); tankRoot.add(fenceG);
  const buildFence = (cx: number, r: number) => {
    for (const c of [...fenceG.children]) { fenceG.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
    fenceG.visible = fenceLv >= 1; fenceG.position.set(cx, 0, 0);
    const S = r + 0.3;
    fenceRun(fenceG, -S, -S, S, -S); fenceRun(fenceG, S, -S, S, S); fenceRun(fenceG, S, S, -S, S); fenceRun(fenceG, -S, S, -S, -S);
  };
  const buildTank = (lv: number) => {
    for (const c of [...tankG.children]) { if (c === tankLabel) continue; tankG.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
    const bodyC = tankColor ?? 0x254d72, trimC = darken(bodyC, 0.72);
    const { r, h } = TANK_LOOK[lv];
    const cx = r - 1.5;   // الخزان الأكبر يتمدد جهة +x من مرساته (نفس الوضع القديم)
    tankG.position.x = cx;
    { const pd = r + 0.7; Object.assign(EXT.tank, { minX: cx - pd, maxX: cx + pd, minZ: -pd, maxZ: pd }); }   // مساحة الخزان لفحص التداخل
    TANK_POS.set(anchors.tank.x + cx, 0, anchors.tank.z);
    const add = (m: THREE.Object3D) => { tankG.add(m); return m; };
    // قاعدة خرسانية
    add(box(2 * r + 0.5, 0.25, 2 * r + 0.5, 0x7a7a74, 0, 0.0, 0));
    if (lv >= 1) add(cyl(r + 0.25, r + 0.3, 0.5, 0x8d8d86, 0, 0.45, 0, 24));
    // جسم الخزان
    add(cyl(r, r, h, bodyC, 0, h / 2 + 0.2, 0, 28));
    // أحزمة تقوية حديدية
    const bands = Math.max(1, Math.round(h / 2.4));
    for (let i = 1; i <= bands; i++) add(cyl(r + 0.05, r + 0.05, 0.12, trimC, 0, 0.2 + (h * i) / (bands + 1), 0, 28));
    // غطاء (قبة للخزانات الكبيرة) + فتحة تفتيش
    if (lv === 0) add(cyl(r, r, 0.12, trimC, 0, h + 0.26, 0, 20));
    else {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), material(trimC));
      dome.scale.y = 0.28; dome.position.set(0, h + 0.2, 0); add(dome);
      add(cyl(0.35, 0.35, 0.25, 0x39414a, 0, h + 0.2 + r * 0.28 + 0.05, 0, 12));
    }
    // سلّم حديد على الجهة الخلفية
    if (lv >= 1) {
      const lz = -(r + 0.12), lh = h + 0.1;
      add(box(0.06, lh, 0.06, 0x555b61, -0.25, lh / 2 + 0.2, lz));
      add(box(0.06, lh, 0.06, 0x555b61, 0.25, lh / 2 + 0.2, lz));
      for (let y = 0.7; y < lh; y += 0.45) add(box(0.5, 0.05, 0.05, 0x555b61, 0, y + 0.2, lz));
    }
    // مقياس مستوى الماء: على جنب الخزان (يمين الواجهة)
    const gh = h * 0.85;
    const gaugeG = new THREE.Group(); gaugeG.rotation.y = 1.0; add(gaugeG);
    gaugeG.add(box(0.34, gh + 0.2, 0.08, 0x111c26, 0, 0.2 + gh / 2 + 0.1, r + 0.05));
    const fg = new THREE.BoxGeometry(0.22, gh, 0.06); fg.translate(0, gh / 2, 0);
    fill = new THREE.Mesh(fg, fillMat);
    fill.position.set(0, 0.3, r + 0.1); fill.scale.y = Math.max(0.001, tankFrac);
    gaugeG.add(fill);
    // عداد الماء فوق الخزان مباشرة (يكبر مع حجم الخزان حتى يبين من بعيد)
    const lw = 4.6 + r * 1.5;
    tankLabel.scale.set(lw, lw * 176 / 512, 1);
    tankLabel.position.set(0, h + 0.9 + lw * 0.2, 0); tankG.add(tankLabel);
    // العائق (تتغير أبعاده مع الحجم)
    buildFence(cx, r);
    tankObstacle.cx = cx; tankObstacle.hw = tankObstacle.hd = r + (fenceLv >= 1 ? 0.45 : 0.2); tankObstacle.h = h + 0.4;
    updateTankPipe();
  };
  // أنبوب يربط المضخة بالخزان أينما انتقل (يتحدّث عند نقل البئر أو الخزان أو تغيير مستواه)
  const pipeLinkGeo = new THREE.CylinderGeometry(0.1, 0.1, 1, 8); pipeLinkGeo.rotateZ(Math.PI / 2);   // محوره X بطول 1
  const pipeLink = new THREE.Mesh(pipeLinkGeo, material(0x6b6f73)); pipeLink.visible = false; scene.add(pipeLink);
  function updateTankPipe() {
    const dx = TANK_POS.x - PUMP_POS.x, dz = TANK_POS.z - PUMP_POS.z, d = Math.hypot(dx, dz);
    const r = TANK_LOOK[tankLevel].r + 0.3, a = 0.55, len = d - r - a;
    if (len < 0.2) { pipeLink.visible = false; return; }
    const ux = dx / d, uz = dz / d, mid = a + len / 2;
    pipeLink.visible = true; pipeLink.scale.set(len, 1, 1);
    pipeLink.position.set(PUMP_POS.x + ux * mid, 0.5, PUMP_POS.z + uz * mid); pipeLink.rotation.y = Math.atan2(-uz, ux);
  }
  buildTank(0);

  // المضخة الكهربائية + الأنبوب
  {   // مضخة كهربائية: محرك أزرق بزعانف تبريد + رأس مضخة أحمر + صندوق تحكم + مقياس ضغط
    const pad = box(1.5, 0.12, 1.2, 0x8a8a84, 1.8, 0.06, 1.4); wellG.add(pad);
    for (const dz of [-0.3, 0.3]) wellG.add(box(0.12, 0.14, 0.12, 0x2b2f34, 1.45, 0.19, 1.4 + dz));
    const motor = cyl(0.3, 0.3, 0.8, 0x1f5fa8, 1.5, 0.55, 1.4, 22); motor.rotation.z = Math.PI / 2; wellG.add(motor);
    for (let i = 0; i < 6; i++) { const f = cyl(0.335, 0.335, 0.035, 0x174a85, 1.2 + i * 0.12, 0.55, 1.4, 22); f.rotation.z = Math.PI / 2; wellG.add(f); }
    const cap = cyl(0.26, 0.3, 0.1, 0x2b2f34, 1.1, 0.55, 1.4, 22); cap.rotation.z = Math.PI / 2; wellG.add(cap);   // غطاء المروحة
    const head = cyl(0.42, 0.42, 0.34, 0xc0392b, 2.05, 0.55, 1.4, 22); head.rotation.z = Math.PI / 2; wellG.add(head);   // رأس المضخة
    const fl = cyl(0.3, 0.3, 0.06, 0x9aa0a6, 1.86, 0.55, 1.4, 16); fl.rotation.z = Math.PI / 2; wellG.add(fl);
    wellG.add(cyl(0.11, 0.11, 0.55, 0x9aa0a6, 2.05, 1.12, 1.4, 12));                                  // أنبوب الطرد العمودي
    const gg = cyl(0.13, 0.13, 0.06, 0xf4f4f0, 2.05, 1.42, 1.4 + 0.12, 16); gg.rotation.x = Math.PI / 2; wellG.add(gg);   // مقياس الضغط
    wellG.add(box(0.03, 0.12, 0.02, 0xaa2222, 2.05, 1.44, 1.4 + 0.16));
    wellG.add(box(0.4, 0.3, 0.34, 0x39414a, 1.5, 1.0, 1.4));                                          // صندوق التحكم
    wellG.add(box(0.3, 0.04, 0.26, 0x23282d, 1.5, 1.17, 1.4));
  }
  const pumpLightMat = new THREE.MeshStandardMaterial({ color: 0xaa2222, emissive: 0x551111, roughness: 0.5 });
  const pumpLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), pumpLightMat);
  pumpLight.position.set(1.5, 1.28, 1.4 + 0.18); pumpLight.scale.setScalar(0.8); wellG.add(pumpLight);
  const pipe = cyl(0.12, 0.12, 1.9, 0x6b6f73, 0.85, 0.5, 0, 8); pipe.rotation.z = Math.PI / 2; wellG.add(pipe);   // من البئر للمضخة (الباقي أنبوب ديناميكي للخزان)
  const pipe2 = cyl(0.1, 0.1, 1.4, 0x6b6f73, 1.8, 0.5, 0.7, 8); pipe2.rotation.x = Math.PI / 2; wellG.add(pipe2);
  block('well', 1.8, 1.4, 0.8, 0.65, undefined, 1.6);
  updateTankPipe();

  // ---------- البيت الريفي القابل للتطوير (3 مستويات) ----------
  const house = new THREE.Group(); house.position.copy(HOUSE_POS); scene.add(house);
  const L1 = new THREE.Group(), L2 = new THREE.Group(), L3 = new THREE.Group();
  house.add(L1, L2, L3);
  const wall = 0xc9b18a, roof = 0x8b765e, dark = 0x4a3524, glass = 0x6aa6c4;
  // المستوى 1: غرفة رئيسية بسقف مسطح وباب ونوافذ
  // غرفة مفرغة: ثلاثة جدران + واجهة بفتحة باب
  L1.add(box(8, 3.1, 0.25, wall, 0, 1.55, -2.88));
  for (const s of [-1, 1]) {
    L1.add(box(0.25, 3.1, 6, wall, s * 3.88, 1.55, 0));
    L1.add(box(2.7, 3.1, 0.25, wall, s * 2.65, 1.55, 2.88));
  }
  L1.add(box(2.6, 0.8, 0.25, wall, 0, 2.7, 2.88));
  L1.add(box(7.6, 0.06, 5.6, 0xa8906c, 0, 0.02, 0));    // أرضية
  L1.add(box(3.2, 0.03, 2.2, 0x8e2f2a, 0, 0.07, -0.4));  // سجادة
  L1.add(box(2.4, 0.35, 1.3, 0x3d6b52, -2.5, 0.22, -2.0)); // فراش (الجربايه)
  L1.add(box(0.7, 0.25, 0.95, 0xe8e2d0, -3.3, 0.52, -2.0)); // وسادة

  // --- تلفزيون قديم أبيض وأسود (على طاولة خشب بالجدار الخلفي) ---
  L1.add(box(1.3, 0.5, 0.7, 0x6b4a2b, 0.9, 0.3, -2.35));              // الطاولة
  const tvOld = new THREE.Group(); L1.add(tvOld);
  tvOld.add(box(1.0, 0.72, 0.62, 0x4e3320, 0.9, 0.91, -2.4));            // جسم التلفزيون الخشبي
  tvOld.add(box(0.72, 0.54, 0.04, 0x0d0d0d, 0.78, 0.97, -2.09));         // إطار الشاشة
  tvOld.add(box(0.2, 0.3, 0.03, 0x241810, 1.25, 0.8, -2.08));            // سماعة
  for (const ky of [1.1, 0.99]) { const k = cyl(0.045, 0.045, 0.05, 0xd8d0b8, 1.25, ky, -2.08, 10); k.rotation.x = Math.PI / 2; tvOld.add(k); }
  tvOld.add(box(0.18, 0.06, 0.14, 0x1a1a1a, 0.9, 1.3, -2.4));            // قاعدة الهوائي
  for (const s of [-1, 1]) {                                          // هوائي بقرنين
    const rod = cyl(0.012, 0.012, 0.7, 0x2b2b2b, 0.9 + s * 0.168, 1.607, -2.4, 5);
    rod.rotation.z = -s * 0.5; tvOld.add(rod);
  }
  // بلازما: 32 بوصة (بيت 4–6) و 75 بوصة (بيت 7–10)
  const flatTv = (w: number, h: number, y: number) => {
    const g = new THREE.Group(); g.visible = false; L1.add(g);
    g.add(box(w + .06, h + .06, .06, 0x0b0b0d, 0.9, y, -2.4));           // الإطار
    g.add(box(.14, y - h / 2 - .55, .06, 0x1c1c20, 0.9, (y - h / 2 + .55) / 2, -2.43));  // الرقبة
    g.add(box(w * .45, .035, .24, 0x1c1c20, 0.9, .57, -2.38));           // القاعدة
    return { g, w, h, y };
  };
  const tv32 = flatTv(.9, .52, .98), tv75 = flatTv(1.9, 1.08, 1.3);
  tv75.g.add(box(2.1, .1, .6, 0x2a1c12, 0.9, .5, -2.35));                // طاولة أعرض للشاشة الكبيرة
  const TVW = 64, TVH = 48;
  const tvCanvas = document.createElement('canvas'); tvCanvas.width = TVW; tvCanvas.height = TVH;
  const tvCtx = tvCanvas.getContext('2d')!;
  const tvImg = tvCtx.createImageData(TVW, TVH);
  const tvTex = new THREE.CanvasTexture(tvCanvas);
  tvTex.magFilter = THREE.NearestFilter; tvTex.minFilter = THREE.NearestFilter; tvTex.generateMipmaps = false;
  tvTex.colorSpace = THREE.SRGBColorSpace;
  let tvBand = 0, tvClock = 0;
  const drawTv = (dt: number) => {   // تشويش أبيض وأسود + خطوط مسح + شريط يتحرك
    tvBand = (tvBand + dt * 0.35) % 1;
    const by = Math.floor(tvBand * TVH), d = tvImg.data;
    for (let y = 0; y < TVH; y++) {
      const dy = (y - by + TVH) % TVH, band = dy < 8 ? (1 - dy / 8) * 90 : 0, scan = y % 2 ? 0.8 : 1;
      for (let x = 0; x < TVW; x++) {
        const vx = x / TVW - 0.5, vy = y / TVH - 0.5;
        let v = (60 + Math.random() * 140 + band) * scan * (1 - (vx * vx + vy * vy) * 1.2);
        v = Math.max(0, Math.min(255, v));
        const i = (y * TVW + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
    }
    tvCtx.putImageData(tvImg, 0, 0); tvTex.needsUpdate = true;
  };
  drawTv(0);
  const tvScreenMat = new THREE.MeshBasicMaterial({ map: tvTex });
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), tvScreenMat);
  tvScreen.position.set(0.78, 0.97, -2.065); L1.add(tvScreen);

  // ---------- التلفزيون: يكون مطفي، وبقرب منه تطلع قائمة (تشغيل / إطفاء / اختيار ألبوم) ----------
  // الألبومات تنضاف من config.ts (TV_ALBUMS) والفيديوات تنحط بمجلد public
  let tvVideo: HTMLVideoElement | null = null, tvVid: THREE.VideoTexture | null = null;
  let tvPower = false, tvLive = false, tvAlbum = 0, tvLoaded = -1, tvInside = false, tvPanelOn = false;
  let tvPanel: HTMLDivElement | null = null;
  const applyScreen = () => {
    if (!tvPower) { tvScreenMat.map = null; tvScreenMat.color.set(0x070707); }
    else { tvScreenMat.color.set(0xffffff); tvScreenMat.map = tvLive && tvVid ? tvVid : tvTex; }
    fitVideo();
    tvScreenMat.needsUpdate = true;
  };
  applyScreen();
  function fitVideo() {   // قص الأطراف حسب شكل الشاشة الحالية حتى ما تتمدد الصورة
    const vt = tvVid, el = tvVideo; if (!vt || !el) return;
    const sa = (0.62 * tvScreen.scale.x) / (0.46 * tvScreen.scale.y), va = el.videoWidth / el.videoHeight || sa;
    if (va > sa) { vt.repeat.set(sa / va, 1); vt.offset.set((1 - sa / va) / 2, 0); }
    else { vt.repeat.set(1, va / sa); vt.offset.set(0, (1 - va / sa) / 2); }
  }
  const tvEnsure = () => {
    if (tvVideo) return tvVideo;
    const v = document.createElement('video');
    v.loop = true; v.playsInline = true; v.preload = 'auto'; v.volume = 0.7;
    const vt = new THREE.VideoTexture(v);
    vt.colorSpace = THREE.SRGBColorSpace; vt.minFilter = vt.magFilter = THREE.LinearFilter; vt.generateMipmaps = false;
    v.addEventListener('loadedmetadata', () => fitVideo());
    v.addEventListener('playing', () => { tvLive = true; applyScreen(); });
    v.addEventListener('pause', () => { tvLive = false; applyScreen(); });
    document.addEventListener('visibilitychange', () => {   // إذا طلعت من اللعبة يوقف، وإذا رجعت ويشتغل يكمل
      if (document.hidden) v.pause(); else if (tvPower && tvInside) tvPlayNow();
    });
    tvVideo = v; tvVid = vt; return v;
  };
  const tvPlayNow = () => {
    const v = tvVideo; if (!v) return;
    const pr = v.play();
    if (pr) pr.catch(() => { v.muted = true; v.play().catch(() => { /* ignore */ }); });   // إذا المتصفح منع الصوت يشتغل بدون صوت
  };
  const tvRefresh = () => {
    if (!tvPanel) return;
    tvPanel.querySelectorAll<HTMLButtonElement>('button[data-k]').forEach(b => {
      const k = b.dataset.k!;
      if (k === 't') {   // زر واحد: تشغيل / إطفاء
        b.textContent = tvPower ? '⏹ إطفاء' : '▶ تشغيل';
        b.style.background = tvPower ? '#8a3a32' : '#2f7d4a';
        b.style.borderColor = tvPower ? '#e59a92' : '#8be0a8';
      } else {
        const on = tvPower && Number(k.slice(1)) === tvAlbum;
        b.style.background = on ? '#2f7d4a' : 'rgba(255,255,255,.12)';
        b.style.borderColor = on ? '#8be0a8' : 'rgba(255,255,255,.3)';
      }
    });
  };
  const tvTurn = (on: boolean) => {
    if (on && !TV_ALBUMS[tvAlbum]) return;   // ما كو فيديوات
    tvPower = on;
    if (on) {
      const v = tvEnsure();
      if (tvLoaded !== tvAlbum) { tvLoaded = tvAlbum; tvLive = false; v.src = './' + TV_ALBUMS[tvAlbum].file; }
      v.muted = false; tvPlayNow();
    } else if (tvVideo) { tvVideo.pause(); tvLive = false; }
    applyScreen(); tvRefresh();
  };
  const tvPick = (i: number) => { tvAlbum = i; tvTurn(true); };   // اختيار ألبوم يشغّل التلفزيون
  const tvBuildPanel = () => {
    const d = document.createElement('div');
    // شريط صغير بصف واحد: ما يغطي الشخصية ولا الشاشة
    d.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-100%);z-index:40;display:none;pointer-events:auto;align-items:center;gap:6px;max-width:calc(100vw - 20px);padding:5px 8px;border-radius:999px;background:rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.25);color:#fff;font:700 13px system-ui,sans-serif;direction:rtl;white-space:nowrap;backdrop-filter:blur(4px);';
    const btn = 'padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;font:700 13px system-ui,sans-serif;touch-action:manipulation;flex:none;';
    d.innerHTML = '<span style="font-size:18px;flex:none">📺</span>' +
      '<button data-k="t" style="' + btn + '">▶ تشغيل</button>' +
      '<div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">' +
      TV_ALBUMS.map((al, i) => '<button data-k="a' + i + '" style="' + btn + '">' + al.name + '</button>').join('') + '</div>';
    d.addEventListener('click', e => {
      const k = (e.target as HTMLElement).closest('button')?.dataset.k; if (!k) return;
      if (k === 't') tvTurn(!tvPower); else tvPick(Number(k.slice(1)));
    });
    document.body.appendChild(d); tvPanel = d; tvRefresh();
  };
  const tvShowPanel = (show: boolean) => {
    if (show === tvPanelOn) return;
    tvPanelOn = show;
    if (show && !tvPanel) tvBuildPanel();
    if (tvPanel) tvPanel.style.display = show ? 'flex' : 'none';
  };
  // القائمة تلتصق فوق التلفزيون: نحوّل نقطة فوق الهوائي من 3D إلى إحداثيات الشاشة كل فريم
  const tvAnchorV = new THREE.Vector3();
  const tvPlace = (cam: THREE.Camera) => {
    if (!tvPanel || !tvPanelOn) return;
    tvAnchorV.set(HOUSE_POS.x + 0.9, houseLevel >= 7 ? 2.15 : 1.95, HOUSE_POS.z - 2.4).project(cam);
    if (tvAnchorV.z > 1) { tvPanel.style.visibility = 'hidden'; return; }   // التلفزيون خلف الكاميرا
    tvPanel.style.visibility = 'visible';
    const hw = tvPanel.offsetWidth / 2 + 6;
    const sx = THREE.MathUtils.clamp((tvAnchorV.x * 0.5 + 0.5) * innerWidth, hw, Math.max(hw, innerWidth - hw));
    const sy = Math.max(60, (-tvAnchorV.y * 0.5 + 0.5) * innerHeight);
    tvPanel.style.left = sx + 'px'; tvPanel.style.top = sy + 'px';
  };

  // --- مدفأة حطب (صوبة حديد بمدخنة تطلع من السقف) + كومة حطب ---
  L1.add(box(0.9, 0.03, 0.9, 0x3a3a3a, 3.0, 0.07, -1.95));            // صينية تحتها
  L1.add(cyl(0.38, 0.38, 0.8, 0x26272a, 3.0, 0.5, -1.95, 16));         // الجسم
  L1.add(cyl(0.4, 0.4, 0.05, 0x151517, 3.0, 0.92, -1.95, 16));         // الغطاء
  L1.add(cyl(0.09, 0.09, 2.95, 0x2a2b2e, 3.0, 2.425, -1.95, 10));      // المدخنة
  L1.add(box(0.3, 0.26, 0.05, 0x111113, 3.0, 0.5, -1.56));            // باب النار
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a20 });
  const fireWin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.02), fireMat); fireWin.position.set(3.0, 0.5, -1.53); L1.add(fireWin);
  const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 64;
  { const g = glowCanvas.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,150,40,0.9)'); gr.addColorStop(1, 'rgba(255,100,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 });
  const fireGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), glowMat);
  fireGlow.rotation.x = -Math.PI / 2; fireGlow.position.set(2.9, 0.1, -1.35); L1.add(fireGlow);   // وهج على الأرض
  for (const [lx, ly, lz] of [[2.2, 0.14, -2.58], [2.2, 0.14, -2.4], [2.2, 0.28, -2.49]]) {          // حطب
    const log = cyl(0.09, 0.09, 0.5, 0x6b4423, lx, ly, lz, 8); log.rotation.z = Math.PI / 2; L1.add(log);
  }
  let fireClock = 0;
  const roofMesh = box(8.5, 0.35, 6.5, roof, 0, 3.25, 0); L1.add(roofMesh);
  const door = new THREE.Group(); door.position.set(-1.3, 0, 2.95); L1.add(door);
  door.add(box(2.6, 2.3, 0.1, dark, 1.3, 1.15, 0), box(0.12, 0.12, 0.2, 0xd4a83a, 2.25, 1.15, 0));
  let doorOpen = false;
  L1.add(box(1.1, 0.9, 0.12, glass, -2.6, 1.9, 3.05));
  L1.add(box(1.1, 0.9, 0.12, glass, 2.6, 1.9, 3.05));
  // المستوى 2: غرفة إضافية وحاجز السطح
  L2.add(box(5, 3.1, 6, 0xd2bc96, 6.5, 1.55, 0));
  L2.add(box(5.5, 0.35, 6.5, roof, 6.5, 3.25, 0));
  L2.add(box(1.1, 0.9, 0.12, glass, 6.5, 1.9, 3.05));
  L2.add(box(8.5, 0.5, 0.2, wall, 0, 3.6, 3.15));
  // المستوى 3: كرجة (مظلة بأعمدة) + سياج حوش + خزان سطح
  for (const cx of [-3, -1, 1, 3]) L3.add(cyl(0.14, 0.14, 3, 0x6b4a2b, cx, 1.5, 4.8, 8));
  L3.add(box(7.4, 0.2, 2.2, roof, 0, 3.05, 4.4));
  const roofTank = cyl(0.7, 0.7, 1.2, 0x254d72, -2, 4.3, 0, 12); L3.add(roofTank);
  // (سياج الحوش انشال)
  let houseLevel = 0;
  const built = () => houseLevel >= 1;
  block('house', 0, -2.88, 4, 0.12, built, 3.1);
  for (const s of [-1, 1]) {
    block('house', s * 3.88, 0, 0.12, 3, built, 3.1);
    block('house', s * 2.65, 2.88, 1.35, 0.12, built, 3.1);
  }
  block('house', 0, 2.95, 1.3, 0.08, () => built() && !doorOpen, 2.4);
  block('house', 0.9, -2.35, 0.65, 0.35, built, 1.4);   // طاولة التلفزيون
  block('house', 3.0, -1.95, 0.45, 0.45, built, 1.0);   // المدفأة
  block('house', 6.5, 0, 2.7, 3.2, () => houseLevel >= 2, 3.5);
  function setHouseLevel(n: number) {
    houseLevel = Math.max(0, Math.min(10, Math.floor(n) || 0));
    L1.visible = houseLevel >= 1; L2.visible = houseLevel >= 2; L3.visible = houseLevel >= 3;
    house.visible = houseLevel >= 1;
    roofTank.visible = houseLevel < 4;
    roofMesh.visible = true;   // حتى تطلع الصورة المصغرة كاملة؛ التحديث يخفيه إذا اللاعب جوّه
    // التلفزيون حسب مستوى البيت
    const flat = houseLevel >= 7 ? tv75 : houseLevel >= 4 ? tv32 : null;
    tvOld.visible = !flat; tv32.g.visible = flat === tv32; tv75.g.visible = flat === tv75;
    tvScreen.position.set(flat ? 0.9 : 0.78, flat ? flat.y : 0.97, flat ? -2.362 : -2.065);
    tvScreen.scale.set(flat ? flat.w / 0.62 : 1, flat ? flat.h / 0.46 : 1, 1);
    refreshGrass();
  }
  setHouseLevel(0);

  // ---------- السوق ----------
  const market = new THREE.Group(); market.position.copy(MARKET_POS);   // السوق انحذف: ما ينضاف للمشهد
  const tent = new THREE.Group(); market.add(tent);   // الخيمة الأصلية (تختفي بالمستوى 5)
  tent.add(box(5, 1, 1.4, 0x7a5a37, 0, 0.5, 0));                     // طاولة
  for (const sx of [-2.4, 2.4]) tent.add(cyl(0.1, 0.1, 3, 0x5b3d22, sx, 1.5, -0.6, 8));
  for (let i = 0; i < 6; i++) tent.add(box(0.9, 0.12, 2.2, i % 2 ? 0xf2efe6 : 0xb83a2e, -2.2 + i * 0.88, 3.05, -0.1)); // مظلة مخططة
  { // سلات بلاستيك فوق الطاولة: طماطم · خيار · برتقال · تمر
    const kit = produceKit();
    ([['tomato', -1.9], ['cucumber', -.63], ['orange', .63], ['dates', 1.9]] as [FruitKind, number][]).forEach(([kind, x], i) =>
      kit.crate(tent, { kind, x, y: 1, z: .1, w: .95, d: .55, h: .26, ry: (i % 2 ? .03 : -.03), tag: true }));
    kit.flush(tent);
  }
  const marketX = new THREE.Group(); market.add(marketX);
  let marketName = 'سوق المزارع', marketLv = 0;
  const signTex = () => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = '#2f5a3a'; g.fillRect(0, 0, 512, 96); g.strokeStyle = '#d4af37'; g.lineWidth = 6; g.strokeRect(4, 4, 504, 88);
    g.fillStyle = '#ffe9a0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    let px = 56;   // نصغّر الخط للأسماء الطويلة حتى تنحشر باللوحة
    g.font = `bold ${px}px sans-serif`;
    while (px > 20 && g.measureText(marketName).width > 470) { px -= 2; g.font = `bold ${px}px sans-serif`; }
    g.fillText(marketName, 256, 52);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // ---------- عمال السوق: كل مستوى يزيد عاملاً (المستوى 1 = عامل، المستوى 5 = 5 عمال) ----------
  const WORKER_SLOTS: [number, number][][] = [
    [[0, -1.05]],
    [[-1.1, -1.05], [1.1, -1.05]],
    [[-1.6, -1.05], [0, -1.05], [1.6, -1.05]],
    [[-1.65, -1.05], [-0.55, -1.05], [0.55, -1.05], [1.65, -1.05]],
    [[-5.4, 0.55], [-2.7, 0.55], [0, 0.55], [2.7, 0.55], [5.4, 0.55]]
  ];
  const CALLS = ['طماطم طازجة! 🍅', 'تفضّل عمّي، سعر رخيص', 'خيار بلدي حلو 🥒', 'باذنجان ما يتفوّت 🍆', 'خضرة وتمر من المزرعة!', 'هلا بيك، شتريد؟'];
  const callTex = CALLS.map(t => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 72;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(255,252,240,0.94)'; g.strokeStyle = '#7a5a37'; g.lineWidth = 4;
    g.beginPath(); g.roundRect(4, 4, 312, 64, 18); g.fill(); g.stroke();
    g.fillStyle = '#3a2410'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    let px = 32; g.font = `bold ${px}px sans-serif`;
    while (px > 16 && g.measureText(t).width > 290) { px -= 2; g.font = `bold ${px}px sans-serif`; }
    g.fillText(t, 160, 38);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  });
  type MWorker = {
    g: THREE.Group; up: THREE.Group; head: THREE.Group; shR: THREE.Group; elR: THREE.Group; shL: THREE.Group; elL: THREE.Group;
    held: THREE.Object3D; mouth: THREE.Mesh; lids: THREE.Mesh[]; bubble: THREE.Sprite; ph: number; call: number; blink: number; nextBlink: number;
  };
  const workersG = new THREE.Group(); market.add(workersG);
  let marketWorkers: MWorker[] = [], workersLv = -1, marketClock = 0;

  // ----- خامات مرسومة بالكود: وجه، قماش، يشماغ -----
  const texCache = new Map<string, THREE.CanvasTexture>();
  const mkTex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rep?: [number, number]) => {
    let t = texCache.get(key); if (t) return t;
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    texCache.set(key, t); return t;
  };
  const SKINS = ['#c8996b', '#b98558', '#d4a77c', '#a87a4f', '#c18f62'];
  const HAIRS = ['#1b120c', '#2a1c12', '#1b120c', '#3a3a3a', '#241810'];
  // [لحية: 0 بدون · 1 شارب · 2 لحية كاملة · 3 ذقن خفيف] [العمر 0..2] [لون العين]
  const FACE: [number, number, string][] = [[2, 1, '#3b2414'], [1, 0, '#4a2f1b'], [3, 0, '#2c1a0e'], [1, 2, '#4a2f1b'], [2, 2, '#3b2414']];
  const faceTex = (i: number) => mkTex('face' + i, 512, 256, g => {
    const skin = SKINS[i % 5], hair = HAIRS[i % 5], [beard, age, eyeC] = FACE[i % 5], R = Math.random;
    g.fillStyle = skin; g.fillRect(0, 0, 512, 256);
    for (let k = 0; k < 3500; k++) { g.fillStyle = k % 2 ? 'rgba(110,60,35,.06)' : 'rgba(255,230,200,.07)'; g.fillRect(R() * 512, R() * 256, 2, 2); }
    g.fillStyle = hair;   // شعر: أعلى الرأس والجانبين والخلف
    g.fillRect(0, 0, 512, 60); g.fillRect(0, 0, 80, 118); g.fillRect(176, 0, 114, 118); g.fillRect(290, 0, 190, 190); g.fillRect(480, 0, 32, 118);
    for (const s of [-1, 1]) {   // خدود محمرّة
      const gr = g.createRadialGradient(128 + s * 36, 146, 2, 128 + s * 36, 146, 26);
      gr.addColorStop(0, 'rgba(190,90,70,.20)'); gr.addColorStop(1, 'rgba(190,90,70,0)'); g.fillStyle = gr; g.fillRect(128 + s * 36 - 30, 116, 60, 60);
    }
    if (age >= 1) { g.strokeStyle = 'rgba(80,40,25,.22)'; g.lineWidth = 1.6; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 17, 148); g.quadraticCurveTo(128 + s * 24, 160, 128 + s * 20, 174); g.stroke(); } }
    if (age >= 2) { g.strokeStyle = 'rgba(80,40,25,.16)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(98, 78 + k * 6); g.quadraticCurveTo(128, 73 + k * 6, 158, 78 + k * 6); g.stroke(); } }
    for (const s of [-1, 1]) {   // العيون والحواجب
      const cx = 128 + s * 22, cy = 117;
      g.fillStyle = 'rgba(90,45,25,.22)'; g.beginPath(); g.ellipse(cx, cy, 14, 8, 0, 0, 7); g.fill();
      g.fillStyle = '#f3eee4'; g.beginPath(); g.ellipse(cx, cy, 9.5, 5, 0, 0, 7); g.fill();
      g.fillStyle = eyeC; g.beginPath(); g.arc(cx, cy, 4.6, 0, 7); g.fill();
      g.fillStyle = '#0a0705'; g.beginPath(); g.arc(cx, cy, 2.2, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - 1.6, cy - 1.6, 1, 0, 7); g.fill();
      g.strokeStyle = '#2a170c'; g.lineWidth = 1.9; g.beginPath(); g.ellipse(cx, cy, 9.8, 5.2, 0, Math.PI, 2 * Math.PI); g.stroke();
      g.strokeStyle = 'rgba(70,35,20,.45)'; g.lineWidth = 1; g.beginPath(); g.ellipse(cx, cy - 2.5, 10, 6.5, 0, Math.PI, 2 * Math.PI); g.stroke();
      g.strokeStyle = 'rgba(70,35,20,.35)'; g.beginPath(); g.ellipse(cx, cy, 9, 4.6, 0, 0, Math.PI); g.stroke();
      g.strokeStyle = hair; g.lineCap = 'round';
      for (const w of [4.6, 2.4]) { g.lineWidth = w; g.beginPath(); g.moveTo(cx - s * 12, 105); g.quadraticCurveTo(cx - s, 97, cx + s * 14, 104); g.stroke(); }
    }
    g.strokeStyle = 'rgba(100,55,30,.30)'; g.lineWidth = 3;   // الأنف
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 6, 120); g.lineTo(128 + s * 8, 146); g.stroke(); }
    g.strokeStyle = 'rgba(255,235,210,.18)'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 118); g.lineTo(128, 143); g.stroke();
    g.fillStyle = 'rgba(90,45,25,.25)'; g.beginPath(); g.ellipse(128, 152, 9, 3, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(50,20,10,.55)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 5, 149, 2.4, 1.6, 0, 0, 7); g.fill(); }
    const inFace = (x: number, y: number) => ((x - 128) / 52) ** 2 + ((y - 150) / 62) ** 2 < 1 && y > 138 + Math.abs(x - 128) * .2 && !(Math.abs(x - 128) < 18 && y > 162 && y < 177);
    g.lineWidth = 1.4;
    if (beard === 3) { for (let k = 0; k < 2600; k++) { const x = 128 + (R() * 2 - 1) * 52, y = 138 + R() * 74; if (inFace(x, y)) { g.fillStyle = 'rgba(30,20,14,.5)'; g.fillRect(x, y, 1.4, 1.4); } } }
    if (beard === 2) { g.strokeStyle = hair; for (let k = 0; k < 2400; k++) { const x = 128 + (R() * 2 - 1) * 52, y = 138 + R() * 74; if (inFace(x, y)) { g.globalAlpha = .85; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (x - 128) * .03, y + 5 + R() * 3); g.stroke(); } } g.globalAlpha = 1; }
    if (beard === 1 || beard === 2) { g.strokeStyle = hair; for (let k = 0; k < 320; k++) { const x = 128 + (R() * 2 - 1) * 20, y = 155 + R() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (x < 128 ? -1.6 : 1.6), y + 4 + R() * 3); g.stroke(); } }
    g.fillStyle = '#9a5547'; g.beginPath(); g.moveTo(114, 168); g.quadraticCurveTo(121, 162, 128, 164); g.quadraticCurveTo(135, 162, 142, 168); g.quadraticCurveTo(128, 170, 114, 168); g.fill();
    g.fillStyle = '#b36a5c'; g.beginPath(); g.moveTo(114, 168); g.quadraticCurveTo(128, 181, 142, 168); g.quadraticCurveTo(128, 171, 114, 168); g.fill();
    g.strokeStyle = '#4a2018'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(114, 168); g.quadraticCurveTo(128, 171, 142, 168); g.stroke();
  });
  const clothMat = (hex: number) => new THREE.MeshStandardMaterial({
    map: mkTex('cloth' + hex, 64, 64, g => {
      g.fillStyle = '#' + hex.toString(16).padStart(6, '0'); g.fillRect(0, 0, 64, 64);
      for (let k = 0; k < 64; k += 2) { g.fillStyle = 'rgba(0,0,0,.045)'; g.fillRect(k, 0, 1, 64); g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(0, k, 64, 1); }
    }, [6, 6]), roughness: .95, side: THREE.DoubleSide
  });
  const shemaghMat = () => new THREE.MeshStandardMaterial({
    map: mkTex('shem', 128, 128, g => {
      g.fillStyle = '#f5f1e8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#b5302a';
      for (let k = 0; k < 128; k += 16) { g.fillRect(k, 0, 5, 128); g.fillRect(0, k, 128, 5); }
      g.fillStyle = 'rgba(181,48,42,.55)'; for (let a = 8; a < 128; a += 16) for (let b = 8; b < 128; b += 16) g.fillRect(a - 2, b - 2, 4, 4);
      for (let k = 0; k < 2500; k++) { g.fillStyle = 'rgba(0,0,0,.03)'; g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1); }
    }, [3, 2]), roughness: .9, side: THREE.DoubleSide
  });
  const crochetMat = () => new THREE.MeshStandardMaterial({
    map: mkTex('croch', 64, 64, g => {
      g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#d9d4c6'; g.lineWidth = 1;
      for (let a = 4; a < 64; a += 8) for (let b = 4; b < 64; b += 8) { g.beginPath(); g.arc(a, b, 3, 0, 7); g.stroke(); }
    }, [6, 3]), roughness: 1
  });

  // ----- أجسام: دشداشة بطيّات، رأس بفك، قماش اليشماغ -----
  const PROF: [number, number][] = [[0, .31], [.3, .265], [.5, .24], [.62, .21], [.8, .225], [.92, .205], [1, .075]];
  const profR = (t: number) => {
    for (let k = 1; k < PROF.length; k++) if (t <= PROF[k][0]) { const [t0, r0] = PROF[k - 1], [t1, r1] = PROF[k]; return r0 + (r1 - r0) * (t - t0) / (t1 - t0); }
    return PROF[PROF.length - 1][1];
  };
  const bodyGeo = (t0: number, t1: number, piv: number, grow = 1, belly = 0, thStart = Math.PI, thLen = Math.PI * 2) => {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 28, 12, true, thStart, thLen), p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const a = Math.atan2(p.getX(k), p.getZ(k)), t = t0 + (t1 - t0) * (p.getY(k) + .5);
      let r = profR(t) * grow;
      r *= 1 + .028 * Math.sin(a * 7 + t * 3) * (1 - t);
      r += belly * Math.exp(-(((t - .58) / .12) ** 2)) * Math.max(0, Math.cos(a));
      p.setXYZ(k, Math.sin(a) * r, t * 1.45 - piv, Math.cos(a) * r * (t < .5 ? .82 : .7));
    }
    geo.computeVertexNormals(); return geo;
  };
  const headGeo = () => {
    const g = new THREE.SphereGeometry(1, 32, 22), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      let x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      if (y < 0) { const f = 1 - .26 * -y; x *= f; z *= f; y *= 1.1; }
      p.setXYZ(k, x * .108, y * .138, z * .12);
    }
    g.computeVertexNormals(); return g;
  };
  const drapeGeo = () => {   // قماش اليشماغ يلف الرأس وينزل على الكتفين
    const g = new THREE.PlaneGeometry(1, 1, 22, 6), p = g.attributes.position, a0 = .95, a1 = 2 * Math.PI - .95;
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) + .5, v = .5 - p.getY(k), a = a0 + (a1 - a0) * u, back = Math.max(0, -Math.cos(a));
      const r = .122 + .045 * v + .02 * back * v + .005 * Math.sin(u * 40 + v * 3);
      p.setXYZ(k, Math.sin(a) * r, .06 - v * (.24 + .08 * back), Math.cos(a) * r * 1.08);
    }
    g.computeVertexNormals(); return g;
  };

  const makeWorker = (i: number, x: number, z: number): MWorker => {
    const PIV = .88, Y = (y: number) => y - PIV;
    const skinM = material(parseInt(SKINS[i % 5].slice(1), 16));
    const robeHex = [0xf3efe4, 0xd8cdb0, 0xa9a9a4, 0xefe8d6, 0xcfc3a5][i % 5], robeM = clothMat(robeHex);
    const vest = i % 2 === 1;
    const g = new THREE.Group(); g.position.set(x, 0, z);
    g.add(new THREE.Mesh(bodyGeo(0, .64, 0, 1, i % 2 ? 0 : .02), robeM));                     // الدشداشة السفلية
    for (const sx of [-1, 1]) { const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), material(0x2a1a10)); sh.scale.set(.065, .04, .13); sh.position.set(sx * .1, .04, .08); g.add(sh); }   // النعال
    if (!vest) g.add(box(.32, .52, .015, 0x6b3a1e, 0, .78, .168));                              // مريول البيع
    const up = new THREE.Group(); up.position.y = PIV; g.add(up);                               // الجذع (ينحني ويتنفس)
    up.add(new THREE.Mesh(bodyGeo(.6, 1, PIV), robeM));
    if (vest) up.add(new THREE.Mesh(bodyGeo(.58, .95, PIV, 1.05, 0, .3, Math.PI * 2 - .6), clothMat(i === 1 ? 0x2b2f36 : 0x3a2b20)));   // صدرية
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.05, .056, .14, 12), skinM); neck.position.y = Y(1.47); up.add(neck);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(.07, .012, 6, 16), robeM); collar.rotation.x = Math.PI / 2; collar.position.y = Y(1.44); up.add(collar);
    // الرأس
    const head = new THREE.Group(); head.position.y = Y(1.6); up.add(head);
    const face = new THREE.Mesh(headGeo(), new THREE.MeshStandardMaterial({ map: faceTex(i), roughness: .8 })); head.add(face);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), skinM); nose.scale.set(.016, .024, .02); nose.position.set(0, -.03, .113); head.add(nose);
    for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), skinM); ear.scale.set(.012, .03, .02); ear.position.set(sx * .107, -.005, -.005); head.add(ear); }
    const lids: THREE.Mesh[] = [];
    for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), skinM); l.scale.set(.0145, .0085, .004); l.position.set(sx * .0289, .0192, .1158); l.rotation.y = sx * .27; l.visible = false; head.add(l); lids.push(l); }
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), material(0x3a0f0a)); mouth.scale.set(.02, .011, .006); mouth.position.set(0, -.0665, .0975); mouth.visible = false; head.add(mouth);
    const cover = i % 3;
    if (cover === 0) {   // يشماغ أحمر وأبيض + عقال أسود
      const sm = shemaghMat();
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * .36), sm); cap.scale.set(.118, .148, .13); cap.position.y = .012; head.add(cap);
      head.add(new THREE.Mesh(drapeGeo(), sm));
      for (const [yy, rr] of [[.05, .128], [.072, .122]] as [number, number][]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, .012, 8, 28), material(0x16120e)); ring.rotation.x = Math.PI / 2 + .1; ring.scale.set(1, 1.08, 1); ring.position.set(0, yy, -.004); head.add(ring); }
    } else if (cover === 1) {   // عرقچين أبيض
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * .4), crochetMat()); cap.scale.set(.112, .125, .122); cap.position.y = .018; head.add(cap);
    } else {   // كاب بني بحافة
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * .46), material(0x5b3d22)); cap.scale.set(.118, .1, .13); cap.position.y = .022; head.add(cap);
      const brim = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), material(0x4a2f1b)); brim.scale.set(.075, .012, .09); brim.position.set(0, .058, .135); brim.rotation.x = .15; head.add(brim);
    }
    // الأذرع: كتف ← مرفق ← كف بأصابع
    const mkArm = (sx: number) => {
      const sh = new THREE.Group(); sh.position.set(sx * .212, Y(1.33), 0); up.add(sh);
      sh.add(new THREE.Mesh(new THREE.SphereGeometry(.062, 10, 8), robeM));
      const ua = new THREE.Mesh(new THREE.CylinderGeometry(.054, .046, .3, 10), robeM); ua.position.y = -.15; sh.add(ua);
      const el = new THREE.Group(); el.position.y = -.3; sh.add(el);
      el.add(new THREE.Mesh(new THREE.SphereGeometry(.047, 10, 8), robeM));
      const fa = new THREE.Mesh(new THREE.CylinderGeometry(.046, .036, .27, 10), robeM); fa.position.y = -.135; el.add(fa);
      const hand = new THREE.Group(); hand.position.y = -.27; el.add(hand);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(.07, .08, .026), skinM); palm.position.y = -.04; hand.add(palm);
      for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.0155, k === 0 || k === 3 ? .052 : .062, .017), skinM); f.position.set(-.026 + k * .0173, -.105, .006); f.rotation.x = -.25; hand.add(f); }
      const th = new THREE.Mesh(new THREE.BoxGeometry(.02, .05, .02), skinM); th.position.set(-sx * .04, -.045, .022); th.rotation.set(-.3, 0, sx * .5); hand.add(th);
      return { sh, el, hand };
    };
    const R = mkArm(1), L = mkArm(-1);
    const held = new THREE.Group(); held.position.set(0, -.07, .045); held.visible = false; R.hand.add(held);
    const col = [0xd62828, 0x4b1d5c, 0xf5a623, 0xd62828][i % 4];
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 9), material(col)); fruit.scale.y = i % 4 === 1 ? 1.4 : .85; held.add(fruit);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .025, 6), material(0x2f6b2f)); stem.position.y = i % 4 === 1 ? .1 : .06; held.add(stem);
    const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: callTex[0], transparent: true }));
    bubble.scale.set(2.3, .52, 1); bubble.position.y = 2.3; bubble.visible = false; g.add(bubble);
    workersG.add(g);
    return { g, up, head, shR: R.sh, elR: R.el, shL: L.sh, elL: L.el, held, mouth, lids, bubble, ph: i * 2.3 + 0.7, call: i % CALLS.length, blink: 0, nextBlink: 1 + i };
  };
  const buildWorkers = (lv: number) => {
    workersLv = lv; clearG(workersG);
    marketWorkers = WORKER_SLOTS[Math.min(lv, WORKER_SLOTS.length - 1)].map(([x, z], i) => makeWorker(i, x, z));
  };
  const tickWorkers = (dt: number, px: number, pz: number) => {
    const ax = anchors.market.x, az = anchors.market.z;
    if (Math.hypot(px - ax, pz - az) > 45) return;   // بعيد: لا نحرّك (توفير للهاتف)
    marketClock += dt;
    const T = marketClock, k = Math.min(1, dt * 6), s = Math.sin;
    const to = (o: THREE.Object3D, key: 'x' | 'y' | 'z', v: number, kk = k) => { o.rotation[key] += (v - o.rotation[key]) * kk; };
    for (const w of marketWorkers) {
      const c = (T + w.ph) % 10, p = T * 3 + w.ph;
      let rx = 0, rz = 0, re = 0, lx = 0, le = 0, lean = 0, hx = 0, offer = false, calling = false;
      if (c < 4) { rx = -.55 + .15 * s(p); re = -.9 + .3 * s(p + 1); lx = -.5 + .15 * s(p + 2.2); le = -.8 + .25 * s(p + 3); lean = .2; hx = .3; }   // يرتب البضاعة
      else if (c < 7) { rx = -1 + .05 * s(T * 2); rz = .15; re = -.45; lx = -.15; le = -.5; lean = .06; hx = .02; offer = true; }                   // يعرض بضاعة بيده
      else { rx = -2.45; rz = .2; re = -.5 + s(T * 9) * .55; lx = -.1; le = -.9; lean = -.04; hx = -.12; calling = true; }                            // ينادي ويلوّح
      to(w.shR, 'x', rx); to(w.shR, 'z', rz); to(w.elR, 'x', re); to(w.shL, 'x', lx); to(w.elL, 'x', le);
      to(w.up, 'x', lean); to(w.head, 'x', hx);
      w.held.visible = offer;
      w.mouth.visible = calling; if (calling) w.mouth.scale.y = .004 + .012 * Math.abs(s(T * 10 + w.ph));
      w.nextBlink -= dt;
      if (w.nextBlink < 0) { w.blink = .12; w.nextBlink = 2.5 + Math.random() * 3; }
      w.blink -= dt; for (const l of w.lids) l.visible = w.blink > 0;
      w.up.scale.y = 1 + .008 * s(T * 1.8 + w.ph);                      // تنفّس
      w.g.rotation.z = .012 * s(T * .8 + w.ph);                          // نقل وزن الجسم
      const wx = ax + w.g.position.x, wz = az + w.g.position.z, d = Math.hypot(px - wx, pz - wz);
      const yaw = d < 16 ? Math.max(-.9, Math.min(.9, Math.atan2(px - wx, pz - wz))) : 0;
      to(w.g, 'y', yaw * .3, Math.min(1, dt * 3)); to(w.up, 'y', yaw * .2, Math.min(1, dt * 3)); to(w.head, 'y', yaw * .5, Math.min(1, dt * 4));
      const idx = Math.floor((T + w.ph) / 10 + w.call) % CALLS.length;
      (w.bubble.material as THREE.SpriteMaterial).map = callTex[idx];
      w.bubble.visible = calling && d < 20;
    }
  };

  // ---------- سوق السلطان الكبير (المستوى 5): ضخم وعالي بقبة وأعمدة ----------
  const buildGrandMarket = () => {
    const gold = 0xd4af37, cream = 0xefe6cf, red = 0x8b1e2d;
    const add = (o: THREE.Object3D) => marketX.add(o);
    add(box(15, .08, 8, 0xcbbd9b, 0, .04, 0));                                // الأرضية الحجرية
    add(box(10.4, .015, 4.1, gold, 0, .09, 1.2)); add(box(10, .02, 3.7, red, 0, .1, 1.2));   // سجادة ملكية بإطار ذهبي
    add(box(14.4, 6.2, .4, 0xe3d5b1, 0, 3.1, -3.6));                          // الجدار الخلفي
    for (const sx of [-1, 1]) add(box(.4, 6.2, 7.2, 0xe3d5b1, sx * 7.1, 3.1, 0));   // الجدارين الجانبيين
    for (let k = 0; k < 7; k++) {   // أعمدة الواجهة
      const x = -6.6 + k * 2.2;
      add(cyl(.28, .32, 5.6, cream, x, 2.9, 3.5, 14));
      add(box(.8, .3, .8, gold, x, .15, 3.5)); add(box(.8, .3, .8, gold, x, 5.75, 3.5));
    }
    add(box(14.8, .5, .9, cream, 0, 6.1, 3.5)); add(box(14.8, .12, .95, gold, 0, 6.42, 3.5));   // العتبة
    add(box(14.8, .4, 8.2, red, 0, 6.65, 0)); add(box(15, .1, 8.4, gold, 0, 6.88, 0));           // السقف وحافته الذهبية
    const merlon = (x: number, z: number, y: number, side = false) => {
      add(box(side ? .3 : .6, .42, side ? .6 : .3, cream, x, y + .21, z)); add(box(side ? .3 : .3, .3, .3, gold, x, y + .57, z));
    };
    for (let x = -7.2; x <= 7.21; x += 1.2) { if (Math.abs(x) > 2.5) merlon(x, 4.05, 6.93); merlon(x, -4.05, 6.93); }
    for (let z = -2.85; z <= 2.86; z += 1.14) for (const sx of [-1, 1]) merlon(sx * 7.35, z, 6.93, true);
    add(box(4.6, .6, .4, cream, 0, 7.23, 4.0)); add(box(3.2, .5, .4, red, 0, 7.78, 4.0)); add(box(1.8, .45, .4, cream, 0, 8.25, 4.0));
    for (const [w2, y] of [[4.7, 7.55], [3.3, 8.05], [1.9, 8.5]]) add(box(w2, .09, .48, gold, 0, y, 4.0));
    for (const sx of [-1, 1]) {   // مئذنتان
      add(cyl(.45, .55, 8, cream, sx * 6.9, 4, -3.2, 12)); add(cyl(.6, .6, .15, gold, sx * 6.9, 6.4, -3.2, 12));
      add(cyl(.5, .5, .5, cream, sx * 6.9, 8.25, -3.2, 12));
      add(cyl(.66, .66, .14, gold, sx * 6.9, 8.57, -3.2, 12));
      for (let a = 0; a < 6; a++) add(box(.22, .34, .22, cream, sx * 6.9 + Math.sin(a * Math.PI / 3) * .5, 8.8, -3.2 + Math.cos(a * Math.PI / 3) * .5));
      add(cyl(.04, .04, 1.6, gold, sx * 6.9, 9.4, -3.2, 6)); add(box(.7, .4, .04, red, sx * 6.9 + .37, 9.95, -3.2));
    }
    // لوحة الاسم الكبيرة
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.5), new THREE.MeshBasicMaterial({ map: signTex() }));
    sg.position.set(0, 5.1, 3.62); add(sg); add(box(8.2, 1.6, .08, 0x1f3a28, 0, 5.1, 3.56));
    for (let k = 0; k < 6; k++) {   // فوانيس معلقة
      const x = -5.5 + k * 2.2;
      add(cyl(.015, .015, .5, 0x24262a, x, 4.1, 3.6, 4));
      const L = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })); L.position.set(x, 3.7, 3.6); add(L);
    }
    // طاولات البيع الخمس + سلات البضاعة + مظلات مخططة
    const kit = produceKit();
    const COUNTERS: [FruitKind, FruitKind][] = [['tomato', 'cucumber'], ['orange', 'lemon'], ['dates', 'barhi'], ['eggplant', 'pepper'], ['lettuce', 'potato']];
    [-5.4, -2.7, 0, 2.7, 5.4].forEach((x, i) => {
      add(box(2.4, 1, 1, 0x7a5a37, x, .5, 1.5)); add(box(2.5, .08, 1.1, 0xa77b4a, x, 1.04, 1.5));
      COUNTERS[i].forEach((kind, j) => kit.crate(marketX, { kind, x: x + (j ? .62 : -.62), y: 1.08, z: 1.55, w: 1.0, d: .62, h: .28, ry: (j ? .04 : -.04) * (i % 2 ? -1 : 1), tag: true }));
      const aw = box(2.6, .06, 1.7, i % 2 ? 0xf2efe6 : 0xb83a2e, x, 3.3, 1.9); aw.rotation.x = .22; add(aw);
    });
    // رفوف خلفية بسلات صغيرة
    const SHELF: FruitKind[] = ['mandarin', 'grapefruit', 'cabbage', 'onion', 'carrot', 'lemon', 'orange', 'potato', 'pepper', 'tomato', 'lettuce', 'cucumber', 'eggplant', 'barhi', 'dates', 'mandarin', 'onion', 'cabbage'];
    let sk = 0;
    for (const x of [-4.5, 0, 4.5]) for (const y of [1.2, 2.3]) {
      add(box(4, .08, .5, 0x7a5a37, x, y, -3.2));
      for (let j = 0; j < 3; j++) kit.crate(marketX, { kind: SHELF[sk++ % SHELF.length], x: x - 1.3 + j * 1.3, y: y + .04, z: -3.2, w: .95, d: .42, h: .2, layers: 2 });
    }
    // أكوام سلات على الأرض عند الجدارين
    (['grapefruit', 'cabbage', 'mandarin', 'onion'] as FruitKind[]).forEach((kind, k) => {
      const sx = k < 2 ? -1 : 1, z = k % 2 ? -2.3 : -1.2;
      kit.crate(marketX, { kind: 'potato', x: sx * 6.3, y: .08, z, w: 1.0, d: .62, h: .28, ry: sx * .5, layers: 2 });
      kit.crate(marketX, { kind, x: sx * 6.3, y: .36, z, w: 1.0, d: .62, h: .28, ry: sx * .5 + .1, tag: false, layers: 2 });
    });
    kit.flush(marketX);
    for (const [x, z] of [[-6.4, 2.6], [-5.7, 3], [6.4, 2.6], [5.7, 3]] as [number, number][]) {   // براميل
      add(cyl(.34, .34, .9, 0x6b4a2b, x, .45, z, 12)); add(cyl(.35, .35, .06, 0x24262a, x, .6, z, 12));
    }
  };

  // هل يصلح السوق هنا؟ لا يسد البوابة ولا الكراج (ولا يطلع داخل المزرعة)
  const marketSpotFree = (x: number, z: number) => {
    const e = EXT.market, x0 = x + e.minX, x1 = x + e.maxX, z0 = z + e.minZ, z1 = z + e.maxZ;
    if (z0 < 45.5 || z1 > 63) return false;
    if (x1 > -GATE_HALF - 1.6 && x0 < GATE_HALF + 1.6) return false;           // ممر البوابة
    return true;
  };
  const setMarket = (lv: number) => {
    const prevLv = marketLv; marketLv = lv;
    clearG(marketX);
    tent.visible = lv < 4;
    const gold = 0xd4af37;
    // رصيف إسمنتي تحت السوق وقدامه (مكان وقوف الزبائن)
    if (lv >= 4) marketX.add(box(15.8, .07, 10.6, 0xb8b2a4, 0, .035, 1.0));
    else marketX.add(box(6.6, .07, 5.8, 0xb8b2a4, 0, .035, .8));
    if (lv >= 4) buildGrandMarket();
    if (lv >= 1 && lv < 4) {   // لوحة معلقة بمقدمة المظلة
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .64), new THREE.MeshBasicMaterial({ map: signTex() }));
      sg.position.set(0, 3.8, 0.84); marketX.add(sg);   // اللوحة فوق المظلة
      marketX.add(box(3.5, .74, .06, 0x1f3a28, 0, 3.8, 0.8));
      for (const x of [-1.5, 1.5]) marketX.add(cyl(.04, .04, .4, 0x24262a, x, 3.3, 0.8, 6));
    }
    if (lv >= 2 && lv < 4) {   // براميل + رف إضافي (خلف العمال)
      for (const x of [-2.2, 2.2]) { marketX.add(cyl(.32, .32, .75, 0x6b4a2b, x, .38, .95, 12)); marketX.add(cyl(.33, .33, .06, 0x24262a, x, .55, .95, 12)); }
      marketX.add(box(4.4, .12, .5, 0x7a5a37, 0, 1.95, -1.95));
      const kit = produceKit();
      (['eggplant', 'lemon', 'lettuce', 'pepper'] as FruitKind[]).forEach((kind, k) => kit.crate(marketX, { kind, x: -1.65 + k * 1.1, y: 2.01, z: -1.95, w: .95, d: .42, h: .2, layers: 2 }));
      kit.flush(marketX);
    }
    if (lv === 3) {   // سجادة + فوانيس + حواف ذهبية
      marketX.add(box(4.6, .03, .85, 0x8b1e2d, 0, .02, .95));
      marketX.add(box(5.4, .1, .1, gold, 0, 2.97, 1.02));
      marketX.add(box(5.4, .1, .1, gold, 0, 3.12, -1.22));
      for (const x of [-2.4, 2.4]) {
        marketX.add(cyl(.02, .02, .35, 0x24262a, x, 2.8, .98, 5));
        const L = new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })); L.position.set(x, 2.55, .98); marketX.add(L);
      }
    }
    Object.assign(EXT.market, lv >= 4 ? { minX: -7.6, maxX: 7.6, minZ: -4.2, maxZ: 4.2 } : { minX: -2.8, maxX: 2.8, minZ: -2.2, maxZ: 1.4 });
    if (lv >= 4 && !marketSpotFree(anchors.market.x, anchors.market.z)) {   // السوق الكبير عريض: يروح للزاوية الأمامية، وإذا مشغولة يلاقي له مكان فاضي
      for (const cx of [MARKET_DEFAULT[0], -13, -21, -29, -37, -45, -53, -61]) if (marketSpotFree(cx, MARKET_Z_GRAND)) { setPosition('market', cx, MARKET_Z_GRAND); break; }   // الأفضلية: الزاوية الأمامية (مكان السوق الأصلي) وبعدها غرب البوابة
    }
    if (workersLv !== lv) buildWorkers(lv);
    refreshGrass();
  };

  let playerInside = false;
  const inside = (x: number, z: number) => houseLevel >= 1 && moving !== 'house' &&
    Math.abs(x - HOUSE_POS.x) < 4 && Math.abs(z - HOUSE_POS.z) < 3;

  // ---------- الحظائر: دجاج · ماعز · بقر (تنشرى من المتجر، وتنوضع وتنتقل بحرية) ----------
  const penGroups = {} as Record<PenKind, THREE.Group>;
  const PEN_MAX = 7;
  const penRot: Record<PenKind, number> = { coop: 2, goatpen: 2, cowpen: 2 };   // أرباع دورة: 0 الباب +z، 1 +x، 2 -z، 3 -x
  for (const k of PEN_KINDS) {
    const g = new THREE.Group(); g.position.copy(anchors[k]); g.visible = false; scene.add(g); penGroups[k] = g;
  }
  // عرض موحّد لكل الحظائر وبكل المستويات (حتى تبقى حافات الصف مستقيمة)، والتكبير بالطول بس
  const PEN_ACROSS = 12;
  let penCol = true;   // true = الحظائر وحدة ورا وحدة (تمتد بالـ z)، false = بجنب بعض (تمتد بالـ x)
  const penLineCol = () => {
    const ks = PEN_KINDS.filter(q => penLv[q] >= 1);
    if (ks.length >= 2) {
      const sp = (f: (q: PenKind) => number) => { const v = ks.map(f); return Math.max(...v) - Math.min(...v); };
      const sx = sp(q => anchors[q].x), sz = sp(q => anchors[q].z);
      if (Math.abs(sx - sz) > 1e-6) penCol = sz > sx;
    }
    return penCol;
  };
  /** أبعاد الحظيرة المحلية (w = عرض الواجهة، d = العمق) حسب اتجاه الصف والدوران */
  const penLocal = (k: PenKind, lv: number, rot: number) => {
    const col = penLineCol(), s = 1 + PEN_SCALE_PER_LV * (lv - 1), L = (col ? PEN_DIM[k].d : PEN_DIM[k].w) * s, odd = rot % 2 === 1;
    return (col ? !odd : odd) ? { w: PEN_ACROSS, d: L } : { w: L, d: PEN_ACROSS };
  };
  const PEN_SHED: Record<PenKind, { w: number; d: number }> = { coop: { w: 2.6, d: 1.8 }, goatpen: { w: 4.6, d: 3.0 }, cowpen: { w: 6.0, d: 3.7 } };
  // يبني الحظيرة من جديد حسب المستوى (1..7): السياج والسقيفة والترتيب يكبرون مع كل تطوير
  // الباب باتجاه اللاعب: المجموعة الداخلية مقلوبة 180° (الباب كان للخلف)
  /** مكان السقيفة/باب البيت لكل حظيرة (بإحداثيات الحظيرة المدوّرة) — الحيوانات تلجأ إله وقت الثلج */
  const shedSpot = {} as Record<PenKind, { cx: number; cz: number; hw: number; hd: number; dx: number; dz: number; doors?: { fx: number; fz: number; ix: number; iz: number }[] } | undefined>;
  /** الجملون (مكان نوم البقر والماعز): بإحداثيات الحظيرة المدوّرة. dx,dz = أمام الباب · ix,iz = داخل الجملون */
  const barnSpot = {} as Record<PenKind, { cx: number; cz: number; hw: number; hd: number; dx: number; dz: number; ix: number; iz: number; dw: number } | undefined>;
  // لوحة عدد الحيوانات فوق كل حظيرة
  const SIGN_EMOJI: Record<PenKind, string> = { coop: '🐔', goatpen: '🐐', cowpen: '🐄' };
  const penSign = {} as Record<PenKind, { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; n: number; cap: number; inside: number; hasBarn: boolean }>;
  const drawSign = (k: PenKind) => {
    const ps = penSign[k], ctx = ps.cv.getContext('2d')!, W = ps.cv.width, H = ps.cv.height, full = ps.cap > 0 && ps.n >= ps.cap;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#4a3020'; ctx.beginPath(); ctx.roundRect(4, 4, W - 8, H - 8, 22); ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = full ? '#ff9a7a' : '#e0b84a'; ctx.stroke();
    ctx.fillStyle = full ? '#ffb8a0' : '#ffe9a0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (ps.hasBarn) {   // سطر ثاني: كم واحد نايم داخل الجملون هسه (حتى العدد الكلي ما يلخبط مع اللي يبين بالحظيرة)
      ctx.font = 'bold 54px sans-serif'; ctx.fillText(SIGN_EMOJI[k] + ' ' + ps.n + '/' + ps.cap, W / 2, H * 0.36);
      ctx.fillStyle = '#e8d6a8'; ctx.font = 'bold 30px sans-serif'; ctx.fillText('داخل الجملون: ' + ps.inside, W / 2, H * 0.74);
    } else { ctx.font = 'bold 62px sans-serif'; ctx.fillText(SIGN_EMOJI[k] + ' ' + ps.n + '/' + ps.cap, W / 2, H / 2 + 4); }
    ps.tex.needsUpdate = true;
  };
  for (const k of PEN_KINDS) {
    const cv = document.createElement('canvas'); cv.width = 300; cv.height = 112;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    penSign[k] = { cv, tex, mat: new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.05 }), n: 0, cap: 0, inside: 0, hasBarn: false };
    drawSign(k);
  }
  const buildPen = (k: PenKind, lv: number) => {
    const g = penGroups[k];
    for (const c of [...g.children]) { g.remove(c); c.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    for (let i = obstacles.length - 1; i >= 0; i--) if (obstacles[i].kind === k) obstacles.splice(i, 1);
    barnSpot[k] = undefined;
    if (lv < 1) return;
    const rot = penRot[k], inner = new THREE.Group(); inner.rotation.y = rot * Math.PI / 2; g.add(inner);
    const on = () => penLv[k] >= 1;
    const { w, d } = penLocal(k, lv, rot), hx = w / 2, hz = d / 2, gap = 2.4 + 0.3 * (lv - 1);
    const fh = 1.1 + 0.04 * (lv - 1);
    const odd = rot % 2 === 1;
    const ext = odd ? { minX: -hz, maxX: hz, minZ: -hx, maxZ: hx } : { minX: -hx, maxX: hx, minZ: -hz, maxZ: hz };
    Object.assign(EXT[k], ext); PEN_ACT[k] = ext;
    // العوائق تدور مع المجموعة (أرباع دورة): x' = x·cos + z·sin ، z' = -x·sin + z·cos
    const blk = (dx: number, dz: number, bw: number, bd: number, h: number) => {
      const [rx, rz] = rot === 0 ? [dx, dz] : rot === 1 ? [dz, -dx] : rot === 2 ? [-dx, -dz] : [-dz, dx];
      block(k, rx, rz, odd ? bd : bw, odd ? bw : bd, on, h);
    };
    const postC = lv >= 6 ? 0xe9e2d0 : lv >= 4 ? 0x3e2a18 : 0x5b3d22, railC = lv >= 6 ? 0xf3eee0 : lv >= 4 ? 0x5a4126 : 0x7a5a34;
    const floorC = lv >= 5 ? 0xb4a78c : k === 'coop' ? 0xa08560 : k === 'goatpen' ? 0x9a7f5a : 0x8f7550;
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material(floorC));
    dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.03; dirt.receiveShadow = true; inner.add(dirt);
    // السياج: ثلاث جهات كاملة + الواجهة (z+) بفتحة باب بالنص
    fenceRun(inner, -hx, -hz, hx, -hz, fh, postC, railC); fenceRun(inner, -hx, -hz, -hx, hz, fh, postC, railC); fenceRun(inner, hx, -hz, hx, hz, fh, postC, railC);
    fenceRun(inner, -hx, hz, -gap / 2, hz, fh, postC, railC); fenceRun(inner, gap / 2, hz, hx, hz, fh, postC, railC);
    for (const sx of [-1, 1]) {
      inner.add(box(0.2, 1.6, 0.2, lv >= 6 ? 0xd8d0bb : 0x4a3020, sx * gap / 2, 0.8, hz));   // عمودا الباب
      if (lv >= 7) { inner.add(box(0.32, 0.32, 0.32, 0xffe9a0, sx * gap / 2, 1.8, hz)); inner.add(box(0.34, 0.06, 0.34, 0x2a2a2a, sx * gap / 2, 1.99, hz)); }
    }
    inner.add(box(gap + 0.2, 0.12, 0.12, lv >= 6 ? 0xd8d0bb : 0x4a3020, 0, 1.6, hz));
    if (lv >= 7) inner.add(box(gap * 0.7, 0.4, 0.08, 0x6a4a28, 0, 1.95, hz));   // لوحة فوق الباب
    {   // لوحة العدد: كم حيوان عندك من كم تتسع الحظيرة
      for (const sx of [-1, 1]) inner.add(box(0.07, 0.5, 0.07, 0x4a3020, sx * 0.8, 1.9, hz));
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.78), penSign[k].mat);
      sign.position.set(0, (lv >= 7 ? 2.55 : 2.4), hz + 0.02); inner.add(sign);
    }
    const sw = (hx - gap / 2) / 2, sc = (hx + gap / 2) / 2;
    blk(0, -hz, hx, 0.1, 1.2); blk(-hx, 0, 0.1, hz, 1.2); blk(hx, 0, 0.1, hz, 1.2);
    blk(-sc, hz, sw, 0.1, 1.2); blk(sc, hz, sw, 0.1, 1.2);
    const hay = (x: number, z: number, r = 0, y = 0.28) => { const b = box(0.9, 0.5, 0.55, 0xd8bd6b, x, y, z); b.rotation.y = r; inner.add(b); };
    const trough = (x: number, z: number, len: number) => { inner.add(box(len, 0.3, 0.5, 0x6f5a3e, x, 0.2, z)); inner.add(box(len - 0.15, 0.06, 0.34, 0xc9a85a, x, 0.37, z)); };
    // السقيفة تكبر مع المستوى
    const sh = PEN_SHED[k], f = 1 + 0.12 * (lv - 1);
    // الجملون (ماعز/بقر) لازم يظهر من المستوى 1: نحجز له عرض ثابت والسقيفة تاخذ الباقي
    const barnNeed = k === 'coop' ? 0 : (k === 'cowpen' ? 3.6 : 3.0);
    const shw = Math.max(2, Math.min(sh.w * f, w - 3.5, barnNeed > 0 ? w - 1.55 - barnNeed : 99)), shd = Math.max(1.5, Math.min(sh.d * f, d - 1.8));
    const bx = -hx + shw / 2 + 0.5, bz = -hz + shd / 2 + 0.4;
    {
      const rp = (x: number, z: number): [number, number] => rot === 0 ? [x, z] : rot === 1 ? [z, -x] : rot === 2 ? [-x, -z] : [-z, x];
      const [cx, cz] = rp(bx, bz), [dx, dz] = rp(bx, bz + shd / 2 + 0.35);
      // بيت الدجاج له بابين: [0] للدخول و[1] للخروج. f = نقطة قدّام الباب برّه · i = نقطة داخل الباب
      const doors = k === 'coop' ? [-1, 1].map(sx => { const lx = bx + sx * shw * 0.22; const [fx, fz] = rp(lx, bz + shd / 2 + 1.3), [ix, iz] = rp(lx, bz + shd / 2 - 0.3); return { fx, fz, ix, iz }; }) : undefined;
      shedSpot[k] = { cx, cz, hw: (odd ? shd : shw) / 2, hd: (odd ? shw : shd) / 2, dx, dz, doors };
    }
    const roofC = lv >= 7 ? 0xa0452f : lv >= 5 ? 0x9aa3a8 : k === 'coop' ? 0x8a3b2a : 0x8a6d4a;
    const shed = (cx: number, cz: number, ww: number, dd: number, hh: number, closed: boolean) => {
      if (closed) {
        inner.add(box(ww, hh, dd, 0xb38b5a, cx, hh / 2, cz));
        for (const sgn of [-1, 1]) { const r = box(ww * 0.66, 0.1, dd + 0.3, roofC, cx + sgn * ww * 0.26, hh + 0.28, cz); r.rotation.z = -sgn * 0.5; inner.add(r); }
        for (const sx of [-1, 1]) {   // بابين للدجاج: يسار = دخول (أخضر) · يمين = خروج (أحمر)، مع منحدر صغير
          const lx = cx + sx * ww * 0.22;
          inner.add(box(0.46, 0.62, 0.06, 0x2a1a0e, lx, 0.34, cz + dd / 2 + 0.02));
          inner.add(box(0.58, 0.07, 0.1, sx < 0 ? 0x4f7a3a : 0xa8442f, lx, 0.7, cz + dd / 2 + 0.04));
          const ramp = box(0.4, 0.04, 0.6, 0xa8794a, lx, 0.13, cz + dd / 2 + 0.3); ramp.rotation.x = 0.4; inner.add(ramp);
        }
      } else {
        const posts = ww > 5.4 ? [-1, 0, 1] : [-1, 1];
        for (const sx of posts) for (const sz of [-1, 1]) inner.add(box(0.18, hh, 0.18, 0x5b3d22, cx + sx * (ww / 2 - 0.2), hh / 2, cz + sz * (dd / 2 - 0.2)));
        const rf = box(ww, 0.13, dd, roofC, cx, hh + 0.06, cz); rf.rotation.x = 0.1; inner.add(rf);
      }
    };
    const hh = (k === 'coop' ? 1.5 : k === 'goatpen' ? 2.0 : 2.5) + 0.05 * (lv - 1);
    shed(bx, bz, shw, shd, hh, k === 'coop');
    blk(bx, bz, shw / 2 + 0.1, shd / 2 + 0.1, hh + 0.4);
    // جملون النوم (للبقر والماعز): بجنب السقيفة، الحيوانات تدخله وتطلع منه بالتناوب
    let barnL: number | null = null;
    if (k !== 'coop') {
      const bxL = bx + shw / 2 + 0.6, bxR = hx - 0.45;
      const cow = k === 'cowpen', bw = Math.min(cow ? 4.6 : 3.6, bxR - bxL), bd = Math.min(cow ? 3.6 : 2.8, d - 2.2);
      if (bw >= 2.2 && bd >= 1.8) {
        const cx = bxR - bw / 2, cz = -hz + bd / 2 + 0.4, wh = cow ? 2.2 : 1.7, rh = cow ? 1.2 : 0.95, dw = Math.min(cow ? 2.6 : 2.0, bw - 0.8), dh = wh - 0.3;
        const wallC = 0xa8794a;
        inner.add(box(bw, wh, 0.14, wallC, cx, wh / 2, cz - bd / 2));                 // الجدار الخلفي
        inner.add(box(0.14, wh, bd, wallC, cx - bw / 2, wh / 2, cz));                 // الجدار الأيسر
        inner.add(box(0.14, wh, bd, wallC, cx + bw / 2, wh / 2, cz));                 // الجدار الأيمن
        const fw = (bw - dw) / 2;
        inner.add(box(fw, wh, 0.14, wallC, cx - dw / 2 - fw / 2, wh / 2, cz + bd / 2));   // الواجهة يسار الباب
        inner.add(box(fw, wh, 0.14, wallC, cx + dw / 2 + fw / 2, wh / 2, cz + bd / 2));   // الواجهة يمين الباب
        inner.add(box(dw, wh - dh, 0.14, 0x7a5430, cx, dh + (wh - dh) / 2, cz + bd / 2));  // عتبة الباب
        inner.add(box(dw, dh, 0.05, 0x1c140c, cx, dh / 2, cz + bd / 2 - 0.35));            // ظلام داخل الجملون
        for (const sx of [-1, 1]) inner.add(box(0.16, dh, 0.18, 0x5b3d22, cx + sx * dw / 2, dh / 2, cz + bd / 2 + 0.02));   // إطار الباب
        const ang = Math.atan2(rh, bw / 2), sl = Math.hypot(bw / 2, rh) + 0.3;
        for (const sgn of [-1, 1]) { const r = box(sl, 0.1, bd + 0.5, roofC, cx + sgn * bw / 4, wh + rh / 2 + 0.05, cz); r.rotation.z = -sgn * ang; inner.add(r); }
        inner.add(box(0.2, 0.12, bd + 0.55, roofC, cx, wh + rh + 0.08, cz));            // عارضة السقف
        for (const zz of [cz - bd / 2, cz + bd / 2]) {                                   // مثلثي الجملون (الواجهة والخلف)
          const sh2 = new THREE.Shape(); sh2.moveTo(-bw / 2, 0); sh2.lineTo(bw / 2, 0); sh2.lineTo(0, rh); sh2.closePath();
          const tri = new THREE.Mesh(new THREE.ExtrudeGeometry(sh2, { depth: 0.14, bevelEnabled: false }), material(wallC));
          tri.position.set(cx, wh, zz - 0.07); inner.add(tri);
        }
        inner.add(box(1.0, 0.5, 0.55, 0xd8bd6b, cx + dw / 2 + 0.9, 0.25, cz + bd / 2 + 0.5));   // بالة تبن جنب الباب
        blk(cx, cz, bw / 2 + 0.1, bd / 2 + 0.1, wh + rh);
        const rp2 = (x: number, z: number): [number, number] => rot === 0 ? [x, z] : rot === 1 ? [z, -x] : rot === 2 ? [-x, -z] : [-z, x];
        const [wcx, wcz] = rp2(cx, cz), [wdx, wdz] = rp2(cx, cz + bd / 2 + 0.55), [wix, wiz] = rp2(cx, cz + bd / 2 - (cow ? 1.7 : 1.2));
        barnSpot[k] = { cx: wcx, cz: wcz, hw: (odd ? bd : bw) / 2, hd: (odd ? bw : bd) / 2, dx: wdx, dz: wdz, ix: wix, iz: wiz, dw };
        barnL = cx - bw / 2;
      }
    }
    if (k !== 'coop') trough(bx, bz + shd / 2 - 0.7, Math.min(shw - 1, 3.2));   // معلف تحت السقيفة
    if (k !== 'coop') hay(bx - shw / 2 + 0.7, bz - shd / 2 + 0.6, 0.2);
    // حظيرة الدجاج: علف حبوب بصحون صغيرة ومشارب ماي صغيرة (مو تبن وأحواض كبيرة)
    const feeder = (x: number, z: number) => { inner.add(box(0.55, 0.12, 0.55, 0x5a4630, x, 0.09, z)); inner.add(box(0.42, 0.06, 0.42, 0xe0b84a, x, 0.16, z)); };
    const drinker = (x: number, z: number) => { inner.add(box(0.5, 0.2, 0.5, 0x7a7f86, x, 0.13, z)); inner.add(box(0.36, 0.05, 0.36, 0x2f7fa8, x, 0.24, z)); };
    if (k === 'coop') inner.add(box(1.4, 0.04, 0.9, 0xd8bd6b, bx, 0.05, bz + shd / 2 + 0.8));   // فرشة قش قدّام باب البيت
    // مخزن علف ثاني بالزاوية الثانية (المستوى 6+)
    if (lv >= 6 && k === 'coop') {
      const sx2 = hx - 1.8 - 0.3, sz2 = -hz + 1.5;
      shed(sx2, sz2, 3.2, 2.2, 1.9, false);
      for (let i = 0; i < 4; i++) hay(sx2 - 0.9 + (i % 2) * 1.2, sz2 - 0.3 + Math.floor(i / 2) * 0.55, 0.1 * i, 0.28 + Math.floor(i / 2) * 0.5);
      blk(sx2, sz2, 1.7, 1.2, 2.0);
    }
    // معالف مرتبة بصف على الجدار الخلفي (تزيد مع المستوى)
    const free0 = bx + shw / 2 + 1.2, free1 = (k !== 'coop' && barnL !== null ? barnL - 0.8 : lv >= 6 ? hx - 4.4 : hx - 1.0);
    const nTr = Math.min(1 + Math.floor(lv / 2), Math.max(0, Math.floor((free1 - free0) / 2.2) + 1));
    if (k === 'coop') {
      const nF = Math.max(1, Math.min(1 + lv, Math.floor((free1 - free0) / 0.9) + 1));
      for (let i = 0; i < nF; i++) feeder(free0 + i * 0.9, -hz + 0.9);
    } else for (let i = 0; i < nTr; i++) trough(free0 + i * 2.2, -hz + 0.9, 1.6);
    // مشرب ماي على الجدار الجانبي (المستوى 3+) ، وبالمستويات الأعلى مشربين
    if (k === 'coop') {
      for (let i = 0; i < (lv >= 6 ? 3 : lv >= 3 ? 2 : 1); i++) drinker(hx - 0.8, -hz * 0.1 + i * 1.2);
    } else if (lv >= 3) for (let i = 0; i < (lv >= 6 ? 2 : 1); i++) {
      const wz = -hz * 0.1 + i * 2.4;
      inner.add(box(0.7, 0.32, 1.8, 0x6f5a3e, hx - 0.8, 0.2, wz)); inner.add(box(0.56, 0.06, 1.66, 0x2f7fa8, hx - 0.8, 0.37, wz));
    }
    // علف مرتب بصفوف قرب الجدار الجانبي (يزيد بعدد المستوى)
    if (k !== 'coop') for (let i = 0; i < Math.min(lv + 1, 7); i++) hay(-hx + 0.9 + (i % 4) * 1.1, hz - 1.0 - Math.floor(i / 4) * 0.8, 0.05 * i);
    // ممر مفروش من الباب للداخل (المستوى 5+)
    if (lv >= 5) { const path = new THREE.Mesh(new THREE.PlaneGeometry(gap * 0.8, hz), material(0x8e8672)); path.rotation.x = -Math.PI / 2; path.position.set(0, 0.04, hz / 2); inner.add(path); }
  };
  /** اتجاه باب الحظيرة (0..3): يتغير أثناء النقل حتى يواجه اللاعب */
  const setPenRot = (k: PenKind, q: number) => {
    const n = ((Math.round(q) % 4) + 4) % 4;
    if (n === penRot[k]) return;
    penRot[k] = n;
    if (penLv[k] >= 1) { buildPen(k, penLv[k]); refreshGrass(); }
  };
  const setPen = (k: PenKind, lv: number) => {
    const n = Math.max(0, Math.min(PEN_MAX, Math.floor(lv) || 0));
    penLv[k] = n; penGroups[k].visible = n >= 1; buildPen(k, n); refreshGrass();
  };

  // ---------- الحيوانات داخل الحظائر (تتمشى بحرية داخل السياج) ----------
  type AnimalKind = 'chicken' | 'goat' | 'cow';
  const ANIMAL_PEN: Record<AnimalKind, PenKind> = { chicken: 'coop', goat: 'goatpen', cow: 'cowpen' };
  type Critter = { g: THREE.Group; tx: number; tz: number; wait: number; speed: number; ph: number; rad: number; turn: number; hid?: boolean; sheltered?: boolean; asleep?: boolean; sleepGo?: boolean; sleepPh?: number; sleepT?: number; turning?: boolean; lx?: number; lz?: number; stuck?: number; leaving?: boolean; v?: number; av?: number; px?: number; pz?: number; vx?: number; vz?: number; bd?: number; bt?: number; tkey?: number; cd?: number; wakeNow?: boolean; cdoor?: number; relT?: number };
  const feeding: Partial<Record<PenKind, { x: number; z: number; t: number }>> = {};   // مكان رمي العلف ومدة الأكل
  const grainGeo = new THREE.SphereGeometry(0.05, 6, 4), grainMat = new THREE.MeshStandardMaterial({ color: 0xe6c04a, roughness: 1 });
  const hayGeo = new THREE.BoxGeometry(0.42, 0.12, 0.2), hayMat = new THREE.MeshStandardMaterial({ color: 0xcdb560, roughness: 1 }), hayGreenMat = new THREE.MeshStandardMaterial({ color: 0x7fae4a, roughness: 1 });
  const grains = {} as Record<PenKind, THREE.Mesh[]>;
  let shelter = false;   // ثلج نازل: الحيوانات تلجأ للسقيفة
  const animalRoot = {} as Record<PenKind, THREE.Group>;
  const critters: Record<PenKind, Critter[]> = { coop: [], goatpen: [], cowpen: [] };
  const barnTimer: Record<PenKind, number> = { coop: 0, goatpen: 0, cowpen: 0 };
  const swapT: Record<PenKind, number> = { coop: 0, goatpen: 0, cowpen: 0 };   // مؤقت التبديل: واحدة تطلع وواحدة تدخل
  const wakeGap: Record<PenKind, number> = { coop: 0, goatpen: 0, cowpen: 0 };   // فاصل بين كل طلعة وطلعة من الجملون (واحد واحد)
  for (const k of PEN_KINDS) {
    const r = new THREE.Group(); r.visible = false; scene.add(r); animalRoot[k] = r;
    // الدجاج: حبوب صغيرة · الماعز والبقر: قطع تبن وبرسيم
    grains[k] = Array.from({ length: k === 'coop' ? 26 : 14 }, (_, i) => {
      const m = k === 'coop' ? new THREE.Mesh(grainGeo, grainMat) : new THREE.Mesh(hayGeo, i % 3 === 0 ? hayGreenMat : hayMat);
      m.visible = false; if (k === 'coop') m.scale.set(1, 0.6, 1); else m.rotation.y = i * 1.7; r.add(m); return m;
    });
  }
  const boxAnimal = (a: AnimalKind) => {   // مجسم بديل (مكعبات) إذا فشل تحميل الموديل
    const g = new THREE.Group();
    if (a === 'chicken') {
      g.add(box(0.34, 0.3, 0.5, 0xf4f1e8, 0, 0.38, 0)); g.add(box(0.2, 0.22, 0.2, 0xf7f4ec, 0, 0.62, 0.24));
      g.add(box(0.06, 0.07, 0.14, 0xf0a020, 0, 0.6, 0.4)); g.add(box(0.05, 0.1, 0.14, 0xd32f2f, 0, 0.76, 0.24));
      g.add(box(0.1, 0.22, 0.22, 0xe8e3d6, 0, 0.5, -0.3));
      g.add(box(0.05, 0.22, 0.05, 0xf0a020, -0.08, 0.11, 0)); g.add(box(0.05, 0.22, 0.05, 0xf0a020, 0.08, 0.11, 0));
    } else {
      g.add(box(0.5, 0.5, 1.0, 0x9a7650, 0, 0.75, 0)); g.add(box(0.3, 0.32, 0.38, 0xa88460, 0, 1.05, 0.62));
      g.add(box(0.08, 0.3, 0.08, 0x3b2a1a, -0.1, 1.35, 0.6)); g.add(box(0.08, 0.3, 0.08, 0x3b2a1a, 0.1, 1.35, 0.6));
      g.add(box(0.1, 0.18, 0.1, 0xe8dcc4, 0, 0.88, 0.82)); g.add(box(0.1, 0.1, 0.16, 0x7b5a3a, 0, 0.9, -0.55));
      for (const [lx, lz] of [[-0.18, 0.36], [0.18, 0.36], [-0.18, -0.36], [0.18, -0.36]]) g.add(box(0.1, 0.5, 0.1, 0x6e5238, lx, 0.25, lz));
    }
    return g;
  };
  const makeAnimal = (a: AnimalKind) => {
    if (a === 'cow') return makeRealisticCow();   // بقرة واقعية (systems/cow.ts)
    return makeRealisticAnimal(a, () => boxAnimal(a));   // دجاجة/عنزة واقعية (systems/animals.ts)
  };
  const critterBox = (k: PenKind) => {
    const e = EXT[k], m = 1.3;
    return { x0: e.minX + m, x1: e.maxX - m, z0: e.minZ + m, z1: e.maxZ - m };
  };
  const addAnimal = (a: AnimalKind) => {
    const k = ANIMAL_PEN[a], b = critterBox(k), g = makeAnimal(a);
    const x = b.x0 + Math.random() * Math.max(0.1, b.x1 - b.x0), z = b.z0 + Math.random() * Math.max(0.1, b.z1 - b.z0);
    g.position.set(x, 0, z); g.rotation.y = Math.random() * Math.PI * 2;
    animalRoot[k].add(g);
    critters[k].push({ g, tx: x, tz: z, wait: Math.random() * 3, speed: a === 'chicken' ? 0.9 : a === 'goat' ? 0.7 : 0.5, ph: Math.random() * 6,
      rad: a === 'chicken' ? 0.28 : a === 'goat' ? 0.55 : 0.85,      // نصف قطر الجسم: حتى ما يدخلون ببعض
      turn: a === 'chicken' ? 5 : a === 'goat' ? 3 : 2 });             // أقصى سرعة لفّ (راديان/ثانية)
  };
  const setAnimals = (counts: Record<string, number> | undefined) => {
    for (const a of Object.keys(ANIMAL_PEN) as AnimalKind[]) {
      const k = ANIMAL_PEN[a], want = Math.max(0, Math.min(60, Math.floor(counts?.[a] ?? 0)));
      while (critters[k].length > want) { const c = critters[k].pop()!; animalRoot[k].remove(c.g); }
      while (critters[k].length < want) addAnimal(a);
    }
  };
  /** يطلّع الحيوان النايم من الجملون (يظهر قدّام الباب) */
  const wakeCritter = (k: PenKind, c: Critter) => {
    const bs = barnSpot[k], p = c.g.position, th = penRot[k] * Math.PI / 2;
    c.asleep = false; c.sleepGo = false; c.sleepPh = 0; c.g.visible = true; c.v = 0; c.av = 0; c.turning = false; c.stuck = 0; c.leaving = false; c.sleepT = 0; c.wakeNow = false; c.cd = 25;   // cd: ما ترجع تدخل فوراً
    if (bs) {
      // يطلع بخط مستقيم على محور الباب لين يوصل نقطة خروج برّه ممر الباب بالكامل، وبعدها بس يختار هدف عادي
      // (قبل: كان يروح بشكل مائل مباشرة فيعدّي من الجدار/الإطار ويتداخل ويّا اللي يدخل)
      const b = critterBox(k), ux = Math.sin(th), uz = Math.cos(th);
      let a = 3.2; for (; a > 1.6; a -= 0.1) { const x = bs.dx + ux * a, z = bs.dz + uz * a; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) break; }
      p.set(bs.ix, 0, bs.iz); c.g.rotation.y = th;
      c.tx = bs.dx + ux * a; c.tz = bs.dz + uz * a;
      c.wait = 0; c.leaving = true; c.lx = p.x; c.lz = p.z;
    } else { c.tx = p.x; c.tz = p.z; c.wait = 0.3; }
  };
  /** رمي العلف: حبوب تنتثر عند أقرب نقطة للاعب، والحيوانات تركض لها وتاكل */
  const feedPen = (k: PenKind, wx: number, wz: number) => {
    if (penLv[k] < 1) return;
    const b = critterBox(k), a = anchors[k];
    const x = Math.max(b.x0, Math.min(b.x1, wx - a.x)), z = Math.max(b.z0, Math.min(b.z1, wz - a.z));
    feeding[k] = { x, z, t: 9 };
    grains[k].forEach((m, i) => {
      const spread = k === 'coop' ? 1 : 0.55;
      m.position.set(Math.max(b.x0, Math.min(b.x1, x + (Math.random() * 2 - 1) * 1.6 * spread)), k === 'coop' ? 0.05 : 0.07 + (i % 3) * 0.08, Math.max(b.z0, Math.min(b.z1, z + (Math.random() * 2 - 1) * 1.2 * spread)));
      m.scale.setScalar(k === 'coop' ? 0.9 + (i % 3) * 0.12 : 1.2 + (i % 3) * 0.15); m.visible = true;
    });
    for (const c of critters[k]) {
      if (c.hid) continue;
      if (c.asleep) c.wakeNow = true;   // النايمين يطلعون ياكلون (واحد واحد)
      c.sleepGo = false;
      c.tx = Math.max(b.x0, Math.min(b.x1, x + (Math.random() * 2 - 1) * 1.5)); c.tz = Math.max(b.z0, Math.min(b.z1, z + (Math.random() * 2 - 1) * 1.1));
      c.wait = Math.random() * 1.1;
    }
  };
  /** هل اللاعب واقف قرب حظيرة مبنية؟ (برّه السياج بمسافة قصيرة) */
  const nearPen = (x: number, z: number, margin = 3.2): PenKind | null => {
    for (const k of PEN_KINDS) {
      if (penLv[k] < 1) continue;
      const a = anchors[k], e = EXT[k];
      if (x > a.x + e.minX - margin && x < a.x + e.maxX + margin && z > a.z + e.minZ - margin && z < a.z + e.maxZ + margin) return k;
    }
    return null;
  };
  const penCenter = (k: PenKind) => { const a = anchors[k], e = EXT[k]; return new THREE.Vector3(a.x + (e.minX + e.maxX) / 2, 0, a.z + (e.minZ + e.maxZ) / 2); };
  // ---- المنتج الجاهز بالحظيرة: بيض على الأرض (بعدد الدجاج) · سطل حليب للماعز والبقر ----
  const prodRoot = {} as Record<PenKind, THREE.Group>;
  const prodCount: Record<PenKind, number> = { coop: 0, goatpen: 0, cowpen: 0 };
  const prodKey: Record<PenKind, string> = { coop: '', goatpen: '', cowpen: '' };
  const eggMeshes: THREE.Mesh[] = [];
  const eggGeo = new THREE.SphereGeometry(0.1, 8, 6), eggMat = new THREE.MeshStandardMaterial({ color: 0xf6eed8, roughness: 0.8 });
  const bucketG = {} as Record<PenKind, THREE.Group>;
  for (const k of PEN_KINDS) {
    const g = new THREE.Group(); g.visible = false; scene.add(g); prodRoot[k] = g;
    if (k !== 'coop') {
      const bg = new THREE.Group(); bg.visible = false; g.add(bg); bucketG[k] = bg;
      bg.add(cyl(0.27, 0.21, 0.46, 0x9aa3a8, 0, 0.23, 0, 14));            // جسم السطل
      bg.add(cyl(0.25, 0.25, 0.03, 0xfaf8f0, 0, 0.44, 0, 14));            // الحليب
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 6, 14, Math.PI), material(0x6f767b)); handle.position.y = 0.46; bg.add(handle);
    }
  }
  const frac = (v: number) => v - Math.floor(v);
  // ---- عداد العلف فوق الجملون (ماعز وبقر): لوحة تواجه الكاميرا، أخضر/أصفر/أحمر ----
  const feedLv: Record<PenKind, number> = { coop: -1, goatpen: -1, cowpen: -1 };
  const feedSpr = {} as Record<PenKind, { spr: THREE.Sprite; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; pct: number }>;
  for (const k of PEN_KINDS) if (k !== 'coop') {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
    const tex = new THREE.CanvasTexture(cv), spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    spr.scale.set(3.4, 1.28, 1); spr.visible = false; prodRoot[k].add(spr); feedSpr[k] = { spr, cv, tex, pct: -2 };
  }
  const drawFeed = (k: PenKind, pct: number) => {
    const f = feedSpr[k], c = f.cv.getContext('2d')!, W = f.cv.width, H = f.cv.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(20,30,20,.88)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 18); c.fill();
    c.strokeStyle = '#ffd54a'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#fff'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(pct <= 0 ? '🌿 العلف خالص!' : `🌿 العلف ${pct}%`, W / 2, 34);
    c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.roundRect(24, 58, W - 48, 20, 10); c.fill();
    c.fillStyle = pct < 30 ? '#e53935' : pct < 60 ? '#fbc02d' : '#43a047';
    if (pct > 0) { c.beginPath(); c.roundRect(24, 58, Math.max(20, (W - 48) * pct / 100), 20, 10); c.fill(); }
    f.tex.needsUpdate = true; f.pct = pct;
  };
  const updateProduce = (k: PenKind, t: number) => {
    const g = prodRoot[k], on = penLv[k] >= 1, n = on ? prodCount[k] : 0;
    g.visible = on; if (!on) return;
    g.position.copy(anchors[k]);
    if (k !== 'coop') {   // عداد العلف فوق سقف الجملون
      const f = feedSpr[k], bs = barnSpot[k], lv = feedLv[k];
      f.spr.visible = !!bs && lv >= 0;
      if (bs && lv >= 0) {
        f.spr.position.set(bs.cx, (k === 'cowpen' ? 3.4 : 2.65) + 1.15, bs.cz);
        const pct = Math.round(lv * 100); if (f.pct !== pct) drawFeed(k, pct);
      }
    }
    const e = EXT[k], key = `${n}|${penLv[k]}|${penRot[k]}|${e.minX},${e.maxX},${e.minZ},${e.maxZ}`;
    if (k !== 'coop') {
      const bg = bucketG[k]; bg.visible = n > 0;
      if (n > 0) {
        if (prodKey[k] !== key) {
          prodKey[k] = key;
          const th = penRot[k] * Math.PI / 2, ux = Math.sin(th), uz = Math.cos(th), vx = Math.cos(th), vz = -Math.sin(th);
          const cx = (e.minX + e.maxX) / 2, cz = (e.minZ + e.maxZ) / 2, hU = Math.abs(ux) * (e.maxX - e.minX) / 2 + Math.abs(uz) * (e.maxZ - e.minZ) / 2;
          bg.position.set(cx + ux * (hU - 1.4) + vx * 1.8, 0, cz + uz * (hU - 1.4) + vz * 1.8);
        }
        bg.position.y = 0.04 + Math.abs(Math.sin(t * 2.2)) * 0.06;   // نطّة خفيفة حتى تلفت النظر
        bg.rotation.y = t * 0.8;
      }
      return;
    }
    if (prodKey[k] === key) return;
    prodKey[k] = key;
    const cnt = Math.min(n, 60), b = critterBox(k), spot = shedSpot[k], placedAt: [number, number][] = [];
    for (let i = 0, tries = 0; i < cnt && tries < 1500; tries++) {
      const x = b.x0 + frac(Math.sin((tries + 1) * 12.9898) * 43758.5453) * (b.x1 - b.x0), z = b.z0 + frac(Math.sin((tries + 1) * 78.233) * 12345.678) * (b.z1 - b.z0);
      if (spot && Math.abs(x - spot.cx) < spot.hw + 0.6 && Math.abs(z - spot.cz) < spot.hd + 0.6) continue;
      if (placedAt.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.35)) continue;
      placedAt.push([x, z]);
      let m = eggMeshes[i]; if (!m) { m = new THREE.Mesh(eggGeo, eggMat); m.scale.set(1, 1.3, 1); eggMeshes[i] = m; }
      if (m.parent !== g) g.add(m);
      m.position.set(x, 0.11, z); m.rotation.y = tries; m.visible = true; i++;
    }
    for (let i = placedAt.length; i < eggMeshes.length; i++) if (eggMeshes[i]) eggMeshes[i].visible = false;
  };
  const tickAnimals = (dt: number) => {
    const t = performance.now() / 1000;
    for (const k of PEN_KINDS) updateProduce(k, t);
    for (const k of PEN_KINDS) {
      const root = animalRoot[k], on = penLv[k] >= 1;
      root.visible = on; if (!on) continue;
      root.position.copy(anchors[k]);
      const b = critterBox(k), spot = shedSpot[k], ss = shelter && (k === 'coop' || !barnSpot[k]) ? spot : undefined;   // الدجاج: بيته · الماعز والبقر: الجملون (إذا ما اكو جملون: السقيفة)
      const fd = feeding[k];
      if (fd && fd.t > 0) {
        fd.t -= dt;
        const gs = grains[k];
        gs.forEach((m, i) => { if (m.visible) m.scale.setScalar(Math.max(0.01, Math.min(1, fd.t / 2.5)) * (k === 'coop' ? 0.9 + (i % 3) * 0.12 : 1.2 + (i % 3) * 0.15)); });
        if (fd.t <= 0) gs.forEach(m => { m.visible = false; });
      }
      wakeGap[k] = Math.max(0, wakeGap[k] - dt);
      const barn = barnSpot[k], crowd = critters[k];
      // ---- إحداثيات ممر باب الجملون: u = اتجاه الخروج (برّه) · v = جانبي ----
      const th = penRot[k] * Math.PI / 2, ux = Math.sin(th), uz = Math.cos(th), vx = Math.cos(th), vz = -Math.sin(th);
      let laneA = 3.2;   // بُعد نقطة الانتظار/الخروج برّه الباب (بحيث الجسم كله برّه الباب)، مقصوصة داخل الحظيرة
      if (barn) { for (; laneA > 1.6; laneA -= 0.1) { const x = barn.dx + ux * laneA, z = barn.dz + uz * laneA; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) break; } }
      let laneFar = laneA;   // نقطة تجمّع بعيدة على محور الباب: منها يبدأ الدخول بمسار ناعم (مو لفّة بمكانه)
      if (barn) { for (let a = 5.6; a > laneA; a -= 0.1) { const x = barn.dx + ux * a, z = barn.dz + uz * a; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { laneFar = a; break; } } }
      const ZA = Math.min(2.8, laneA - 0.4);   // طول منطقة ممنوعة قدّام الباب لغير اللي داخل/طالع
      const alongOf = (q: Critter) => barn ? (q.g.position.x - barn.dx) * ux + (q.g.position.z - barn.dz) * uz : 0;
      const isTransit = (q: Critter) => !!q.sleepGo || !!q.leaving;
      const passBusy = (me: Critter | null) => crowd.some(q => q !== me && (!!q.leaving || (!!q.sleepGo && q.sleepPh === 1 && alongOf(q) > -1.8)));   // قفل المرور من الباب فقط (واحد واحد)، والباقين ينتظرون بالطابور برّه
      // دخول متتابع: التالي يبدأ ممر الباب إذا اللي قدّامه ابتعد 3.2م على المحور (يتبعون بعض بمسافة)
      const canStartPass = (me: Critter) => !crowd.some(q => q !== me && (!!q.leaving || (!!q.sleepGo && q.sleepPh === 1 && alongOf(q) > laneFar - 3.2)));
      let doorBusy = passBusy(null);
      const blocked = (x: number, z: number, r: number) => {
        if (!barn) return false;
        const rx = x - barn.dx, rz = z - barn.dz, a = rx * ux + rz * uz, l = rx * vx + rz * vz;
        return a < ZA + r * 0.4 && a > -0.8 && Math.abs(l) < barn.dw / 2 + 0.35 + r * 0.6;
      };
      let sleepers = 0, inside = 0; for (const q of crowd) { if (q.asleep) { sleepers++; inside++; } else if (q.sleepGo) sleepers++; }
      // عدد اللي يظلون داخل الجملون: لحد 7 (ونص القطيع على الأكثر). إذا امتلى: واحدة تطلع وواحدة تدخل بالتناوب
      const snowIn = shelter && k !== 'coop' && !!barn;   // وقت الثلج: كل الماعز/البقر يدخلون الجملون
      const targetIn = snowIn ? crowd.length : crowd.length < 2 ? 0 : Math.min(7, Math.floor(crowd.length / 2));
      for (const q of crowd) if (q.cd) q.cd = Math.max(0, q.cd - dt);
      const inHouse = (x: number, z: number, m: number) => k === 'coop' && !!spot && Math.abs(x - spot.cx) < spot.hw + m && Math.abs(z - spot.cz) < spot.hd + m;
      const inBarn = (x: number, z: number, m: number) => !!barn && Math.abs(x - barn.cx) < barn.hw + m && Math.abs(z - barn.cz) < barn.hd + m;
      if (penSign[k].inside !== inside || penSign[k].hasBarn !== !!barn) { penSign[k].inside = inside; penSign[k].hasBarn = !!barn; drawSign(k); }   // اللوحة تبين كم واحد نايم بالجملون
      // جدولة الجملون: كل ثانية وشوية إذا اكو مكان فاضي، أقرب حيوان صاحي يروح ينام (مو صدفة)، حتى ينخفف الضغط بشكل ثابت
      let approachers = 0; for (const q of crowd) if (q.sleepGo && q.sleepPh === 0) approachers++;
      if (barn && !ss && !(fd && fd.t > 0)) {
        barnTimer[k] -= dt; swapT[k] -= dt;
        if (barnTimer[k] <= 0) {
          barnTimer[k] = 0.3;
          if (sleepers < targetIn && approachers < 3 && !crowd.some(q => q.leaving)) {   // ناقص: أقرب حيوان صاحي (مو طالع للتو) يدخل
            let best: Critter | null = null, bd2 = 1e9;
            for (const q of crowd) {
              if (q.hid || q.asleep || q.sleepGo || q.leaving || (q.cd ?? 0) > 0) continue;
              const dd = (q.g.position.x - barn.dx) ** 2 + (q.g.position.z - barn.dz) ** 2;
              if (dd < bd2) { bd2 = dd; best = q; }
            }
            if (best) { best.sleepGo = true; best.sleepPh = 0; best.sleepT = 0; best.wait = 0; best.tx = barn.dx + ux * laneFar; best.tz = barn.dz + uz * laneFar; best.turning = false; approachers++; }
          } else if (sleepers >= targetIn && !doorBusy && (sleepers > targetIn || swapT[k] <= 0) && targetIn > 0 && crowd.length - sleepers >= 1 && !crowd.some(q => q.wakeNow)) {   // ممتلي: أقدم وحدة داخل تطلع، وبعدها وحدة ثانية تدخل مكانها
            let old: Critter | null = null, ot = -1;
            for (const q of crowd) if (q.asleep && (q.sleepT ?? 0) > ot) { ot = q.sleepT ?? 0; old = q; }
            if (old) { old.wakeNow = true; swapT[k] = 12; }
          }
        }
      }
      const pick = (c: Critter) => {
        c.sleepGo = false; c.sleepPh = 0;
        if (ss) {
          if (k === 'coop') { const dr = spot?.doors?.[0]; if (dr) { c.cdoor = 1; c.tx = dr.fx; c.tz = dr.fz; } else { c.tx = ss.dx; c.tz = ss.dz; } }   // الدجاج يدخل بيته من باب الدخول فقط
          else { c.tx = ss.cx + (Math.random() * 2 - 1) * Math.max(0.2, ss.hw - 0.7); c.tz = ss.cz + (Math.random() * 2 - 1) * Math.max(0.2, ss.hd - 0.6); }
        } else if (fd && fd.t > 0) { const sp0 = 1 + Math.sqrt(crowd.length) * 0.35; c.tx = fd.x + (Math.random() * 2 - 1) * 1.5 * sp0; c.tz = fd.z + (Math.random() * 2 - 1) * 1.1 * sp0; }   // وقت العلف: يتجمعون عند الأكل
        else if (c.rad <= 0.5) { c.tx = b.x0 + Math.random() * Math.max(0.1, b.x1 - b.x0); c.tz = b.z0 + Math.random() * Math.max(0.1, b.z1 - b.z0); }
        else {
          // الكبار: يختار أفضل هدف من 8 مرشحين = الأبعد عن باقي الحيوانات (وأهدافهم) وقدّامه، فيتوزعون بالحظيرة بدل ما يتكتلون
          let bestS = -1e9, bx0 = c.tx, bz0 = c.tz; const pp = c.g.position;
          for (let tr = 0; tr < 8; tr++) {
            const x = b.x0 + Math.random() * Math.max(0.1, b.x1 - b.x0), z = b.z0 + Math.random() * Math.max(0.1, b.z1 - b.z0);
            if (inBarn(x, z, c.rad + 0.5) || blocked(x, z, c.rad)) continue;
            let sc = 99; for (const o of crowd) { if (o === c || o.hid || o.asleep) continue; sc = Math.min(sc, Math.hypot(x - o.tx, z - o.tz), Math.hypot(x - o.g.position.x, z - o.g.position.z)); }
            let a0 = Math.atan2(x - pp.x, z - pp.z) - c.g.rotation.y; a0 = Math.atan2(Math.sin(a0), Math.cos(a0));
            if (Math.abs(a0) > 1.5) sc -= 2;
            if (Math.hypot(x - pp.x, z - pp.z) < 2) sc -= 3;
            if (sc > bestS) { bestS = sc; bx0 = x; bz0 = z; }
          }
          c.tx = bx0; c.tz = bz0;
        }
        c.tx = Math.max(b.x0, Math.min(b.x1, c.tx)); c.tz = Math.max(b.z0, Math.min(b.z1, c.tz));
        for (let tr = 0; tr < 10 && !(ss && k === 'coop') && (inBarn(c.tx, c.tz, c.rad + 0.5) || blocked(c.tx, c.tz, c.rad) || inHouse(c.tx, c.tz, c.rad + 0.4)); tr++) {   // لا تختار هدف قريب من جدران الجملون أو ممر الباب
          c.tx = b.x0 + Math.random() * Math.max(0.1, b.x1 - b.x0); c.tz = b.z0 + Math.random() * Math.max(0.1, b.z1 - b.z0);
        }
      };
      for (const c of critters[k]) {
        const p = c.g.position;
        if (c.asleep) {   // نايم بالجملون: مخفي، يطلع بس لما يجي دوره (أقدم وحدة) أو وقت العلف
          c.sleepT = (c.sleepT ?? 0) + dt;   // كم له داخل
          if (!barn) wakeCritter(k, c);
          else if (c.wakeNow && wakeGap[k] <= 0 && !doorBusy && !crowd.some(q => q !== c && !q.asleep && !q.hid && blocked(q.g.position.x, q.g.position.z, 0.6))) { wakeCritter(k, c); wakeGap[k] = 0.8; doorBusy = true; }   // واحد واحد، والباب لازم يكون فاضي وما بي أحد واقف بممره
          else continue;
        }
        if ((c.sleepGo || c.leaving) && !barn) { c.sleepGo = false; c.leaving = false; }
        if (!ss && c.hid) {   // وقف الثلج: الدجاج يطلع من بيته واحد واحد من باب الخروج
          c.relT = (c.relT ?? Math.random() * 5) - dt;
          if (c.relT > 0) continue;
          c.relT = undefined; c.hid = false; c.g.visible = true;
          const dr = spot?.doors?.[1];
          if (dr) { p.set(dr.ix, 0, dr.iz); c.g.rotation.y = th; c.cdoor = 3; c.tx = dr.fx; c.tz = dr.fz; c.wait = 0; }
          else { if (spot) p.set(spot.dx, 0, spot.dz); c.wait = 0.3 + Math.random() * 2.5; c.tx = p.x; c.tz = p.z; }
        }
        if (c.hid) continue;
        if (ss && !c.sheltered) { c.sheltered = true; c.wait = Math.random() * 1.2; pick(c); }
        if (!ss && c.sheltered) { c.sheltered = false; c.wait = Math.random() * 3; c.g.rotation.z = 0; if (c.cdoor === 1) c.cdoor = 0; }
        p.x = Math.max(b.x0, Math.min(b.x1, p.x)); p.z = Math.max(b.z0, Math.min(b.z1, p.z));
        const rig = c.g.userData.rig as ((dt: number, m: boolean, ph: number) => void) | undefined;
        // سرعة ولفّة ناعمة: تتباطأ وتوقف تدريجياً بدل ما تقف فجأة
        c.v = (c.v ?? 0); c.av = (c.av ?? 0);
        if (c.wait > 0) {
          c.wait -= dt; c.g.position.y = 0; c.v += (0 - c.v) * Math.min(1, dt * 6); c.av += (0 - c.av) * Math.min(1, dt * 8);
          rig?.(dt, false, c.ph);
          c.g.rotation.z = ss ? Math.sin(t * 45 + c.ph) * 0.025 : 0;   // يرتجف من البرد
          continue;
        }
        const dx = c.tx - p.x, dz = c.tz - p.z, d = Math.hypot(dx, dz);
        const big = c.rad > 0.5;   // بقر/ماعز: حركة واقعية (يمشي باتجاه رأسه ويلف بقوس) · دجاج: خفيف وسريع
        if (c.sleepGo) {   // بالطريق للجملون: أول نقطة على محور الباب، بعدين يدخل داخل
          c.sleepT = (c.sleepT ?? 0) + dt;
          if (c.sleepT > 45) { c.sleepGo = false; c.sleepPh = 0; c.wait = 0.3; pick(c); continue; }
        }
        if (c.leaving) {   // طالع من الباب: إذا طوّل لأي سبب، ينزل لنقطة الخروج
          c.sleepT = (c.sleepT ?? 0) + dt;
          if (c.sleepT > 12) { p.set(c.tx, 0, c.tz); c.leaving = false; c.sleepT = 0; c.wait = 0.3; pick(c); continue; }
        }
        const alongD = barn ? (p.x - barn.dx) * ux + (p.z - barn.dz) * uz : 0, latD = barn ? (p.x - barn.dx) * vx + (p.z - barn.dz) * vz : 0;
        const inLane1 = !!barn && !!c.sleepGo && c.sleepPh === 1;
        // كشف الدوران حول الهدف: إذا صار له 3 ثواني ما يقرّب، نعتبره وصل (حتى ما يظل يدور)
        const tk = c.tx * 977 + c.tz;
        if (c.tkey !== tk) { c.tkey = tk; c.bd = d; c.bt = 0; } else if (d < (c.bd ?? 1e9) - 0.05) { c.bd = d; c.bt = 0; } else c.bt = (c.bt ?? 0) + dt;
        // قبل الباب بمتر ونص: إذا مو مصفوف على المحور، يرجع يعيد المحاولة بدل ما يضرب الإطار
        if (inLane1 && alongD <= 1.4 && alongD > 0.9) {
          let he = c.g.rotation.y - (th + Math.PI); he = Math.atan2(Math.sin(he), Math.cos(he));
          if (Math.abs(latD) > 0.75 || Math.abs(he) > 0.55) { c.sleepPh = 0; c.tx = barn!.dx + ux * laneFar; c.tz = barn!.dz + uz * laneFar; continue; }
        }
        const thr = c.sleepGo ? (c.sleepPh ? 0.4 : big ? 0.9 : 0.4) : c.leaving ? 0.3 : 0.15 + c.rad * 0.6;
        if (k === 'coop' && c.cdoor && d < thr) {   // مراحل باب بيت الدجاج
          const dr = spot?.doors?.[0];
          if (c.cdoor === 1 && dr) { c.cdoor = 2; c.tx = dr.ix; c.tz = dr.iz; c.tkey = -1; continue; }   // وصل قدّام باب الدخول: يدخل
          if (c.cdoor === 2) { c.cdoor = 0; c.hid = true; c.g.visible = false; continue; }              // دخل البيت
          if (c.cdoor === 3) { c.cdoor = 0; c.wait = 0.5 + Math.random() * 2; pick(c); continue; }       // طلع من باب الخروج
        }
        if (d < thr || (big && (c.bt ?? 0) > 3 && !c.leaving && !inLane1)) {   // الكبار يكفيهم يوصلون قريب من الهدف (حتى ما يظلون يلفون حواليه)
          c.turning = false; c.stuck = 0;
          if (c.leaving) c.leaving = false;   // وصل نقطة الخروج برّه الممر
          if (c.sleepGo && barn) {
            if (!c.sleepPh) {
              if (!canStartPass(c)) { c.wait = 0.25; c.tkey = -1; continue; }   // الباب مشغول: ينتظر دوره بالطابور
              c.sleepPh = 1; c.tx = barn.ix; c.tz = barn.iz; continue;
            }
            c.sleepGo = false; c.sleepPh = 0; c.asleep = true; c.sleepT = 0; c.g.visible = false; c.v = 0; continue;   // دخل ونام
          }
          if (ss && k === 'coop') { c.hid = true; c.g.visible = false; continue; }   // دخل البيت
          c.wait = fd && fd.t > 0 && !ss ? 0.5 + Math.random() * 1.3 : (ss ? 2 : 1.5) + Math.random() * 4;
          pick(c);
          continue;
        }
        const spd = c.speed * (ss ? 0.8 : 1) * (c.sleepGo ? 2.0 : 1);   // بالثلج أبطأ شوية، وللجملون أسرع (حتى ما تطوّل)
        // إذا ما كدر يتقدم (زحمة/محشور) أكثر من ثانية ونص: يغيّر هدفه بدل ما يظل يتلوّى
        if (c.lx !== undefined && Math.hypot(p.x - c.lx!, p.z - c.lz!) < spd * dt * 0.15 && !c.turning && !c.leaving && !inLane1) c.stuck = (c.stuck ?? 0) + dt; else c.stuck = 0;
        c.lx = p.x; c.lz = p.z;
        if ((c.stuck ?? 0) > 1.5) { c.stuck = 0; if (c.sleepGo) { c.sleepGo = false; c.sleepPh = 0; } c.wait = 0.3 + Math.random() * 1.0; pick(c); continue; }
        if (big) {
          // ---- حركة واقعية: يمشي دايماً باتجاه رأسه ويلف بقوس (ما يوقف ويدور بمكانه، وما ينزلق للجنب) ----
          let aimX = c.tx, aimZ = c.tz;
          if (inLane1 && alongD > -0.6) {   // مسار الدخول: يتبع نقطة أمامية على محور الباب فيلتحم بالمحور بشكل ناعم
            const ixA = (barn!.ix - barn!.dx) * ux + (barn!.iz - barn!.dz) * uz, ca = Math.max(ixA, alongD - 2.0);
            aimX = barn!.dx + ux * ca; aimZ = barn!.dz + uz * ca;
          }
          // ---- تجنّب الزحمة: يلف حول اللي قدّامه ويبطّئ/يوقف وراه بدل ما يدفعه أو يدخل بيه ----
          let slow = 1, aX = aimX - p.x, aZ = aimZ - p.z; const aL = Math.hypot(aX, aZ) || 1; aX /= aL; aZ /= aL;
          if (!c.leaving) {
            const fx = Math.sin(c.g.rotation.y), fz = Math.cos(c.g.rotation.y);
            for (const o of crowd) {
              if (o === c || o.hid || o.asleep) continue;
              const ox = o.g.position.x - p.x, oz = o.g.position.z - p.z, od = Math.hypot(ox, oz), need = (c.rad + o.rad) * 0.8, reach = need + 1.0;
              if (od > reach || od < 1e-3) continue;
              const front = (ox * fx + oz * fz) / od;
              if (inLane1) { if (front > 0.7 && od < need + 0.6 && o.sleepGo) slow = Math.min(slow, Math.max(0, (od - need * 0.9) / 0.6)); continue; }   // بالممر: يتبع اللي قدّامه بمسافة (بدون ما يلف)
              if (front < -0.25) continue;   // اللي وراه ما يهمّه
              const sd = (fx * oz - fz * ox) >= 0 ? -1 : 1, w = (reach - od) / 1.0 * (front > 0.3 ? 1.6 : 0.8);   // يبتعد عن جهة الحيوان الثاني (والمواجهة وجهاً لوجه: كل واحد لجهته)
              aX += -fz * sd * w; aZ += fx * sd * w;
              if (front > 0.5 && od < need + 0.45) slow = Math.min(slow, Math.max(0, (od - need * 0.85) / 0.6));
            }
          }
          const want = Math.atan2(aX, aZ); let da = want - c.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
          const ang = Math.abs(da), rmin = c.rad > 0.8 ? 1.1 : 0.6;
          const near = Math.min(1, 0.5 + d / 0.9), f = Math.max(0.4, 1 - ang / 1.4);   // يبطّئ بالمنعطفات بس ما يوقف
          const wantV = spd * near * f * slow * (inLane1 && alongD > -0.5 ? 0.75 : 1);
          c.v += (wantV - c.v) * Math.min(1, dt * 3.5);
          const wmax = Math.min(c.turn, c.v / rmin + 0.45);   // أقصى لفّة تتناسب مع السرعة (نصف قطر دوران)
          const wantAv = Math.max(-wmax, Math.min(wmax, da * 3));
          c.av += (wantAv - c.av) * Math.min(1, dt * 7);
          c.g.rotation.y += c.av * dt; c.g.rotation.z = 0;
          if (inLane1 && alongD < 1.0 && alongD > -0.6) {   // عند الباب نفسه: يتصفّف بنعومة على اتجاه المحور (جسمه ما يمسّ الإطار)
            let he = (th + Math.PI) - c.g.rotation.y; he = Math.atan2(Math.sin(he), Math.cos(he)); c.g.rotation.y += he * Math.min(1, dt * 3);
          }
          const hd = c.g.rotation.y;
          p.x += Math.sin(hd) * c.v * dt; p.z += Math.cos(hd) * c.v * dt;
          c.ph += dt * c.v * (rig ? 6 : 9); p.y = rig ? 0 : Math.abs(Math.sin(c.ph)) * 0.05; rig?.(dt, true, c.ph);
          continue;
        }
        // يلف حول بيته (ما يعدّي من الجدار) إذا كان وراه أو جنبه ورايح لباب الدخول
        let mdx = dx, mdz = dz;
        if (k === 'coop' && c.cdoor === 1 && spot) {
          const hU = Math.abs(ux) * spot.hw + Math.abs(uz) * spot.hd, hV = Math.abs(vx) * spot.hw + Math.abs(vz) * spot.hd;
          const rx = p.x - spot.cx, rz = p.z - spot.cz, aa = rx * ux + rz * uz, ll = rx * vx + rz * vz;
          if (aa < hU + 0.35 && Math.abs(ll) < hV + 0.8) { const sg = ll >= 0 ? 1 : -1, dl = sg * (hV + 1.1) - ll; mdx = vx * dl; mdz = vz * dl; }
        }
        const md = Math.hypot(mdx, mdz) || 0.001;
        // اللفّ (الدجاج): ناعم، يلف بمكانه إذا الهدف وراه
        const want = Math.atan2(mdx, mdz); let da = want - c.g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
        const ang = md > 0.6 ? Math.abs(da) : 0;
        const wantAv = md > 0.6 ? Math.max(-c.turn, Math.min(c.turn, da * 3)) : 0;
        c.av += (wantAv - c.av) * Math.min(1, dt * 7);
        c.g.rotation.y += c.av * dt;
        c.g.rotation.z = 0;
        if (c.turning) { if (ang < 0.3) c.turning = false; } else if (ang > 1.1) c.turning = true;
        const near = Math.min(1, 0.3 + md / 0.9);                                  // يبطّئ قبل الوصول
        const wantV = c.turning ? 0 : spd * near * (0.4 + 0.6 * Math.max(0, 1 - ang / 1.1));   // ويبطّئ بالمنعطفات
        c.v += (wantV - c.v) * Math.min(1, dt * 3.5);
        if (c.v > 0.04) {
          const st = Math.min(md, c.v * dt);
          p.x += mdx / md * st; p.z += mdz / md * st;
          c.ph += dt * c.v * (rig ? 6 : 9); p.y = rig ? 0 : Math.abs(Math.sin(c.ph)) * 0.05; rig?.(dt, true, c.ph);
        } else { p.y = 0; rig?.(dt, false, c.ph); }
      }
      // تباعد: يتجمّع كسرعة دفع ناعمة (مو قفزات) وحجم التباعد يتناسب مع المساحة المتاحة وعدد الحيوانات
      const list = critters[k], n = list.length;
      for (const c of list) { c.px = 0; c.pz = 0; }
      const nv = list.reduce((q, c) => q + (c.hid || c.asleep ? 0 : 1), 0);
      if (nv > 1) {
        const area = Math.max(1, (b.x1 - b.x0) * (b.z1 - b.z0) - (barn ? 2.4 * barn.hw * barn.hd : 0)), fit = 0.8 * Math.sqrt(area / (nv * Math.PI));
        for (let i = 0; i < n; i++) {
          const a = list[i]; if (a.hid || a.asleep) continue;
          for (let j = i + 1; j < n; j++) {
            const o = list[j]; if (o.hid || o.asleep) continue;
            const ta = isTransit(a), to = isTransit(o); if (ta && to) continue;   // الباب ممر واحد بس، فما يصير اثنين بالممر
            const ox = o.g.position.x - a.g.position.x, oz = o.g.position.z - a.g.position.z;
            const min = Math.min(a.rad, fit) + Math.min(o.rad, fit), d2 = ox * ox + oz * oz;
            if (d2 >= min * min) continue;
            const dd = Math.sqrt(d2) || 0.001, sp = Math.min((min - dd) * 1.5, 0.35);   // م/ثانية (ناعم: التجنّب يصير بالتوجيه، هذا بس تصحيح بسيط)
            const nx = d2 > 1e-6 ? ox / dd : Math.cos(i * 2.4), nz = d2 > 1e-6 ? oz / dd : Math.sin(i * 2.4);
            const wa = ta ? 0 : to ? 1 : 0.5, wo = to ? 0 : ta ? 1 : 0.5;   // اللي داخل/طالع من الباب ما ينزاح، الباقين هم اللي يبتعدون عنه
            a.px! -= nx * sp * wa; a.pz! -= nz * sp * wa; o.px! += nx * sp * wo; o.pz! += nz * sp * wo;
          }
        }
      }
      for (const c of list) {
        if (c.hid || c.asleep) { c.vx = 0; c.vz = 0; continue; }
        c.vx = (c.vx ?? 0) + (c.px! - (c.vx ?? 0)) * Math.min(1, dt * 5); c.vz = (c.vz ?? 0) + (c.pz! - (c.vz ?? 0)) * Math.min(1, dt * 5);
        const p = c.g.position; p.x += c.vx * dt; p.z += c.vz * dt;
      }
      if (barn) for (const c of list) {   // الجملون جدران صلبة: ما يدخلون إلا من الباب
        if (c.hid || c.asleep) continue;
        const p = c.g.position, rx = p.x - barn.dx, rz = p.z - barn.dz, along = rx * ux + rz * uz, lat = rx * vx + rz * vz;
        if (c.leaving || (c.sleepGo && c.sleepPh === 1)) {   // داخل/طالع من الباب: ينحصر على محور الباب (ما يلمس الجدار ولا الإطار)
          if (c.leaving || along < 1.4) { const pull = Math.min(1, dt * 6); p.x -= vx * lat * pull; p.z -= vz * lat * pull; }
          if (c.leaving && along > laneA + 1) c.leaving = false;
          continue;
        }
        const m = c.rad + 0.25, ddx = p.x - barn.cx, ddz = p.z - barn.cz, px = barn.hw + m - Math.abs(ddx), pz = barn.hd + m - Math.abs(ddz);
        if (px > 0 && pz > 0) { if (px < pz) p.x += (ddx >= 0 ? 1 : -1) * Math.min(px, 6 * dt + 0.02); else p.z += (ddz >= 0 ? 1 : -1) * Math.min(pz, 6 * dt + 0.02); }
        if (c.sleepGo) continue;   // رايح للباب: يوصل نقطة الانتظار
        // ممر الباب محجوز: أي حيوان ثاني واقف/ماشي فيه ينزاح (للجنب إذا أكو مجال، وإلا لقدّام)
        const zl = barn.dw / 2 + 0.35 + c.rad * 0.6;
        if (along < ZA && along > -0.8 && Math.abs(lat) < zl) {
          const pa = ZA - along, pl = zl - Math.abs(lat), step = 1.6 * dt + 0.005, sg = lat >= 0 ? 1 : -1;
          const nx = p.x + vx * sg * pl, nz = p.z + vz * sg * pl, latOk = nx >= b.x0 && nx <= b.x1 && nz >= b.z0 && nz <= b.z1;
          if (pa <= pl || !latOk) { p.x += ux * Math.min(pa, step); p.z += uz * Math.min(pa, step); }
          else { p.x += vx * sg * Math.min(pl, step); p.z += vz * sg * Math.min(pl, step); }
        }
      }
      if (k === 'coop' && spot) for (const c of list) {   // بيت الدجاج جدران صلبة: ما يدخلون إلا من الباب
        if (c.hid || c.asleep || c.cdoor === 2 || c.cdoor === 3) continue;
        const p = c.g.position, m = c.rad + 0.12, ddx = p.x - spot.cx, ddz = p.z - spot.cz, px = spot.hw + m - Math.abs(ddx), pz = spot.hd + m - Math.abs(ddz);
        if (px > 0 && pz > 0) { if (px < pz) p.x += (ddx >= 0 ? 1 : -1) * Math.min(px, 6 * dt + 0.02); else p.z += (ddz >= 0 ? 1 : -1) * Math.min(pz, 6 * dt + 0.02); }
      }
      for (const c of list) {   // رجّعهم داخل السياج
        c.g.position.x = Math.max(b.x0, Math.min(b.x1, c.g.position.x)); c.g.position.z = Math.max(b.z0, Math.min(b.z1, c.g.position.z));
      }
    }
  };

  // ---------- نقل المباني ----------
  const groups: Record<PlaceKind, THREE.Group> = { house, well: wellG, tank: tankRoot, tower: new THREE.Group() /* وهمي: البرج يتحرك عبر towerCb */, market, rest: new THREE.Group() /* وهمي: الاستراحة تتحرك عبر restCb */, coop: penGroups.coop, goatpen: penGroups.goatpen, cowpen: penGroups.cowpen };
  const footprint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x33ff66, transparent: true, opacity: 0.35, depthWrite: false }));
  footprint.rotation.x = -Math.PI / 2; footprint.position.y = 0.06; footprint.visible = false; scene.add(footprint);
  const clampTarget = (kind: PlaceKind, x: number, z: number) => {
    const e = EXT[kind];
    if (kind === 'market') return {   // السوق برّه الحائط (بين الحائط والرصيف)
      x: THREE.MathUtils.clamp(x, -100 - e.minX, 100 - e.maxX),
      z: THREE.MathUtils.clamp(z, 45.6 - e.minZ, 62.8 - e.maxZ)
    };
    return {
      x: THREE.MathUtils.clamp(x, -FIELD_LIMIT - e.minX, FIELD_LIMIT - e.maxX),
      z: THREE.MathUtils.clamp(z, -FIELD_LIMIT - e.minZ, FIELD_LIMIT - e.maxZ)
    };
  };
  const setPosition = (kind: PlaceKind, x: number, z: number) => {
    anchors[kind].set(x, 0, z);
    if (kind === 'tower') { towerCb?.(x, z); refreshGrass(); return; }
    if (kind === 'rest') { restCb?.(x, z); refreshGrass(); return; }
    groups[kind].position.copy(anchors[kind]);
    if (kind === 'well') { PUMP_POS.set(x + 1.8, 0, z + 1.4); updateTankPipe(); }
    if (kind === 'tank') { TANK_POS.set(x + TANK_LOOK[tankLevel].r - 1.5, 0, z); updateTankPipe(); }
    refreshGrass();
  };

  return {
    get doorOpen() { return doorOpen; },
    toggleDoor() { /* الباب صار أوتوماتيكي */ },
    /** موقع الجربايه (السرير) داخل البيت */
    get bedPos() { return new THREE.Vector3(HOUSE_POS.x - 2.5, 0, HOUSE_POS.z - 2.0); },
    nearBed(x: number, z: number) {
      return houseLevel >= 1 && moving !== 'house' && Math.abs(x - (HOUSE_POS.x - 2.5)) < 1.4 && Math.abs(z - (HOUSE_POS.z - 2.0)) < 0.9;
    },
    nearDoor(x: number, z: number) { return houseLevel >= 1 && Math.hypot(x - HOUSE_POS.x, z - HOUSE_POS.z - 3) < 2.6; },
    inside,
    /** حركة الباب وإخفاء السقف عند الدخول */
    tvPlace,
    update(dt: number, x: number, z: number, sleeping = false) {
      // البوابة: تنفتح لما يقترب اللاعب، وتنسد لما يبتعد
      const gd = Math.hypot(x, z - GATE_Z);
      gateOpen += (((gd < 9 || traffic.gatePed) ? 1 : 0) - gateOpen) * Math.min(1, dt * 3);
      leaves[0].rotation.y = -gateOpen * 1.7; leaves[1].rotation.y = gateOpen * 1.7;
      traffic.update(dt);
      tickWorkers(dt, x, z);
      tickAnimals(dt);
      // الباب أوتوماتيكي: ينفتح عند الاقتراب منه، وينقفل لمن يدخل البيت أو يبتعد
      const dd = Math.hypot(x - HOUSE_POS.x, z - (HOUSE_POS.z + 3));
      doorOpen = houseLevel >= 1 && !sleeping && dd < 2.8 && z > HOUSE_POS.z + 1.4;
      door.rotation.y += ((doorOpen ? Math.PI * 0.55 : 0) - door.rotation.y) * Math.min(1, dt * 8);
      const inHouse = inside(x, z);
      playerInside = inHouse;
      roofMesh.visible = !inHouse;
      if (inHouse !== tvInside) { tvInside = inHouse; if (!inHouse) tvTurn(false); }   // يطلع اللاعب: التلفزيون ينطفي (ويدخل وهو مطفي)
      const tvDist = Math.hypot(x - (HOUSE_POS.x + 0.78), z - (HOUSE_POS.z - 2.065));
      tvShowPanel(inHouse && tvDist < (tvPanelOn ? 1.9 : 1.5));   // تطلع القائمة بس يوصل قدام التلفزيون (وما تختفي بسرعة إذا تحرك شوي)
      if (inHouse) {   // شاشة التلفزيون ونار المدفأة تتحرك فقط لما اللاعب داخل الغرفة
        if (tvPower && !tvLive) { tvClock += dt; if (tvClock > 0.1) { tvClock = 0; drawTv(0.1); } }   // التشويش فقط إذا الفيديو مو شغال
        fireClock += dt;
        const f = Math.max(0, Math.min(1, 0.5 + 0.35 * Math.sin(fireClock * 9) * Math.sin(fireClock * 5.3) + (Math.random() - 0.5) * 0.3));
        fireMat.color.setRGB(1, 0.35 + 0.35 * f, 0.05 + 0.1 * f);
        glowMat.opacity = 0.3 + 0.25 * f;
      }
      L2.visible = houseLevel >= 2; L3.visible = houseLevel >= 3 && !inHouse;
    },
    get houseLevel() { return houseLevel; },
    get houseBuilt() { return houseLevel >= 1; },
    setHouseLevel,
    houseGroup: house,
    /** تطوير السوق (0..4) / البوابة / الحائط (0..3) */
    setEstate(kind: string, lv: number) {
      const n = Math.floor(lv) || 0;
      if (kind === 'tankfence') { fenceLv = n >= 1 ? 1 : 0; buildTank(tankLevel); return; }
      if (kind === 'tower') { towerLv = Math.max(0, Math.min(6, n)); towerLvCb?.(towerLv); return; }
      if (kind === 'coop' || kind === 'goatpen' || kind === 'cowpen') { setPen(kind, n); return; }
      if (kind === 'wall') { setWall(n); return; }
      const v = Math.max(0, Math.min(kind === 'market' ? 4 : 5, n));
      if (kind === 'gate') setGate(v);
    },
    /** اسم السوق على اللوحة */
    get marketName() { return marketName; },
    setMarketName(n: string) { marketName = n.trim().slice(0, 24) || 'سوق المزارع'; setMarket(marketLv); },
    /** يرقّي البيت مستوى واحداً ويعيد التكلفة (0 إذا وصل للحد الأقصى) */
    nextHouseCost() { return houseLevel >= 10 ? 0 : HOUSE_COSTS[houseLevel]; },
    buildHouse() { setHouseLevel(houseLevel + 1); },
    setTankFraction(f: number) { tankFrac = Math.max(0, Math.min(1, f)); fill.scale.y = Math.max(0.001, tankFrac); },
    setTankLabel(liters: number, cap: number, pump: boolean) { drawTankLabel(liters, cap, pump); },
    get tankLevel() { return tankLevel; },
    /** لون الخزان (null = الأصلي) وعلم الدولة (رمز ISO أو null) */
    setTankStyle(color: number | null) { tankColor = color; buildTank(tankLevel); },
    /** يشيل الخزان القديم ويحط الأكبر مكانه (0..3) */
    setTankLevel(lv: number) {
      tankLevel = Math.max(0, Math.min(TANK_LOOK.length - 1, Math.floor(lv) || 0)); buildTank(tankLevel);
      const c = clampTarget('tank', anchors.tank.x, anchors.tank.z); setPosition('tank', c.x, c.z);   // الخزان الأكبر ما يطلع برّه الحدود
    },
    setPumpOn(on: boolean) {
      pumpLightMat.color.set(on ? 0x22cc55 : 0xaa2222);
      pumpLightMat.emissive.set(on ? 0x0a5520 : 0x551111);
    },
    /** هل نقطة بالفضاء (مكان الكاميرا أو خط النظر) داخل جدار/سقف/عائق؟ */
    /** يسجّل عائق إضافي (البرج): y غير معرّف = حركة لاعب، وإذا معرّف = فحص كاميرا */
    setExtraBlock(fn: ((x: number, z: number, r: number, y?: number) => boolean) | null) { extraBlock = fn; },
    camBlocked(x: number, y: number, z: number, r: number) {
      if (extraBlock && moving !== 'tower' && extraBlock(x, z, r, y)) return true;
      for (const b of traffic.blocks) if (y < b.h + .1 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
      for (const o of obstacles) {
        if (o.kind === moving || (o.active && !o.active())) continue;
        if (y < (o.h ?? 3.4) + 0.1 && hit(o, x, z, r)) return true;
      }
      // سقف البيت (يظهر فقط والاعب برّه)
      return houseLevel >= 1 && moving !== 'house' && !playerInside && y > 3.0 && y < 3.6 &&
        Math.abs(x - HOUSE_POS.x) < 4.3 + r && Math.abs(z - HOUSE_POS.z) < 3.3 + r;
    },
    /** هل النقطة فوق رصيف؟ */
    onPaver(x: number, z: number) { return onPaver(x, z); },
    /** هل النقطة فوق الممر الترابي الرئيسي؟ (عرضه 5م، مع هامش صغير لقاعدة النبتة) */
    onTrack(x: number, z: number) { return Math.abs(x) < 2.8 && Math.abs(z) <= 45.5; },
    /** تحديث خلايا الأرصفة حتى يختفي العشب من فوقها */
    setPaverCells(cells: [number, number][]) {
      paverCells = new Set(cells.map(([x, z]) => cellKey(x, z)));
      refreshGrass();
    },
    /** تخطيط تكبير حظيرة مكانها (لكل الحظائر وكل المستويات).
     *  1) الحظيرة تكبر بصفها (نفس العمق) وتنحشر لداخل المزرعة إذا كبرت لحد الحائط.
     *  2) الجارات اللي بنفس الصف تتزحزح جنباً: اللي على يمينها لليمين، واللي على يسارها لليسار؛ وإذا انسدّت جهة تنزاح السلسلة للجهة الثانية.
     *  3) إذا الصف امتلى فعلاً، واحدة من الجارات تنزاح للصف الثاني (قدام الصف، باتجاه المزرعة) بأقرب مكان فاضي.
     *  كل شي يتجنب المحاصيل والبيت والبئر وحدود المزرعة. يرجع { moves } أو { fail } (crops محاصيل / crowded زحمة) */
    planPenGrow(kind: PenKind, lv: number, cropsIn: (x0: number, x1: number, z0: number, z1: number) => boolean):
      { moves: [PenKind, number, number][]; fail?: undefined } | { fail: 'crops' | 'building' | 'crowded'; moves?: undefined } {
      type E = { minX: number; maxX: number; minZ: number; maxZ: number };
      type Rc = { x0: number; x1: number; z0: number; z1: number };
      const M_PEN = 0.6, M_FIX = 0.3, M_STAY = 0.15, LIM = FIELD_LIMIT;
      const dm = penLocal(kind, lv, penRot[kind]), hx = dm.w / 2, hz = dm.d / 2;
      const grown: E = penRot[kind] % 2 === 1 ? { minX: -hz, maxX: hz, minZ: -hx, maxZ: hx } : { minX: -hx, maxX: hx, minZ: -hz, maxZ: hz };   // (hx,hz) محلية: تدور مع الحظيرة
      const built = PEN_KINDS.filter(k => penLv[k] >= 1 || k === kind);
      const ext = {} as Record<PenKind, E>, start = {} as Record<PenKind, [number, number]>, zOf = {} as Record<PenKind, number>;
      const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
      // اتجاه الصف: جنبي (الحظائر بجنب بعض يمين/يسار) أو عمودي (وحدة ورا وحدة من الحائط باتجاه المزرعة).
      // نشتغل بإحداثيات مجرّدة (x = على طول الصف، z = عرض الصف) وبالنهاية نرجّعها للإحداثيات الحقيقية
      const extR = {} as Record<PenKind, E>, startR = {} as Record<PenKind, [number, number]>;
      for (const k of built) { startR[k] = [anchors[k].x, anchors[k].z]; extR[k] = k === kind ? grown : { ...EXT[k] }; }
      let nx = 0, nz = 0;
      for (const k of built) if (k !== kind) {
        const dx0 = startR[k][0] + extR[k].minX, dx1 = startR[k][0] + extR[k].maxX, dz0 = startR[k][1] + extR[k].minZ, dz1 = startR[k][1] + extR[k].maxZ;
        if (dx0 < startR[kind][0] + grown.maxX + 0.6 && dx1 > startR[kind][0] + grown.minX - 0.6) nx++;
        if (dz0 < startR[kind][1] + grown.maxZ + 0.6 && dz1 > startR[kind][1] + grown.minZ - 0.6) nz++;
      }
      const spread = (i: 0 | 1) => { const v = built.map(k => startR[k][i]); return Math.max(...v) - Math.min(...v); };
      const sw = nx !== nz ? nx > nz : spread(1) > spread(0);   // sw = الصف عمودي (يمتد بالـ z)
      const cropsA = (a: number, b: number, c: number, d: number) => sw ? cropsIn(c, d, a, b) : cropsIn(a, b, c, d);
      for (const k of built) {
        const e = extR[k];
        ext[k] = sw ? { minX: e.minZ, maxX: e.maxZ, minZ: e.minX, maxZ: e.maxX } : e;
        start[k] = sw ? [startR[k][1], startR[k][0]] : [startR[k][0], startR[k][1]];
        zOf[k] = clamp(start[k][1], -LIM - ext[k].minZ, LIM - ext[k].maxZ);   // إذا كبرت لحد الحائط تنحشر لداخل المزرعة (نفس الصف تقريباً)
      }
      const fwd = start[kind][1] > 0 ? -1 : 1;   // اتجاه المزرعة (الوسط) = اتجاه الصف الثاني
      const rc = (k: PenKind, x: number, z: number): Rc => ({ x0: x + ext[k].minX, x1: x + ext[k].maxX, z0: z + ext[k].minZ, z1: z + ext[k].maxZ });
      const ov = (a: Rc, b: Rc, m: number) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
      const inField = (r: Rc) => r.x0 >= -LIM - 1e-6 && r.x1 <= LIM + 1e-6 && r.z0 >= -LIM - 1e-6 && r.z1 <= LIM + 1e-6;
      // المباني الثابتة (بيت / بئر وخزان / سوق): ما تتحرك، والحظيرة تنزاح عنها
      const fixed: Rc[] = [];
      for (const f of PLACE_KINDS) {
        if (f === 'market' || isPen(f) || !placed(f) || (f === 'house' && houseLevel < 1)) continue;
        const a = anchors[f], o = EXT[f];
        const fr = { x0: a.x + o.minX, x1: a.x + o.maxX, z0: a.z + o.minZ, z1: a.z + o.maxZ };
        if (f === 'well' || f === 'tank') { fr.x0 -= 2; fr.x1 += 2; fr.z0 -= 2; fr.z1 += 2; }   // حرم البئر والخزان: ممر للاعب
        fixed.push(sw ? { x0: fr.z0, x1: fr.z1, z0: fr.x0, z1: fr.x1 } : fr);
      }
      // صف الحظيرة: كل الحظائر اللي تتقاطع معها بالعمق (مباشرة أو بالسلسلة)
      const zr = (k: PenKind) => [zOf[k] + ext[k].minZ, zOf[k] + ext[k].maxZ];
      const rowSet = [kind];
      for (let ch = true; ch;) {
        ch = false;
        for (const k of built) if (!rowSet.includes(k) && rowSet.some(q => zr(k)[0] < zr(q)[1] + M_PEN && zr(k)[1] > zr(q)[0] - M_PEN)) { rowSet.push(k); ch = true; }
      }
      const outside = built.filter(k => !rowSet.includes(k));
      const trySolve = (useCrops: boolean): Record<PenKind, [number, number]> | null => {
        const crop = (r: Rc) => useCrops && cropsA(r.x0 - 0.3, r.x1 + 0.3, r.z0 - 0.3, r.z1 + 0.3);
        // زحزحة جنبية لمجموعة حظائر بنفس الصف: ترجع x الجديدة لكل وحدة أو null إذا ما كو مجال
        const solveRow = (ks0: PenKind[]): Record<PenKind, number> | null => {
          const ks = [...ks0].sort((x, y) => start[x][0] - start[y][0]);
          const gi = ks.indexOf(kind), n = ks.length;
          const p = {} as Record<PenKind, number>, lo = {} as Record<PenKind, number>, hi = {} as Record<PenKind, number>;
          for (const k of ks) {
            let l = -LIM - ext[k].minX, h = LIM - ext[k].maxX;
            const r = rc(k, start[k][0], zOf[k]), cx = start[k][0] + (ext[k].minX + ext[k].maxX) / 2;
            for (const f of fixed) if (r.z0 < f.z1 + M_FIX && r.z1 > f.z0 - M_FIX) {
              if ((f.x0 + f.x1) / 2 <= cx) l = Math.max(l, f.x1 + M_FIX - ext[k].minX); else h = Math.min(h, f.x0 - M_FIX - ext[k].maxX);
            }
            for (const q of outside) { const f = rc(q, start[q][0], zOf[q]); if (r.z0 < f.z1 + M_PEN && r.z1 > f.z0 - M_PEN) {
              if ((f.x0 + f.x1) / 2 <= cx) l = Math.max(l, f.x1 + M_PEN - ext[k].minX); else h = Math.min(h, f.x0 - M_PEN - ext[k].maxX);
            } }
            if (l > h + 1e-9) return null;
            lo[k] = l; hi[k] = h; p[k] = clamp(start[k][0], l, h);
          }
          const zOv = (a: PenKind, b: PenKind) => { const ra = rc(a, 0, zOf[a]), rb = rc(b, 0, zOf[b]); return ra.z0 < rb.z1 + M_PEN && ra.z1 > rb.z0 - M_PEN; };
          const dd = (a: PenKind, b: PenKind) => ext[a].maxX - ext[b].minX + (a === kind || b === kind ? M_PEN : M_STAY);
          if (gi >= 0) {
            // الحظيرة الكبيرة تدفع جيرانها: اللي على يمينها لليمين، واللي على يسارها لليسار
            for (let i = gi + 1; i < n; i++) for (let j = 0; j < i; j++) if (zOv(ks[j], ks[i])) p[ks[i]] = Math.max(p[ks[i]], p[ks[j]] + dd(ks[j], ks[i]));
            for (let i = gi - 1; i >= 0; i--) for (let j = n - 1; j > i; j--) if (zOv(ks[i], ks[j])) p[ks[i]] = Math.min(p[ks[i]], p[ks[j]] - dd(ks[i], ks[j]));
          }
          // إذا انسدّت جهة (حائط أو مبنى) ترجع الدفعة بالاتجاه المعاكس: السلسلة تنزاح للجهة الثانية
          for (let rep = 0; rep < 3; rep++) {
            for (let i = n - 1; i >= 0; i--) { p[ks[i]] = Math.min(p[ks[i]], hi[ks[i]]); for (let j = i + 1; j < n; j++) if (zOv(ks[i], ks[j])) p[ks[i]] = Math.min(p[ks[i]], p[ks[j]] - dd(ks[i], ks[j])); }
            for (let i = 0; i < n; i++) { p[ks[i]] = Math.max(p[ks[i]], lo[ks[i]]); for (let j = 0; j < i; j++) if (zOv(ks[j], ks[i])) p[ks[i]] = Math.max(p[ks[i]], p[ks[j]] + dd(ks[j], ks[i])); }
          }
          for (let i = 0; i < n; i++) {
            if (p[ks[i]] < lo[ks[i]] - 1e-6 || p[ks[i]] > hi[ks[i]] + 1e-6) return null;
            for (let j = i + 1; j < n; j++) if (zOv(ks[i], ks[j]) && p[ks[j]] - p[ks[i]] < dd(ks[i], ks[j]) - 1e-6) return null;
          }
          for (const k of ks) {
            const moved = Math.abs(p[k] - start[k][0]) > 1e-6 || Math.abs(zOf[k] - start[k][1]) > 1e-6;
            if ((moved || k === kind) && crop(rc(k, p[k], zOf[k]))) return null;
          }
          return p;
        };
        const result = (xs: Record<PenKind, [number, number]>) => { for (const q of outside) xs[q] = [start[q][0], start[q][1]]; return xs; };
        // 1) الصف يكفي: زحزحة جنبية بس
        const base = solveRow(rowSet);
        if (base) { const o = {} as Record<PenKind, [number, number]>; for (const k of rowSet) o[k] = [base[k], zOf[k]]; return result(o); }
        // 2) الصف امتلى: وحدة (أو وحدتين) من الجارات تنزاح للصف الثاني قدام الصف
        const cand = rowSet.filter(k => k !== kind).sort((x, y) => Math.abs(start[y][0] - start[kind][0]) - Math.abs(start[x][0] - start[kind][0]));
        const subsets: PenKind[][] = cand.map(k => [k]);
        for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) subsets.push([cand[i], cand[j]]);
        let best: Record<PenKind, [number, number]> | null = null, bestC = Infinity;
        for (const S of subsets) {
          const keep = rowSet.filter(k => !S.includes(k));
          const px = solveRow(keep); if (!px) continue;
          let cost = 0; const obst: Rc[] = [...fixed];
          let front = fwd > 0 ? -Infinity : Infinity;
          for (const k of keep) { const r = rc(k, px[k], zOf[k]); obst.push(r); cost += Math.abs(px[k] - start[k][0]); front = fwd > 0 ? Math.max(front, r.z1) : Math.min(front, r.z0); }
          for (const q of outside) obst.push(rc(q, start[q][0], zOf[q]));
          const out = {} as Record<PenKind, [number, number]>;
          for (const k of keep) out[k] = [px[k], zOf[k]];
          let ok = true;
          for (const sKind of [...S].sort((x, y) => start[x][0] - start[y][0])) {
            let found: [number, number, number] | null = null;
            for (let zs = 0; zs <= 12 && !found; zs++) {
              const z = fwd > 0 ? front + M_PEN - ext[sKind].minZ + zs : front - M_PEN - ext[sKind].maxZ - zs;
              const xs: [number, number][] = [];
              for (let i = -R4; i <= R4; i++) xs.push([start[sKind][0] + i * 0.25, Math.abs(i) * 0.25]);
              xs.sort((u, v) => u[1] - v[1]);
              for (const [x, dx] of xs) {
                const r = rc(sKind, x, z);
                if (!inField(r)) continue;
                if (obst.some(f => ov(r, f, M_PEN))) continue;
                if (crop(r)) continue;
                found = [x, z, dx + zs]; break;
              }
            }
            if (!found) { ok = false; break; }
            out[sKind] = [found[0], found[1]]; obst.push(rc(sKind, found[0], found[1])); cost += 20 + found[2];
          }
          if (ok && cost < bestC) { bestC = cost; best = out; }
        }
        return best ? result(best) : null;
      };
      const R4 = 360;   // مدى البحث الجنبي بخطوة 0.25م
      const sol = trySolve(true);
      if (!sol) return { fail: trySolve(false) ? 'crops' : 'crowded' };
      const moves: [PenKind, number, number][] = [];
      for (const k of built) if (Math.abs(sol[k][0] - start[k][0]) > 1e-6 || Math.abs(sol[k][1] - start[k][1]) > 1e-6) moves.push(sw ? [k, sol[k][1], sol[k][0]] : [k, sol[k][0], sol[k][1]]);
      return { moves };
    },
    applyPenMoves(moves: [PenKind, number, number][]) { for (const [k, x, z] of moves) setPosition(k, x, z); this.relayoutPens(); },
    /** يعيد بناء كل الحظائر بالأبعاد الموحّدة (بعد التحميل أو التزحزح) */
    /** ثلج نازل؟ الحيوانات تلجأ للسقيفة (والدجاج يدخل بيته) */
    setShelter(v: boolean) { shelter = v; },
    /** تغطية الثلج 0..1: ظلال الحيوانات تختفي على الثلج */
    setSnowCover(v: number) { const o = Math.max(0, 1 - v * 4); setAnimalShadowOpacity(o); setCowShadowOpacity(o); },
    relayoutPens() { for (const k of PEN_KINDS) if (penLv[k] >= 1) buildPen(k, penLv[k]); refreshGrass(); },
    isBlocked(x: number, z: number, r: number) {
      if (extraBlock && moving !== 'tower' && extraBlock(x, z, r)) return true;
      for (const b of traffic.blocks) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
      for (const o of obstacles) {
        if (o.kind === moving || (o.active && !o.active())) continue;
        if (hit(o, x, z, r)) return true;
      }
      return false;
    },

    // ----- نقل المباني -----
    get moving() { return moving; },
    startMove(kind: PlaceKind) { moving = kind; footprint.visible = true; },
    endMove() { moving = null; footprint.visible = false; },
    clampTarget,
    setPenRot,
    /** تحديث لوحات العدد فوق الحظائر: counts/caps حسب اسم الحيوان (chicken/goat/cow) */
    setPenSigns(counts: Record<string, number>, caps: Record<string, number>) {
      for (const a of Object.keys(ANIMAL_PEN) as AnimalKind[]) {
        const ps = penSign[ANIMAL_PEN[a]], n = Math.max(0, Math.floor(counts[a] ?? 0)), cap = Math.max(0, Math.floor(caps[a] ?? 0));
        if (ps.n !== n || ps.cap !== cap) { ps.n = n; ps.cap = cap; drawSign(ANIMAL_PEN[a]); }
      }
    },
    addAnimal, setAnimals, feedPen, nearPen, penCenter,
    /** مكان وقوف العامل قدّام الحظيرة (بره السياج من جهة المزرعة) */
    penSpot(k: PenKind) { const a = anchors[k], e = EXT[k]; return { x: a.x + (e.minX + e.maxX) / 2, z: a.z + e.maxZ + 1.3 }; },
    /** المنتج الجاهز للاستلام بكل حظيرة (0 = ما اكو): بيض بعدد الدجاج، وسطل حليب للماعز والبقر */
    /** مستوى العلف 0..1 لكل حظيرة (-1 = ما يظهر العداد) */
    setPenFeed(c: Record<string, number>) { for (const k of PEN_KINDS) feedLv[k] = k === 'coop' ? -1 : (Number.isFinite(c[k]) ? c[k] : -1); },
    setPenProduce(c: Record<string, number>) { for (const k of PEN_KINDS) prodCount[k] = Math.max(0, Math.floor(c[k] ?? 0)); },
    getPenRots(): Record<string, number> { return { ...penRot }; },
    setPenRots(r: Record<string, number> | undefined) { if (r) for (const k of PEN_KINDS) if (Number.isFinite(r[k])) { penRot[k] = ((Math.round(r[k]) % 4) + 4) % 4; if (penLv[k] >= 1) buildPen(k, penLv[k]); } },
    callTruck: (onLoaded: () => void, px: number, pz: number, spot: number | null) => traffic.call(onLoaded, px, pz, spot),
    get truckBusy() { return traffic.busy; },
    setPosition,
    /** هل يصلح وضع المبنى هنا؟ (لا تداخل مع مبنى آخر ولا مع محاصيل) */
    canPlace(kind: PlaceKind, x: number, z: number, cropsIn: (x0: number, x1: number, z0: number, z1: number) => boolean) {
      return this.placeCheck(kind, x, z, cropsIn).ok;
    },
    /** نفس canPlace بس يرجّع السبب: with = اسم المبنى اللي يتداخل معه، أو 'crops' إذا في محاصيل */
    placeCheck(kind: PlaceKind, x: number, z: number, cropsIn: (x0: number, x1: number, z0: number, z1: number) => boolean): { ok: boolean; with?: PlaceKind | 'crops' } {
      const e = EXT[kind], m = 0.4;
      const r = { x0: x + e.minX, x1: x + e.maxX, z0: z + e.minZ, z1: z + e.maxZ };
      if (kind === 'market') return { ok: marketSpotFree(x, z) };
      for (const k of PLACE_KINDS) {
        if (k === kind || !placed(k)) continue;
        const a = anchors[k], o = EXT[k];
        if (r.x0 < a.x + o.maxX + m && r.x1 > a.x + o.minX - m && r.z0 < a.z + o.maxZ + m && r.z1 > a.z + o.minZ - m) return { ok: false, with: k };
      }
      return cropsIn(r.x0 - 0.5, r.x1 + 0.5, r.z0 - 0.5, r.z1 + 0.5) ? { ok: false, with: 'crops' } : { ok: true };
    },
    showFootprint(kind: PlaceKind, x: number, z: number, ok: boolean) {
      const e = EXT[kind];
      footprint.scale.set(e.maxX - e.minX, e.maxZ - e.minZ, 1);
      footprint.position.set(x + (e.minX + e.maxX) / 2, 0.06, z + (e.minZ + e.maxZ) / 2);
      (footprint.material as THREE.MeshBasicMaterial).color.set(ok ? 0x33ff66 : 0xff3333);
    },
    getPlaces(): Record<PlaceKind, [number, number]> {
      return { house: [HOUSE_POS.x, HOUSE_POS.z], well: [WELL_POS.x, WELL_POS.z], tank: [anchors.tank.x, anchors.tank.z], tower: [anchors.tower.x, anchors.tower.z], market: [MARKET_POS.x, MARKET_POS.z],
        coop: [anchors.coop.x, anchors.coop.z], goatpen: [anchors.goatpen.x, anchors.goatpen.z], cowpen: [anchors.cowpen.x, anchors.cowpen.z], rest: [anchors.rest.x, anchors.rest.z] };
    },
    setPlaces(p: Partial<Record<string, [number, number]>> | undefined) {
      if (!p) return;
      for (const k of PLACE_KINDS) {
        const v = p[k];
        if (k === 'market' && v && (v[1] < 46 || (v[0] === 9.5 && v[1] === 55))) continue;   // حفظ قديم: السوق كان داخل المزرعة، نستعمل المكان الجديد برّه الحائط
        if (v && Number.isFinite(v[0]) && Number.isFinite(v[1])) { const c = clampTarget(k, v[0], v[1]); setPosition(k, c.x, c.z); }
      }
      // حفظ قديم بدون مكان للخزان: يبقى بجنب البئر مثل قبل
      const w = p.well, t = p.tank;
      if (!(t && Number.isFinite(t[0]) && Number.isFinite(t[1])) && w && Number.isFinite(w[0]) && Number.isFinite(w[1])) {
        const c = clampTarget('tank', w[0] + 4, w[1]); setPosition('tank', c.x, c.z);
      }
    },
    /** يربط حركة البرج بنظام القنص؛ ويُستدعى فوراً بمكانه الحالي */
    /** استراحة العامل: تفعيلها (عند الشراء) وربط حركتها بنظام العامل */
    setRestOwned(v: boolean) { restOwned = v; },
    onRestMove(cb: (x: number, z: number) => void) { restCb = cb; cb(anchors.rest.x, anchors.rest.z); },
    onTowerMove(cb: (x: number, z: number) => void) { towerCb = cb; cb(anchors.tower.x, anchors.tower.z); },
    /** يربط مستوى البرج بنظام القنص؛ ويُستدعى فوراً بالمستوى الحالي */
    onTowerLevel(cb: (lv: number) => void) { towerLvCb = cb; cb(towerLv); }
  };
}
export type World = ReturnType<typeof createWorld>;
