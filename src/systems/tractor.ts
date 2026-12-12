import * as THREE from 'three';

/** الجرار: يظهر بالمزرعة بعد شرائه من متجر الأدوات. أصل الجسم (0,0,0) = مكان المقعد، والمقدمة باتجاه +z */
export class Tractor {
  readonly group = new THREE.Group();
  x = 0; z = 0; yaw = 0;
  private wheels: { pivot: THREE.Object3D; r: number }[] = [];

  constructor(scene: THREE.Scene) {
    const M = (c: number, rough = 0.8, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
    const green = M(0x2e8b3d, 0.55), dark = M(0x1c1c1c, 0.9), tire = M(0x151515, 1), rim = M(0xe8c23a, 0.5), steel = M(0x6b6f75, 0.4, 0.4), glass = M(0x9fd3e6, 0.2);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.group) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    // الهيكل والكبوت
    add(box(1.0, 0.35, 2.7), green, 0, 0.55, 0.45);
    add(box(0.95, 0.7, 1.25), green, 0, 0.95, 1.15);          // الكبوت
    add(box(0.8, 0.5, 0.06), dark, 0, 0.95, 1.8);             // الشبك الأمامي
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), steel, 0.3, 1.7, 1.0);   // العادم
    add(new THREE.CylinderGeometry(0.07, 0.05, 0.08, 8), dark, 0.3, 2.18, 1.0);
    // المقعد والمقود
    add(box(0.55, 0.12, 0.5), dark, 0, 0.72, -0.1);
    add(box(0.55, 0.55, 0.1), dark, 0, 1.0, -0.4);
    const sw = add(new THREE.TorusGeometry(0.17, 0.025, 6, 14), dark, 0, 1.25, 0.45); sw.rotation.x = -1.0;
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), steel, 0, 1.05, 0.55);
    // الكابينة (سقف على أربعة أعمدة)
    for (const [px, pz] of [[-0.5, -0.55], [0.5, -0.55], [-0.5, 0.35], [0.5, 0.35]]) add(box(0.06, 1.3, 0.06), steel, px, 1.3, pz);
    add(box(1.2, 0.07, 1.15), green, 0, 1.97, -0.1);
    add(box(0.9, 0.5, 0.04), glass, 0, 1.55, -0.62).material = Object.assign(glass.clone(), { transparent: true, opacity: 0.45 });
    // مصباحين
    for (const sx of [-0.3, 0.3]) add(new THREE.SphereGeometry(0.09, 8, 6), M(0xfff2b0, 0.3), sx, 1.0, 1.82);
    // الدواليب: كبيرة خلف وصغيرة قدام (كل دولاب بمحور يدور)
    const wheel = (x: number, z: number, r: number, w: number) => {
      const pivot = new THREE.Object3D(); pivot.position.set(x, r, z); this.group.add(pivot);
      const t = add(new THREE.CylinderGeometry(r, r, w, 16), tire, 0, 0, 0, pivot); t.rotation.z = Math.PI / 2;
      const h = add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 10), rim, 0, 0, 0, pivot); h.rotation.z = Math.PI / 2;
      for (let i = 0; i < 6; i++) {   // أضلاع بالدولاب حتى يبين دورانه
        const lug = add(box(w + 0.04, r * 0.18, r * 0.28), tire, 0, 0, 0, pivot);
        lug.position.set(0, Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r); lug.rotation.x = i * Math.PI / 3;
      }
      this.wheels.push({ pivot, r });
    };
    wheel(-0.78, -0.35, 0.62, 0.34); wheel(0.78, -0.35, 0.62, 0.34);
    wheel(-0.6, 1.2, 0.36, 0.22); wheel(0.6, 1.2, 0.36, 0.22);
    this.group.visible = false;
    scene.add(this.group);
  }

  get visible() { return this.group.visible; }
  setVisible(v: boolean) { this.group.visible = v; }

  /** وضع الجرار بمكان واتجاه (بدون دوران دواليب) */
  place(x: number, z: number, yaw: number) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.group.position.set(x, 0, z); this.group.rotation.y = yaw;
  }
  /** قيادة: ينتقل لمكان اللاعب وتدور الدواليب حسب المسافة */
  drive(x: number, z: number, yaw: number) {
    const d = Math.hypot(x - this.x, z - this.z);
    if (d > 0) for (const w of this.wheels) w.pivot.rotation.x += d / w.r;
    this.place(x, z, yaw);
  }
}
