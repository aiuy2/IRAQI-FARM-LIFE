import * as THREE from 'three';
import { createActions, type ActionKind } from './systems/actions';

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

// ألوان الملابس — غيّر هذي الأرقام حتى تبدّل اللبس
const THOBE_COLOR = 0x4e6a86;   // الدشداشة (أزرق رمادي)
const VEST_COLOR = 0xcbb48a;    // الصدرية (رملي)
const PANTS_COLOR = 0x39414b;   // البنطلون (رمادي غامق)

import type { Look } from './systems/wardrobe';

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
  const cloth = mat(THOBE_COLOR), skin = mat(0xb07a52, 0.7), vest = mat(VEST_COLOR, 0.95);
  const dark = mat(0x1c1512), leather = mat(0x5a3a22), pants = mat(PANTS_COLOR);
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
  add(torso, lathe([[0.23, 1.02], [0.27, 1.32], [0.28, 1.46], [0.17, 1.56], [0.08, 1.6]]), cloth, 0, 0, 0, 1, 1, 0.72);
  // الحوض: يوصل الخصر بالرجلين حتى ما يبين الجسم مقطوع ويا القميص والبنطلون
  add(torso, lathe([[0.001, 0.8], [0.14, 0.82], [0.215, 0.9], [0.232, 1.03]]), pants, 0, 0, 0, 1, 1, 0.73);
  // ذيل الدشداشة مفصول عند الخصر حتى يتحرك مع المشي
  const skirt = joint(torso, 0, 1.02);
  // حلقات كثيرة حتى ينثني الگماش بنعومة ويا الرجلين
  const hem = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => {
    const k = 1 - i / 12;                                     // 1 الذيل، 0 الخصر
    return new THREE.Vector2(0.23 + 0.09 * Math.pow(k, 1.3), -0.86 * k);
  }), 28);
  add(skirt, hem, cloth, 0, 0, 0, 1, 1, 0.85);
  const hemRest = Float32Array.from(hem.attributes.position.array);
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
  const irises: THREE.Mesh[] = [], brows: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    add(head, ball(0.028), mat(0xf4efe8), s * 0.058, 0.025, 0.148, 1.2, 0.8, 0.5);
    irises.push(add(head, ball(0.015), dark, s * 0.058, 0.025, 0.163));
    brows.push(add(head, new THREE.BoxGeometry(0.07, 0.016, 0.02), dark, s * 0.06, 0.07, 0.155));
    add(head, ball(0.035), skin, s * 0.157, 0, 0, 0.5, 1, 0.8); // أذن
  }
  const nose = add(head, new THREE.ConeGeometry(0.03, 0.09, 8), skin, 0, -0.015, 0.17);
  const beard = add(head, ball(0.12), dark, 0, -0.095, 0.065, 1.05, 0.7, 0.85); // لحية
  const mustache = add(head, ball(0.05), dark, 0, -0.062, 0.155, 1.6, 0.4, 0.5);   // شارب

  // اليشماغ: غطاء + ذيل خلفي + عقال
  const top = add(head, new THREE.SphereGeometry(0.195, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), shemagh, 0, 0.035, -0.008);
  const drape = new THREE.CylinderGeometry(0.19, 0.27, 0.38, 18, 1, true, Math.PI * 0.4, Math.PI * 1.2);
  const back = add(head, drape, shemagh, 0, -0.095, -0.015);
  const agals: THREE.Object3D[] = [];
  for (const y of [0.135, 0.165]) {
    const agal = add(head, new THREE.TorusGeometry(0.162, 0.018, 8, 24), dark, 0, y, -0.008);
    agal.rotation.x = Math.PI / 2; agals.push(agal);
  }

  // شعر وكاسكيتة (يطلعون حسب اختيار اللاعب)
  const hairMat = mat(0x1c1512), capMat = mat(0x2f5d3a);
  const dome = (r: number) => new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42);
  const hair = add(head, dome(0.175), hairMat, 0, 0.035, -0.012, 0.97, 1.12, 1);
  const cap = new THREE.Group(); head.add(cap);
  add(cap, dome(0.184), capMat, 0, 0.05, -0.008, 0.98, 1.12, 1.02);
  add(cap, new THREE.BoxGeometry(0.17, 0.02, 0.13), capMat, 0, 0.13, 0.18);
  hairMat.side = THREE.DoubleSide;
  const eyeMat = mat(0x1c1512, 0.4);
  irises.forEach(m => { m.material = eyeMat; });
  brows.forEach(m => { m.material = hairMat; });
  beard.material = mustache.material = hairMat;
  const longHair = add(head, new THREE.CylinderGeometry(0.175, 0.21, 0.4, 18, 1, true, Math.PI * 0.4, Math.PI * 1.2), hairMat, 0, -0.12, -0.012);
  const tail = add(head, new THREE.CapsuleGeometry(0.06, 0.24, 4, 10), hairMat, 0, -0.1, -0.21);
  tail.rotation.x = 0.35;
  const shemaghMap = shemagh.map;

  // ذراع بمفصلين (كتف + كوع) وكف
  const arm = (s: number) => {
    const shoulder = joint(torso, s * 0.285, 1.44);
    const cap8 = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 6, 12);
    add(shoulder, ball(0.082), cloth, -s * 0.01, -0.005, 0, 1, 0.95, 0.9);   // كتف مدمج ويا الجسم
    add(shoulder, tube(0.074, 0.056, 0.32), cloth, 0, -0.16);
    const elbow = joint(shoulder, 0, -0.32);
    add(elbow, ball(0.056), cloth);                                          // كوع ناعم
    add(elbow, tube(0.056, 0.04, 0.3), cloth, 0, -0.15);                     // الكم يضيق للرسغ
    add(elbow, tube(0.043, 0.043, 0.025), cloth, 0, -0.29);                  // طرف الكم
    const hand = joint(elbow, 0, -0.33);
    add(hand, tube(0.031, 0.026, 0.08), skin, 0, -0.002, 0, 0.85, 1, 1.15);  // الرسغ
    add(hand, ball(0.045), skin, 0, -0.058, 0, 0.45, 1.15, 0.95);            // الكف (مدوّر)
    add(hand, ball(0.022), skin, -s * 0.008, -0.045, 0.025, 0.8, 1.4, 1);    // لحمة الإبهام
    const lens = [0.03, 0.036, 0.033, 0.024];
    for (let i = 0; i < 4; i++) {   // أصابع متقاربة ومثنية شوي مثل اليد المرتاحة
      const L = lens[i], r = i === 3 ? 0.0092 : 0.0105;
      const f1 = joint(hand, 0, -0.092); f1.position.z = (1.5 - i) * 0.0205; f1.rotation.z = -s * (0.1 + i * 0.05);
      add(f1, cap8(r, L), skin, 0, -L / 2);
      const f2 = joint(f1, 0, -L); f2.rotation.z = -s * 0.28;
      add(f2, cap8(r * 0.9, L * 0.75), skin, 0, -L * 0.375);
      add(f2, ball(r * 0.6), mat(0xd9a68c, 0.45), s * r * 0.55, -L * 0.62, 0, 0.45, 1.5, 0.9); // ظفر
    }
    const th = joint(hand, -s * 0.008, -0.045); th.position.z = 0.034; th.rotation.x = -0.55; th.rotation.z = -s * 0.15;
    add(th, cap8(0.0128, 0.032), skin, 0, -0.022);
    const th2 = joint(th, 0, -0.044); th2.rotation.x = 0.2;
    add(th2, cap8(0.0112, 0.022), skin, 0, -0.014);
    shoulder.rotation.z = s * 0.08;
    return { shoulder, elbow };
  };
  // رجل بمفصلين (ورك + ركبة) ونعال
  const leg = (s: number) => {
    const hip = joint(group, s * 0.11, 0.92);
    add(hip, tube(0.095, 0.075, 0.44), pants, 0, -0.22);
    const knee = joint(hip, 0, -0.44);
    add(knee, tube(0.075, 0.055, 0.42), pants, 0, -0.21);
    const ankle = joint(knee, 0, -0.42);   // الكاحل
    add(ankle, ball(0.07), leather, 0, -0.01, 0.06, 1, 0.55, 1.9);
    add(ankle, new THREE.BoxGeometry(0.13, 0.025, 0.3), dark, 0, -0.045, 0.06);
    return { hip, knee, ankle };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // ظل دائري خفيف تحت القدمين
  const shadow = new THREE.Object3D();   // الظل الدائري تحت القدمين انلغى (يبقى ظل الشمس الطبيعي)

  scene.add(group);
  const position = new THREE.Vector3(0, 0, 8);
  const facing = new THREE.Vector3(0, 0, -1);
  group.position.copy(position);
  group.rotation.y = Math.PI;
  let cycle = 0, blend = 0, vel = 0, idle = 0;
  const last = position.clone();   // حتى نعرف المسافة الحقيقية اللي مشاها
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

  // ---- تسلق السلم: IK للرجلين بالمستوى الجانبي (أمام/تحت) + الأيدي تمسك العتبات بإحداثيات العالم ----
  const LEG1 = 0.44, LEG2 = 0.4775;   // الفخذ، والساق لحد باطن القدم
  const legIK = (l: { hip: THREE.Object3D; knee: THREE.Object3D }, dz: number, dy: number) => {
    // dz: أمام الورك (+)، dy: فوق/تحت الورك (السالب = تحت)
    let d = Math.hypot(dz, dy);
    const lim = (LEG1 + LEG2) * 0.999;
    if (d > lim) { dz *= lim / d; dy *= lim / d; d = lim; }
    d = Math.max(d, 0.25);
    const gam = Math.atan2(dz, -dy);
    const A = Math.acos(THREE.MathUtils.clamp((LEG1 * LEG1 + d * d - LEG2 * LEG2) / (2 * LEG1 * d), -1, 1));
    const phi = gam + A;                                   // الفخذ للأمام (الركبة تطلع قدّام)
    const kz = LEG1 * Math.sin(phi), ky = -LEG1 * Math.cos(phi);
    const psi = Math.atan2(dz - kz, -(dy - ky));           // اتجاه الساق
    l.hip.rotation.set(-phi, 0, 0);
    l.knee.rotation.set(phi - psi, 0, 0);
  };

  // يشكّل الدشداشة: long = طولها الكامل، follow = قد إيش تلحگ الرجلين
  const clothDrape = (long: boolean, follow: number) => {
    const p = hem.attributes.position, len = long ? 1 : 0.74;
    const sy = skirt.scale.y, sz = 0.85 * skirt.scale.z, lean = torso.rotation.x;
    for (let i = 0; i < p.count; i++) {
      const x = hemRest[i * 3], y = hemRest[i * 3 + 1] * len;
      let z = hemRest[i * 3 + 2];
      if (follow > 0) {
        const h = 1.02 + torso.position.y + y * sy;           // ارتفاع هاي النقطة عن الگاع
        const shift = torso.position.z + Math.sin(lean) * h;
        const side = THREE.MathUtils.clamp(0.5 + x / 0.3, 0, 1);
        const legZ = (l: typeof legL) => {
          const a = -l.hip.rotation.x, drop = l.hip.position.y - h;
          const kneeY = 0.44 * Math.cos(a);
          if (drop <= kneeY) return Math.max(0, drop) * Math.tan(a);
          return 0.44 * Math.sin(a) + (drop - kneeY) * Math.tan(a - l.knee.rotation.x);
        };
        const zl = legZ(legL), zr = legZ(legR);
        const own = zl * (1 - side) + zr * side;
        let world = z * sz + shift;
        if (z >= 0) world = Math.max(world, own + 0.105);     // من گدام: ما تطلع الركبة
        else world = Math.min(world, own - 0.105);            // من ورا
        world += (zl + zr) * 0.08;
        z = THREE.MathUtils.lerp(z, (world - shift) / sz, follow);
      }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    hem.computeVertexNormals(); hem.computeBoundingBox(); hem.computeBoundingSphere();
  };
  clothDrape(true, 0);

  const neutral = () => {
    for (const l of [legL, legR]) { l.hip.position.y = 0.92; l.ankle.rotation.x = 0; }
    torso.position.x = torso.position.z = 0;
  };

  return {
    group, position, facing,
    /** يغيّر شكل الشخصية وملابسها */
    /** يغيّر شكل الشخصية وملابسها */
    setLook(l: Look) {
      const girl = l.gender === 'f';
      skin.color.setHex(l.skin); cloth.color.setHex(l.thobe); vest.color.setHex(l.vest);
      // تحت الدشداشة/العباية يصير السروال بنفس لونها، فما يبين أبداً حتى لو طلع جزء من الرجل
      pants.color.setHex(l.style === 'shirt' ? l.pants : l.thobe);
      hairMat.color.setHex(l.hairColor); eyeMat.color.setHex(l.eyes);
      group.scale.setScalar(girl ? 0.95 : 1);
      head.scale.set(l.face === 'round' ? 1.07 : l.face === 'long' ? 0.94 : 1, l.face === 'round' ? 0.96 : l.face === 'long' ? 1.08 : 1, 1);
      nose.scale.setScalar(l.nose);
      beard.visible = !girl && l.beard === 'full';
      mustache.visible = !girl && l.beard !== 'none';
      // الملابس: دشداشة أو قميص وبنطلون أو عباية
      skirt.visible = l.style !== 'shirt';
      skirt.scale.set(l.style === 'abaya' ? 1.12 : 1, l.style === 'abaya' || girl ? 1.07 : 1, l.style === 'abaya' ? 1.12 : 1);
      skirt.userData.width = skirt.scale.x;
      torso.children.forEach(o => { if ((o as THREE.Mesh).material === vest) o.visible = l.vestOn; });
      // الراس
      const wrap = l.head !== 'none' && l.head !== 'cap';
      top.visible = back.visible = wrap;
      back.scale.y = l.head === 'hijab' ? 1.25 : 1;
      agals.forEach(a => { a.visible = wrap && l.head !== 'hijab'; });
      cap.visible = l.head === 'cap';
      hair.visible = !wrap && l.hair !== 'bald';
      longHair.visible = !wrap && l.hair === 'long';
      tail.visible = !wrap && l.hair === 'tail';
      shemagh.map = l.head === 'red' ? shemaghMap : null;
      shemagh.color.setHex(l.head === 'black' ? 0x26262a : l.head === 'white' ? 0xf4f1e8 : l.head === 'hijab' ? l.veil : 0xffffff);
      shemagh.needsUpdate = true;
    },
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
      actions.stop(); neutral();
      seated = on; shadow.visible = !on && !sleeping;
      if (!on) for (const [a, s] of [[armL, -1], [armR, 1]] as const) { a.shoulder.rotation.set(0, 0, s * 0.08); a.elbow.rotation.set(0, 0, 0); }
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
    /** وضعية تسلق السلم: footL/footR = [أمام، ارتفاع] نسبة للورك · handL/handR = أهداف الأيدي بإحداثيات العالم */
    climbPose(o: { footL: [number, number]; footR: [number, number]; handL: THREE.Vector3; handR: THREE.Vector3; lean: number; look: number; sway: number }) {
      actions.stop(); neutral();
      torso.position.y = 0; torso.rotation.set(o.lean, 0, o.sway);
      head.rotation.set(-o.look, 0, 0); skirt.rotation.set(0, 0, 0); skirt.scale.x = skirt.userData.width ?? 1;
      legIK(legL, o.footL[0], o.footL[1]); legIK(legR, o.footR[0], o.footR[1]);
      clothDrape(false, 0);
      group.updateMatrixWorld(true);
      reachArm(armL, -1, o.handL); reachArm(armR, 1, o.handR);
    },
    /** يرجّع كل المفاصل لوضع الوقوف الطبيعي (بعد السلم) */
    resetPose() {
      neutral();
      legL.hip.rotation.set(0, 0, 0); legR.hip.rotation.set(0, 0, 0);
      legL.knee.rotation.set(0, 0, 0); legR.knee.rotation.set(0, 0, 0);
      armL.shoulder.rotation.set(0, 0, -0.08); armR.shoulder.rotation.set(0, 0, 0.08);
      armL.elbow.rotation.set(0, 0, 0); armR.elbow.rotation.set(0, 0, 0);
      torso.rotation.set(0, 0, 0); torso.position.y = 0; head.rotation.set(0, 0, 0); skirt.rotation.set(0, 0, 0); skirt.scale.x = skirt.userData.width ?? 1;
    },
    /** يتمدد على الجربايه (الرأس باتجاه الوسادة -x) أو يقوم واقفاً */
    setSleeping(on: boolean, bedX = 0, bedZ = 0, yaw = 0) {
      actions.stop(); neutral();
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
        // الإزاحة بإحداثيات البيت، وبعدين ندوّرها ويه البيت
        const up = new THREE.Vector3(0, 1, 0);
        position.set(
          -1.15 - bodyBox.min.x,                  // الرأس باتجاه الوسادة (-x)
          0.6,                                    // الظهر على سطح الفراش
          -(bodyBox.min.z + bodyBox.max.z) / 2)   // منتصف الجسم = منتصف الفراش
          .applyAxisAngle(up, yaw);
        position.x += bedX; position.z += bedZ;
        group.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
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
      // السرعة الحقيقية (متر/ثانية) من الحركة الفعلية، حتى القدم ما تتزحلق
      const moved = Math.hypot(group.position.x - last.x, group.position.z - last.z);
      last.copy(group.position);
      neutral();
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
        clothDrape(false, 0);
        torso.rotation.x = 0.04; torso.position.y = Math.sin(idle * 1.6) * 0.006;
        // الإيدين على الطاولة
        group.updateMatrixWorld(true);
        for (const [a, s] of [[armL, -1], [armR, 1]] as const) reachArm(a, s, group.localToWorld(new THREE.Vector3(s * 0.22, 1.15, 0.48)));
        return;
      }
      if (actions.busy) {   // أي حركة مشي تلغي الفعل فوراً
        if (speed > 0.02) actions.stop(); else { actions.update(dt); clothDrape(false, 0); return; }
      }
      const v = speed > 0.02 && dt > 0 ? Math.min(6, moved / dt) : 0;
      vel += (v - vel) * Math.min(1, dt * 12);
      blend += (Math.min(1, vel / 1.2) - blend) * Math.min(1, dt * 12);   // 0 واقف، 1 يمشي
      const run = THREE.MathUtils.smoothstep(vel, 2.8, 4.0);              // 0 مشي، 1 ركض
      const size = group.scale.y;
      const freq = 1.25 + 0.3 * Math.min(vel, 4);                          // دورات بالثانية
      const duty = THREE.MathUtils.lerp(0.56, 0.36, run);                  // نسبة بقاء القدم على الگاع
      const stride = Math.min(0.8, vel * duty / (freq * size));            // المسافة اللي تقطعها القدم وهي ثابتة
      if (blend > 0.02) cycle = (cycle + dt * freq) % 1;
      idle += dt;

      const half = stride / 2, reach = LEG1 + LEG2;
      const low = Math.sqrt(reach * reach - half * half) - 0.004;
      const bob = 0.5 + 0.5 * Math.cos((cycle - duty / 2) * Math.PI * 4);   // صعود ونزول ناعم
      const hipY = THREE.MathUtils.lerp(0.92, low + 0.022 * THREE.MathUtils.lerp(bob, 1 - bob, run), blend);

      // يرجّع مكان القدم للأمام/للخلف (-1..1) حتى نحرّك الذراع عكسها
      const step = (leg: typeof legL, offset: number) => {
        const p = (cycle + offset) % 1;
        let z: number, lift = 0;
        if (p < duty) z = half - stride * (p / duty);                      // على الگاع: ترجع بنفس سرعة المشي
        else {                                                             // بالهوا: تتقدم وترتفع
          const u = (p - duty) / (1 - duty);
          z = -half + stride * u * u * (3 - 2 * u);
          lift = Math.sin(u * Math.PI) * (0.055 + 0.07 * run);
        }
        leg.hip.position.y = hipY;
        legIK(leg, z * blend, lift * blend - hipY);
        const roll = p < duty ? 0 : Math.sin((p - duty) / (1 - duty) * Math.PI * 2) * 0.22;   // أصابع ثم كعب
        leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) + roll * blend;
        return half > 0.01 ? (z / half) * blend : 0;
      };
      const nl = step(legL, 0), nr = step(legR, 0.5);

      const swing = 0.3 + 0.22 * run;
      armL.shoulder.rotation.set(nl * swing, 0, -0.1); armR.shoulder.rotation.set(nr * swing, 0, 0.1);
      const elbow = -0.1 - 0.08 * blend - 0.45 * run;
      armL.elbow.rotation.set(elbow - Math.max(0, -nl) * 0.14, 0, 0);
      armR.elbow.rotation.set(elbow - Math.max(0, -nr) * 0.14, 0, 0);

      const lean = 0.025 * blend + 0.07 * run + Math.sin(idle * 1.7) * 0.006 * (1 - blend);
      torso.rotation.set(lean, nl * 0.06, Math.sin(cycle * Math.PI * 2) * 0.015 * blend + Math.sin(idle * 0.7) * 0.01 * (1 - blend));
      // الميلان يصير حول الخصر مو حول القدم، حتى الجسم ما ينفصل عن الرجلين
      torso.position.set(0, hipY - 0.92 + (1 - Math.cos(lean)) * 0.95 + Math.sin(idle * 2) * 0.004 * (1 - blend), -Math.sin(lean) * 0.95);
      head.rotation.y = -nl * 0.04 + Math.sin(idle * 0.4) * Math.sin(idle * 0.17) * 0.18 * (1 - blend);
      head.rotation.x = Math.sin(idle * 1.1) * 0.012 - lean * 0.5;
      skirt.rotation.set(0, 0, Math.sin(cycle * Math.PI * 2) * 0.012 * blend);
      skirt.scale.x = skirt.userData.width ?? 1;
      clothDrape(true, blend);
    }
  };
}
