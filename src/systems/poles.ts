import * as THREE from 'three';
import type { World } from '../world';
import { radialTex } from './lamps';

// ============================================================
//  أعمدة الإنارة القابلة للشراء: يشتريها اللاعب من «الكهرباء والإنارة»،
//  يحدد مكانها ولونها، وتشتغل تلقائياً بالليل مثل بقية الأعمدة.
//  بالضغط على أي عمود تقدر تغيّر لونه أو تنقله أو تحذفه.
// ============================================================

export const POLE_PRICE = 40000;
export const POLE_REFUND = 0.5;
export const POLE_DEFAULT_COLOR = 0x2b2e33;
export const POLE_COLORS: [string, number][] = [
  ['فحمي', 0x2b2e33], ['أسود', 0x111111], ['رمادي', 0x757575], ['فضي', 0xb0b7bd], ['أبيض', 0xf2f2f2],
  ['أحمر', 0xc62828], ['برتقالي', 0xf57c00], ['أصفر', 0xf9d648], ['ذهبي', 0xd4af37], ['نحاسي', 0xb87333],
  ['أخضر', 0x2e7d32], ['زيتي', 0x4f5d2f], ['تركوازي', 0x00acc1], ['أزرق', 0x1e66c8], ['كحلي', 0x14284b],
  ['بنفسجي', 0x6a1b9a], ['وردي', 0xec407a], ['بني', 0x6d4c41]
];

export type PoleSave = { x: number; z: number; r: number; c: number };
export type PoleItem = { x: number; z: number; r: number; c: number; group: THREE.Group; mat: THREE.MeshStandardMaterial };
export type PoleResult = 'ok' | 'bounds' | 'blocked' | 'occupied' | 'crop';

export const POLE_LIMIT = 44.5;
const REACH = 2.0;
const H = 4.8;        // ارتفاع العمود
const ARM = 0.95;     // طول الذراع

export class Poles {
  readonly items: PoleItem[] = [];
  private ghost: PoleItem | null = null;
  private marker: THREE.Mesh;
  private on = 0;
  private bulbMat = new THREE.MeshBasicMaterial({ color: 0x3a3a3a });
  private poolMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.SpriteMaterial;
  private geo = {
    base: new THREE.CylinderGeometry(0.2, 0.25, 0.4, 10),
    shaft: new THREE.CylinderGeometry(0.06, 0.1, H, 10),
    arm: new THREE.BoxGeometry(ARM, 0.08, 0.08),
    head: new THREE.BoxGeometry(0.62, 0.13, 0.3),
    bulb: new THREE.BoxGeometry(0.5, 0.06, 0.22),
    pool: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    hit: new THREE.CylinderGeometry(0.55, 0.55, H, 8)
  };
  private hitMat = new THREE.MeshBasicMaterial({ visible: true, colorWrite: false, depthWrite: false });

  constructor(private scene: THREE.Scene, private world: World) {
    this.marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x44ff66, transparent: true, opacity: 0.5, depthWrite: false }));
    this.marker.visible = false; this.marker.renderOrder = 5; scene.add(this.marker);
    this.poolMat = new THREE.MeshBasicMaterial({
      map: radialTex([[0, 'rgba(255,228,185,1)'], [0.35, 'rgba(255,215,160,0.5)'], [0.7, 'rgba(255,205,140,0.14)'], [1, 'rgba(255,200,120,0)']], 256),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0
    });
    this.haloMat = new THREE.SpriteMaterial({
      map: radialTex([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.45)'], [0.55, 'rgba(255,255,255,0.1)'], [1, 'rgba(255,255,255,0)']], 128),
      color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0
    });
  }

  private build(x: number, z: number, r: number, c: number): PoleItem {
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.35 });
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mt: THREE.Material, px: number, py: number) => {
      const m = new THREE.Mesh(geo, mt); m.position.set(px, py, 0); m.castShadow = false; g.add(m); return m;
    };
    add(this.geo.base, mat, 0, 0.2);
    add(this.geo.shaft, mat, 0, H / 2);
    add(this.geo.arm, mat, ARM / 2, H - 0.06);
    add(this.geo.head, mat, ARM, H - 0.1);
    add(this.geo.bulb, this.bulbMat, ARM, H - 0.18);
    const pool = new THREE.Mesh(this.geo.pool, this.poolMat); pool.position.set(ARM, 0.07, 0); pool.scale.set(11, 1, 11); pool.renderOrder = 2; g.add(pool);
    const halo = new THREE.Sprite(this.haloMat); halo.position.set(ARM, H - 0.3, 0); halo.scale.set(3.4, 3.4, 1); halo.renderOrder = 3; g.add(halo);
    add(this.geo.hit, this.hitMat, 0, H / 2);   // مجسم شفاف أعرض من العمود حتى يسهل الضغط عليه
    const item: PoleItem = { x, z, r, c, group: g, mat };
    this.put(item);
    this.scene.add(g);
    return item;
  }
  private put(it: PoleItem) { it.group.position.set(it.x, 0, it.z); it.group.rotation.y = it.r * Math.PI / 2; }
  private dispose(it: PoleItem) { this.scene.remove(it.group); it.mat.dispose(); }

  addItem(x: number, z: number, r: number, c: number) { const it = this.build(x, z, r & 3, c); this.items.push(it); return it; }

  /** هل النقطة داخل خلية عمود؟ (ممنوع الزراعة تحت العمود) */
  covers(x: number, z: number) { return this.items.some(i => Math.abs(i.x - x) < 0.5 && Math.abs(i.z - z) < 0.5); }

  /** خلية المتر اللي قدام اللاعب (مركزها نص متر) */
  cellAhead(pos: THREE.Vector3, facing: THREE.Vector3) {
    return { x: Math.floor(pos.x + facing.x * REACH) + 0.5, z: Math.floor(pos.z + facing.z * REACH) + 0.5 };
  }

  check(x: number, z: number, ignore: PoleItem | null, cropIn: (x0: number, x1: number, z0: number, z1: number) => boolean): PoleResult {
    if (Math.abs(x) > POLE_LIMIT || Math.abs(z) > POLE_LIMIT) return 'bounds';
    if (this.world.isBlocked(x, z, 0.3) || this.world.inside(x, z)) return 'blocked';
    if (cropIn(x - 0.5, x + 0.5, z - 0.5, z + 0.5)) return 'crop';
    if (this.items.some(i => i !== ignore && Math.abs(i.x - x) < 0.9 && Math.abs(i.z - z) < 0.9)) return 'occupied';
    return 'ok';
  }

  showMarker(x: number, z: number, ok: boolean) {
    this.marker.visible = true; this.marker.position.set(x, 0.05, z); this.marker.scale.set(1.04, 1, 1.04);
    (this.marker.material as THREE.MeshBasicMaterial).color.set(ok ? 0x44ff66 : 0xff4444);
  }
  hideMarker() { this.marker.visible = false; }

  // ---- عمود جديد قيد التحديد (شبه شفاف حتى يتثبت) ----
  beginGhost(x: number, z: number, r: number, c: number) {
    this.endGhost();
    const g = this.build(x, z, r, c); g.mat.transparent = true; g.mat.opacity = 0.78; this.ghost = g; return g;
  }
  endGhost() { if (this.ghost) { this.dispose(this.ghost); this.ghost = null; } this.hideMarker(); }
  /** تثبيت العمود الشبه شفاف كعمود حقيقي */
  commitGhost() {
    const g = this.ghost; if (!g) return null;
    g.mat.transparent = false; g.mat.opacity = 1; g.mat.needsUpdate = true;
    this.items.push(g); this.ghost = null; return g;
  }

  move(it: PoleItem, x: number, z: number, r: number) { it.x = x; it.z = z; it.r = r & 3; this.put(it); }
  setColor(it: PoleItem, c: number) { it.c = c; it.mat.color.setHex(c); }

  pick(ray: THREE.Raycaster): PoleItem | null {
    const hits = ray.intersectObjects(this.items.map(i => i.group), true);
    if (!hits.length) return null;
    let o: THREE.Object3D | null = hits[0].object;
    while (o) { const f = this.items.find(i => i.group === o); if (f) return f; o = o.parent; }
    return null;
  }
  remove(it: PoleItem) {
    this.dispose(it);
    const k = this.items.indexOf(it); if (k >= 0) this.items.splice(k, 1);
  }

  /** تشغيل الإنارة بالليل (on: 0 مطفي .. 1 مشتغل) */
  update(dt: number, on: number) {
    this.on += (on - this.on) * Math.min(1, dt * 2.5);
    const k = this.on;
    this.bulbMat.color.setRGB(0.25 + 0.85 * k, 0.24 + 0.72 * k, 0.22 + 0.45 * k);
    this.poolMat.opacity = 0.2 * k; this.haloMat.opacity = 0.5 * k;
  }

  serialize(): PoleSave[] { return this.items.map(i => ({ x: i.x, z: i.z, r: i.r, c: i.c })); }
  restore(list: PoleSave[] | undefined) {
    for (const i of [...this.items]) this.remove(i);
    for (const s of list ?? []) {
      if (Number.isFinite(s.x) && Number.isFinite(s.z)) this.addItem(s.x, s.z, Math.floor(Number(s.r)) || 0, Number.isFinite(s.c) ? s.c : POLE_DEFAULT_COLOR);
    }
  }
}
