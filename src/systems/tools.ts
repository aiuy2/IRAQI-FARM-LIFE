import * as THREE from 'three';
import type { PoseKey } from '../player';
import { buildTool, CARRY, TOOL_SLOT, isToolId, toolIcons, makeGlove, type ToolId, type ToolModel } from './toolModels';

export type ActionKind = 'irrigate' | 'harvest' | 'plant' | 'delete';
type Anim = 'chop' | 'dig' | 'sweep' | 'pour' | 'spray' | 'snip' | 'reach';

/** واجهة اللاعب اللي تحتاجها الأدوات (تطابق createPlayer) */
interface PlayerLike {
  group: THREE.Group; position: THREE.Vector3; facing: THREE.Vector3; torso: THREE.Group;
  handMain: THREE.Group; handOff: THREE.Group;
  sleeping: boolean; seated: boolean; actionT: number; gripIK: boolean;
  startAction(keys: PoseKey[], dur: number): void; stopAction(): void;
  setCarry(main: { theta: number; abd: number; swing: number } | null, off: { theta: number; abd: number; swing: number } | null): void;
  holdWheel(left: THREE.Vector3, right: THREE.Vector3): void;
}

// ---------------------------------------------------------------- جسيمات (ماي، تراب، حبيبات سماد)
type PKind = 'water' | 'spray' | 'dust' | 'grain' | 'chip';
const PCOL: Record<PKind, number[]> = {
  water: [0x8fd0ff, 0x6bb8f2, 0xbfe5ff], spray: [0xcfeaff, 0xe8f6ff, 0xa9d8ff],
  dust: [0x9c7d56, 0xb69a70, 0x7f6845], grain: [0xe9e2c4, 0xd8c98f, 0xa08a52], chip: [0xa8743c, 0xc99556, 0x7a5228]
};
class Particles {
  private mesh: THREE.InstancedMesh;
  private p: Float32Array; private v: Float32Array; private life: Float32Array; private size: Float32Array; private grav: Float32Array;
  private head = 0;
  private dummy = new THREE.Object3D();
  private col = new THREE.Color();
  constructor(scene: THREE.Scene, readonly n = 320) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), n);
    this.mesh.frustumCulled = false;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.size = new Float32Array(n); this.grav = new Float32Array(n);
    this.dummy.scale.setScalar(0); this.dummy.updateMatrix();
    for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, this.dummy.matrix); this.mesh.setColorAt(i, this.col.set(0xffffff)); }
    scene.add(this.mesh);
  }
  emit(kind: PKind, o: THREE.Vector3, d: THREE.Vector3, speed: number, spread: number, count: number, size: number, life = 0.8, grav = 9) {
    const cols = PCOL[kind];
    for (let k = 0; k < count; k++) {
      const i = this.head; this.head = (this.head + 1) % this.n;
      this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
      const sp = speed * (0.8 + Math.random() * 0.4);
      this.v[i * 3] = (d.x + (Math.random() - 0.5) * spread) * sp;
      this.v[i * 3 + 1] = (d.y + (Math.random() - 0.5) * spread) * sp;
      this.v[i * 3 + 2] = (d.z + (Math.random() - 0.5) * spread) * sp;
      this.life[i] = life * (0.7 + Math.random() * 0.5); this.size[i] = size * (0.7 + Math.random() * 0.6); this.grav[i] = grav;
      this.mesh.setColorAt(i, this.col.set(cols[(Math.random() * cols.length) | 0]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      this.v[i * 3 + 1] -= this.grav[i] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.p[i * 3 + 1] < 0.02) { this.p[i * 3 + 1] = 0.02; this.v[i * 3] *= 0.2; this.v[i * 3 + 1] = 0; this.v[i * 3 + 2] *= 0.2; this.life[i] = Math.min(this.life[i], 0.12); }
      const s = this.life[i] > 0 ? this.size[i] * Math.min(1, this.life[i] * 6) : 0;
      this.dummy.position.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); this.dummy.scale.setScalar(s); this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- خرطوم متصل باليد (سلسلة قطع تتبع منحنى مع ترهّل)
class HoseLine {
  readonly group = new THREE.Group();
  private segs: THREE.Mesh[] = [];
  private N = 20;
  private geo = new THREE.CylinderGeometry(1, 1, 1, 7);
  private mat = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  private radius = 0.012;
  constructor(scene: THREE.Scene) {
    for (let i = 0; i < this.N; i++) { const s = new THREE.Mesh(this.geo, this.mat); this.group.add(s); this.segs.push(s); }
    this.group.visible = false; scene.add(this.group);
  }
  setStyle(color: number, r: number) { this.mat.color.setHex(color); this.radius = r; }
  update(pts: THREE.Vector3[]) {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    const P = curve.getPoints(this.N);
    for (let i = 0; i < P.length; i++) P[i].y = Math.max(0.03, P[i].y - Math.sin((i / this.N) * Math.PI) * 0.06);
    const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
    for (let i = 0; i < this.N; i++) {
      const a = P[i], b = P[i + 1], s = this.segs[i];
      d.subVectors(b, a); const len = d.length();
      s.position.copy(a).addScaledVector(d, 0.5);
      s.quaternion.setFromUnitVectors(up, d.normalize());
      s.scale.set(this.radius, len * 1.15, this.radius);
    }
  }
}

// ---------------------------------------------------------------- مفاتيح الحركات (إطار التصميم: كتف/كوع/ميلان مطلق للأداة)
const K = (t: number, sx: number, ex: number, theta: number, o: { sz?: number; ty?: number; tx?: number } = {}): PoseKey =>
  [t, sx, 0, o.sz ?? 0.08, ex, o.ty ?? 0, o.tx ?? 0, theta - (sx + ex)];

function makeKeys(anim: Anim, carry: { theta: number; abd: number }, tool: ToolId | null): PoseKey[] {
  const rest = (t: number) => K(t, 0, -0.15, carry.theta, { sz: 0.08 + carry.abd });
  switch (anim) {
    case 'chop': return [rest(0), K(0.3, -1.65, -0.7, -1.45, { sz: 0.1, ty: -0.15, tx: -0.1 }), K(0.48, -0.35, -0.4, 2.4, { sz: 0.05, ty: 0.2, tx: 0.12 }), K(0.62, -0.35, -0.4, 2.4, { sz: 0.05, ty: 0.2, tx: 0.12 }), rest(1)];
    case 'dig': {
      const w = (t: number) => K(t, -1.65, 0, -1.15, { sz: 0.1, ty: -0.1, tx: -0.08 }), s = (t: number) => K(t, -0.35, -0.5, 2.3, { sz: 0.05, ty: 0.15, tx: 0.15 });
      return [rest(0), w(0.2), s(0.32), w(0.5), s(0.62), s(0.72), rest(1)];
    }
    case 'sweep': return [rest(0), K(0.22, -0.6, -0.55, 1.45, { ty: -0.6, tx: 0.1 }), K(0.62, -0.6, -0.55, 1.45, { ty: 0.6, tx: 0.1 }), K(0.78, -0.6, -0.55, 1.45, { ty: 0.6, tx: 0.1 }), rest(1)];
    case 'pour': {
      const up = tool === 'fertilizer' ? 0.2 : 0;
      return [rest(0), K(0.25, -1.1, -0.9, up, { sz: 0.1 }), K(0.45, -1.1, -0.9, 2.0, { sz: 0.1 }), K(0.8, -1.1, -0.9, 2.0, { sz: 0.1 }), K(0.9, -1.1, -0.9, up, { sz: 0.1 }), rest(1)];
    }
    case 'spray': {
      const th = tool === 'sprinkler' ? 2.0 : 1.75, sx = tool === 'sprinkler' ? -1.0 : -1.1, ex = tool === 'sprinkler' ? -0.45 : -0.5;
      return [rest(0), K(0.2, sx, ex, th, { ty: -0.35 }), K(0.5, sx, ex, th, { ty: 0.35 }), K(0.8, sx, ex, th, { ty: -0.2 }), rest(1)];
    }
    case 'snip': return [rest(0), K(0.22, -1.25, -0.9, 1.4), K(0.8, -1.25, -0.9, 1.4), rest(1)];
    case 'reach': return [rest(0), K(0.35, -1.1, -0.7, 1.2, { ty: 0.1 }), K(0.55, -1.0, -0.9, 1.0, { ty: -0.1 }), rest(1)];
  }
}
const DUR: Record<Anim, number> = { chop: 1.0, dig: 1.7, sweep: 1.4, pour: 1.9, spray: 1.7, snip: 1.5, reach: 1.0 };

interface Job { tool: ToolId | null; anim: Anim; aim: THREE.Vector3; kind: PKind | null }

export class Tools {
  private models = new Map<ToolId, ToolModel>();
  private owned = new Set<ToolId>();
  /** اللي بيدي الآن بشكل دائم (يختاره اللاعب من القائمة) */
  main: ToolId | null = null; off: ToolId | null = null; cart = false; gloves = true;
  private temp: ToolId | null = null;       // أداة تظهر مؤقتاً أثناء فعل (ري/حصاد...)
  private tempOff: ToolId | null = null;
  private queue: Job[] = [];
  private cur: Job | null = null;
  private idle = 0;
  private parts: Particles;
  private hose: HoseLine;
  private gloveL = makeGlove(); private gloveR = makeGlove();
  private shownMain: ToolId | null = null; private shownOff: ToolId | null = null; private shownCart = false;
  private aimYaw: number | null = null;
  private lastPos = new THREE.Vector3(); private wheelAngle = 0;
  private tmp = new THREE.Vector3(); private tmp2 = new THREE.Vector3(); private tq = new THREE.Quaternion();
  /** تُستدعى بتغيير القائمة (شراء/تجهيز) حتى تتحدث الواجهة */
  onChange: () => void = () => {};
  /** نسبة امتلاء السلة/العربة (من المخزون) */
  loadFraction: () => number = () => 0;

  constructor(private scene: THREE.Scene, private player: PlayerLike) {
    this.parts = new Particles(scene); this.hose = new HoseLine(scene);
    // القفازات تلبس على الساعد (قبل الكف) وتظهر وانت لابسها
    (player.handMain.parent as THREE.Object3D).add(this.gloveL); (player.handOff.parent as THREE.Object3D).add(this.gloveR);
    this.gloveR.scale.x = -1;   // قفاز الشمال معكوس (الإبهام للداخل)
    this.gloveL.visible = this.gloveR.visible = false;
    this.lastPos.copy(player.position);
  }

  // ------------------------------------------------------------ الملكية والتجهيز
  has(id: string) { return isToolId(id) && this.owned.has(id); }
  isEquipped(id: ToolId) {
    const s = TOOL_SLOT[id];
    return s === 'main' ? this.main === id : s === 'off' ? this.off === id : s === 'worn' ? this.gloves : this.cart;
  }
  /** تحديث الأدوات المملوكة (الاسم الصحيح فقط). الجديدة تتجهز تلقائياً حتى تبين فوراً */
  setOwned(ids: Iterable<string>, autoEquipNew = false) {
    const next = new Set<ToolId>();
    for (const id of ids) if (isToolId(id)) next.add(id);
    const fresh = [...next].filter(id => !this.owned.has(id));
    this.owned = next;
    if (this.main && !next.has(this.main)) this.main = null;
    if (this.off && !next.has(this.off)) this.off = null;
    if (this.cart && !next.has('cart')) this.cart = false;
    if (autoEquipNew) for (const id of fresh) this.equip(id);
    this.onChange();
  }
  equip(id: ToolId) {
    if (!this.owned.has(id)) return;
    const s = TOOL_SLOT[id];
    if (s === 'main') { this.main = id; this.cart = false; }
    else if (s === 'off') this.off = id;
    else if (s === 'worn') this.gloves = true;
    else { this.cart = true; this.main = null; }
    this.onChange();
  }
  unequip(id: ToolId) {
    const s = TOOL_SLOT[id];
    if (s === 'main' && this.main === id) this.main = null;
    else if (s === 'off' && this.off === id) this.off = null;
    else if (s === 'worn') this.gloves = false;
    else if (s === 'cart') this.cart = false;
    this.onChange();
  }
  toggle(id: ToolId) { this.isEquipped(id) ? this.unequip(id) : this.equip(id); }
  clearHands() { this.main = null; this.off = null; this.cart = false; this.onChange(); }
  serialize() { return { main: this.main, off: this.off, cart: this.cart, gloves: this.gloves }; }
  restore(s?: { main?: string | null; off?: string | null; cart?: boolean; gloves?: boolean }) {
    if (!s) return;
    if (s.main && isToolId(s.main) && this.owned.has(s.main) && TOOL_SLOT[s.main] === 'main') this.main = s.main;
    if (s.off && isToolId(s.off) && this.owned.has(s.off) && TOOL_SLOT[s.off] === 'off') this.off = s.off;
    this.cart = !!s.cart && this.owned.has('cart') && !this.main;
    this.gloves = s.gloves !== false;
  }
  icons() { return toolIcons(); }

  private model(id: ToolId) {
    let m = this.models.get(id);
    if (!m) { m = buildTool(id); this.models.set(id, m); }
    return m;
  }

  // ------------------------------------------------------------ تشغيل الأفعال (ري / حصاد / زراعة / حذف)
  private pickWater(): ToolId | null {
    const order: ToolId[] = ['hose', 'sprinkler', 'bucket'];
    if (this.main && order.includes(this.main)) return this.main;
    return order.find(t => this.owned.has(t)) ?? null;
  }
  /** يشغّل حركة الأداة المناسبة للفعل. aim = نقطة الهدف بالعالم (النبتة) وإلا قدام اللاعب */
  play(kind: ActionKind, aim?: THREE.Vector3 | null) {
    if (this.player.sleeping || this.player.seated || this.cart) return;   // العربة تحتاج الإيدين
    const p = this.player.position, f = this.player.facing;
    const target = (aim ? aim.clone() : new THREE.Vector3(p.x + f.x * 1.6, 0, p.z + f.z * 1.6)); target.y = 0;
    this.queue.length = 0;
    if (kind === 'irrigate') {
      const t = this.pickWater();
      if (t === 'bucket') this.queue.push({ tool: t, anim: 'pour', aim: target, kind: 'water' });
      else if (t) this.queue.push({ tool: t, anim: 'spray', aim: target, kind: t === 'sprinkler' ? 'spray' : 'water' });
      else this.queue.push({ tool: null, anim: 'reach', aim: target, kind: 'water' });
    } else if (kind === 'harvest') {
      const t: ToolId | null = this.owned.has('sickle') ? 'sickle' : this.owned.has('shears') ? 'shears' : null;
      this.tempOff = this.owned.has('basket') ? 'basket' : null;
      this.queue.push({ tool: t, anim: t === 'sickle' ? 'sweep' : t === 'shears' ? 'snip' : 'reach', aim: target, kind: null });
    } else if (kind === 'plant') {
      if (this.owned.has('hoe')) this.queue.push({ tool: 'hoe', anim: 'dig', aim: target, kind: 'dust' });
      else this.queue.push({ tool: null, anim: 'reach', aim: target, kind: 'grain' });
      if (this.owned.has('fertilizer')) this.queue.push({ tool: 'fertilizer', anim: 'pour', aim: target, kind: 'grain' });
    } else if (kind === 'delete') {
      if (this.owned.has('axe')) this.queue.push({ tool: 'axe', anim: 'chop', aim: target, kind: 'chip' });
      else this.queue.push({ tool: null, anim: 'reach', aim: target, kind: 'dust' });
    }
    this.cur = null; this.player.stopAction();   // يقطع أي حركة سابقة
    this.next();
  }
  private next() {
    const job = this.queue.shift();
    if (!job) { this.cur = null; this.temp = null; return; }
    this.cur = job; this.temp = job.tool; this.idle = 0;
    const dx = job.aim.x - this.player.position.x, dz = job.aim.z - this.player.position.z;
    this.aimYaw = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : null;
    const c = job.tool ? CARRY[job.tool] ?? { theta: 0, abd: 0.2, swing: 0.4 } : { theta: 0.3, abd: 0.08, swing: 1 };
    this.player.startAction(makeKeys(job.anim, c, job.tool), DUR[job.anim]);
  }

  // ------------------------------------------------------------ كل فريم
  update(dt: number) {
    const pl = this.player;
    const hidden = pl.sleeping || pl.seated;
    // 1) الأداة المعروضة بالإيد الرئيسية والثانية
    let wantMain: ToolId | null = hidden || this.cart ? null : (this.temp ?? this.main);
    const wantOff: ToolId | null = hidden || this.cart ? null : (this.tempOff ?? this.off);
    const wantCart = !hidden && this.cart;
    if (wantMain !== this.shownMain) this.swapMain(wantMain);
    if (wantOff !== this.shownOff) this.swapOff(wantOff);
    if (wantCart !== this.shownCart) this.swapCart(wantCart);
    wantMain = this.shownMain;
    this.gloveL.visible = this.gloveR.visible = !hidden && this.gloves && this.owned.has('gloves');
    pl.setCarry(wantMain ? CARRY[wantMain] ?? null : null, wantOff ? CARRY[wantOff] ?? null : null);

    // 2) الفعل الجاري: التفاف نحو الهدف + جسيمات + مقص
    if (hidden && (this.cur || this.queue.length)) { this.cur = null; this.queue.length = 0; this.temp = this.tempOff = null; pl.stopAction(); }
    const t = pl.actionT;
    if (this.cur) {
      if (t < 0 && this.idle++ > 1) { this.cur = null; if (this.queue.length) this.next(); else { this.temp = null; this.tempOff = null; this.aimYaw = null; } }
      else if (t >= 0) { this.idle = 0; this.onFrame(this.cur, t, dt); }
    }
    if (this.aimYaw !== null && t >= 0) {
      const d = Math.atan2(Math.sin(this.aimYaw - pl.group.rotation.y), Math.cos(this.aimYaw - pl.group.rotation.y));
      pl.group.rotation.y += d * Math.min(1, dt * 9);
    }
    // 3) العربة: الدولاب يدور والأيدي ماسكة المقبضين
    const cm = this.shownCart ? this.model('cart') : null;
    if (cm) {
      const moved = Math.hypot(pl.position.x - this.lastPos.x, pl.position.z - this.lastPos.z);
      this.wheelAngle += moved / 0.22; if (cm.wheel) cm.wheel.rotation.x = this.wheelAngle;
      cm.setLoad?.(this.loadFraction());
      pl.group.updateMatrixWorld(true);
      cm.gripL!.getWorldPosition(this.tmp); cm.gripR!.getWorldPosition(this.tmp2);
      pl.holdWheel(this.tmp, this.tmp2);
    }
    this.lastPos.copy(pl.position);
    if (this.shownOff === 'basket') this.model('basket').setLoad?.(this.loadFraction());
    // 4) الخرطوم الموصول (خرطوم الماء / الرشاشة)
    const hm = this.shownMain && (this.shownMain === 'hose' || this.shownMain === 'sprinkler') ? this.model(this.shownMain) : null;
    if (hm && hm.outlet && hm.inlet && hm.route) {
      pl.group.updateMatrixWorld(true);
      const pts: THREE.Vector3[] = [hm.outlet.getWorldPosition(new THREE.Vector3())];
      for (const r of hm.route) pts.push(pl.torso.localToWorld(r.clone()));
      pts.push(hm.inlet.getWorldPosition(new THREE.Vector3()));
      this.hose.setStyle(hm.hoseColor ?? 0x2e8b3d, hm.hoseR ?? 0.012); this.hose.group.visible = true; this.hose.update(pts);
    } else this.hose.group.visible = false;
    this.parts.update(dt);
  }

  private swapMain(id: ToolId | null) {
    if (this.shownMain) { const m = this.model(this.shownMain); m.group.removeFromParent(); m.body?.removeFromParent(); }
    this.shownMain = id;
    if (!id) return;
    const m = this.model(id);
    this.player.handMain.add(m.group);
    if (m.body) this.player.torso.add(m.body);
  }
  private swapOff(id: ToolId | null) {
    if (this.shownOff) this.model(this.shownOff).group.removeFromParent();
    this.shownOff = id;
    if (id) this.player.handOff.add(this.model(id).group);
  }
  private swapCart(on: boolean) {
    const m = this.model('cart');
    if (this.shownCart) m.group.removeFromParent();
    this.shownCart = on;
    this.player.gripIK = on;
    if (on) this.player.group.add(m.group);
  }

  /** ماذا يحصل أثناء الحركة: ماي/تراب/حبيبات، ولقط المقص */
  private onFrame(job: Job, t: number, dt: number) {
    const m = job.tool ? this.model(job.tool) : null;
    const tipW = (o?: THREE.Object3D) => (o ?? this.player.handMain).getWorldPosition(new THREE.Vector3());
    const worldDir = () => {   // اتجاه +Y لأداة اليد
      const obj = m?.group ?? this.player.handMain; obj.getWorldQuaternion(this.tq);
      return new THREE.Vector3(0, 1, 0).applyQuaternion(this.tq);
    };
    const toAim = (from: THREE.Vector3) => {
      const d = new THREE.Vector3(job.aim.x - from.x, 0, job.aim.z - from.z), dist = Math.hypot(d.x, d.z);
      d.normalize(); return { d, dist };
    };
    switch (job.anim) {
      case 'pour': {
        if (t > 0.47 && t < 0.8) {
          const o = tipW(m?.tip), { d, dist } = toAim(o), sp = THREE.MathUtils.clamp(dist / 0.55, 0.9, 4.5);
          const dir = new THREE.Vector3(d.x, 0.12, d.z).normalize();
          if (job.tool === 'fertilizer') this.parts.emit('grain', o, dir, sp, 0.5, 3, 0.012, 0.9, 7);
          else this.parts.emit('water', o, dir, sp, 0.18, 4, 0.02, 0.9, 9);
        }
        break;
      }
      case 'spray': {
        if (t > 0.2 && t < 0.82) {
          const o = tipW(m?.tip), dir = worldDir();
          dir.y -= 0.15; dir.normalize();
          const wide = job.tool === 'sprinkler';
          this.parts.emit(wide ? 'spray' : 'water', o, dir, wide ? 4.2 : 6.2, wide ? 0.55 : 0.12, wide ? 5 : 4, wide ? 0.014 : 0.02, wide ? 0.55 : 0.7, wide ? 6 : 9);
        }
        break;
      }
      case 'reach': {
        if (t > 0.45 && t < 0.62 && job.kind) {
          const o = tipW(), { d, dist } = toAim(o), sp = THREE.MathUtils.clamp(dist / 0.5, 0.8, 3);
          this.parts.emit(job.kind, o, new THREE.Vector3(d.x, 0.1, d.z), sp, 0.6, 3, job.kind === 'water' ? 0.02 : 0.014, 0.7, 8);
        }
        break;
      }
      case 'chop': case 'dig': {
        const hits = job.anim === 'chop' ? [0.5] : [0.33, 0.63];
        for (const h of hits) if (t >= h && t - dt / DUR[job.anim] < h) {
          const o = tipW(m?.tip); o.y = 0.08;
          this.parts.emit(job.kind ?? 'dust', o, new THREE.Vector3(0, 1, 0), 1.8, 1.6, job.anim === 'chop' ? 12 : 9, 0.03, 0.6, 9);
        }
        break;
      }
      case 'snip': {
        const open = t > 0.25 && t < 0.78 ? 0.5 + 0.5 * Math.sin((t - 0.25) * 36) : 0;
        m?.setOpen?.(open);
        break;
      }
      default: break;
    }
    if (job.anim !== 'snip') m?.setOpen?.(0);
  }
}
