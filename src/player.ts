import * as THREE from 'three';

// نقشة اليشماغ (أحمر وأبيض) مرسومة بالكود بدون صور خارجية
function shemaghTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f1ece0'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#a3262a';
  for (let y = 0; y < 64; y += 8)
    for (let x = (y / 8) % 2 ? 4 : 0; x < 64; x += 8) g.fillRect(x, y, 4, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** مفتاح حركة: [الوقت 0..1، كتف x,y,z، كوع x، التفاف الجذع y، ميلان الجذع x، ميلان الأداة بالكف x] */
export type PoseKey = [number, number, number, number, number, number, number, number];
/** وضع حمل الأداة وانت تمشي: theta = ميلان الأداة المطلق (0 معلّقة للأعلى، ~2.3 مائلة للأمام والأسفل)، abd = إبعاد الذراع عن الجسم، swing = نسبة حركة الذراع بالمشي */
export interface CarryPose { theta: number; abd: number; swing: number }

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
  const cloth = mat(0xd9d2c0), skin = mat(0xb07a52, 0.7), vest = mat(0x4a3b2a);
  const dark = mat(0x1c1512), leather = mat(0x5a3a22), pants = mat(0xbdb6a4);
  const shemagh = new THREE.MeshStandardMaterial({ map: shemaghTexture(), roughness: 1, side: THREE.DoubleSide });
  cloth.side = vest.side = THREE.DoubleSide;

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
  // دشداشة بقصة جسم: واسعة من الأسفل، خصر، صدر، أكتاف
  add(torso, lathe([[0.32, 0.38], [0.27, 0.7], [0.23, 1.02], [0.27, 1.32], [0.28, 1.46], [0.17, 1.56], [0.08, 1.6]]),
    cloth, 0, 0, 0, 1, 1, 0.72);
  // صدرية مفتوحة من الأمام
  const vestGeo = new THREE.LatheGeometry(
    [[0.25, 0.98], [0.29, 1.32], [0.3, 1.46], [0.18, 1.57]].map(p => new THREE.Vector2(p[0], p[1])),
    18, 0.38, Math.PI * 2 - 0.76);
  add(torso, vestGeo, vest, 0, 0, 0, 1, 1, 0.76);
  add(torso, tube(0.24, 0.24, 0.07), leather, 0, 1.0, 0, 1.02, 1, 0.75); // حزام

  // الرأس والوجه
  add(torso, tube(0.075, 0.085, 0.14), skin, 0, 1.62);
  const head = joint(torso, 0, 1.8);
  add(head, ball(0.17), skin, 0, 0, 0, 0.92, 1.12, 0.96);
  for (const s of [-1, 1]) {
    add(head, ball(0.028), mat(0xf4efe8), s * 0.058, 0.025, 0.148, 1.2, 0.8, 0.5);
    add(head, ball(0.015), dark, s * 0.058, 0.025, 0.163);
    add(head, new THREE.BoxGeometry(0.07, 0.016, 0.02), dark, s * 0.06, 0.07, 0.155);
    add(head, ball(0.035), skin, s * 0.157, 0, 0, 0.5, 1, 0.8); // أذن
  }
  add(head, new THREE.ConeGeometry(0.03, 0.09, 8), skin, 0, -0.015, 0.17);
  add(head, ball(0.12), dark, 0, -0.095, 0.065, 1.05, 0.7, 0.85); // لحية
  add(head, ball(0.05), dark, 0, -0.062, 0.155, 1.6, 0.4, 0.5);   // شارب

  // اليشماغ: غطاء + ذيل خلفي + عقال
  add(head, new THREE.SphereGeometry(0.195, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), shemagh, 0, 0.035, -0.008);
  const drape = new THREE.CylinderGeometry(0.19, 0.27, 0.38, 18, 1, true, Math.PI * 0.4, Math.PI * 1.2);
  add(head, drape, shemagh, 0, -0.095, -0.015);
  for (const y of [0.135, 0.165]) {
    const agal = add(head, new THREE.TorusGeometry(0.162, 0.018, 8, 24), dark, 0, y, -0.008);
    agal.rotation.x = Math.PI / 2;
  }

  // ذراع بمفصلين (كتف + كوع) وكف
  const arm = (s: number) => {
    const shoulder = joint(torso, s * 0.3, 1.44);
    add(shoulder, ball(0.085), cloth);
    add(shoulder, tube(0.08, 0.065, 0.32), cloth, 0, -0.16);
    const elbow = joint(shoulder, 0, -0.32);
    add(elbow, tube(0.065, 0.055, 0.28), cloth, 0, -0.13);
    add(elbow, ball(0.055), skin, 0, -0.33, 0, 0.8, 1.35, 1);
    shoulder.rotation.z = s * 0.08;
    return { shoulder, elbow };
  };
  // رجل بمفصلين (ورك + ركبة) ونعال
  const leg = (s: number) => {
    const hip = joint(group, s * 0.11, 0.92);
    add(hip, tube(0.095, 0.075, 0.44), pants, 0, -0.22);
    const knee = joint(hip, 0, -0.44);
    add(knee, tube(0.075, 0.055, 0.42), pants, 0, -0.21);
    add(knee, ball(0.075), leather, 0, -0.43, 0.05, 1, 0.65, 1.7);
    return { hip, knee };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);
  // الكف الرئيسية = اليمين الحقيقية للشخصية (x = -0.3)، والكف الثانية = الشمال. الأدوات تنربط بنقطة الكف
  const handMain = new THREE.Group(), handOff = new THREE.Group();
  handMain.position.set(0, -0.36, 0); armL.elbow.add(handMain);
  handOff.position.set(0, -0.36, 0); armR.elbow.add(handOff);
  let carryMain: CarryPose | null = null, carryOff: CarryPose | null = null;
  let act: { keys: PoseKey[]; dur: number; t: number } | null = null;
  let gripIK = false;   // لما تكون الأيدي ماسكة عربة: main.ts يستدعي holdWheel بعد animate
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const sample = (keys: PoseKey[], t: number): number[] => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1];
    const k = smooth(THREE.MathUtils.clamp((t - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1));
    return a.map((v, j) => v + (b[j] - v) * k);
  };

  // ظل دائري خفيف تحت القدمين
  const shadow = add(group, new THREE.CircleGeometry(0.4, 20),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.03);
  shadow.rotation.x = -Math.PI / 2;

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

  return {
    group, position, facing, torso, handMain, handOff,
    /** تشغيل حركة استعمال أداة باليد الرئيسية (مفاتيح كتف/كوع/جذع/أداة) */
    startAction(keys: PoseKey[], dur: number) { act = { keys, dur, t: 0 }; },
    stopAction() { act = null; },
    /** نسبة تقدّم الحركة 0..1 أو -1 إذا ماكو حركة */
    get actionT() { return act ? act.t : -1; },
    setCarry(main: CarryPose | null, off: CarryPose | null) { carryMain = main; carryOff = off; },
    get gripIK() { return gripIK; }, set gripIK(v: boolean) { gripIK = v; },
    armMainDefault() { return { sx: armL.shoulder.rotation.x, ex: armL.elbow.rotation.x }; },
    get sleeping() { return sleeping; },
    get seated() { return seated; },
    /** يجلس على مقعد الجرار (الرجلين للأمام والركبة مثنية) أو يقوم واقفاً */
    setSeated(on: boolean) {
      seated = on; shadow.visible = !on && !sleeping;
      if (!on) {
        legL.hip.rotation.set(0, 0, 0); legR.hip.rotation.set(0, 0, 0);
        legL.knee.rotation.set(0, 0, 0); legR.knee.rotation.set(0, 0, 0);
        armL.shoulder.rotation.set(0, 0, -0.08); armR.shoulder.rotation.set(0, 0, 0.08);
        armL.elbow.rotation.set(0, 0, 0); armR.elbow.rotation.set(0, 0, 0);
        torso.rotation.x = 0;
      }
    },
    /** الأيدي تمسك المقود: أهداف بإحداثيات العالم (بعد تحديث مكان اللاعب) */
    holdWheel(left: THREE.Vector3, right: THREE.Vector3) {
      group.updateMatrixWorld(true);
      reachArm(armL, -1, left); reachArm(armR, 1, right);
    },
    /** يتمدد على الجربايه (الرأس باتجاه الوسادة -x) أو يقوم واقفاً */
    setSleeping(on: boolean, bedX = 0, bedZ = 0) {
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
      blend += (speed - blend) * Math.min(1, dt * 10);
      phase += dt * (5 + 6 * blend) * (blend > 0.02 ? 1 : 0);
      idle += dt;
      const s = Math.sin(phase), c = Math.cos(phase), a = 0.65 * blend;
      legL.hip.rotation.x = s * a; legR.hip.rotation.x = -s * a;
      legL.knee.rotation.x = Math.max(0, c) * blend * 0.9;
      legR.knee.rotation.x = Math.max(0, -c) * blend * 0.9;
      armL.shoulder.rotation.x = -s * a; armR.shoulder.rotation.x = s * a;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.15 - 0.7 * blend * blend;
      torso.rotation.x = 0.12 * blend * blend;
      torso.position.y = Math.abs(c) * 0.045 * blend + Math.sin(idle * 2) * 0.006;
      // ---- أدوات بالإيد: وضع الحمل ثم حركة الاستعمال فوقه ----
      torso.rotation.y = 0;
      armL.shoulder.rotation.y = armR.shoulder.rotation.y = 0;
      armL.shoulder.rotation.z = -0.08; armR.shoulder.rotation.z = 0.08;
      handMain.rotation.x = handOff.rotation.x = 0;
      if (carryMain) {
        armL.shoulder.rotation.x *= carryMain.swing; armL.shoulder.rotation.z = -(0.08 + carryMain.abd);
        handMain.rotation.x = carryMain.theta - (armL.shoulder.rotation.x + armL.elbow.rotation.x);   // الأداة تثبت بميلها حتى لو الذراع تتحرك
      }
      if (carryOff) {
        armR.shoulder.rotation.x *= carryOff.swing; armR.shoulder.rotation.z = 0.08 + carryOff.abd;
        handOff.rotation.x = carryOff.theta - (armR.shoulder.rotation.x + armR.elbow.rotation.x);
      }
      if (act) {
        act.t += dt / act.dur;
        if (act.t >= 1) act = null;
        else {
          const v = sample(act.keys, act.t);   // [t, sx, sy, sz, ex, ty, tx, hx]
          armL.shoulder.rotation.set(v[1], -v[2], -v[3]);   // الإشارات معكوسة لأنها ذراع اليمين الحقيقي (x سالب)
          armL.elbow.rotation.x = v[4];
          torso.rotation.y = -v[5]; torso.rotation.x += v[6];
          handMain.rotation.x = v[7];
        }
      }
    }
  };
}
