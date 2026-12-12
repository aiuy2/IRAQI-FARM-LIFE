import * as THREE from 'three';

/** نوع العمل على الأرض: 1 = حراثة بالفدان، 2 = تعديل بالخرماشة */
export type SoilKind = 1 | 2;
const HALF = 45;          // الأرض 90×90 متر
const N = 1536;           // دقة الخامة (≈17 بكسل لكل متر)
const PPM = N / (HALF * 2);
const MAX_POINTS = 9000;  // أقصى عدد نقاط محفوظة بالتخزين
const STEP = 0.3;         // كل كم متر نرسم مقطع جديد

type Stroke = { k: SoilKind; p: number[] };   // p = [x, z, yaw, x, z, yaw, ...]

/**
 * طبقة التربة فوق الأرض: ترسم أثر الفدان (سكك مقلوبة بأخاديد وحروف بارزة)
 * وأثر الخرماشة (تربة ناعمة مستوية تغطي الأخاديد). نفس الخامة تُستعمل كـ bumpMap
 * حتى تبين الأخاديد غائرة والحروف بارزة بالإضاءة.
 */
export class Soil {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private strokes: Stroke[] = [];
  private cur: Stroke | null = null;
  private lx = 0; private lz = 0;
  private seed = 12345;
  // غبار
  private dust: THREE.Points;
  private dpos: Float32Array; private dvel: Float32Array; private dlife: Float32Array;
  private dn = 0;
  private static readonly DUST = 70;

  constructor(scene: THREE.Scene) {
    this.canvas.width = this.canvas.height = N;
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: this.tex, bumpMap: this.tex, bumpScale: 3, roughness: 1, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.07; mesh.renderOrder = -1; mesh.receiveShadow = true;
    scene.add(mesh);

    // غبار ترابي خفيف خلف الأداة
    const D = Soil.DUST;
    this.dpos = new Float32Array(D * 3).fill(-999); this.dvel = new Float32Array(D * 3); this.dlife = new Float32Array(D);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.dpos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const cg = c.getContext('2d')!; const gr = cg.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, 'rgba(190,165,120,.9)'); gr.addColorStop(1, 'rgba(190,165,120,0)');
    cg.fillStyle = gr; cg.fillRect(0, 0, 32, 32);
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c), size: 0.8, transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true
    }));
    this.dust.frustumCulled = false; scene.add(this.dust);
  }

  private rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  private px(x: number) { return (x + HALF) * PPM; }

  /** مقطع واحد من أثر الأداة بين نقطتين (مع اتجاه الجرار عند كل نقطة) */
  private seg(k: SoilKind, x0: number, z0: number, t0: number, x1: number, z1: number, t1: number) {
    const g = this.ctx;
    // نقطة على خط جانبي (بُعد عرضي o عن مسار الأداة)
    const at = (x: number, z: number, t: number, o: number): [number, number] =>
      [this.px(x + Math.cos(t) * o), this.px(z - Math.sin(t) * o)];
    // تمديد بسيط حتى ما تبين فراغات بين المقاطع
    const ex = (x: number, z: number, t: number, s: number) => [x + Math.sin(t) * s, z + Math.cos(t) * s];
    const [ax, az] = ex(x0, z0, t0, -0.04), [bx, bz] = ex(x1, z1, t1, 0.04);
    const line = (o: number, color: string, wMeters: number, alpha = 1) => {
      const a = at(ax, az, t0, o), b = at(bx, bz, t1, o);
      g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = wMeters * PPM; g.lineCap = 'round';
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    };
    const half = k === 1 ? 0.92 : 1.2;
    const quad = (color: string) => {
      const p = [at(ax, az, t0, half), at(bx, bz, t1, half), at(bx, bz, t1, -half), at(ax, az, t0, -half)];
      g.globalAlpha = 1; g.fillStyle = color; g.beginPath(); g.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < 4; i++) g.lineTo(p[i][0], p[i][1]); g.closePath(); g.fill();
    };
    if (k === 1) {
      // حراثة: تربة مقلوبة رطبة + أخدود غامق خلف كل سكة + حرف بارز بين الأخاديد
      quad('#6b4c2f');
      for (const o of [-0.675, -0.225, 0.225, 0.675]) line(o, '#33220f', 0.16);
      for (const o of [-0.45, 0, 0.45]) line(o, '#9a7548', 0.1, 0.9);
      for (const o of [-0.9, 0.9]) line(o, '#7b5a38', 0.1, 0.8);
      // كتل تربة (مدر) متناثرة
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 14);
      for (let i = 0; i < n; i++) {
        const o = (this.rnd() * 2 - 1) * half, f = this.rnd();
        const [cx, cy] = at(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, t0, o);
        g.globalAlpha = 0.85; g.fillStyle = this.rnd() > 0.45 ? '#a27d4e' : '#2f200f';
        g.beginPath(); g.arc(cx, cy, (0.02 + this.rnd() * 0.05) * PPM, 0, Math.PI * 2); g.fill();
      }
    } else {
      // خرماشة: تربة ناعمة مستوية تغطي الأخاديد + خطوط جر خفيفة
      quad('#8d6f46');
      for (let o = -1.1; o <= 1.1; o += 0.18) line(o, '#7d6039', 0.03, 0.55);
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 16);
      for (let i = 0; i < n; i++) {
        const o = (this.rnd() * 2 - 1) * half, f = this.rnd();
        const [cx, cy] = at(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, t0, o);
        g.globalAlpha = 0.6; g.fillStyle = this.rnd() > 0.5 ? '#a4865c' : '#6c5230';
        g.beginPath(); g.arc(cx, cy, (0.01 + this.rnd() * 0.02) * PPM, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
    this.tex.needsUpdate = true;
  }

  /** نداء كل إطار أثناء العمل. kind=0 يعني ارتفعت الأداة/وقفت (ينهي الخط). يرجع true إذا رسم شي */
  paint(kind: 0 | SoilKind, x: number, z: number, yaw: number): boolean {
    if (!kind || Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1) { this.cur = null; return false; }
    if (!this.cur || this.cur.k !== kind) {
      this.cur = { k: kind, p: [+x.toFixed(2), +z.toFixed(2), +yaw.toFixed(2)] }; this.strokes.push(this.cur);
      this.lx = x; this.lz = z; return false;
    }
    if (Math.hypot(x - this.lx, z - this.lz) < STEP) return false;
    const n = this.cur.p.length;
    this.seg(kind, this.cur.p[n - 3], this.cur.p[n - 2], this.cur.p[n - 1], x, z, yaw);
    this.cur.p.push(+x.toFixed(2), +z.toFixed(2), +yaw.toFixed(2));
    this.lx = x; this.lz = z;
    this.puff(x, z, kind);
    this.trim();
    return true;
  }
  end() { this.cur = null; }

  private trim() {
    let total = this.strokes.reduce((s, k) => s + k.p.length / 3, 0);
    while (total > MAX_POINTS && this.strokes.length > 1) { total -= this.strokes[0].p.length / 3; this.strokes.shift(); }
  }

  private puff(x: number, z: number, k: SoilKind) {
    if (this.rnd() > (k === 1 ? 0.9 : 0.6)) return;
    const i = this.dn++ % Soil.DUST;
    this.dpos[i * 3] = x + (this.rnd() - 0.5) * 1.2; this.dpos[i * 3 + 1] = 0.05; this.dpos[i * 3 + 2] = z + (this.rnd() - 0.5) * 1.2;
    this.dvel[i * 3] = (this.rnd() - 0.5) * 0.4; this.dvel[i * 3 + 1] = 0.35 + this.rnd() * 0.4; this.dvel[i * 3 + 2] = (this.rnd() - 0.5) * 0.4;
    this.dlife[i] = 1.2;
  }
  update(dt: number) {
    for (let i = 0; i < Soil.DUST; i++) {
      if (this.dlife[i] <= 0) continue;
      this.dlife[i] -= dt;
      if (this.dlife[i] <= 0) { this.dpos[i * 3 + 1] = -999; continue; }
      for (let a = 0; a < 3; a++) this.dpos[i * 3 + a] += this.dvel[i * 3 + a] * dt;
    }
    (this.dust.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  serialize() { return this.strokes.filter(s => s.p.length >= 6).map(s => ({ k: s.k, p: s.p })); }
  restore(data?: { k: number; p: number[] }[]) {
    if (!data) return;
    for (const s of data) {
      if ((s.k !== 1 && s.k !== 2) || !Array.isArray(s.p)) continue;
      for (let i = 3; i + 2 < s.p.length; i += 3) this.seg(s.k, s.p[i - 3], s.p[i - 2], s.p[i - 1], s.p[i], s.p[i + 1], s.p[i + 2]);
      this.strokes.push({ k: s.k, p: s.p });
    }
    this.cur = null;
  }
}
