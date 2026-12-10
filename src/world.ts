import * as THREE from 'three';
import { HOUSE_COSTS } from './config';

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number; active?: () => boolean };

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

export const WELL_POS = new THREE.Vector3(-21, 0, -40);
export const PUMP_POS = new THREE.Vector3(-19.2, 0, -38.6);
export const TANK_POS = new THREE.Vector3(-17, 0, -40);
export const HOUSE_POS = new THREE.Vector3(-35, 0, -40);
export const MARKET_POS = new THREE.Vector3(30, 0, 10);

export function createWorld(scene: THREE.Scene) {
  const obstacles: Rect[] = [];
  const block = (x: number, z: number, hw: number, hd: number, active?: () => boolean) =>
    obstacles.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, active });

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
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), soil('#b8a47a', ['#a58f66', '#c9b68c'], 30));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.12; scene.add(outer);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), soil('#8f7446', ['#6f5330', '#a98d5a', '#66753a'], 8));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08; scene.add(ground);

  // خصلات عشب (Instanced حتى ما تثقل الموبايل)
  const bladeGeo = new THREE.ConeGeometry(0.05, 0.45, 3); bladeGeo.translate(0, 0.2, 0);
  const TUFTS = 450, BLADES = 4;
  const grass = new THREE.InstancedMesh(bladeGeo, material(0xffffff), TUFTS * BLADES);
  const g = new THREE.Object3D(), tint = new THREE.Color();
  for (let i = 0; i < TUFTS; i++) {
    let x = 0, z = 0;
    // بعيداً عن الممر والبيت والبئر والنهر
    do { x = rnd() * 86 - 43; z = rnd() * 86 - 43; }
    while (Math.abs(x) < 3 || x > 38.5 || (x < -13 && z < -29));
    tint.set([0x5f7d32, 0x769143, 0x9a9447][i % 3]);
    for (let j = 0; j < BLADES; j++) {
      g.position.set(x + rnd() * 0.3 - 0.15, -0.08, z + rnd() * 0.3 - 0.15);
      g.rotation.set(rnd() * 0.7 - 0.35, rnd() * 3, rnd() * 0.7 - 0.35);
      g.scale.setScalar(0.6 + rnd() * 0.8); g.updateMatrix();
      grass.setMatrixAt(i * BLADES + j, g.matrix); grass.setColorAt(i * BLADES + j, tint);
    }
  }
  scene.add(grass);

  // سياج من الطين (لبن) حول الحقل
  const wallH = 1.2;
  scene.add(box(90, wallH, 0.5, 0xb59a6b, 0, wallH / 2, -45));
  scene.add(box(90, wallH, 0.5, 0xb59a6b, 0, wallH / 2, 45));
  scene.add(box(0.5, wallH, 90, 0xb59a6b, -45, wallH / 2, 0));
  scene.add(box(0.5, wallH, 90, 0xb59a6b, 45, wallH / 2, 0));

  // خطوط الري والممر الترابي
  for (let z = -35; z <= 35; z += 10) scene.add(box(78, 0.025, 0.12, 0x6e6844, 0, 0.01, z));
  const track = new THREE.Mesh(new THREE.PlaneGeometry(5, 90), material(0xb9a27a));
  track.rotation.x = -Math.PI / 2; track.position.set(0, 0.015, 0); scene.add(track);

  // جدول ماء (نهر صغير) على الجهة الشرقية
  const canal = box(2.2, 0.06, 86, 0x3f86a8, 41, 0.02, 0);
  scene.add(canal);
  scene.add(box(0.4, 0.3, 86, 0x8a7550, 39.6, 0.15, 0));
  scene.add(box(0.4, 0.3, 86, 0x8a7550, 42.4, 0.15, 0));

  // ---------- البئر والمضخة والخزان ----------
  const well = cyl(1.1, 1.2, 1.1, 0x8b8d8b, WELL_POS.x, 0.55, WELL_POS.z, 16); scene.add(well);
  scene.add(cyl(0.8, 0.8, 0.08, 0x172d36, WELL_POS.x, 1.12, WELL_POS.z));
  // عارضة وبكرة فوق البئر
  scene.add(box(0.15, 1.8, 0.15, 0x5b3d22, WELL_POS.x - 1.0, 1.9, WELL_POS.z));
  scene.add(box(0.15, 1.8, 0.15, 0x5b3d22, WELL_POS.x + 1.0, 1.9, WELL_POS.z));
  scene.add(box(2.3, 0.15, 0.15, 0x5b3d22, WELL_POS.x, 2.8, WELL_POS.z));
  block(WELL_POS.x, WELL_POS.z, 1.4, 1.4);

  const tank = cyl(1.5, 1.5, 2.7, 0x254d72, TANK_POS.x, 1.35, TANK_POS.z, 20); scene.add(tank);
  scene.add(cyl(1.5, 1.5, 0.12, 0x1b354f, TANK_POS.x, 2.73, TANK_POS.z, 20));
  scene.add(box(2.6, 0.2, 2.6, 0x7a7a74, TANK_POS.x, 0.0, TANK_POS.z)); // قاعدة
  block(TANK_POS.x, TANK_POS.z, 1.7, 1.7);

  // مقياس مستوى الماء على جانب الخزان
  scene.add(box(0.34, 2.3, 0.08, 0x111c26, TANK_POS.x, 1.4, TANK_POS.z + 1.55));
  const fillGeo = new THREE.BoxGeometry(0.22, 2.1, 0.06); fillGeo.translate(0, 1.05, 0);
  const fill = new THREE.Mesh(fillGeo, new THREE.MeshStandardMaterial({ color: 0x4cc3ff, emissive: 0x0a3a5a, roughness: 0.6 }));
  fill.position.set(TANK_POS.x, 0.3, TANK_POS.z + 1.6); fill.scale.y = 0.001; scene.add(fill);

  // المضخة الكهربائية + الأنبوب
  scene.add(box(0.9, 0.8, 0.9, 0x39414a, PUMP_POS.x, 0.4, PUMP_POS.z));
  const pumpLightMat = new THREE.MeshStandardMaterial({ color: 0xaa2222, emissive: 0x551111, roughness: 0.5 });
  const pumpLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), pumpLightMat);
  pumpLight.position.set(PUMP_POS.x, 0.95, PUMP_POS.z); scene.add(pumpLight);
  const pipe = cyl(0.12, 0.12, 4.2, 0x6b6f73, WELL_POS.x + 2, 0.5, WELL_POS.z, 8); pipe.rotation.z = Math.PI / 2; scene.add(pipe);
  const pipe2 = cyl(0.1, 0.1, 1.4, 0x6b6f73, PUMP_POS.x, 0.5, WELL_POS.z + 0.7, 8); pipe2.rotation.x = Math.PI / 2; scene.add(pipe2);
  block(PUMP_POS.x, PUMP_POS.z, 0.6, 0.6);

  // ---------- بستان النخيل (مجسمات مجمّعة Instanced لأداء أفضل) ----------
  const palmSpots: [number, number][] = [];
  for (let i = 0; i < 12; i++) palmSpots.push([-30 + (i % 4) * 9, -28 + Math.floor(i / 4) * 13]);
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.48, 5.5, 8); trunkGeo.translate(0, 2.75, 0);
  const frondGeo = new THREE.ConeGeometry(0.38, 4.2, 5); frondGeo.translate(0, 2.1, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, material(0x79502d), palmSpots.length);
  const FRONDS = 9;
  const fronds = new THREE.InstancedMesh(frondGeo, material(0x28613a), palmSpots.length * FRONDS);
  const d = new THREE.Object3D(); d.rotation.order = 'YXZ';
  palmSpots.forEach(([x, z], i) => {
    d.position.set(x, 0, z); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix);
    for (let j = 0; j < FRONDS; j++) {
      d.position.set(x, 5.3, z);
      d.rotation.set(Math.PI / 2.5 + (j % 3) * 0.12, (j / FRONDS) * Math.PI * 2, 0);
      d.scale.set(1.6, 1, 0.3); d.updateMatrix(); fronds.setMatrixAt(i * FRONDS + j, d.matrix);
    }
    block(x, z, 0.5, 0.5);
  });
  trunks.instanceMatrix.needsUpdate = true; fronds.instanceMatrix.needsUpdate = true;
  scene.add(trunks, fronds);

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
    L1.add(box(3.1, 3.1, 0.25, wall, s * 2.45, 1.55, 2.88));
  }
  L1.add(box(1.8, 0.8, 0.25, wall, 0, 2.7, 2.88));
  L1.add(box(7.6, 0.06, 5.6, 0xa8906c, 0, 0.02, 0));    // أرضية
  L1.add(box(3.2, 0.03, 2.2, 0x8e2f2a, 0, 0.07, -0.4));  // سجادة
  L1.add(box(2.2, 0.35, 1, 0x3d6b52, -2.5, 0.22, -2.1)); // فراش
  L1.add(box(0.7, 0.25, 0.8, 0xe8e2d0, -3.2, 0.52, -2.1));
  const roofMesh = box(8.5, 0.35, 6.5, roof, 0, 3.25, 0); L1.add(roofMesh);
  const door = new THREE.Group(); door.position.set(-0.9, 0, 2.95); L1.add(door);
  door.add(box(1.8, 2.3, 0.1, dark, 0.9, 1.15, 0), box(0.12, 0.12, 0.2, 0xd4a83a, 1.55, 1.15, 0));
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
  L3.add(cyl(0.7, 0.7, 1.2, 0x254d72, -2, 4.3, 0, 12));
  L3.add(box(6, 1.3, 0.3, 0xb59a6b, -4.5 + 0, 0.65, 9)); // سياج أمامي (يسار)
  L3.add(box(6, 1.3, 0.3, 0xb59a6b, 7.5, 0.65, 9));      // سياج أمامي (يمين) والفتحة بالوسط = بوابة
  L3.add(box(0.3, 1.3, 9, 0xb59a6b, -7.5, 0.65, 4.5));
  L3.add(box(0.3, 1.3, 9, 0xb59a6b, 10.5, 0.65, 4.5));
  let houseLevel = 0;
  const hx = HOUSE_POS.x, hz = HOUSE_POS.z;
  const built = () => houseLevel >= 1;
  block(hx, hz - 2.88, 4, 0.12, built);
  for (const s of [-1, 1]) {
    block(hx + s * 3.88, hz, 0.12, 3, built);
    block(hx + s * 2.45, hz + 2.88, 1.55, 0.12, built);
  }
  block(hx, hz + 2.95, 0.9, 0.08, () => built() && !doorOpen);
  block(hx + 6.5, hz, 2.7, 3.2, () => houseLevel >= 2);
  block(hx - 4.5, hz + 9, 3, 0.3, () => houseLevel >= 3);
  block(hx + 7.5, hz + 9, 3, 0.3, () => houseLevel >= 3);
  block(hx - 7.5, hz + 4.5, 0.3, 4.5, () => houseLevel >= 3);
  block(hx + 10.5, hz + 4.5, 0.3, 4.5, () => houseLevel >= 3);
  function setHouseLevel(n: number) {
    houseLevel = Math.max(0, Math.min(3, n));
    L1.visible = houseLevel >= 1; L2.visible = houseLevel >= 2; L3.visible = houseLevel >= 3;
    house.visible = houseLevel >= 1;
  }
  setHouseLevel(0);

  // ---------- السوق ----------
  const market = new THREE.Group(); market.position.copy(MARKET_POS); scene.add(market);
  market.add(box(5, 1, 1.4, 0x7a5a37, 0, 0.5, 0));                     // طاولة
  for (const sx of [-2.4, 2.4]) market.add(cyl(0.1, 0.1, 3, 0x5b3d22, sx, 1.5, -0.6, 8));
  for (let i = 0; i < 6; i++) market.add(box(0.9, 0.12, 2.2, i % 2 ? 0xf2efe6 : 0xb83a2e, -2.2 + i * 0.88, 3.05, -0.1)); // مظلة مخططة
  const crates: [number, number][] = [[0xd62828, -1.6], [0x2f6b2f, -0.5], [0x4b1d5c, 0.6], [0xb5651d, 1.7]];
  for (const [c, x] of crates) {
    market.add(box(0.8, 0.35, 0.8, 0x8a6a40, x, 1.17, 0));
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), material(c)); f.position.set(x, 1.45, 0); f.scale.y = 0.6; market.add(f);
  }
  block(MARKET_POS.x, MARKET_POS.z, 2.7, 0.9);

  const inside = (x: number, z: number) => houseLevel >= 1 && Math.abs(x - hx) < 4 && Math.abs(z - hz) < 3;

  return {
    get doorOpen() { return doorOpen; },
    toggleDoor() { doorOpen = !doorOpen; },
    nearDoor(x: number, z: number) { return houseLevel >= 1 && Math.hypot(x - hx, z - hz - 3) < 2.6; },
    inside,
    /** حركة الباب وإخفاء السقف عند الدخول */
    update(dt: number, x: number, z: number) {
      door.rotation.y += ((doorOpen ? Math.PI * 0.55 : 0) - door.rotation.y) * Math.min(1, dt * 8);
      const inHouse = inside(x, z);
      roofMesh.visible = !inHouse;
      L2.visible = houseLevel >= 2; L3.visible = houseLevel >= 3 && !inHouse;
    },
    get houseLevel() { return houseLevel; },
    get houseBuilt() { return houseLevel >= 1; },
    setHouseLevel,
    /** يرقّي البيت مستوى واحداً ويعيد التكلفة (0 إذا وصل للحد الأقصى) */
    nextHouseCost() { return houseLevel >= 3 ? 0 : HOUSE_COSTS[houseLevel]; },
    buildHouse() { setHouseLevel(houseLevel + 1); },
    setTankFraction(f: number) { fill.scale.y = Math.max(0.001, Math.min(1, f)); },
    setPumpOn(on: boolean) {
      pumpLightMat.color.set(on ? 0x22cc55 : 0xaa2222);
      pumpLightMat.emissive.set(on ? 0x0a5520 : 0x551111);
    },
    isBlocked(x: number, z: number, r: number) {
      for (const o of obstacles) {
        if (o.active && !o.active()) continue;
        if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return true;
      }
      return false;
    }
  };
}
export type World = ReturnType<typeof createWorld>;
