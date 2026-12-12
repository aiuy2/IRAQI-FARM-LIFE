import * as THREE from 'three';

/** ارتفاع وركِ السائق عن الأرض وهو جالس (يُستعمل لرفع اللاعب فوق المقعد) */
export const TRACTOR_SEAT_Y = 0.30;

/** الأدوات الزراعية الخلفية: فدان (حراثة) وخرماشة (تعديل الأرض) */
export type Implement = 'none' | 'plow' | 'harrow';
/** بُعد منطقة عمل الأداة خلف مقعد السواق (متر) */
export const IMPL_OFFSET: Record<Implement, number> = { none: 0, plow: -1.8, harrow: -2.15 };

/**
 * الجرار: يظهر بالمزرعة بعد شرائه من متجر الأدوات.
 * أصل الجسم (0,0,0) = مكان المقعد بالضبط، والمقدمة باتجاه +z.
 * الدواليب الأمامية تنعطف مع المقود، والمقود يدور، واللاعب يجلس ويمسك المقود.
 */
export class Tractor {
  readonly group = new THREE.Group();
  x = 0; z = 0; yaw = 0;
  private wheels: { pivot: THREE.Object3D; r: number }[] = [];
  private frontSteer: THREE.Object3D[] = [];
  private steerPivot = new THREE.Group();   // مستوى المقود (مائل باتجاه السائق)
  private steerSpin = new THREE.Group();    // الجزء الذي يدور فعلاً
  private rpm = 0;
  private hitch = new THREE.Group();    // محور الرفع الهيدروليكي الخلفي
  private plow = new THREE.Group();
  private harrow = new THREE.Group();
  private lift = 1;                     // 1 مرفوعة .. 0 منزلة
  private implKind: Implement = 'none';

  /** نصف قطر المقود ومكان إمساك الأيدي (زاوية من أعلى الحلقة) */
  static readonly WHEEL_R = 0.2;
  static readonly GRIP = 0.95;

  constructor(scene: THREE.Scene) {
    const M = (c: number, rough = 0.8, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
    const green = M(0x2e8b3d, 0.5, 0.1), darkGreen = M(0x1f6b2d, 0.6), dark = M(0x1c1c1c, 0.9), tire = M(0x151515, 1);
    const rim = M(0xe8c23a, 0.5), steel = M(0x6b6f75, 0.4, 0.5), seatMat = M(0x2a2420, 0.95), grey = M(0x8a8f96, 0.5, 0.4);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.group) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);

    // ---- الهيكل السفلي وأرضية السائق (القدمين على الأرضية) ----
    add(box(0.6, 0.26, 2.7), dark, 0, 0.42, 0.9);                 // عارضة الشاسيه
    add(box(0.95, 0.06, 0.8), steel, 0, 0.27, 0.48);               // أرضية القدمين (سطحها 0.30)
    add(box(0.8, 0.45, 0.95), green, 0, 0.775, -0.12);             // بيت ناقل الحركة تحت المقعد
    // ---- المحرك والكبوت ----
    add(box(0.8, 0.7, 1.25), green, 0, 1.0, 1.62);                 // الكبوت
    add(box(0.6, 0.08, 1.05), darkGreen, 0, 1.38, 1.62);           // غطاء علوي
    add(box(0.7, 0.55, 0.06), dark, 0, 0.98, 2.27);                // الشبك الأمامي
    for (let i = 0; i < 4; i++) add(box(0.62, 0.025, 0.02), grey, 0, 0.82 + i * 0.1, 2.31);
    add(box(0.9, 0.22, 0.14), steel, 0, 0.56, 2.38);               // ثقل أمامي
    add(cyl(0.045, 0.045, 0.95), steel, 0.27, 1.85, 1.3);          // العادم
    add(cyl(0.07, 0.05, 0.08), dark, 0.27, 2.34, 1.3);
    for (const sx of [-0.3, 0.3]) add(new THREE.SphereGeometry(0.09, 10, 8), M(0xfff2b0, 0.3), sx, 1.02, 2.3);
    // محور الدواليب الأمامية والخلفية
    add(cyl(0.05, 0.05, 1.5), steel, 0, 0.42, 1.75).rotation.z = Math.PI / 2;
    add(cyl(0.07, 0.07, 1.7), steel, 0, 0.75, -0.35).rotation.z = Math.PI / 2;

    // ---- لوحة القيادة وعمود المقود ----
    add(box(0.5, 0.36, 0.28), dark, 0, 1.0, 0.98);
    add(box(0.34, 0.14, 0.04), M(0x222a30, 0.3), 0, 1.22, 0.83);   // لوحة العدادات
    const col = add(cyl(0.025, 0.03, 0.57), steel, 0, 1.35, 0.65); col.rotation.x = -0.785;
    // المقود: حلقة + 3 اتجاهات + مركز، داخل مجموعة تدور
    this.steerPivot.position.set(0, 1.55, 0.45); this.steerPivot.rotation.x = 0.8;
    this.group.add(this.steerPivot); this.steerPivot.add(this.steerSpin);
    const ring = add(new THREE.TorusGeometry(Tractor.WHEEL_R, 0.024, 8, 24), dark, 0, 0, 0, this.steerSpin);
    add(cyl(0.035, 0.035, 0.05), steel, 0, 0, 0, this.steerSpin).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const sp = add(box(Tractor.WHEEL_R * 2 - 0.02, 0.022, 0.022), dark, 0, 0, 0, this.steerSpin);
      sp.rotation.z = i * Math.PI / 3 + Math.PI / 2 * 0;
    }
    void ring;

    // ---- المقعد (كرسي بمسند) وعتلة ناقل السرعة والدعّاسات ----
    add(box(0.56, 0.14, 0.5), seatMat, 0, 1.08, -0.03);
    const back = add(box(0.52, 0.6, 0.1), seatMat, 0, 1.45, -0.31); back.rotation.x = -0.1;
    add(box(0.05, 0.3, 0.38), seatMat, -0.33, 1.28, -0.05);        // مسندا اليدين
    add(box(0.05, 0.3, 0.38), seatMat, 0.33, 1.28, -0.05);
    add(cyl(0.02, 0.02, 0.35, 6), steel, 0.47, 1.3, 0.1);          // عتلة السرعة
    add(new THREE.SphereGeometry(0.04, 8, 6), dark, 0.47, 1.49, 0.1);
    for (const [px, c] of [[-0.17, dark], [0.17, grey]] as const) {
      const p = add(box(0.1, 0.02, 0.15), c, px, 0.4, 0.78); p.rotation.x = 0.5;
    }

    // ---- الكابينة المفتوحة: 4 أعمدة وسقف شبه شفاف (حتى يبين السواق من فوق) ----
    for (const [px, pz] of [[-0.62, -0.5], [0.62, -0.5], [-0.62, 0.62], [0.62, 0.62]]) add(box(0.06, 1.3, 0.06), steel, px, 2.0, pz);
    const roofMat = Object.assign(green.clone(), { transparent: true, opacity: 0.5, depthWrite: false }) as THREE.MeshStandardMaterial;
    const roof = add(box(1.4, 0.06, 1.35), roofMat, 0, 2.67, 0.06); roof.castShadow = false;
    // ---- رفارف الدواليب الخلفية ----
    for (const sx of [-1, 1]) add(box(0.5, 0.05, 1.5), green, sx * 0.95, 1.62, -0.35);

    // ---- الدواليب ----
    const wheel = (parent: THREE.Object3D, r: number, w: number) => {
      const pivot = new THREE.Object3D(); parent.add(pivot);
      const t = add(cyl(r, r, w, 22), tire, 0, 0, 0, pivot); t.rotation.z = Math.PI / 2;
      const h = add(cyl(r * 0.55, r * 0.55, w + 0.02, 14), rim, 0, 0, 0, pivot); h.rotation.z = Math.PI / 2;
      add(cyl(r * 0.15, r * 0.15, w + 0.06, 8), steel, 0, 0, 0, pivot).rotation.z = Math.PI / 2;
      for (let i = 0; i < 10; i++) {   // أضلاع المداس حتى يبين دوران الدولاب
        const a = i * Math.PI / 5;
        const lug = add(box(w + 0.04, r * 0.14, r * 0.22), tire, 0, Math.cos(a) * r, Math.sin(a) * r, pivot); lug.rotation.x = a;
      }
      this.wheels.push({ pivot, r });
    };
    const rearR = 0.75, frontR = 0.42;
    for (const sx of [-1, 1]) {
      const rg = new THREE.Group(); rg.position.set(sx * 0.95, rearR, -0.35); this.group.add(rg); wheel(rg, rearR, 0.4);
      const fg = new THREE.Group(); fg.position.set(sx * 0.78, frontR, 1.75); this.group.add(fg);   // الأمامي ينعطف
      wheel(fg, frontR, 0.26); this.frontSteer.push(fg);
    }

    // ---- الرافعة الخلفية (ثلاث نقاط) + الأدوات ----
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const link = (a: THREE.Vector3, b: THREE.Vector3, t: number, mat: THREE.Material, parent: THREE.Object3D) => {
      const d = b.clone().sub(a), len = d.length();
      const m = add(box(t, t, len), mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, parent);
      m.quaternion.setFromUnitVectors(V(0, 0, 1), d.normalize()); return m;
    };
    this.hitch.position.set(0, 0.55, -1.15); this.group.add(this.hitch);
    for (const sx of [-1, 1]) link(V(sx * 0.4, 0.55, -0.55), V(sx * 0.4, 0.55, -1.15), 0.06, steel, this.group);   // الذراعان السفليان
    link(V(0, 1.0, -0.6), V(0, 0.62, -1.12), 0.05, steel, this.group);                                           // الذراع العلوي
    const red = M(0xb3361b, 0.5, 0.1), polished = M(0xc4cad0, 0.25, 0.7), share = M(0x4a4e54, 0.5, 0.6), wood = M(0x8a6a3a, 0.9);
    // فدان: 4 سكك مقلبة بإطار قطري
    const P = this.plow; this.hitch.add(P); P.visible = false;
    add(box(0.16, 0.16, 0.3), red, 0, 0, -0.12, P);
    const bots = [0, 1, 2, 3].map(i => V(-0.675 + 0.45 * i, -0.05, -0.55 - 0.2 * i));
    link(V(0, 0, -0.2), bots[0], 0.1, red, P); link(V(0, 0, -0.2), bots[3], 0.1, red, P); link(bots[0], bots[3], 0.12, red, P);
    for (const b of bots) {
      const leg = add(box(0.06, 0.8, 0.07), red, b.x, -0.45, b.z, P); leg.rotation.x = 0.2;
      const sh = add(new THREE.ConeGeometry(0.15, 0.34, 3), share, b.x, -0.8, b.z + 0.04, P); sh.rotation.x = Math.PI / 2; sh.scale.y = 0.3;
      const mb = add(new THREE.CylinderGeometry(0.24, 0.24, 0.5, 12, 1, true, 0, 1.7), polished, b.x + 0.1, -0.6, b.z - 0.04, P);
      mb.rotation.y = 2.5; (mb.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }
    link(V(0.8, -0.05, -0.9), V(0.95, -0.4, -0.55), 0.05, steel, P);           // ذراع عجلة العمق
    add(cyl(0.2, 0.2, 0.08, 14), tire, 0.98, -0.43, -0.55, P).rotation.z = Math.PI / 2;
    // خرماشة: إطار A + شفرة تعديل + صفوف أسنان + لوح خشبي مسحوب
    const H = this.harrow; this.hitch.add(H); H.visible = false;
    link(V(0, 0, -0.1), V(-0.95, -0.38, -1.05), 0.07, red, H); link(V(0, 0, -0.1), V(0.95, -0.38, -1.05), 0.07, red, H);
    add(box(2.5, 0.1, 0.1), red, 0, -0.38, -1.05, H);
    const blade = add(box(2.5, 0.34, 0.05), polished, 0, -0.62, -1.1, H); blade.rotation.x = -0.35;
    for (const rz of [-1.5, -1.8]) {
      add(box(2.4, 0.04, 0.04), steel, 0, -0.42, rz, H);
      for (let i = 0; i < 13; i++) { const t = add(box(0.03, 0.3, 0.03), steel, -1.1 + i * 0.183 + (rz < -1.6 ? 0.09 : 0), -0.58, rz, H); t.rotation.x = 0.25; }
    }
    for (const sx of [-1.15, 1.15]) add(box(0.04, 0.04, 0.8), steel, sx, -0.42, -1.4, H);
    add(box(2.5, 0.22, 0.05), wood, 0, -0.56, -2.15, H).rotation.x = -0.2;       // لوح التعديل الخشبي
    for (const sx of [-1, 1]) link(V(sx * 1.1, -0.42, -1.8), V(sx * 1.1, -0.5, -2.12), 0.03, steel, H);
    this.hitch.rotation.x = 0.55;
    this.group.visible = false;
    scene.add(this.group);
  }

  get implement() { return this.implKind; }
  /** يركّب الأداة الخلفية */
  setImplement(k: Implement) { this.implKind = k; this.plow.visible = k === 'plow'; this.harrow.visible = k === 'harrow'; }
  /** يرفع أو ينزّل الأداة بشكل ناعم (هيدروليك). يُنادى كل إطار */
  tickImpl(dt: number, lifted: boolean) {
    this.lift += ((lifted ? 1 : 0) - this.lift) * Math.min(1, dt * 3.5);
    this.hitch.rotation.x = this.lift * 0.55;
  }
  get implDown() { return this.implKind !== 'none' && this.lift < 0.12; }

  get visible() { return this.group.visible; }
  setVisible(v: boolean) { this.group.visible = v; }

  /** وضع الجرار بمكان واتجاه (بدون دوران دواليب) */
  place(x: number, z: number, yaw: number) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.group.position.set(x, 0, z); this.group.rotation.y = yaw;
    this.setSteer(0);
  }
  /** انعطاف الدواليب الأمامية + دوران المقود (steer موجب = يسار) */
  setSteer(steer: number) {
    for (const g of this.frontSteer) g.rotation.y = steer;
    this.steerSpin.rotation.z = -steer * 2.6;
    this.steerAngle = -steer * 2.6;
  }
  private steerAngle = 0;
  /** قيادة: ينتقل لمكان اللاعب وتدور الدواليب حسب المسافة (مع إشارة الاتجاه: أمام/ورا) */
  drive(x: number, z: number, yaw: number, steer = 0, dt = 0.016) {
    const d = (x - this.x) * Math.sin(yaw) + (z - this.z) * Math.cos(yaw);
    for (const w of this.wheels) w.pivot.rotation.x += d / w.r;
    this.place(x, z, yaw);
    this.setSteer(steer);
    // اهتزاز خفيف للمحرك أثناء التشغيل
    this.rpm += dt * (30 + Math.min(Math.abs(d) / Math.max(dt, 1e-3), 10) * 4);
    this.group.position.y = Math.sin(this.rpm) * 0.004;
  }
  /** مكان إمساك اليد على المقود (بإحداثيات العالم). side: -1 يسار، +1 يمين. لازم تحديث matrixWorld قبله */
  grip(side: -1 | 1, out: THREE.Vector3) {
    const a = Math.PI / 2 - side * Tractor.GRIP + this.steerAngle;
    out.set(Math.cos(a) * Tractor.WHEEL_R, Math.sin(a) * Tractor.WHEEL_R, 0);
    return this.steerPivot.localToWorld(out);
  }
}
