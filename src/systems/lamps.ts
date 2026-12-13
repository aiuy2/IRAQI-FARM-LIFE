import * as THREE from 'three';
import type { Quality } from './weather';

// ============================================================
//  أعمدة الكهرباء والإنارة: حول المزرعة + على جانبي الممشى الوسطي
//  تشتغل تلقائياً بالليل (وبالضباب/الثلج القوي) وتطفي بالنهار
// ============================================================

type Lamp = { x: number; z: number; dx: number; dz: number };   // الموقع + اتجاه الذراع (نحو داخل المزرعة)

const EDGE = 44.1;            // قريب من السياج من الداخل
const POLE_H = 5.2;
const POOL_OPACITY = 0.16;     // قوة بقعة الضوء على الأرض (0..1)
const LIGHT_INTENSITY = 14;    // قوة الضوء الحقيقي لأقرب الأعمدة
const ARM = 1.0;

function buildLamps(): Lamp[] {
  const list: Lamp[] = [];
  // الجدار الشرقي والغربي (الغربي بدون أول عمود حتى ما يلصق بالبيت)
  for (const z of [-37.5, -22.5, -7.5, 7.5, 22.5, 37.5]) {
    list.push({ x: EDGE, z, dx: -1, dz: 0 });
    if (z !== -37.5) list.push({ x: -EDGE, z, dx: 1, dz: 0 });
  }
  // الجدار الشمالي
  for (const x of [-14, 0, 14, 28, 42]) list.push({ x, z: -EDGE, dx: 0, dz: 1 });
  // الجدار الجنوبي (بدون مكان البوابة)
  for (const x of [-36, -24, -12, 12, 24, 36]) list.push({ x, z: EDGE, dx: 0, dz: -1 });
  // الممشى الوسطي: أعمدة على الجانبين
  for (const z of [-36, -24, -12, 0, 12, 24, 36]) {
    list.push({ x: 2.9, z, dx: -1, dz: 0 });
    list.push({ x: -2.9, z, dx: 1, dz: 0 });
  }
  return list;
}

export function radialTex(stops: [number, string][], size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Lamps {
  readonly lamps = buildLamps();
  private bulbMat: THREE.MeshBasicMaterial;
  private poolMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.PointsMaterial;
  private lights: THREE.PointLight[] = [];
  private dayOff = true;
  private cur: number[] = [];      // العمود المربوط بكل ضوء حالياً
  private want: number[] = [];     // العمود المطلوب
  private level: number[] = [];    // سطوع الضوء 0..1 (انتقال ناعم)
  private t = 0;
  on = 0;                          // 0 مطفي .. 1 مشتغل
  private lv = 0;                  // مستوى تطوير الإضاءة 0..3
  private baseK = 3;               // عدد الأضواء الحقيقية الأساسي حسب الجودة

  constructor(scene: THREE.Scene, quality: Quality) {
    const n = this.lamps.length;
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.55, metalness: 0.35 });
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0x3a3a3a });

    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.12, POLE_H, 8), metal, n);
    const base = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.24, 0.35, 8), metal, n);
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(ARM, 0.09, 0.09), metal, n);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.14, 0.3), metal, n);
    const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.07, 0.22), this.bulbMat, n);
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      this.poolMat = new THREE.MeshBasicMaterial({
        map: radialTex([[0, 'rgba(255,228,185,1)'], [0.35, 'rgba(255,215,160,0.5)'], [0.7, 'rgba(255,205,140,0.14)'], [1, 'rgba(255,200,120,0)']], 256),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0
      }), n);

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const halo = new Float32Array(n * 3);
    this.lamps.forEach((l, i) => {
      // اتجاه الذراع: +X المحلي يصير (dx,dz)
      q.setFromAxisAngle(up, Math.atan2(-l.dz, l.dx));
      const set = (mesh: THREE.InstancedMesh, ox: number, y: number, scale = s) => {
        p.set(l.x + l.dx * ox, y, l.z + l.dz * ox); m.compose(p, q, scale); mesh.setMatrixAt(i, m);
      };
      set(pole, 0, POLE_H / 2);
      set(base, 0, 0.17);
      set(arm, ARM / 2, POLE_H - 0.08);
      set(head, ARM, POLE_H - 0.12);
      set(bulb, ARM, POLE_H - 0.2);
      // بقعة الضوء على الأرض
      p.set(l.x + l.dx * ARM, 0.06, l.z + l.dz * ARM); m.compose(p, new THREE.Quaternion(), new THREE.Vector3(12, 1, 12)); pool.setMatrixAt(i, m);
      halo[i * 3] = l.x + l.dx * ARM; halo[i * 3 + 1] = POLE_H - 0.25; halo[i * 3 + 2] = l.z + l.dz * ARM;
    });
    for (const im of [pole, base, arm, head, bulb, pool]) { im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.userData.noShadow = true; scene.add(im); }
    pool.renderOrder = 2;

    // هالة مضيئة حول المصباح
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(halo, 3));
    this.haloMat = new THREE.PointsMaterial({
      size: 3.4, sizeAttenuation: true, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0,
      map: radialTex([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.45)'], [0.55, 'rgba(255,255,255,0.1)'], [1, 'rgba(255,255,255,0)']], 128)
    });
    const halos = new THREE.Points(hg, this.haloMat); halos.frustumCulled = false; halos.userData.noShadow = true; halos.renderOrder = 3;
    scene.add(halos);

    // أضواء حقيقية: تنتقل لأقرب أعمدة للاعب (عددها ثابت حتى ما يثقل)
    const K = quality === 'high' ? 4 : quality === 'medium' ? 3 : 2;   // كل ضوء حقيقي يُحسب لكل بكسل بالمشهد، فقللناها
    this.baseK = K;
    for (let i = 0; i < K + 2; i++) {   // +2 احتياط للمستويات المطوّرة
      const L = new THREE.PointLight(0xffe0b0, 0, 24, 2);
      L.position.set(0, -50, 0); L.visible = i < K; scene.add(L);
      this.lights.push(L); this.cur.push(-1); this.want.push(-1); this.level.push(0);
    }
  }

  /** تطوير الإضاءة من المتجر (0..3): ضوء أقوى وبقع أوسع، ومن المستوى 2 أضواء حقيقية أكثر */
  setLevel(lv: number) { this.lv = Math.max(0, Math.min(3, Math.floor(lv) || 0)); }

  update(dt: number, player: THREE.Vector3, on: number) {
    this.on += (on - this.on) * Math.min(1, dt * 2.5);
    const k = this.on;
    this.bulbMat.color.setRGB(0.25 + 0.85 * k, 0.24 + 0.72 * k, 0.22 + 0.45 * k);
    const lv = this.lv, act = this.baseK + (lv >= 3 ? 2 : lv >= 2 ? 1 : 0);
    this.poolMat.opacity = Math.min(1, POOL_OPACITY * (1 + lv * 0.3)) * k;
    this.haloMat.opacity = 0.45 * k; this.haloMat.size = 3.4 * (1 + lv * 0.1);
    this.poolMat.visible = this.haloMat.visible = k > 0.01;

    // اختيار أقرب أعمدة (كل نص ثانية)
    this.t += dt;
    if (this.t > 0.4) {
      this.t = 0;
      const order = this.lamps.map((l, i) => [Math.hypot(l.x + l.dx * ARM - player.x, l.z + l.dz * ARM - player.z), i] as [number, number]).sort((a, b) => a[0] - b[0]);
      const top = order.slice(0, act).map(o => o[1]);
      const free: number[] = [];
      for (let i = 0; i < act; i++) { if (top.includes(this.cur[i])) { top.splice(top.indexOf(this.cur[i]), 1); this.want[i] = this.cur[i]; } else free.push(i); }
      free.forEach((li, j) => { this.want[li] = top[j] ?? -1; });
    }
    // نهاراً (المصابيح مطفية) نشيل الأضواء الحقيقية بالكامل من الشيدرات — توفير كبير على الهاتف
    if (this.dayOff ? k > 0.04 : k < 0.015) this.dayOff = !this.dayOff;
    for (let i = 0; i < this.lights.length; i++) {
      const L = this.lights[i];
      if (i >= act || this.dayOff) { L.visible = false; L.intensity = 0; this.level[i] = 0; this.cur[i] = -1; this.want[i] = -1; continue; }
      L.visible = true; L.distance = 24 + lv * 4;
      if (this.cur[i] !== this.want[i]) {
        this.level[i] -= dt * 4;
        if (this.level[i] <= 0) {
          this.level[i] = 0; this.cur[i] = this.want[i];
          const l = this.lamps[this.cur[i]];
          if (l) L.position.set(l.x + l.dx * ARM, POLE_H - 0.5, l.z + l.dz * ARM);
        }
      } else if (this.cur[i] >= 0) this.level[i] = Math.min(1, this.level[i] + dt * 4);
      L.intensity = LIGHT_INTENSITY * (1 + lv * 0.25) * k * this.level[i];
    }
  }
}
