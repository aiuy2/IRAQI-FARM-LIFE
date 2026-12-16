import * as THREE from 'three';
import { createActions, type ActionKind } from './systems/actions';

// ألوان الفلاح — غيّر هذي الأرقام حتى تبدّل اللبس
const JACKET_COLOR = 0x46586f;  // القمصلة (أزرق)
const SHIRT_COLOR = 0xe6e2da;   // التيشيرت والأكمام المطوية (أبيض)
const PANTS_COLOR = 0x454a55;   // البنطلون (رمادي غامق)
const BOOT_COLOR = 0x5c5a3c;    // الجزمة (زيتوني)
const STRAW_COLOR = 0xd8bd86;   // شفقة الخوص

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
  const cloth = mat(JACKET_COLOR), skin = mat(0xe0a077, 0.65), shirt = mat(SHIRT_COLOR, 0.9);
  const dark = mat(0x2a1c15), leather = mat(0x4a452f), pants = mat(PANTS_COLOR);
  const boot = mat(BOOT_COLOR, 0.6), straw = mat(STRAW_COLOR, 1), brass = mat(0xc9b183, 0.45), white = mat(0xf7f4ee, 0.5);
  cloth.side = straw.side = THREE.DoubleSide;

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material,
    x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
    parent.add(mesh); return mesh;
  };
  const ball = (r: number) => new THREE.SphereGeometry(r, 14, 12);
  const tube = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 10);
  const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 18);
  const joint = (parent: THREE.Object3D, x: number, y: number) => {
    const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p;
  };

  const torso = new THREE.Group(); group.add(torso);
  const v2 = (pts: number[][]) => pts.map(p => new THREE.Vector2(p[0], p[1]));
  // التيشيرت الأبيض (ببطن خفيف)
  add(torso, lathe([[0.22, 1.0], [0.262, 1.14], [0.255, 1.3], [0.265, 1.45], [0.16, 1.57], [0.08, 1.6]]), shirt, 0, 0, 0, 1, 1, 0.76);
  // القمصلة مفتوحة من الأمام
  add(torso, new THREE.LatheGeometry(v2([[0.295, 0.9], [0.28, 1.12], [0.278, 1.3], [0.293, 1.45], [0.18, 1.575], [0.1, 1.61]]), 24, 0.48, Math.PI * 2 - 0.96), cloth, 0, 0, 0, 1, 1, 0.8);
  // ورك البنطلون + الحزام والبكلة
  add(torso, tube(0.23, 0.19, 0.18), pants, 0, 0.93, 0, 1, 1, 0.76);
  add(torso, tube(0.248, 0.248, 0.065), leather, 0, 1.02, 0, 1, 1, 0.79);
  add(torso, new THREE.BoxGeometry(0.11, 0.08, 0.02), brass, 0, 1.02, 0.198);
  add(torso, new THREE.BoxGeometry(0.065, 0.042, 0.022), leather, 0, 1.02, 0.2);
  // أزرار وجيوب وياخة
  for (const y of [1.1, 1.2, 1.3, 1.4]) add(torso, ball(0.014), brass, -0.134, y, 0.2);
  const front = (geo: THREE.BufferGeometry, m: THREE.Material, a: number, y: number, r: number) => {
    const o = add(torso, geo, m, Math.sin(a) * r, y, Math.cos(a) * r * 0.8); o.rotation.y = a; return o;
  };
  for (const s of [-1, 1]) {
    front(new THREE.BoxGeometry(0.11, 0.1, 0.02), cloth, s * 0.8, 1.35, 0.29);
    front(new THREE.BoxGeometry(0.115, 0.03, 0.028), cloth, s * 0.8, 1.405, 0.293);
    front(new THREE.BoxGeometry(0.12, 0.12, 0.022), cloth, s * 0.85, 1.02, 0.297);
    const collar = add(torso, new THREE.BoxGeometry(0.075, 0.13, 0.025), cloth, s * 0.095, 1.54, 0.14);
    collar.rotation.set(-0.45, s * 0.35, s * 0.55);
  }
  const skirt = joint(torso, 0, 1.02);   // باقي للحركات (بدون دشداشة)

  // الرأس والوجه (كارتوني: أكبر شوية)
  add(torso, tube(0.075, 0.085, 0.14), skin, 0, 1.62);
  const head = joint(torso, 0, 1.82); head.scale.setScalar(1.18);
  add(head, ball(0.17), skin, 0, 0, 0, 0.96, 1.08, 0.96);
  for (const s of [-1, 1]) {
    add(head, ball(0.034), white, s * 0.06, 0.022, 0.142, 1, 1.15, 0.6);
    add(head, ball(0.017), dark, s * 0.056, 0.02, 0.164);
    const brow = add(head, new THREE.CapsuleGeometry(0.013, 0.055, 3, 8), dark, s * 0.064, 0.082, 0.152);
    brow.rotation.z = Math.PI / 2 - s * 0.14;
    add(head, ball(0.047), skin, s * 0.17, 0, 0, 0.55, 1.1, 0.85); // أذن
  }
  add(head, ball(0.033), skin, 0, -0.025, 0.168, 1, 0.9, 1);       // خشم
  const smile = add(head, new THREE.TorusGeometry(0.052, 0.009, 8, 18, Math.PI * 0.7), dark, 0, -0.042, 0.148);
  smile.rotation.z = Math.PI * 1.15;
  // الشعر + شفقة الخوص
  add(head, new THREE.SphereGeometry(0.178, 18, 12, Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.62), dark, 0, 0.012, -0.012);
  const hat = joint(head, 0, 0.115); hat.rotation.x = -0.12;
  add(hat, lathe([[0.15, 0.012], [0.25, 0], [0.305, 0.022], [0.315, 0.035]]), straw);
  add(hat, lathe([[0.168, 0], [0.155, 0.09], [0.11, 0.135], [0, 0.145]]), straw);
  add(hat, tube(0.166, 0.17, 0.028), brass, 0, 0.025);

  // ذراع بمفصلين (كتف + كوع) وكف
  const arm = (s: number) => {
    const shoulder = joint(torso, s * 0.3, 1.44);
    add(shoulder, ball(0.085), cloth);
    add(shoulder, tube(0.08, 0.065, 0.32), cloth, 0, -0.16);
    const elbow = joint(shoulder, 0, -0.32);
    add(elbow, tube(0.065, 0.062, 0.17), cloth, 0, -0.08);
    add(elbow, tube(0.077, 0.077, 0.07), shirt, 0, -0.18);                  // الكم المطوي
    add(elbow, tube(0.05, 0.038, 0.13), skin, 0, -0.27);                    // الساعد
    const hand = joint(elbow, 0, -0.33);
    add(hand, tube(0.037, 0.033, 0.09), skin, 0, 0.0);                      // الرسغ (يسدّ الفراغ بين الكم واليد)
    add(hand, new THREE.BoxGeometry(0.036, 0.095, 0.086), skin, 0, -0.058); // الكف (عريض باتجاه الجسم)
    add(hand, new THREE.SphereGeometry(0.02, 10, 8), skin, 0, -0.012, 0, 0.9, 1.6, 2.1);   // ظهر الكف
    add(hand, new THREE.SphereGeometry(0.02, 10, 8), skin, 0, -0.105, 0, 0.9, 0.7, 2.3);   // مفاصل الأصابع
    const lens = [0.05, 0.058, 0.054, 0.043];
    for (let i = 0; i < 4; i++) {
      const L = lens[i], r = 0.0118 - i * 0.0004;
      const f1 = joint(hand, 0, -0.105); f1.position.z = (i - 1.5) * 0.021; f1.rotation.z = -s * (0.2 + i * 0.06);
      add(f1, new THREE.CapsuleGeometry(r, L, 3, 8), skin, 0, -(L / 2 + r));
      const f2 = joint(f1, 0, -(L + 2 * r)); f2.rotation.z = -s * 0.45;
      add(f2, new THREE.CapsuleGeometry(r * 0.92, L * 0.75, 3, 8), skin, 0, -(L * 0.375 + r * 0.92));
    }
    const th = joint(hand, -s * 0.006, -0.035); th.position.z = 0.045; th.rotation.x = -0.5; th.rotation.z = -s * 0.3;
    add(th, new THREE.CapsuleGeometry(0.0135, 0.04, 3, 8), skin, 0, -0.03);
    const th2 = joint(th, 0, -0.058); th2.rotation.x = -0.35;
    add(th2, new THREE.CapsuleGeometry(0.0122, 0.03, 3, 8), skin, 0, -0.022);
    shoulder.rotation.z = s * 0.08;
    return { shoulder, elbow };
  };
  // رجل بمفصلين (ورك + ركبة) ونعال
  const leg = (s: number) => {
    const hip = joint(group, s * 0.11, 0.92);
    add(hip, tube(0.112, 0.095, 0.44), pants, 0, -0.22);
    const knee = joint(hip, 0, -0.44);
    add(knee, ball(0.095), pants);
    add(knee, tube(0.095, 0.098, 0.2), pants, 0, -0.1);
    add(knee, tube(0.092, 0.075, 0.25), boot, 0, -0.31);                    // ساق الجزمة
    add(knee, tube(0.097, 0.097, 0.03), boot, 0, -0.19);
    add(knee, ball(0.085), boot, 0, -0.42, 0.055, 1, 0.65, 1.75);
    add(knee, new THREE.BoxGeometry(0.15, 0.028, 0.28), dark, 0, -0.464, 0.05);
    return { hip, knee };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // ظل دائري خفيف تحت القدمين
  const shadow = new THREE.Object3D();   // الظل الدائري تحت القدمين انلغى (يبقى ظل الشمس الطبيعي)

  scene.add(group);
  const position = new THREE.Vector3(0, 0, 8);
  const facing = new THREE.Vector3(0, 0, -1);
  group.position.copy(position);
  group.rotation.y = Math.PI;
  let phase = 0, blend = 0, idle = 0;
  let sleeping = false;
  let seated = false;
  const bodyBox = new THREE.Box3(), tmpBox = new THREE.Box3();


  // ---- جلسة السواق: ذراعان بمفصلين (IK بسيط) حتى تمسك الأيدي المقود فعلاً ----
  const L1 = 0.32, L2 = 0.33, DOWN = new THREE.Vector3(0, -1, 0);
  const tv = new THREE.Vector3(), vh = new THREE.Vector3(), pole = new THREE.Vector3(), nv = new THREE.Vector3();
  const ep = new THREE.Vector3(), fw = new THREE.Vector3(), qi = new THREE.Quaternion();
  const reachArm = (a: { shoulder: THREE.Object3D; elbow: THREE.Object3D }, s: number, target: THREE.Vector3) => {
    tv.copy(target); torso.worldToLocal(tv); tv.sub(a.shoulder.position);   // الهدف بإحداثيات الكتف
    const d = THREE.MathUtils.clamp(tv.length(), 0.2, (L1 + L2) * 0.995);
    vh.copy(tv).normalize();
    const A = Math.acos(THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    pole.set(s * 0.7, -1, -0.4);                                              // الكوع ينزل للخارج
    nv.copy(pole).addScaledVector(vh, -pole.dot(vh)).normalize();
    ep.copy(vh).multiplyScalar(L1 * Math.cos(A)).addScaledVector(nv, L1 * Math.sin(A));
    a.shoulder.quaternion.setFromUnitVectors(DOWN, ep.clone().normalize());
    fw.copy(vh).multiplyScalar(d).sub(ep).normalize().applyQuaternion(qi.copy(a.shoulder.quaternion).invert());
    a.elbow.quaternion.setFromUnitVectors(DOWN, fw);
  };

  const lieMatrix = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0));

  const actions = createActions({ group, torso, head, skirt, armL, armR, legL, legR, reachArm });

  return {
    group, position, facing,
    /** حركة تفاعلية (زرع/سقي/حصاد) — بصرية فقط */
    act(kind: ActionKind, target: THREE.Vector3 | null, onDone?: () => void) {
      if (sleeping || seated) return onDone?.();
      actions.play(kind, target, onDone);
      if (target) facing.set(target.x - position.x, 0, target.z - position.z).normalize();
    },
    get sleeping() { return sleeping; },
    get seated() { return seated; },
    /** يجلس على مقعد الجرار (الرجلين للأمام والركبة مثنية) أو يقوم واقفاً */
    setSeated(on: boolean) {
      actions.stop();
      seated = on; shadow.visible = !on && !sleeping;
      if (!on) {
        legL.hip.rotation.set(0, 0, 0); legR.hip.rotation.set(0, 0, 0);
        legL.knee.rotation.set(0, 0, 0); legR.knee.rotation.set(0, 0, 0);
        armL.shoulder.rotation.set(0, 0, -0.08); armR.shoulder.rotation.set(0, 0, 0.08);
        armL.elbow.rotation.set(0, 0, 0); armR.elbow.rotation.set(0, 0, 0);
        torso.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); skirt.rotation.set(0, 0, 0);
      }
    },
    /** الأيدي تمسك المقود: أهداف بإحداثيات العالم (بعد تحديث مكان اللاعب) */
    holdWheel(left: THREE.Vector3, right: THREE.Vector3) {
      group.updateMatrixWorld(true);
      reachArm(armL, -1, left); reachArm(armR, 1, right);
    },
    /** يتمدد على الجربايه (الرأس باتجاه الوسادة -x) أو يقوم واقفاً */
    setSleeping(on: boolean, bedX = 0, bedZ = 0) {
      actions.stop();
      sleeping = on;
      shadow.visible = !on;
      if (on) {
        // نمدّد الجسم أولاً عند نقطة الأصل، نقيس حدوده الفعلية، ثم نضعه
        // بحيث يكون منتصفه بالضبط على منتصف الجربايه (عرضاً) والرأس عند الوسادة
        group.position.set(0, 0, 0);
        group.setRotationFromMatrix(lieMatrix);
        group.updateMatrixWorld(true);
        bodyBox.makeEmpty();
        group.traverse(o => {
          if (o !== shadow && (o as THREE.Mesh).isMesh) bodyBox.union(tmpBox.setFromObject(o));
        });
        position.set(
          bedX - 1.15 - bodyBox.min.x,            // الرأس باتجاه الوسادة (-x)
          0.6,                                    // الظهر على سطح الفراش
          bedZ - (bodyBox.min.z + bodyBox.max.z) / 2); // منتصف الجسم = منتصف الفراش
      } else {
        position.y = 0;
        group.rotation.set(0, Math.PI, 0);
      }
      group.position.copy(position);
    },
    // دوران ناعم نحو اتجاه الحركة
    turn(dir: THREE.Vector3, dt: number) {
      const diff = Math.atan2(dir.x, dir.z) - group.rotation.y;
      group.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 12);
    },
    // speed من 0 (واقف) إلى 1 (ركض)
    animate(dt: number, speed: number) {
      if (sleeping) {
        idle += dt; speed = 0;
        armL.shoulder.rotation.x = armR.shoulder.rotation.x = 0;
        armL.elbow.rotation.x = armR.elbow.rotation.x = -0.1;
        torso.rotation.x = 0; torso.position.y = Math.sin(idle * 1.5) * 0.01; // تنفّس
        legL.hip.rotation.x = legR.hip.rotation.x = 0; legL.knee.rotation.x = legR.knee.rotation.x = 0;
        return;
      }
      if (seated) {
        idle += dt;
        legL.hip.rotation.set(-Math.PI / 2, 0, -0.1); legR.hip.rotation.set(-Math.PI / 2, 0, 0.1);
        legL.knee.rotation.set(Math.PI / 2, 0, 0); legR.knee.rotation.set(Math.PI / 2, 0, 0);
        torso.rotation.x = 0.04; torso.position.y = Math.sin(idle * 1.6) * 0.006;
        return;
      }
      if (actions.busy) {   // أي حركة مشي تلغي الفعل فوراً
        if (speed > 0.02) actions.stop(); else { actions.update(dt); return; }
      }
      blend += (speed - blend) * Math.min(1, dt * 10);
      const run = THREE.MathUtils.smoothstep(blend, 0.72, 0.98);   // 0 مشي، 1 ركض
      phase += dt * (4.5 + 5 * blend + 3 * run) * (blend > 0.02 ? 1 : 0);
      idle += dt;
      const s = Math.sin(phase), c = Math.cos(phase), a = 0.6 * blend + 0.3 * run;
      legL.hip.rotation.x = s * a; legR.hip.rotation.x = -s * a;
      legL.knee.rotation.x = Math.max(0, c) * (blend * 0.9 + run * 0.8);
      legR.knee.rotation.x = Math.max(0, -c) * (blend * 0.9 + run * 0.8);
      armL.shoulder.rotation.x = -s * a; armR.shoulder.rotation.x = s * a;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.15 - 0.35 * blend - 1.05 * run;
      torso.rotation.x = 0.07 * blend + 0.13 * run + Math.sin(idle * 1.7) * 0.006 * (1 - blend);
      torso.rotation.y = s * 0.09 * blend; torso.rotation.z = c * 0.02 * blend + Math.sin(idle * 0.7) * 0.01 * (1 - blend);
      head.rotation.y = -s * 0.05 * blend + Math.sin(idle * 0.4) * Math.sin(idle * 0.17) * 0.18 * (1 - blend);
      head.rotation.x = Math.sin(idle * 1.1) * 0.012 - 0.04 * blend * blend;
      skirt.rotation.x = -Math.abs(s) * 0.06 * blend; skirt.rotation.z = c * 0.04 * blend; skirt.scale.x = 1 + Math.abs(c) * 0.03 * blend;
      torso.position.y = Math.abs(c) * (0.035 * blend + 0.05 * run) + Math.sin(idle * 2) * 0.006;
    }
  };
}
