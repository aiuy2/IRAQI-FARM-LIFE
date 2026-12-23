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

type Act = 'walk' | 'hammer' | 'shovel' | 'lay' | 'pick' | 'point' | 'rest';
// خطوة: يروح للنقطة، وبعدها يسوي الحركة لمدة t ثانية (yaw = اتجاه وجهه، carry = شايل طابوق بعدها)
type Step = { p: [number, number, number]; a?: Act; t?: number; yaw?: number; carry?: boolean };
type Worker = {
  g: THREE.Group; body: THREE.Group; torso: THREE.Group; head: THREE.Group;
  hips: THREE.Group[]; knees: THREE.Group[]; arms: THREE.Group[]; elbows: THREE.Group[];
  hammer: THREE.Group; shovel: THREE.Group; brick: THREE.Object3D;
  steps: Step[]; i: number; wait: number; carry: boolean; cycle: number;
};
const joint = (p: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
const limb = (p: THREE.Object3D, r0: number, r1: number, len: number, c: number) => {
  add(p, new THREE.CylinderGeometry(r0, r1, len, 8), c, 0, -len / 2, 0);
  add(p, new THREE.SphereGeometry(r0, 8, 6), c, 0, 0, 0);
};
const ball = (p: THREE.Object3D, r: number, c: number, x: number, y: number, z: number) => add(p, new THREE.SphereGeometry(r, 12, 9), c, x, y, z);

function worker(parent: THREE.Object3D, look: { skin: number; shirt: number; pants: number; vest: number; hat: number }, steps: Step[]): Worker {
  const g = joint(parent, ...steps[0].p), body = joint(g, 0, 0, 0);
  const hips: THREE.Group[] = [], knees: THREE.Group[] = [], arms: THREE.Group[] = [], elbows: THREE.Group[] = [];
  box(body, .34, .18, .22, look.pants, 0, .93, 0);
  for (const s of [-1, 1]) {
    const h = joint(body, s * .11, .92, 0); limb(h, .1, .08, .43, look.pants);
    const k = joint(h, 0, -.43, 0); limb(k, .08, .06, .42, look.pants);
    box(k, .15, .11, .28, 0x4a3320, 0, -.45, .05);   // بسطال
    hips.push(h); knees.push(k);
  }
  const torso = joint(body, 0, .98, 0);
  add(torso, new THREE.CylinderGeometry(.23, .17, .56, 12), look.shirt, 0, .28, 0).scale.z = .65;
  add(torso, new THREE.CylinderGeometry(.24, .19, .42, 12, 1, true), look.vest, 0, .3, 0).scale.z = .7;
  for (const y of [.18, .3]) add(torso, new THREE.CylinderGeometry(.235, .225, .035, 12, 1, true), 0xdfe6e8, 0, y, 0).scale.z = .72;
  box(torso, .37, .06, .25, 0x2b2118, 0, .02, 0);   // حزام
  cyl(torso, .065, .1, look.skin, 0, .6, 0);
  const head = joint(torso, 0, .74, 0);
  ball(head, .14, look.skin, 0, 0, 0).scale.y = 1.12;
  for (const s of [-1, 1]) { ball(head, .018, 0x1a120c, s * .05, .02, .132); box(head, .06, .015, .02, 0x1a120c, s * .05, .055, .135); ball(head, .03, look.skin, s * .14, 0, 0); }
  box(head, .035, .06, .04, look.skin, 0, -.015, .145);
  box(head, .11, .028, .03, 0x1a120c, 0, -.065, .13);   // شارب
  add(head, new THREE.SphereGeometry(.165, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), look.hat, 0, .07, 0);
  cyl(head, .19, .02, look.hat, 0, .075, .02);
  for (const s of [-1, 1]) {
    const a = joint(torso, s * .27, .5, 0); limb(a, .075, .055, .3, look.shirt);
    const e = joint(a, 0, -.3, 0); limb(e, .052, .04, .27, look.skin);
    ball(e, .055, 0xc9a227, 0, -.3, 0);   // كفوف شغل
    arms.push(a); elbows.push(e);
  }
  const hammer = joint(elbows[1], 0, -.3, 0);
  box(hammer, .04, .04, .32, 0x7a5130, 0, 0, .13); box(hammer, .09, .18, .09, 0x555b61, 0, 0, .3);
  const shovel = joint(elbows[1], 0, -.3, 0);
  box(shovel, .04, .8, .04, 0x7a5130, 0, -.25, 0); box(shovel, .22, .26, .04, 0x6f7478, 0, -.76, 0);
  shovel.rotation.x = -.3;
  const brick = box(torso, .48, .2, .24, 0xb5643c, 0, .14, .4);
  hammer.visible = shovel.visible = brick.visible = false;
  return { g, body, torso, head, hips, knees, arms, elbows, hammer, shovel, brick, steps, i: 0, wait: 0, carry: false, cycle: Math.random() * 6 };
}

function stepWorker(w: Worker, dt: number) {
  const st = w.steps[w.i], pos = w.g.position;
  const dx = st.p[0] - pos.x, dy = st.p[1] - pos.y, dz = st.p[2] - pos.z, d = Math.hypot(dx, dy, dz);
  const climbing = Math.abs(dy) > .02;
  let act: Act = 'walk', yaw = w.g.rotation.y;
  if (d > .02) {
    const sp = Math.min(d, (climbing ? .55 : w.carry ? .8 : 1.15) * dt);
    pos.x += dx / d * sp; pos.y += dy / d * sp; pos.z += dz / d * sp;
    yaw = climbing ? Math.PI : Math.atan2(dx, dz);   // على الدرج وجهه للدرج
    w.cycle += sp * (climbing ? 7 : 4.6);
  } else {
    act = st.a ?? 'rest'; yaw = st.yaw ?? yaw; w.wait += dt; w.cycle += dt;
    if (w.wait >= (st.t ?? 0)) { w.wait = 0; w.carry = st.carry ?? w.carry; w.i = (w.i + 1) % w.steps.length; }
  }
  const turn = yaw - w.g.rotation.y;
  w.g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 7);

  const c = w.cycle, sin = Math.sin(c);
  const hip = [0, 0], knee = [0, 0], arm = [0, 0], elbow = [-.15, -.15];
  let bend = 0, drop = 0, look = 0;
  if (d > .02 && climbing) {
    for (let j = 0; j < 2; j++) {
      const k = Math.sin(c + j * Math.PI);
      hip[j] = -.55 - k * .45; knee[j] = .9 + k * .5; arm[j] = -2.2 + k * .5; elbow[j] = -.5 + k * .3;
    }
  } else if (act === 'walk') {
    for (let j = 0; j < 2; j++) {
      const k = j ? -sin : sin;
      hip[j] = k * .55; knee[j] = Math.max(0, -Math.cos(c + j * Math.PI)) * .8; arm[j] = -k * .45; elbow[j] = -.3;
      if (w.carry) { arm[j] = -.55; elbow[j] = -1.1; }
    }
    drop = -Math.abs(sin) * .035 + .035; bend = w.carry ? -.08 : .05;
  } else if (act === 'hammer') {
    const k = Math.pow(Math.abs(Math.sin(c * 3.2)), 3);
    arm[1] = -1.7 + k * .8; elbow[1] = -1.5 + k * 1.2; arm[0] = -1.1; elbow[0] = -.6; bend = .12; look = .2;
  } else if (act === 'shovel') {
    const k = (Math.sin(c * 2.4) + 1) / 2;
    bend = .7 - k * .5; drop = -.12 * (1 - k); hip[0] = hip[1] = -.35; knee[0] = knee[1] = .6;
    arm[0] = -.9 - k * .6; arm[1] = -.4 - k * .9; elbow[0] = elbow[1] = -.4;
  } else if (act === 'lay' || act === 'pick') {
    const k = (1 - Math.cos(Math.min(1, w.wait / (st.t ?? 1)) * Math.PI * 2)) / 2;
    drop = -.35 * k; bend = .85 * k; hip[0] = hip[1] = -1.0 * k; knee[0] = knee[1] = 1.6 * k;
    arm[0] = arm[1] = -1.1 * k - .2; elbow[0] = elbow[1] = -.4; look = .3;
  } else if (act === 'point') {
    arm[1] = -1.5 + Math.sin(c * 1.3) * .35; elbow[1] = -.2; arm[0] = .15; elbow[0] = -1.2;
  } else { bend = Math.sin(c * 1.5) * .02; }
  for (let j = 0; j < 2; j++) {
    w.hips[j].rotation.x = hip[j]; w.knees[j].rotation.x = knee[j];
    w.arms[j].rotation.x = arm[j]; w.elbows[j].rotation.x = elbow[j];
  }
  w.torso.rotation.x = bend; w.body.position.y = drop;
  w.head.rotation.set(look, act === 'rest' || act === 'point' ? Math.sin(c * .7) * .6 : 0, 0);
  w.hammer.visible = act === 'hammer'; w.shovel.visible = act === 'shovel';
  w.brick.visible = w.carry && !climbing || (w.carry && d > .02);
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

  get group() { return this.extra; }

  setLevel(lv: number, house?: THREE.Object3D) {
    this.level = lv; this.upper.visible = true; clear(this.upper); clear(this.yard); this.top = 0;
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
    const merlon = (x: number, base: number, z: number) => {
      box(u, .45, .32, .28, wall, x, base + .16, z); box(u, .24, .24, .24, trim, x, base + .43, z);
    };
    if (lv >= 10) {  // الفيلا الفخمة: قبة وأبراج وبوابة ذهبية
      for (const x of [-4.4, 9.2]) { cyl(u, .75, this.top - 1.9, wall, x, (this.top + 1.9) / 2 + 1, 2.4); box(u, 1.8, .25, 1.8, trim, x, this.top + 1.1, 2.4);
        for (const dx of [-.7, 0, .7]) for (const dz of [-.7, 0, .7]) if (dx || dz) merlon(x + dx, this.top + 1.22, 2.4 + dz);
        cyl(u, .04, 1.5, trim, x, this.top + 2, 2.4); box(u, .75, .4, .04, 0x8b1e2d, x + .4, this.top + 2.5, 2.4);
      }
      // شرفات سطح الطابق الأعلى + واجهة مدرجة بالنص
      for (let x = -3.9; x <= 4.95; x += .98) { if (Math.abs(x - .5) > 1.7) merlon(x, this.top + .02, 3.05); merlon(x, this.top + .02, -3.05); }
      for (let z = -2; z <= 2.1; z += 1) for (const x of [-4.05, 5.05]) merlon(x, this.top + .02, z);
      for (const [bw, y] of [[3.2, .3], [2.2, .8], [1.2, 1.3]]) {
        box(u, bw, .45, .35, wall, .5, this.top + y, 3.05); box(u, bw + .15, .1, .45, trim, .5, this.top + y + .26, 3.05);
      }
      // شرفات الجزء المكشوف من الطابق الثاني
      for (let x = 5.9; x <= 8.8; x += .95) for (const z of [-3.05, 3.05]) merlon(x, this.top - 2.98, z);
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
    const s = this.site, h = Math.max(3.6, this.top + (target >= 4 ? 2.8 : 0));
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
    // درج على مقدمة السكلة
    for (const x of [-5.25, -4.65]) box(s, .07, 4.3, .07, 0x8a6a40, x, 2.15, 2.92);
    for (let y = .3; y < 4.2; y += .32) box(s, .6, .05, .07, 0x8a6a40, 0, y, 0).position.set(-4.95, y, 2.92);
    const L = (shirt: number, vest: number, hat: number, skin = 0xb98562, pants = 0x34465c) => ({ shirt, vest, hat, skin, pants });
    const up = 3.45, mid = 1.65;
    this.workers = [
      // الحمّال: يشيل طابوق من الكومة، يصعد الدرج، ينزّله فوگ ويرجع
      worker(s, L(0x5a6b7a, 0xff6a13, 0xf5c518), [
        { p: [3.1, 0, 6.4], a: 'pick', t: 2.2, yaw: Math.PI / 2 * .4, carry: true },
        { p: [-4.2, 0, 6.1] }, { p: [-4.95, 0, 3.3] }, { p: [-4.95, up, 3.25] }, { p: [-4.95, up, 1.2] },
        { p: [-4.95, up, .6], a: 'lay', t: 2.5, yaw: Math.PI / 2, carry: false },
        { p: [-4.95, up, 3.25] }, { p: [-4.95, 0, 3.3] }, { p: [-4.2, 0, 6.1] }
      ]),
      // البنّاء فوگ السكلة: يدگ ويتنقل
      worker(s, L(0x7a4a32, 0x9acd32, 0xf4f4f4, 0xa87250), [
        { p: [-4.9, up, -1.8], a: 'hammer', t: 6, yaw: Math.PI / 2 }, { p: [-4.9, up, -.6], a: 'lay', t: 3, yaw: Math.PI / 2 }
      ]),
      worker(s, L(0x3f5c46, 0xff6a13, 0xe0462f), [
        { p: [-5, mid, -2], a: 'hammer', t: 5, yaw: Math.PI / 2 }, { p: [-5, mid, 1.4], a: 'hammer', t: 4, yaw: Math.PI / 2 }
      ]),
      // العجّان: يشيل رمل للجبّالة
      worker(s, L(0x8c8c8c, 0x9acd32, 0xf5c518, 0x9c6a48, 0x4a4036), [
        { p: [-2.7, 0, 7.2], a: 'shovel', t: 5, yaw: -Math.PI / 2 }, { p: [-2.4, 0, 7.2], a: 'shovel', t: 2.6, yaw: Math.PI / 2 },
        { p: [-2.4, 0, 7.2], a: 'rest', t: 2 }
      ]),
      // الأسطة: يشرف ويأشر
      worker(s, L(0xe8e2d0, 0x2f7fd1, 0xf4f4f4, 0xb98562, 0x222831), [
        { p: [1, 0, 8], a: 'point', t: 6, yaw: -2.5 }, { p: [4.8, 0, 5.4], a: 'rest', t: 4, yaw: -2 },
        { p: [2, 0, 3.9], a: 'point', t: 4, yaw: Math.PI }, { p: [2, 0, 6.2] }
      ])
    ];
  }

  update(dt: number, progress: number, inside: boolean) {
    this.t += dt; this.inside = inside;
    this.extra.position.copy(HOUSE_POS); this.site.position.copy(HOUSE_POS);
    this.upper.visible = !inside;
    for (const w of this.workers) stepWorker(w, dt);
    if (this.mixer) this.mixer.rotation.y += dt * 3;
    for (const m of this.rising) { const f = Math.max(.08, progress); m.scale.y = f; m.position.y = 1.55 * f; }
  }

  camBlocked(x: number, y: number, z: number, r: number) {
    return !this.inside && this.level >= 4 && y > 3.4 && y < this.top &&
      x > HOUSE_POS.x - 4.4 - r && x < HOUSE_POS.x + 9.2 + r && Math.abs(z - HOUSE_POS.z) < 3.3 + r;
  }
}
