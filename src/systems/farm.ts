import * as THREE from 'three';
import { CROPS, type CropType } from '../config';
import type { World } from '../world';
import type { CropSave } from './save';

const PALM_SPACING = 2;   // المسافة بين نخلة ونخلة (متر)
const PLANT_REACH = 1.6;  // مسافة الزراعة أمام اللاعب
const LIMIT = 43.6;   // حتى الحائط (وجهه الداخلي عند 44.75)

const M = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
const mat = {
  leaf: M(0x3b873f), dry: M(0x9b8a4a), soil: M(0x5a4630),
  tomato: M(0xd62828), cucumber: M(0x2f6b2f), eggplant: M(0x4b1d5c),
  trunk: M(0x79502d), palmLeaf: M(0x28613a), date: M(0xb5651d), stem: M(0x547b35)
};
const geo = {
  mound: new THREE.CylinderGeometry(0.7, 0.9, 0.18, 10),
  bush: new THREE.SphereGeometry(0.55, 8, 6),
  stem: new THREE.CylinderGeometry(0.07, 0.12, 0.8, 6),
  fruit: new THREE.SphereGeometry(0.17, 8, 6),
  cuc: new THREE.CapsuleGeometry(0.09, 0.4, 3, 6),
  egg: new THREE.SphereGeometry(0.2, 8, 6),
  trunk: new THREE.CylinderGeometry(0.12, 0.2, 1.8, 7),
  frond: new THREE.ConeGeometry(0.16, 1.5, 4),
  dates: new THREE.SphereGeometry(0.22, 8, 6)
};

interface Crop {
  type: CropType; x: number; z: number;
  growth: number; water: number; harvests: number;
  group: THREE.Group; body: THREE.Group; fruits: THREE.Group; leaves: THREE.Mesh[];
  dry: boolean; lastScale: number;
}

function buildCrop(type: CropType) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const fruits = new THREE.Group();
  const leaves: THREE.Mesh[] = [];
  const mound = new THREE.Mesh(geo.mound, mat.soil); mound.position.y = 0.09; group.add(mound);
  const addLeaf = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); body.add(mesh); leaves.push(mesh); return mesh;
  };
  const addFruit = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); fruits.add(mesh);
  };

  if (type === 'palm') {
    const trunk = new THREE.Mesh(geo.trunk, mat.trunk); trunk.position.y = 0.9; body.add(trunk);
    for (let j = 0; j < 7; j++) {
      const a = (j / 7) * Math.PI * 2;
      const f = addLeaf(geo.frond, mat.palmLeaf, Math.cos(a) * 0.5, 1.9, Math.sin(a) * 0.5);
      f.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); f.scale.set(1.4, 1, 0.4);
    }
    addFruit(geo.dates, mat.date, 0.3, 1.65, 0.1); addFruit(geo.dates, mat.date, -0.25, 1.6, -0.2); addFruit(geo.dates, mat.date, 0, 1.55, 0.3);
  } else {
    const stem = new THREE.Mesh(geo.stem, mat.stem); stem.position.y = 0.4; body.add(stem);
    addLeaf(geo.bush, mat.leaf, 0, 0.9, 0).scale.set(1, type === 'cucumber' ? 0.6 : 0.9, 1);
    if (type === 'tomato') for (let i = 0; i < 5; i++) { const a = i * 1.3; addFruit(geo.fruit, mat.tomato, Math.cos(a) * 0.5, 0.75 + (i % 2) * 0.25, Math.sin(a) * 0.5); }
    if (type === 'cucumber') for (let i = 0; i < 4; i++) { const a = i * 1.6; addFruit(geo.cuc, mat.cucumber, Math.cos(a) * 0.5, 0.55, Math.sin(a) * 0.5, 0, Math.PI / 2 * (i % 2)); }
    if (type === 'eggplant') for (let i = 0; i < 4; i++) { const a = i * 1.6; addFruit(geo.egg, mat.eggplant, Math.cos(a) * 0.45, 0.65, Math.sin(a) * 0.45); }
  }
  body.add(fruits); group.add(body);
  return { group, body, fruits, leaves };
}

export type PlantResult = 'ok' | 'bounds' | 'blocked' | 'occupied';

export class FarmSystems {
  private crops: Crop[] = [];
  constructor(private scene: THREE.Scene, private world: World) {}

  get count() { return this.crops.length; }

  /** هل توجد محاصيل داخل هذا المستطيل؟ (يستعمله نقل المباني) */
  anyIn(x0: number, x1: number, z0: number, z1: number) {
    return this.crops.some(c => c.x > x0 && c.x < x1 && c.z > z0 && c.z < z1);
  }

  private spawn(type: CropType, x: number, z: number, growth: number, water: number, harvests: number) {
    const parts = buildCrop(type);
    parts.group.position.set(x, 0, z);
    this.scene.add(parts.group);
    const crop: Crop = { type, x, z, growth, water, harvests, ...parts, dry: false, lastScale: -1 };
    this.crops.push(crop); this.refresh(crop, true);
  }

  /** زراعة حرّة: النبتة تنزرع بالمكان اللي تواجهه (1.6 م أمامك)، واللاعب هو اللي يتحكم بالمكان.
   *  النخلة: مسافة 2 متر بين نخلة ونخلة، وإذا كانت قريبة من نخلة سابقة تنضبط بنفس الصف تلقائياً. */
  plant(type: CropType, pos: THREE.Vector3, facing: THREE.Vector3): PlantResult {
    if (Math.abs(pos.x) > 44.5 || Math.abs(pos.z) > 44.5) return 'bounds';
    const clampL = (v: number) => Math.max(-LIMIT, Math.min(LIMIT, v));
    let x = clampL(pos.x + facing.x * PLANT_REACH);
    let z = clampL(pos.z + facing.z * PLANT_REACH);

    if (type === 'palm') {
      // ابحث عن أقرب نخلة قريبة حتى نكمّل الصف
      let ref: Crop | null = null, bd = 3.6;
      for (const c of this.crops) {
        if (c.type !== 'palm') continue;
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
    const tooClose = this.crops.some(c => {
      const need = (c.type === 'palm' && type === 'palm') ? PALM_SPACING - 0.05 : 1.1;
      return Math.hypot(c.x - x, c.z - z) < need;
    });
    if (tooClose) return 'occupied';
    this.spawn(type, x, z, 0, 0.6, 0);
    return 'ok';
  }

  update(dt: number) {
    for (const c of this.crops) {
      const def = CROPS[c.type];
      c.water = Math.max(0, c.water - def.thirst * dt);
      if (c.water > 0.02 && c.growth < 1) c.growth = Math.min(1, c.growth + dt / def.growSeconds);
      this.refresh(c, false);
    }
  }

  private refresh(c: Crop, force: boolean) {
    const s = c.type === 'palm' ? 0.25 + 0.75 * c.growth : 0.3 + 0.7 * c.growth;
    if (force || Math.abs(s - c.lastScale) > 0.004) { c.body.scale.setScalar(s); c.lastScale = s; }
    c.fruits.visible = c.growth >= 1;
    const dry = c.water < 0.12;
    if (force || dry !== c.dry) {
      c.dry = dry;
      for (const l of c.leaves) l.material = dry ? mat.dry : (c.type === 'palm' ? mat.palmLeaf : mat.leaf);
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

  /** حصاد الناضج القريب */
  harvest(pos: THREE.Vector3, radius: number) {
    const got: Partial<Record<CropType, number>> = {};
    for (const c of [...this.crops]) {
      if (c.growth < 1 || Math.hypot(c.x - pos.x, c.z - pos.z) > radius) continue;
      const def = CROPS[c.type];
      got[c.type] = (got[c.type] ?? 0) + def.yieldAmount;
      c.harvests++;
      if (c.harvests >= def.maxHarvests) this.remove(c);
      else { c.growth = def.regrowTo; this.refresh(c, true); }
    }
    return got;
  }

  private remove(c: Crop) {
    this.scene.remove(c.group);
    this.crops = this.crops.filter(o => o !== c);
  }

  /** معلومات أقرب نبات للمساعدة في الواجهة */
  nearest(pos: THREE.Vector3, radius: number) {
    let best: Crop | null = null, bd = radius;
    for (const c of this.crops) { const d = Math.hypot(c.x - pos.x, c.z - pos.z); if (d < bd) { bd = d; best = c; } }
    return best ? { type: best.type, growth: best.growth, water: best.water } : null;
  }

  serialize(): CropSave[] {
    return this.crops.map(c => ({ type: c.type, x: c.x, z: c.z, growth: c.growth, water: c.water, harvests: c.harvests }));
  }
  restore(list: CropSave[] | undefined) {
    for (const c of [...this.crops]) this.remove(c);
    for (const s of list ?? []) if (CROPS[s.type]) this.spawn(s.type, s.x, s.z, s.growth, s.water, s.harvests ?? 0);
  }
}
