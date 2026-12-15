import * as THREE from 'three';
import { CROPS, isFruitTreeKind, type CropType } from '../config';
import { TANK_POS, type World } from '../world';
import type { CropSave } from './save';
import { buildBloomPlant, setWindTime } from './flowers';
import { buildTree, buildCitrus, setTreeWindTime } from './trees';
import { buildPalm, buildVeg } from './crops';
import { staticOf, requestImpostor, impostorMesh, tickImpostors } from './impostor';
import { getQuality } from './weather';

// ---------- LOD للأشجار (نخيل / حمضيات / أشجار): 0 = كامل (الأقرب فقط) · 1 = خفيف بلا ريح · 2 = impostor ----------
const LOD = ({ low: { near: 2, nearD: 9, midD: 24 }, medium: { near: 4, nearD: 12, midD: 32 }, high: { near: 6, nearD: 16, midD: 42 } } as const)[getQuality()];

const PALM_SPACING = 4;   // المسافة بين نخلة ونخلة (متر) — تكفي لسعف النخلة وهي كبيرة
const PLANT_REACH = 1.6;  // مسافة الزراعة أمام اللاعب
const DRIP_LPS = 2.5;    // لتر/ثانية لكل نخلة بالتنقيط
const LIMIT = 43.6;   // حتى الحائط (وجهه الداخلي عند 44.75)

const isPalm = (t: CropType) => CROPS[t].kind === 'palm';
const isTree = (t: CropType) => CROPS[t].kind === 'tree';
const treeRad = (t: CropType) => { const d = CROPS[t]; return d.kind === 'tree' ? (d.spread ?? 2) : d.kind === 'palm' ? 1.6 : isFruitTreeKind(d.kind) ? 1.1 : 0.75; };
const isBloom = (t: CropType) => { const k = CROPS[t].kind; return k === 'rose' || k === 'flower' || k === 'herb' || k === 'tree'; };
const dripOff = (t: CropType) => CROPS[t].kind === 'tree' ? 1.05 : 0.62;   // بعد القطّارة عن النبتة (الشجرة أبعد عن الجذع)
const colorMats = new Map<number, THREE.MeshStandardMaterial>();
const colorMat = (c: number) => { let m = colorMats.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }); colorMats.set(c, m); } return m; };
// المسافة المطلوبة بين نبتتين
const spacing = (a: CropType, b: CropType) => (isTree(a) || isTree(b)) ? Math.max(2.2, (treeRad(a) + treeRad(b)) * 0.85) : (isPalm(a) && isPalm(b)) ? PALM_SPACING - 0.05 : (isFruitTreeKind(CROPS[a].kind) || isFruitTreeKind(CROPS[b].kind)) ? 2.2 : 1.5;

const M = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
const mat = {
  leaf: M(0x3b873f), dry: M(0x9b8a4a), soil: M(0x5a4630),
  tomato: M(0xd62828), cucumber: M(0x2f6b2f), eggplant: M(0x4b1d5c),
  berm: M(0x7a5a38), pipe: M(0x161616), cap: M(0x2e7d32),
  pool: new THREE.MeshStandardMaterial({ color: 0x3f9fd0, roughness: 0.12, transparent: true, opacity: 0.82, depthWrite: false }),
  drop: new THREE.MeshBasicMaterial({ color: 0x8fd3ff }),
  okMound: M(0x3fae52), badMound: M(0xc23a3a), trunk: M(0x79502d), palmLeaf: M(0x28613a), date: M(0xb5651d), stem: M(0x547b35)
};
mat.dry.side = THREE.DoubleSide; mat.leaf.side = THREE.DoubleSide; mat.palmLeaf.side = THREE.DoubleSide;
const geo = {
  mound: new THREE.CylinderGeometry(0.7, 0.9, 0.18, 10),
  bush: new THREE.SphereGeometry(0.55, 8, 6),
  stem: new THREE.CylinderGeometry(0.07, 0.12, 0.8, 6),
  fruit: new THREE.SphereGeometry(0.17, 8, 6),
  cuc: new THREE.CapsuleGeometry(0.09, 0.4, 3, 6),
  egg: new THREE.SphereGeometry(0.2, 8, 6),
  trunk: new THREE.CylinderGeometry(0.12, 0.2, 1.8, 7),
  ctrunk: new THREE.CylinderGeometry(0.1, 0.16, 1.1, 7),
  canopy: new THREE.SphereGeometry(0.85, 10, 8),
  bloom: new THREE.SphereGeometry(0.13, 8, 6),
  frond: new THREE.ConeGeometry(0.16, 1.5, 4),
  dates: new THREE.SphereGeometry(0.22, 8, 6),
  basinFloor: new THREE.CylinderGeometry(1.3, 1.35, 0.12, 18),
  berm: new THREE.TorusGeometry(1.42, 0.2, 5, 20),
  pool: new THREE.CircleGeometry(1.2, 20),
  drop: new THREE.SphereGeometry(0.05, 6, 5),
  unitCyl: new THREE.CylinderGeometry(1, 1, 1, 6),
  stub: new THREE.CylinderGeometry(0.045, 0.045, 0.3, 6),
  capS: new THREE.SphereGeometry(0.075, 6, 5)
};

export interface Crop {
  type: CropType; x: number; z: number;
  growth: number; fruit: number; water: number; harvests: number;
  pool?: THREE.Mesh; drops?: THREE.Mesh[]; ex: number; ez: number; phase: number; lastPool: number;
  group: THREE.Group; body: THREE.Group; fruits: THREE.Group; leaves: THREE.Mesh[];
  dry: boolean; lastScale: number;
  lod: number; treeLike: boolean; dist: number; parts?: THREE.Mesh[]; imp?: THREE.Mesh;   // مستوى التفاصيل
  gem: number;   // الجواهر اللي اندفعت على هذي النبتة (0 = انشترت بالعملات)
}

function buildCrop(type: CropType) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const fruits = new THREE.Group();
  const leaves: THREE.Mesh[] = [];
  const def = CROPS[type], palmType = def.kind === 'palm';
  const fruitMat = def.color !== undefined ? colorMat(def.color) : undefined;
  const mound = new THREE.Mesh(palmType ? geo.basinFloor : geo.mound, mat.soil); mound.position.y = palmType ? 0.06 : 0.09; group.add(mound);
  let pool: THREE.Mesh | undefined; let drops: THREE.Mesh[] | undefined;
  if (palmType) {
    // حوض النخلة: حافة ترابية دائرية + ماء يتجمع داخله + قطرات التنقيط
    const berm = new THREE.Mesh(geo.berm, mat.berm); berm.rotation.x = Math.PI / 2; berm.position.y = 0.13; berm.scale.set(1, 1, 0.8); group.add(berm);
    pool = new THREE.Mesh(geo.pool, mat.pool); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.14; pool.visible = false; group.add(pool);
  }
  if (!def.decor) drops = [0, 1].map(() => { const d = new THREE.Mesh(geo.drop, mat.drop); d.visible = false; group.add(d); return d; });
  const addLeaf = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); body.add(mesh); leaves.push(mesh); return mesh;
  };
  const addFruit = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); fruits.add(mesh); return mesh;
  };

  if (palmType) {
    // نخلة واقعية (systems/crops.ts): جذع بندوب السعف + تاج سعف ريشي + عذوق تمر بلون الصنف
    try {
      const pm = buildPalm(def);
      body.add(pm.trunk); body.add(pm.fronds); fruits.add(pm.dates); leaves.push(pm.fronds);
    } catch (e) {
      console.warn('farm: فشل بناء النخلة، نستعمل الشكل البسيط', e);
      const trunk = new THREE.Mesh(geo.trunk, mat.trunk); trunk.position.y = 0.9; body.add(trunk);
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2;
        const f = addLeaf(geo.frond, mat.palmLeaf, Math.cos(a) * 0.5, 1.9, Math.sin(a) * 0.5);
        f.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); f.scale.set(1.4, 1, 0.4);
      }
      const dm = fruitMat ?? mat.date;
      addFruit(geo.dates, dm, 0.3, 1.65, 0.1); addFruit(geo.dates, dm, -0.25, 1.6, -0.2); addFruit(geo.dates, dm, 0, 1.55, 0.3);
    }
  } else if (isFruitTreeKind(def.kind)) {
    // شجرة مثمرة واقعية (حمضيات / فواكه) (systems/trees.ts): جذع ملتوي، أغصان متعرجة، أوراق لامعة تتحرك بالريح، وثمار حقيقية معلّقة
    const cm = buildCitrus(def);
    body.add(cm.wood); body.add(cm.leaf); leaves.push(cm.leaf); fruits.add(cm.fruit);
  } else if (def.kind === 'tree') {
    // أشجار كبيرة للزينة (الجهنمية، الجاكراندا، الصفصاف ...): مجسمات واقعية (systems/trees.ts)
    body.add(buildTree(def));
  } else if (def.kind === 'rose' || def.kind === 'flower' || def.kind === 'herb') {
    // ورد وزهور ونباتات عطرية: مجسمات نباتية واقعية (systems/flowers.ts) — مجسم واحد مشترك لكل صنف
    body.add(buildBloomPlant(def));
  } else {
    // خضروات: كل نوع له شكله النباتي الحقيقي (systems/crops.ts)، وإذا فشل نرجع للشكل البسيط
    const vg = buildVeg(def);
    if (vg) {
      if (vg.foliage) { body.add(vg.foliage); leaves.push(vg.foliage); }
      if (vg.prop) body.add(vg.prop);
      if (vg.fruit) fruits.add(vg.fruit);
    } else {
      const stem = new THREE.Mesh(geo.stem, mat.stem); stem.position.y = 0.4; body.add(stem);
      addLeaf(geo.bush, mat.leaf, 0, 0.9, 0).scale.set(1, type === 'cucumber' ? 0.6 : 0.9, 1);
      if (fruitMat && type !== 'tomato' && type !== 'cucumber' && type !== 'eggplant') for (let i = 0; i < 5; i++) { const a = i * 1.3; addFruit(geo.fruit, fruitMat, Math.cos(a) * 0.5, 0.7 + (i % 2) * 0.25, Math.sin(a) * 0.5); }
      if (type === 'tomato') for (let i = 0; i < 5; i++) { const a = i * 1.3; addFruit(geo.fruit, mat.tomato, Math.cos(a) * 0.5, 0.75 + (i % 2) * 0.25, Math.sin(a) * 0.5); }
      if (type === 'cucumber') for (let i = 0; i < 4; i++) { const a = i * 1.6; addFruit(geo.cuc, mat.cucumber, Math.cos(a) * 0.5, 0.55, Math.sin(a) * 0.5, 0, Math.PI / 2 * (i % 2)); }
      if (type === 'eggplant') for (let i = 0; i < 4; i++) { const a = i * 1.6; addFruit(geo.egg, mat.eggplant, Math.cos(a) * 0.45, 0.65, Math.sin(a) * 0.45); }
    }
  }
  body.add(fruits); group.add(body);
  return { group, body, fruits, leaves, pool, drops };
}

export type PlantResult = 'ok' | 'bounds' | 'blocked' | 'occupied' | 'paved';

export class FarmSystems {
  private crops: Crop[] = [];
  private pipes = new THREE.Group();
  private pipesDirty = true;
  private bloomDrops: { m: THREE.Mesh; x: number; z: number; ph: number }[] = [];
  private t = 0;
  private dripOn = false;
  private tankKey = '';
  constructor(private scene: THREE.Scene, private world: World) { scene.add(this.pipes); }

  setDrip(on: boolean) { this.dripOn = on; }
  private viewer = new THREE.Vector3(0, 0, 1e5);
  private lodT = 0;
  /** أقرب شجرة للكاميرا (متر) — يستعملها main.ts لتخفيف الدقة عند الاقتراب */
  nearestTree = 999;
  setViewer(p: THREE.Vector3) { this.viewer = p; }

  private updateLod() {
    const v = this.viewer, list: Crop[] = []; let nearest = 999;
    for (const c of this.crops) {
      if (!c.treeLike) continue;
      c.dist = Math.hypot(c.x - v.x, c.z - v.z); list.push(c);
      if (c.dist < nearest) nearest = c.dist;
    }
    this.nearestTree = nearest;
    list.sort((a, b) => a.dist - b.dist);
    list.forEach((c, i) => {
      const d = c.dist, farAt = c.lod === 2 ? LOD.midD - 3 : LOD.midD, nearAt = c.lod === 0 ? LOD.nearD + 2 : LOD.nearD;
      const want = d > farAt ? 2 : (i < LOD.near && d < nearAt ? 0 : 1);
      if (want !== c.lod) this.setLod(c, want);
    });
  }

  private setLod(c: Crop, want: number) {
    c.parts ??= c.body.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh && !o.userData.impostor);
    let to = want;
    if (to === 2) {
      if (!c.imp) {
        const im = requestImpostor(c.parts.map(p => p.geometry.uuid).join('|'), c.parts);
        if (im?.ready) { c.imp = impostorMesh(im); c.body.add(c.imp); }
      }
      if (!c.imp) to = 1;   // الصورة لسه تنبني: نبقى بالمتوسط وبعدين ننتقل
    }
    if (to === c.lod) return;
    c.lod = to;
    for (const p of c.parts) {
      p.userData.fullMat ??= p.material;
      p.material = to > 0 ? staticOf(p.userData.fullMat) : p.userData.fullMat;   // بدون ريح/SSS/Standard
      p.visible = to < 2;
    }
    if (c.imp) c.imp.visible = to === 2;
    c.fruits.visible = c.fruit >= 1 && to === 0;
  }
  /** معاملات الأدوات: سرعة النمو، وسرعة رجوع ثمر النخيل والحمضيات (1 = بدون أداة) */
  mods = { growth: 1, treeRegrow: 1 };
  get palmCount() { return this.crops.reduce((n, c) => n + (CROPS[c.type].decor ? 0 : 1), 0); }   // كل المزروعات مربوطة بالتنقيط

  /** ري بالتنقيط: كل النخيل المربوطة بالخط تاخذ ماء من الخزان ببطء. يرجع اللترات المستهلكة */
  drip(dt: number, available: number) {
    let used = 0;
    for (const c of this.crops) {
      if (CROPS[c.type].decor || c.water >= 0.99) continue;
      const def = CROPS[c.type];
      const give = Math.min(DRIP_LPS * dt, (1 - c.water) * def.litres, available - used);
      if (give <= 0) break;
      c.water = Math.min(1, c.water + give / def.litres); used += give;
    }
    return used;
  }


  /** صوندا تنقيط الورد والزهور: خرطوم أسود يطلع من الخزان ويمر بكل الورود (أقرب نبتة للأقرب)،
   *  وعند كل نبتة قطّارة خضراء وقطرات ماء تنزل وقت يشتغل التنقيط */
  private buildBloomHose() {
    this.bloomDrops = [];
    const plants = this.crops.filter(c => isBloom(c.type));
    if (!plants.length) return;
    const pts = plants.map(c => new THREE.Vector3(c.x, 0.05, c.z + dripOff(c.type)));   // القطّارة قدّام النبتة
    const up = new THREE.Vector3(0, 1, 0);
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const dir = b.clone().sub(a), len = dir.length(); if (len < 0.01) return;
      const m = new THREE.Mesh(geo.unitCyl, mat.pipe);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(up, dir.normalize());
      m.scale.set(r, len, r); this.pipes.add(m);
    };
    // خرطوم يتعرّج شوي مثل الخرطوم الحقيقي
    const hose = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const d = b.clone().sub(a), len = d.length(), n = Math.max(2, Math.ceil(len / 0.8));
      const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
      let prev = a.clone();
      for (let i = 1; i <= n; i++) {
        const p = a.clone().lerp(b, i / n);
        if (i < n) p.addScaledVector(side, Math.sin(i * 1.7 + a.x) * 0.07);
        seg(prev, p, r); prev = p;
      }
    };
    // قطّارة + قطرات عند كل نبتة
    pts.forEach((p, i) => {
      const stub = new THREE.Mesh(geo.stub, mat.pipe); stub.position.set(p.x, 0.2, p.z); this.pipes.add(stub);
      const cap = new THREE.Mesh(geo.capS, mat.cap); cap.position.set(p.x, 0.36, p.z); this.pipes.add(cap);
      for (let k = 0; k < 2; k++) {
        const m = new THREE.Mesh(geo.drop, mat.drop); m.visible = false; this.pipes.add(m);
        this.bloomDrops.push({ m, x: p.x, z: p.z, ph: (i * 0.37 + k * 0.5) % 1 });
      }
    });
  }

  /** خط التنقيط: أنبوب رئيسي من الخزان + خط أسود بين النخيل + قطّارة داخل حوض كل نخلة */
  private rebuildPipes() {
    this.pipesDirty = false;
    for (const o of [...this.pipes.children]) this.pipes.remove(o);
    this.buildBloomHose();
    const nodes = this.crops.filter(c => !CROPS[c.type].decor || isBloom(c.type));   // كل نبتة وشجرة ووردة على صونده واحدة متصلة
    if (!nodes.length) return;
    nodes.forEach(c => { if (!CROPS[c.type].decor) { c.ex = isPalm(c.type) ? 0.9 : 0.5; c.ez = 0; } });
    const P = nodes.map(c => isBloom(c.type) ? new THREE.Vector3(c.x, 0.07, c.z + dripOff(c.type)) : new THREE.Vector3(c.x + c.ex, 0.07, c.z + c.ez));
    const up = new THREE.Vector3(0, 1, 0);
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const dir = b.clone().sub(a); const len = dir.length(); if (len < 0.01) return;
      const m = new THREE.Mesh(geo.unitCyl, mat.pipe);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(up, dir.normalize());
      m.scale.set(r, len, r); this.pipes.add(m);
    };
    // الأنبوب يعبر تحت الممر الترابي بالنص (ما يبين فوقه)
    const EDGE = 2.9, atX = (a: THREE.Vector3, b: THREE.Vector3, x: number) => a.clone().lerp(b, (x - a.x) / (b.x - a.x));
    const link = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      if (a.x * b.x < 0) {
        if (Math.abs(a.x) > EDGE) seg(a, atX(a, b, Math.sign(a.x) * EDGE), r);
        if (Math.abs(b.x) > EDGE) seg(atX(a, b, Math.sign(b.x) * EDGE), b, r);
      } else seg(a, b, r);
    };
    // شجرة واحدة متصلة (أقرب نبتة تلو الأخرى) تبدأ من الخزان بأنبوب رئيسي واحد
    const T = new THREE.Vector3(TANK_POS.x, 0.06, TANK_POS.z);
    const inTree = nodes.map(() => false), dist = nodes.map((_, i) => Math.abs(P[i].x - T.x) + Math.abs(P[i].z - T.z)), from = nodes.map(() => -1);
    for (let n = 0; n < nodes.length; n++) {
      let b = -1; for (let i = 0; i < nodes.length; i++) if (!inTree[i] && (b < 0 || dist[i] < dist[b])) b = i;
      inTree[b] = true;
      if (n === 0) { const corner = new THREE.Vector3(P[b].x, 0.06, T.z); link(T, corner, 0.055); link(corner, new THREE.Vector3(P[b].x, 0.06, P[b].z), 0.055); dist.fill(Infinity); }
      else link(P[from[b]], P[b], 0.04);
      for (let j = 0; j < nodes.length; j++) if (!inTree[j]) { const d = P[b].distanceTo(P[j]); if (d < dist[j]) { dist[j] = d; from[j] = b; } }
    }
    // قطّارة عند كل نبتة وشجرة (الورد إلها قطّاراتها بالأعلى)
    nodes.forEach((c, i) => {
      if (isBloom(c.type)) return;
      const stub = new THREE.Mesh(geo.stub, mat.pipe); stub.position.set(P[i].x, 0.22, P[i].z); this.pipes.add(stub);
      const cap = new THREE.Mesh(geo.capS, mat.cap); cap.position.set(P[i].x, 0.38, P[i].z); this.pipes.add(cap);
    });
  }

  /** يُربط من main: هل النقطة فوق رصيف/بلاط؟ (ممنوع الزراعة فوق الأرصفة) */
  paved: (x: number, z: number) => boolean = () => false;

  get count() { return this.crops.length; }

  /** هل توجد محاصيل داخل هذا المستطيل؟ (يستعمله نقل المباني) */
  anyIn(x0: number, x1: number, z0: number, z1: number) {
    return this.crops.some(c => c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1);
  }

  private spawn(type: CropType, x: number, z: number, growth: number, water: number, harvests: number, fruit = growth >= 1 ? 1 : 0, gem = 0) {
    if (CROPS[type].decor) { growth = 1; water = 1; fruit = 1; }   // الورد للزينة: يطلع كامل فوراً
    const parts = buildCrop(type);
    parts.group.position.set(x, 0, z);
    this.scene.add(parts.group);
    const kd = CROPS[type].kind;
    const crop: Crop = { type, x, z, growth, fruit, water, harvests, ...parts, dry: false, gem, lastScale: -1, lod: 0, dist: 999, treeLike: kd === 'palm' || kd === 'tree' || isFruitTreeKind(kd), ex: 0, ez: 0.9, phase: Math.random(), lastPool: -1 };
    this.crops.push(crop); this.pipesDirty = true; this.refresh(crop, true);
  }

  /** زراعة حرّة: النبتة تنزرع بالمكان اللي تواجهه (1.6 م أمامك)، واللاعب هو اللي يتحكم بالمكان.
   *  النخلة: مسافة 2 متر بين نخلة ونخلة، وإذا كانت قريبة من نخلة سابقة تنضبط بنفس الصف تلقائياً. */
  plant(type: CropType, pos: THREE.Vector3, facing: THREE.Vector3, gem = 0): PlantResult {
    if (Math.abs(pos.x) > 44.5 || Math.abs(pos.z) > 44.5) return 'bounds';
    const clampL = (v: number) => Math.max(-LIMIT, Math.min(LIMIT, v));
    let x = clampL(pos.x + facing.x * PLANT_REACH);
    let z = clampL(pos.z + facing.z * PLANT_REACH);

    if (isPalm(type)) {
      // ابحث عن أقرب نخلة قريبة حتى نكمّل الصف
      let ref: Crop | null = null, bd = 3.6;
      for (const c of this.crops) {
        if (!isPalm(c.type)) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < bd) { bd = d; ref = c; }
      }
      if (ref) {
        const dx = x - ref.x, dz = z - ref.z;
        // الصف يمتد على المحور الأقرب لاتجاه اللاعب (أفقي أو عمودي)
        if (Math.abs(dx) >= Math.abs(dz)) { z = ref.z; x = ref.x + (dx >= 0 ? 1 : -1) * PALM_SPACING; }
        else { x = ref.x; z = ref.z + (dz >= 0 ? 1 : -1) * PALM_SPACING; }
        x = clampL(x); z = clampL(z);
      }
    }
    if (this.world.isBlocked(x, z, 0.8)) return 'blocked';
    if (this.paved(x, z)) return 'paved';
    const tooClose = this.crops.some(c => {
      return Math.hypot(c.x - x, c.z - z) < spacing(c.type, type);
    });
    if (tooClose) return 'occupied';
    this.spawn(type, x, z, 0, 0.6, 0, 0, gem);
    return 'ok';
  }

  /** هل في نبتة تمنع الحركة إلى (x,z)؟ (يستعمل في المشي التلقائي فقط؛ يسمح بالابتعاد إذا أنت قريب) */
  blockedAt(x: number, z: number, fromX: number, fromZ: number) {
    return this.crops.some(c => {
      const r = isTree(c.type) ? 0.7 : (isPalm(c.type) || isFruitTreeKind(CROPS[c.type].kind)) ? 0.9 : 0.75;
      const dn = Math.hypot(c.x - x, c.z - z);
      return dn < r && dn < Math.hypot(c.x - fromX, c.z - fromZ);
    });
  }

  // ---------- نقل نبتة بعد الزراعة ----------
  /** أقرب نبتة للاعب (للنقل) */
  nearestCrop(pos: THREE.Vector3, radius: number): Crop | null {
    let best: Crop | null = null, bd = radius;
    for (const c of this.crops) { const d = Math.hypot(c.x - pos.x, c.z - pos.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  /** تحريك النبتة (مع التصاق خفيف بصف النخيل الموجود) */
  moveCrop(c: Crop, x: number, z: number) {
    const clampL = (v: number) => Math.max(-LIMIT, Math.min(LIMIT, v));
    x = clampL(x); z = clampL(z);
    if (isPalm(c.type)) {
      for (const o of this.crops) {
        if (o === c || !isPalm(o.type)) continue;
        if (Math.abs(o.x - x) < 0.6) x = o.x;
        if (Math.abs(o.z - z) < 0.6) z = o.z;
      }
    }
    c.x = x; c.z = z; c.group.position.set(x, 0, z);
    const ok = this.canPlaceCrop(c);
    (c.group.children[0] as THREE.Mesh).material = ok ? mat.okMound : mat.badMound;
    return ok;
  }
  canPlaceCrop(c: Crop) {
    if (Math.abs(c.x) > LIMIT + 0.01 || Math.abs(c.z) > LIMIT + 0.01) return false;
    if (this.world.isBlocked(c.x, c.z, 0.8)) return false;
    if (this.paved(c.x, c.z)) return false;
    return !this.crops.some(o => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < spacing(o.type, c.type));
  }
  /** إنهاء النقل: يرجع لون التراب الطبيعي */
  finishMove(c: Crop) { (c.group.children[0] as THREE.Mesh).material = mat.soil; this.pipesDirty = true; }
  restoreCrop(c: Crop, x: number, z: number) { c.x = x; c.z = z; c.group.position.set(x, 0, z); this.finishMove(c); }

  update(dt: number) {
    this.t += dt;
    setWindTime(this.t); setTreeWindTime(this.t);
    this.lodT -= dt;
    if (this.lodT <= 0) { this.lodT = 0.2; this.updateLod(); }   // 5 مرات بالثانية تكفي
    tickImpostors(5);   // بناء صور الـ impostor تدريجياً (5ms بالفريم كحد أقصى)
    const key = `${TANK_POS.x},${TANK_POS.z}`;
    if (key !== this.tankKey) { this.tankKey = key; this.pipesDirty = true; }
    if (this.pipesDirty) this.rebuildPipes();
    for (const d of this.bloomDrops) {   // قطرات صوندا الورد
      d.m.visible = this.dripOn;
      if (!this.dripOn) continue;
      const p = (this.t * 1.4 + d.ph) % 1;
      d.m.position.set(d.x, 0.33 - 0.28 * p * p, d.z); d.m.scale.setScalar(1 - 0.25 * p);
    }
    for (const c of this.crops) {
      if (c.drops) {
        const active = this.dripOn && c.water < 0.985;
        c.drops.forEach((d, k) => {
          d.visible = active;
          if (!active) return;
          const p = (this.t * 1.4 + c.phase + k * 0.5) % 1;
          d.position.set(c.ex, 0.33 - 0.19 * p * p, c.ez);
          d.scale.setScalar(1 - 0.25 * p);
        });
      }
      const def = CROPS[c.type];
      if (def.decor && def.kind === 'tree') continue;   // الأشجار الكبيرة: الريح تحركها بالشيدر
      if (def.decor) {   // الزينة: ما تعطش ولا تنمو ولا تثمر، بس تتمايل بالنسيم (ميلان ناعم للنبتة كاملة)
        c.body.rotation.z = Math.sin(this.t * 1.3 + c.x * 0.28 + c.z * 0.21) * 0.035;
        c.body.rotation.x = Math.sin(this.t * 1.1 + c.z * 0.31 + 1.2) * 0.025;
        continue;
      }
      c.water = Math.max(0, c.water - def.thirst * dt);
      if (c.water > 0.02) {
        if (c.growth < 1) {
          c.growth = Math.min(1, c.growth + dt * this.mods.growth / def.growSeconds);
          if (c.growth >= 1 && c.harvests === 0) c.fruit = 1;   // أول نضج
        } else if (c.fruit < 1) c.fruit = Math.min(1, c.fruit + dt * (isPalm(c.type) || isFruitTreeKind(def.kind) ? this.mods.treeRegrow : 1) / def.fruitSeconds);  // الثمر يرجع والنبات بحجمه
      }
      this.refresh(c, false);
    }
  }

  private refresh(c: Crop, force: boolean) {
    const s = isPalm(c.type) ? 0.25 + 0.75 * c.growth : 0.3 + 0.7 * c.growth;
    if (force || Math.abs(s - c.lastScale) > 0.004) { c.body.scale.setScalar(s); c.lastScale = s; }
    c.fruits.visible = c.fruit >= 1 && c.lod === 0;
    if (c.pool) {
      const vis = c.water > 0.12; c.pool.visible = vis;
      if (vis) { const sc = 0.3 + 0.7 * Math.min(1, c.water); if (force || Math.abs(sc - c.lastPool) > 0.01) { c.pool.scale.set(sc, sc, 1); c.lastPool = sc; } }
    }
    const dry = c.water < 0.12;
    if (force || dry !== c.dry) {
      c.dry = dry;
      for (const l of c.leaves) {
        const full = dry ? mat.dry : (l.userData.mat ?? (isPalm(c.type) ? mat.palmLeaf : mat.leaf));
        l.userData.fullMat = full; l.material = c.lod > 0 ? staticOf(full) : full;
      }
    }
  }

  /** ري المحاصيل القريبة بما يتوفر من ماء الخزان */
  irrigate(pos: THREE.Vector3, radius: number, availableLitres: number) {
    let used = 0, count = 0;
    for (const c of this.crops) {
      if (Math.hypot(c.x - pos.x, c.z - pos.z) > radius) continue;
      const def = CROPS[c.type];
      const need = (1 - c.water) * def.litres;
      if (need < 1) continue;
      const give = Math.min(need, availableLitres - used);
      if (give < 1) break;
      c.water = Math.min(1, c.water + give / def.litres); used += give; count++;
      this.refresh(c, false);
    }
    return { litres: Math.round(used), count };
  }

  /** سقي كل المزروعات فوراً (يُستخدم من جواهر المزرعة) */
  waterAll() {
    let count = 0;
    for (const c of this.crops) {
      if (CROPS[c.type].decor || c.water >= 0.99) continue;
      c.water = 1; count++; this.refresh(c, false);
    }
    return count;
  }

  /** حصاد الناضج القريب */
  harvest(pos: THREE.Vector3, radius: number) {
    const got: Partial<Record<CropType, number>> = {};
    for (const c of [...this.crops]) {
      if (c.fruit < 1 || Math.hypot(c.x - pos.x, c.z - pos.z) > radius) continue;
      const def = CROPS[c.type];
      if (def.decor) continue;   // الورد للزينة فقط، ما ينحصد
      got[c.type] = (got[c.type] ?? 0) + def.yieldAmount;
      c.harvests++;
      if (c.harvests >= def.maxHarvests) this.remove(c);
      else { c.fruit = 0; this.refresh(c, true); }   // ناخذ الثمر فقط، النبات يبقى بنفس طوله
    }
    return got;
  }

  private remove(c: Crop) {
    this.scene.remove(c.group);
    this.crops = this.crops.filter(o => o !== c); this.pipesDirty = true;
  }

  // ---------- تعديل نبتة: اختيار بالضغط / حذف / تبديل ----------
  /** أي نبتة ضربها الشعاع (لمسة اللاعب على الشاشة) */
  pick(ray: THREE.Raycaster): Crop | null {
    let best: Crop | null = null, bd = Infinity;
    for (const c of this.crops) {
      const h = ray.intersectObject(c.group, true);
      if (h.length && h[0].distance < bd) { bd = h[0].distance; best = c; }
    }
    return best;
  }
  removeCrop(c: Crop) { this.remove(c); }
  /** هل الصنف الجديد يكفيه المكان (المسافة عن النباتات المجاورة)؟ */
  canReplace(c: Crop, type: CropType) {
    return !this.crops.some(o => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < spacing(o.type, type));
  }
  /** تبديل الصنف بنفس المكان (يبدأ من الصفر) */
  replaceCrop(c: Crop, type: CropType, gem = 0) {
    const { x, z } = c;
    this.remove(c);
    this.spawn(type, x, z, 0, 0.6, 0, 0, gem);
  }

  /** معلومات أقرب نبات للمساعدة في الواجهة */
  nearest(pos: THREE.Vector3, radius: number) {
    let best: Crop | null = null, bd = radius;
    for (const c of this.crops) { const d = Math.hypot(c.x - pos.x, c.z - pos.z); if (d < bd) { bd = d; best = c; } }
    return best ? { type: best.type, growth: best.growth, fruit: best.fruit, water: best.water } : null;
  }

  /** عدد النباتات اللي تحقق شرط معيّن (يُستخدم لحدود الزراعة) */
  countWhere(fn: (c: Crop) => boolean): number { let n = 0; for (const c of this.crops) if (fn(c)) n++; return n; }

  serialize(): CropSave[] {
    return this.crops.map(c => ({ type: c.type, x: c.x, z: c.z, growth: c.growth, fruit: c.fruit, water: c.water, harvests: c.harvests, gem: c.gem || undefined }));
  }
  restore(list: CropSave[] | undefined) {
    for (const c of [...this.crops]) this.remove(c);
    for (const s of list ?? []) if (CROPS[s.type]) this.spawn(s.type, s.x, s.z, s.growth, s.water, s.harvests ?? 0, s.fruit, Math.max(0, Number(s.gem) || 0));
  }
}
