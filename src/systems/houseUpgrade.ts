// تطوير البيت: المستويات 4..10 + ورشة العمال أثناء البناء
import * as THREE from 'three';
import { HOUSE_POS } from '../world';

const mats = new Map<number, THREE.MeshStandardMaterial>();
const mat = (c: number) => mats.get(c) ?? mats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: .85 })).get(c)!;
function add(p: THREE.Object3D, geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); p.add(m); return m;
}
const box = (p: THREE.Object3D, w: number, h: number, d: number, c: number, x: number, y: number, z: number) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z);
const cyl = (p: THREE.Object3D, r: number, h: number, c: number, x: number, y: number, z: number) => add(p, new THREE.CylinderGeometry(r, r, h, 12), c, x, y, z);
const clear = (g: THREE.Group) => { for (const c of [...g.children]) { g.remove(c); c.traverse(o => (o as THREE.Mesh).geometry?.dispose()); } };

type Worker = { g: THREE.Group; arm: THREE.Group; legs: THREE.Mesh[]; walk?: [number, number, number]; phase: number };
function worker(p: THREE.Object3D, x: number, y: number, z: number, vest: number, phase: number): Worker {
  const g = new THREE.Group(); g.position.set(x, y, z); p.add(g);
  const legs = [-.13, .13].map(s => box(g, .18, .7, .2, 0x34465c, s, .35, 0));
  box(g, .52, .65, .3, vest, 0, 1.03, 0);
  box(g, .54, .08, .32, 0xe8e8e8, 0, 1.0, 0);
  add(g, new THREE.SphereGeometry(.19, 10, 8), 0xb98562, 0, 1.53, 0);
  add(g, new THREE.SphereGeometry(.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xf5c518, 0, 1.6, 0);
  box(g, .13, .55, .13, vest, -.34, 1.05, 0);
  const arm = new THREE.Group(); arm.position.set(.34, 1.3, 0); g.add(arm);
  box(arm, .13, .55, .13, vest, 0, -.25, 0);
  box(arm, .07, .07, .4, 0x5b3d22, 0, -.52, .15);   // مطرقة
  box(arm, .22, .14, .14, 0x555b61, 0, -.52, .36);
  return { g, arm, legs, phase };
}

export class HouseUpgrade {
  private extra = new THREE.Group();   // الطوابق والإضافات
  private upper = new THREE.Group();   // يختفي لمن اللاعب جوّه
  private yard = new THREE.Group();
  private site = new THREE.Group();    // ورشة البناء
  private workers: Worker[] = [];
  private mixer: THREE.Object3D | null = null;
  private rising: THREE.Mesh[] = [];
  private level = 0; private target = 0; private top = 0; private t = 0;
  private inside = false;

  constructor(scene: THREE.Scene) { this.extra.add(this.upper, this.yard); scene.add(this.extra, this.site); }

  setLevel(lv: number, house?: THREE.Object3D) {
    this.level = lv; clear(this.upper); clear(this.yard); this.top = 0;
    const u = this.upper, y = this.yard;
    const wall = lv >= 10 ? 0xf4ead0 : lv >= 6 ? 0xeeeae0 : 0xd2bc96;
    const trim = lv >= 10 ? 0xd4af37 : lv >= 6 ? 0x7a5a3a : 0x8b765e;
    const floor = (w: number, x: number, base: number) => {
      box(u, w, 2.8, 6, wall, x, base + 1.4, 0);
      box(u, w + .5, .25, 6.5, trim, x, base + 2.9, 0);
      for (let wx = x - w / 2 + 1.3; wx < x + w / 2 - .6; wx += 2.4) {
        box(u, 1.2, 1.4, .08, trim, wx, base + 1.4, 3.03);
        box(u, 1, 1.2, .1, 0x6aa6c4, wx, base + 1.4, 3.05);
      }
      this.top = base + 3;
    };
    if (lv >= 4) floor(lv >= 5 ? 13.2 : 8, lv >= 5 ? 2.4 : 0, 3.42);
    if (lv >= 5) {   // بلكونة
      box(u, 6, .15, 1.2, trim, 0, 3.5, 3.6);
      box(u, 6, .1, .08, 0x24262a, 0, 4.4, 4.15);
      for (let x = -3; x <= 3; x += .5) box(u, .06, .85, .06, 0x24262a, x, 3.97, 4.15);
    }
    if (lv >= 7) {   // أعمدة المدخل + نخيل الحديقة
      for (const x of [-1.8, 1.8]) cyl(y, .22, 3.2, 0xf4f1ea, x, 1.6, 5.7);
      box(y, 4.4, .3, .6, trim, 0, 3.3, 5.7);
      for (const x of [-6.3, 6, 10.5]) {
        cyl(y, .18, 3.6, 0x6b4a2b, x, 1.8, 7.6);
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.Group(); leaf.position.set(x, 3.6, 7.6); leaf.rotation.y = i * Math.PI / 3; y.add(leaf);
          box(leaf, 1.5, .07, .3, 0x3f7a32, .7, -.1, 0).rotation.z = -.35;
        }
      }
    }
    if (lv >= 8) floor(9, .5, this.top);
    if (lv >= 9) {   // نافورة بالحوش
      cyl(y, 1.4, .4, 0xd8d3c4, 8.8, .2, 5.8); cyl(y, 1.2, .06, 0x3fb4e6, 8.8, .43, 5.8);
      cyl(y, .14, 1.1, 0xd8d3c4, 8.8, .9, 5.8); cyl(y, .55, .12, 0x3fb4e6, 8.8, 1.45, 5.8);
    }
    if (lv >= 10) {  // الفيلا الفخمة: قبة وأبراج وبوابة ذهبية
      const dome = (r: number, x: number, h: number, z: number) => {
        add(u, new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xd4af37, x, h, z);
        cyl(u, .05, .8, 0xd4af37, x, h + r + .3, z);
      };
      dome(2, .5, this.top, 0);
      for (const x of [-4.4, 9.2]) { cyl(u, .75, this.top - 1.9, wall, x, (this.top + 1.9) / 2 + 1, 2.4); dome(.9, x, this.top + 1, 2.4); }
      for (const x of [-1.6, 4.6]) { box(y, .6, 2.6, .6, 0xf4ead0, x, 1.3, 9); add(y, new THREE.SphereGeometry(.3, 10, 8), 0xd4af37, x, 2.85, 9); }
      box(y, 11, .12, .38, 0xd4af37, 6.5, 1.36, 9);
    }
    // لون الطابق الأرضي يتبدل مع الفخامة
    house?.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.userData.orig ??= m.material;
      const c = (m.userData.orig as THREE.MeshStandardMaterial).color.getHex();
      m.material = lv >= 6 && (c === 0xc9b18a || c === 0xd2bc96) ? mat(wall) : m.userData.orig;
    });
  }

  /** target = المستوى قيد البناء، أو 0 إذا ماكو بناء */
  setBuilding(target: number) {
    if (target === this.target) return;
    this.target = target; clear(this.site); this.workers = []; this.rising = []; this.mixer = null;
    if (!target) return;
    const s = this.site, h = Math.max(3.4, this.top + (target >= 4 ? 2.8 : 0));
    // سكلة (سقالة) على الجهة الغربية
    for (const x of [-5.5, -4.4]) for (const z of [-2.6, 0, 2.6]) cyl(s, .06, h, 0x6f7478, x, h / 2, z);
    for (let y = 1.6; y < h; y += 1.8) box(s, 1.3, .1, 5.4, 0x9a7440, -4.95, y, 0);
    // طابوق ورمل وجبالة
    for (let i = 0; i < 18; i++) box(s, .5, .22, .28, 0xb5643c, 2.6 + (i % 3) * .55, .12 + Math.floor(i / 6) * .24, 7 + Math.floor(i / 3) % 2 * .35);
    add(s, new THREE.ConeGeometry(1, .8, 14), 0xc9a86a, -3.6, .4, 7.3);
    const mix = cyl(s, .5, .8, 0xe07a1f, -1.6, .85, 7.2); mix.rotation.z = .7; this.mixer = mix;
    box(s, .9, .3, .7, 0x39414a, -1.6, .2, 7.2);
    if (target === 1) {   // أساس أول بيت: الحيطان تعلى حسب نسبة الإنجاز
      this.rising = [[0, -2.88, 8, .25], [-3.88, 0, .25, 6], [3.88, 0, .25, 6], [-2.65, 2.88, 2.7, .25], [2.65, 2.88, 2.7, .25]]
        .map(([x, z, w, d]) => box(s, w, 3.1, d, 0xb5643c, x, 0, z));
    }
    const a = worker(s, -4.95, 1.65, -1.2, 0xff6a13, 0); a.g.rotation.y = Math.PI / 2;
    const b = worker(s, -2.6, 0, 6.6, 0x9acd32, 2); b.g.rotation.y = 2.5;
    const c = worker(s, 0, 0, 6.2, 0xff6a13, 1); c.walk = [-1, 2.4, 6.2]; box(c.g, .5, .22, .28, 0xb5643c, 0, 1.05, .32);
    const d = worker(s, 5.2, 0, 4.6, 0x2f7fd1, 3); d.g.rotation.y = -2.2;
    this.workers = [a, b, c, d];
    if (target >= 6) { const e = worker(s, -4.95, 3.45, 1.4, 0x9acd32, 4); e.g.rotation.y = Math.PI / 2; if (h > 4) this.workers.push(e); else s.remove(e.g); }
  }

  update(dt: number, progress: number, inside: boolean) {
    this.t += dt; this.inside = inside;
    this.extra.position.copy(HOUSE_POS); this.site.position.copy(HOUSE_POS);
    this.upper.visible = !inside;
    for (const w of this.workers) {
      const k = this.t * 6 + w.phase * 1.7;
      if (w.walk) {
        const [x0, x1] = w.walk, u = (this.t * .9) % (2 * (x1 - x0)), back = u > x1 - x0;
        w.g.position.x = back ? x1 - (u - (x1 - x0)) : x0 + u;
        w.g.rotation.y = back ? -Math.PI / 2 : Math.PI / 2;
        w.legs.forEach((l, i) => l.rotation.x = Math.sin(k + i * Math.PI) * .5);
        w.arm.rotation.x = -1.1;
      } else w.arm.rotation.x = -1.3 + Math.sin(k) * .8;
    }
    if (this.mixer) this.mixer.rotation.y += dt * 3;
    for (const m of this.rising) { const f = Math.max(.08, progress); m.scale.y = f; m.position.y = 1.55 * f; }
  }

  camBlocked(x: number, y: number, z: number, r: number) {
    return !this.inside && this.level >= 4 && y > 3.4 && y < this.top &&
      x > HOUSE_POS.x - 4.4 - r && x < HOUSE_POS.x + 9.2 + r && Math.abs(z - HOUSE_POS.z) < 3.3 + r;
  }
}
