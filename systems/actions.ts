import * as THREE from 'three';

export type ActionKind = 'plant' | 'water' | 'harvest' | 'feed' | 'feedHay';
type Arm = { shoulder: THREE.Object3D; elbow: THREE.Object3D };
type Leg = { hip: THREE.Object3D; knee: THREE.Object3D };
export type Rig = {
  group: THREE.Group; torso: THREE.Group; head: THREE.Object3D; skirt: THREE.Object3D;
  armL: Arm; armR: Arm; legL: Leg; legR: Leg;
  reachArm: (a: Arm, s: number, target: THREE.Vector3) => void;
};

const DUR: Record<ActionKind, number> = { plant: 3.4, water: 2.8, harvest: 3.2, feed: 3.2, feedHay: 3.2 };
const ease = (a: number, b: number, u: number) => THREE.MathUtils.smoothstep(u, a, b);

export function createActions(r: Rig) {
  const m = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  const mesh = (g: THREE.BufferGeometry, color: number, p: THREE.Object3D = r.group) => {
    const o = new THREE.Mesh(g, m(color)); o.visible = false; p.add(o); return o;
  };
  // أدوات تظهر فقط أثناء الحركة
  const can = new THREE.Group(); r.group.add(can); can.visible = false;
  const part = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => {
    const o = mesh(g, 0x3f7f6a, can); o.visible = true; o.position.set(x, y, z); o.rotation.x = rx;
  };
  part(new THREE.CylinderGeometry(0.1, 0.11, 0.18, 12), 0, -0.12, 0.05);
  part(new THREE.TorusGeometry(0.07, 0.012, 6, 16, Math.PI), 0, -0.02, 0.05);
  part(new THREE.CylinderGeometry(0.018, 0.03, 0.24, 8), 0, -0.09, 0.22, 1.15);
  const basket = mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.2, 14, 1, true), 0x9a6b35);
  basket.position.set(-0.45, 0.1, 0.35);
  const item = mesh(new THREE.SphereGeometry(0.05, 10, 8), 0xd9822b);
  const soil = mesh(new THREE.SphereGeometry(0.17, 12, 8), 0x6b4a2b);
  const bits = Array.from({ length: 24 }, () => mesh(new THREE.SphereGeometry(0.018, 6, 4), 0x6fc3ff));
  // العلف: صحن بيد اليسار وحبوب تنرمي باليمين
  const bowl = mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.09, 12), 0x9a6b35);
  const bowlGrain = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 12), 0xe6c04a, bowl); bowlGrain.position.y = 0.04; bowlGrain.visible = true;
  const grain = Array.from({ length: 22 }, () => mesh(new THREE.SphereGeometry(0.022, 6, 4), 0xe6c04a));
  // تبن وبرسيم للبقر والماعز: حزمة بيد اليسار وقطع تنرمي على الأرض
  const hayBundle = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.24), 0xcdb560);
  const hayGreen = mesh(new THREE.BoxGeometry(0.3, 0.05, 0.2), 0x7fae4a, hayBundle); hayGreen.position.y = 0.09; hayGreen.visible = true;
  const hayBits = Array.from({ length: 12 }, (_, i) => mesh(new THREE.BoxGeometry(0.16, 0.06, 0.1), i % 3 === 0 ? 0x7fae4a : 0xcdb560));
  const hand2 = new THREE.Vector3();

  let kind: ActionKind | null = null, t = 0, yaw = 0, done: (() => void) | undefined;
  const hand = new THREE.Vector3(), tl = new THREE.Vector3(), tr = new THREE.Vector3(), w3 = new THREE.Vector3();
  const rest = new THREE.Quaternion(), ik = new THREE.Quaternion(), e = new THREE.Euler();

  const stop = () => {
    if (!kind) return;
    kind = null; done?.(); done = undefined;
    [can, basket, item, soil, bowl, hayBundle, ...bits, ...grain, ...hayBits].forEach(o => o.visible = false);
    r.torso.position.set(0, 0, 0); r.torso.rotation.set(0, 0, 0); r.head.rotation.set(0, 0, 0);
    r.skirt.rotation.set(0, 0, 0); r.skirt.scale.set(1, 1, 1);
    for (const l of [r.legL, r.legR]) { l.hip.position.y = 0.92; l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
    r.armL.shoulder.rotation.set(0, 0, -0.08); r.armR.shoulder.rotation.set(0, 0, 0.08);
    r.armL.elbow.rotation.set(0, 0, 0); r.armR.elbow.rotation.set(0, 0, 0);
  };

  // يمد الذراع نحو هدف (بإحداثيات الشخصية) مع مزج ناعم من وضع الوقوف
  const reach = (a: Arm, s: number, local: THREE.Vector3, w: number) => {
    r.reachArm(a, s, r.group.localToWorld(w3.copy(local)));
    ik.copy(a.shoulder.quaternion);
    a.shoulder.quaternion.copy(rest.setFromEuler(e.set(0, 0, s * 0.08))).slerp(ik, w);
    ik.copy(a.elbow.quaternion);
    a.elbow.quaternion.identity().slerp(ik, w);
  };

  return {
    get busy() { return kind !== null; },
    stop,
    play(k: ActionKind, target: THREE.Vector3 | null, onDone?: () => void) {
      stop();
      kind = k; t = 0; done = onDone; yaw = r.group.rotation.y;
      if (target) {
        const dx = target.x - r.group.position.x, dz = target.z - r.group.position.z;
        if (Math.hypot(dx, dz) > 0.2) yaw = Math.atan2(dx, dz);
      }
    },
    update(dt: number) {
      if (!kind) return;
      t += dt;
      const u = t / DUR[kind];
      if (u >= 1) return stop();
      const diff = yaw - r.group.rotation.y;
      r.group.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 10);
      const w = ease(0.03, 0.22, u) * (1 - ease(0.84, 1, u));

      // الجسم: ركبة على الأرض (زرع) أو قرفصة (حصاد) أو وقفة (سقي)
      const drop = (kind === 'plant' ? 0.41 : kind === 'harvest' ? 0.25 : 0) * w;
      const lean = (kind === 'plant' ? 1.05 : kind === 'harvest' ? 0.85 : 0.15) * w;
      r.torso.rotation.set(lean, 0, 0);
      r.torso.position.set(0, 1 - Math.cos(lean) - drop, -Math.sin(lean));
      r.head.rotation.set(-lean * 0.3, 0, 0);
      r.legL.hip.position.y = r.legR.hip.position.y = 0.92 - drop;
      if (kind === 'plant') {
        r.legL.hip.rotation.x = -1.45 * w; r.legL.knee.rotation.x = 1.5 * w;
        r.legR.hip.rotation.x = 0; r.legR.knee.rotation.x = 1.57 * w;
      } else {
        const a = Math.acos(1 - drop / 0.88);
        for (const l of [r.legL, r.legR]) { l.hip.rotation.x = -a; l.knee.rotation.x = 2 * a; }
      }
      r.skirt.scale.y = 1 - drop * 0.9; r.skirt.rotation.x = -lean * 0.4;

      tl.set(-0.14, 0.45, 0.55); tr.set(0.14, 0.45, 0.55);
      if (kind === 'plant') {
        const dig = ease(0.2, 0.25, u) * (1 - ease(0.43, 0.48, u)), s = Math.sin(t * 13);
        tl.set(-0.13, 0.2 + dig * Math.max(0, s) * 0.12, 0.68 + dig * s * 0.07);
        tr.set(0.13, 0.2 + dig * Math.max(0, -s) * 0.12, 0.68 - dig * s * 0.07);
        if (u > 0.46 && u < 0.62) tr.set(0.04, 0.34 - ease(0.48, 0.58, u) * 0.17, 0.7);
        if (u > 0.62) { const sweep = Math.abs(Math.sin((u - 0.62) * 24)) * 0.16; tl.x = -0.06 - sweep; tr.x = 0.06 + sweep; }
      } else if (kind === 'water') {
        tr.set(0.2, 1.08, 0.42); tl.set(-0.34, 0.82, 0.08);
      } else if (kind === 'feed' || kind === 'feedHay') {
        const cy = (t * 1.5) % 1, thr = ease(0.4, 0.72, cy) * (1 - ease(0.85, 1, cy));   // تغرف من الصحن ثم تنثر
        tl.set(-0.2, 0.78, 0.46);
        tr.set(-0.1 + 0.4 * thr, 0.8 + 0.22 * Math.sin(thr * Math.PI), 0.42 + 0.45 * thr);
      } else {
        const put = ease(0.5, 0.7, u);
        tr.set(0.1, 0.55, 0.68).lerp(hand.set(-0.34, 0.5, 0.4), put);
        tl.set(-0.42, 0.42, 0.38);
      }
      r.group.updateMatrixWorld(true);
      reach(r.armL, -1, tl, w); reach(r.armR, 1, tr, w);
      r.group.updateMatrixWorld(true);
      r.group.worldToLocal(r.armR.elbow.localToWorld(hand.set(0, -0.4, 0)));

      if (kind === 'plant') {
        item.visible = u > 0.45 && u < 0.64;
        item.scale.setScalar(0.5);
        item.position.copy(hand); if (u > 0.57) item.position.y = 0.06;
        soil.visible = u > 0.25 && u < 0.97;
        soil.position.set(0, 0.01, 0.75);
        soil.scale.set(1, 0.12 + 0.3 * ease(0.62, 0.82, u), 1);
      } else if (kind === 'feedHay') {
        hayBundle.visible = w > 0.15;
        r.group.worldToLocal(r.armL.elbow.localToWorld(hand2.set(0, -0.4, 0)));
        hayBundle.position.copy(hand2); hayBundle.position.y -= 0.02;
        const cy = (t * 1.5) % 1, throwing = w > 0.5 && cy > 0.5 && cy < 0.98;
        hayBits.forEach((g, i) => {
          g.visible = throwing;
          const p = Math.min(1, Math.max(0, (cy - 0.5) / 0.48)) * (0.6 + (i % 4) * 0.1);
          g.position.set(hand.x + Math.sin(i * 5) * 0.4 * p, Math.max(0.05, hand.y + 0.15 * p - 1.1 * p * p), hand.z + 0.15 + 2.0 * p);
          g.rotation.y = i;
        });
      } else if (kind === 'feed') {
        bowl.visible = w > 0.15;
        r.group.worldToLocal(r.armL.elbow.localToWorld(hand2.set(0, -0.4, 0)));
        bowl.position.copy(hand2); bowl.position.y -= 0.02;
        const cy = (t * 1.5) % 1, throwing = w > 0.5 && cy > 0.5 && cy < 0.98;
        grain.forEach((g, i) => {
          g.visible = throwing;
          const p = Math.min(1, Math.max(0, (cy - 0.5) / 0.48)) * (0.55 + (i % 5) * 0.12);
          g.position.set(hand.x + Math.sin(i * 7) * 0.55 * p, Math.max(0.03, hand.y + 0.2 * p - 1.2 * p * p), hand.z + 0.15 + 2.6 * p);
        });
      } else if (kind === 'water') {
        can.visible = w > 0.3;
        can.position.copy(hand);
        can.rotation.x = 0.65 * ease(0.22, 0.35, u) * (1 - ease(0.75, 0.85, u));
        const pour = u > 0.32 && u < 0.78;
        bits.forEach((b, i) => {
          b.visible = pour;
          const p = (t * 1.8 + i / bits.length) % 1;
          b.position.set(hand.x + Math.sin(i * 7) * 0.09 * p, hand.y - 0.18 - (hand.y - 0.22) * p * p, hand.z + 0.34 + 0.4 * p);
        });
      } else {
        basket.visible = w > 0.05;
        item.scale.setScalar(1.3);
        item.visible = u > 0.45 && u < 0.86;
        if (u < 0.71) item.position.copy(hand);
        else item.position.set(basket.position.x, 0.42 - 0.28 * ease(0.71, 0.8, u), basket.position.z);
      }
    }
  };
}
