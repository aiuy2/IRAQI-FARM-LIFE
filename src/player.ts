import * as THREE from 'three';

/** طول الشخصية داخل اللعبة بالأمتار — غيّر هذا الرقم فقط حتى تطولها أو تقصّرها */
export const PLAYER_HEIGHT = 2.2;
const DESIGN_H = 1.8;            // الموديل مرسوم بقياس رجل حقيقي 1.80م ثم يتكبّر لهذا الطول
const lerp = THREE.MathUtils.lerp;
const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t);
};

// ───────────── نسيج مرسوم بالكود (بدون صور خارجية) ─────────────
function noiseTexture(size: number, base: number, amp: number, weave = 0, rep: [number, number] = [1, 1]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = base + (Math.random() - 0.5) * amp;
    if (weave) v += ((x % weave === 0) ? -18 : 0) + ((y % weave === 0) ? -18 : 0);
    const i = (y * size + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  return t;
}

// اليشماغ العراقي: أرضية بيضاء + شبكة حمراء + مربعات «حدوة الكلب»
function shemaghTexture(rx: number, ry: number) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4efe4'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#b02a30'; g.lineWidth = 2;
  for (let i = 0; i < S; i += 16) {
    g.beginPath(); g.moveTo(i + 1, 0); g.lineTo(i + 1, S); g.stroke();
    g.beginPath(); g.moveTo(0, i + 1); g.lineTo(S, i + 1); g.stroke();
  }
  g.fillStyle = '#b02a30';
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) {
    g.fillRect(x + 4, y + 4, 4, 4); g.fillRect(x + 8, y + 8, 4, 4);
  }
  g.fillStyle = 'rgba(20,20,20,.55)';
  for (let x = 0; x < S; x += 32) g.fillRect(x + 14, 0, 2, S);   // خيوط سوداء رفيعة
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ───────────── تشويه الهندسة لتبدو طبيعية ─────────────
/** طيّات القماش: تموّج شعاعي يزيد عند الحافة السفلى */
function ripple(geo: THREE.BufferGeometry, amp: number, k: number, y0: number, y1: number, flare = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z); if (r < 1e-5) continue;
    const a = Math.atan2(x, z);
    const t = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);       // 0 عند الأسفل
    const f = 1 + amp * (0.35 + flare * (1 - t)) * Math.sin(a * k + y * 2.2) + 0.004 * Math.sin(a * 3 + 1);
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
}

/** رأس بشري: كرة تُشكَّل بفك أضيق، ذقن بارز، وجنتان، جبهة مسطّحة قليلاً */
function shapeHead(g: THREE.BufferGeometry, beard = false) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);          // كرة الوحدة
    let px = x * 0.078, py = y * 0.115, pz = z * 0.10;
    if (y < -0.1) {
      const t = Math.min(1, (-y - 0.1) / 0.9), k = Math.pow(t, 1.4);
      px *= 1 - 0.36 * k; pz *= 1 - 0.08 * k;
      if (z > 0) pz += 0.014 * Math.pow(Math.max(0, (-y - 0.45) / 0.55), 1.5) * z;   // الذقن
    }
    if (y > 0.2 && z > 0) pz *= 1 - 0.05 * (y - 0.2);                                // الجبهة
    px *= 1 + 0.04 * Math.exp(-Math.pow((y + 0.1) / 0.25, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.75) / 0.25, 2));
    if (beard) {
      const g2 = 1 + 0.075 * smooth(-0.3, -0.7, y);                                  // اللحية تتثخّن نزولاً
      px *= g2; pz *= g2; py *= 1 + 0.07 * smooth(-0.55, -1, y) * 1.0; py *= g2 > 1 ? 1.02 : 1;
    }
    p.setXYZ(i, px, py, pz);
  }
  g.computeVertexNormals();
}

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const rig = new THREE.Group(); group.add(rig);
  const K = PLAYER_HEIGHT / DESIGN_H;
  rig.scale.set(K * 1.1, K, K * 1.1);                 // أعرض شوي حتى ما تطلع نحيفة مثل العود

  // ───── خامات ─────
  const weave = noiseTexture(64, 128, 40, 2, [16, 12]);
  const wool = noiseTexture(64, 128, 70, 4, [10, 8]);
  const pores = noiseTexture(128, 128, 50, 0, [3, 3]);
  const hairBump = noiseTexture(64, 128, 120, 0, [5, 5]);
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const cloth = std({ color: 0xe9e3d3, roughness: 0.93, bumpMap: weave, bumpScale: 0.45, side: THREE.DoubleSide });
  const clothTrim = std({ color: 0xcfc7b3, roughness: 0.9 });
  const vestM = std({ color: 0x3b2e22, roughness: 0.97, bumpMap: wool, bumpScale: 0.8, side: THREE.DoubleSide });
  const skin = std({ color: 0xb98860, roughness: 0.58, bumpMap: pores, bumpScale: 0.12 });
  const lipM = std({ color: 0x8e5545, roughness: 0.45 });
  const hair = std({ color: 0x1d1511, roughness: 1, bumpMap: hairBump, bumpScale: 1.2, side: THREE.DoubleSide });
  const brow = std({ color: 0x1a120d, roughness: 1 });
  const dark = std({ color: 0x17120f, roughness: 0.6 });
  const leather = std({ color: 0x4a2f1c, roughness: 0.55 });
  const shoeM = std({ color: 0x241913, roughness: 0.4, metalness: 0.05 });
  const pants = std({ color: 0xb9b3a2, roughness: 0.92, bumpMap: weave, bumpScale: 0.3 });
  const gold = std({ color: 0xc9a24a, roughness: 0.35, metalness: 0.8 });
  const scleraM = std({ color: 0xf1ebe0, roughness: 0.2 });
  const irisM = std({ color: 0x3a2414, roughness: 0.3 });
  const pupilM = new THREE.MeshBasicMaterial({ color: 0x050403 });
  const glintM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const shemaghCap = std({ map: shemaghTexture(3, 2), roughness: 1, bumpMap: weave, bumpScale: 0.4, side: THREE.DoubleSide });
  const shemaghDrape = std({ map: shemaghTexture(5, 2), roughness: 1, bumpMap: weave, bumpScale: 0.4, side: THREE.DoubleSide });

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material,
    x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = true;
    parent.add(mesh); return mesh;
  };
  const ball = (r: number, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
  const tube = (top: number, bottom: number, h: number, seg = 16) => new THREE.CylinderGeometry(top, bottom, h, seg);
  const lathe = (pts: number[][], seg = 36, ps = 0, pl = Math.PI * 2) =>
    new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg, ps, pl);
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p;
  };

  const lids: THREE.Object3D[] = [];

  // ═════════ الجذع: دشداشة بقصة جسم ═════════
  const torso = new THREE.Group(); rig.add(torso);
  const BODY = [[0.19, 0.98], [0.2, 1.1], [0.213, 1.24], [0.222, 1.34], [0.232, 1.43], [0.205, 1.5], [0.115, 1.545], [0.065, 1.575]];
  const bodyR = (y: number) => {
    for (let i = 0; i < BODY.length - 1; i++) {
      const [r0, y0] = BODY[i], [r1, y1] = BODY[i + 1];
      if (y >= y0 && y <= y1) return lerp(r0, r1, (y - y0) / (y1 - y0));
    }
    return BODY[BODY.length - 1][0];
  };
  const ZB = 0.68;                                         // عمق الصدر نسبةً للعرض
  const bodyGeo = lathe(BODY, 40); ripple(bodyGeo, 0.012, 7, 0.98, 1.58);
  add(torso, bodyGeo, cloth, 0, 0, 0, 1, 1, ZB);

  // ذيل الدشداشة (مفصول عند الخصر حتى يتحرك مع المشي)
  const skirt = joint(torso, 0, 1.0);
  const skirtGeo = lathe([[0.33, -0.8], [0.3, -0.6], [0.262, -0.38], [0.225, -0.14], [0.208, 0]], 44);
  ripple(skirtGeo, 0.02, 9, -0.8, 0, 1.2);
  add(skirt, skirtGeo, cloth, 0, 0, 0, 1, 1, 0.74);
  add(skirt, new THREE.TorusGeometry(0.33, 0.006, 6, 44), clothTrim, 0, -0.798, 0, 1, 0.74, 1).rotation.x = Math.PI / 2;   // حافة الذيل

  // صدرية مفتوحة من الأمام
  const vestGeo = lathe([[0.202, 0.99], [0.213, 1.1], [0.227, 1.24], [0.236, 1.34], [0.244, 1.43], [0.216, 1.495], [0.14, 1.53]], 40, 0.42, Math.PI * 2 - 0.84);
  ripple(vestGeo, 0.006, 6, 0.99, 1.53);
  add(torso, vestGeo, vestM, 0, 0, 0, 1, 1, 0.7);

  // خط الأزرار + أزرار
  const bys = [1.47, 1.39, 1.31, 1.23, 1.15, 1.07];
  for (let i = 0; i < bys.length; i++) {
    const y = bys[i], z = bodyR(y) * ZB + 0.004;
    add(torso, ball(0.0075, 10, 8), clothTrim, 0, y, z + 0.002);
    if (i < bys.length - 1) {
      const y2 = bys[i + 1], z2 = bodyR(y2) * ZB + 0.004;
      const seg = add(torso, new THREE.BoxGeometry(0.022, Math.hypot(y - y2, z - z2) + 0.004, 0.004), clothTrim, 0, (y + y2) / 2, (z + z2) / 2);
      seg.rotation.x = Math.atan2(z - z2, y - y2);
    }
  }
  // حزام جلد + إبزيم
  add(torso, tube(0.215, 0.215, 0.05, 36), leather, 0, 0.995, 0, 1, 1, 0.72);
  add(torso, new THREE.BoxGeometry(0.045, 0.036, 0.012), gold, 0, 0.995, 0.215 * 0.72 + 0.004);

  // رقبة + ياقة
  add(torso, tube(0.056, 0.064, 0.11, 18), skin, 0, 1.555);
  add(torso, new THREE.CylinderGeometry(0.07, 0.082, 0.04, 30, 1, true), cloth, 0, 1.54, 0, 1, 1, 0.88);

  // ═════════ الرأس ═════════
  const head = joint(torso, 0, 1.58);          // يدور حول الرقبة
  const skull = joint(head, 0, 0.105); skull.scale.setScalar(1.12);     // رأس أكبر شوي = نسبة طبيعية
  const headG = ball(1, 40, 30); shapeHead(headG);
  add(skull, headG, skin);

  for (const s of [-1, 1]) {
    // عين: بياض + قزحية + بؤبؤ + لمعة + جفن علوي يرمش
    const eye = joint(skull, s * 0.035, 0.015, 0.078);
    add(eye, ball(0.0145, 16, 12), scleraM, 0, 0, 0, 1, 0.88, 1);
    add(eye, new THREE.SphereGeometry(0.0148, 14, 8, 0, Math.PI * 2, 0, 0.56), irisM, 0, 0, 0, 1, 0.88, 1).rotation.x = Math.PI / 2;
    add(eye, new THREE.SphereGeometry(0.0151, 12, 6, 0, Math.PI * 2, 0, 0.24), pupilM, 0, 0, 0, 1, 0.88, 1).rotation.x = Math.PI / 2;
    add(eye, ball(0.0026, 6, 5), glintM, s * 0.004, 0.005, 0.0146);
    const lid = joint(eye, 0, 0);
    add(lid, new THREE.SphereGeometry(0.0168, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, 1, 0.9, 1);
    lid.rotation.x = -0.45; lids.push(lid);
    // حاجب
    const b = add(skull, new THREE.CapsuleGeometry(0.0058, 0.034, 3, 8), brow, s * 0.037, 0.05, 0.078);
    b.rotation.z = Math.PI / 2 - s * 0.12; b.rotation.x = 0.15;
    // أذن + سالفة
    add(skull, ball(0.03, 12, 10), skin, s * 0.0765, 0, -0.002, 0.45, 1, 0.65);
    add(skull, ball(0.025, 10, 8), hair, s * 0.073, 0.012, 0.03, 0.4, 1.7, 1.2);
    // شارب (جهتين)
    const m = add(skull, new THREE.CapsuleGeometry(0.0075, 0.034, 3, 8), hair, s * 0.0185, -0.0605, 0.088);
    m.rotation.z = Math.PI / 2 - s * 0.3;
    // جناح الأنف
    add(skull, ball(0.0105, 10, 8), skin, s * 0.0135, -0.036, 0.101, 1, 0.85, 0.9);
  }
  // أنف: جسر + رأس
  add(skull, new THREE.CapsuleGeometry(0.0095, 0.035, 4, 8), skin, 0, 0.0, 0.096).rotation.x = -0.4;
  add(skull, ball(0.0155, 12, 10), skin, 0, -0.034, 0.108, 1, 0.9, 1.05);
  // شفاه (تظهر تحت الشارب)
  add(skull, ball(0.012, 10, 8), lipM, 0, -0.082, 0.074, 1.8, 0.62, 0.75);
  add(skull, ball(0.011, 10, 8), lipM, 0, -0.089, 0.0725, 1.6, 0.55, 0.7);
  // لحية مشذّبة تلتف على الفك
  const beardG = new THREE.SphereGeometry(1, 36, 22, -0.38, 3.9, 1.85, Math.PI - 1.85);
  shapeHead(beardG, true);
  add(skull, beardG, hair);

  // ═════════ اليشماغ والعقال ═════════
  const cap = joint(skull, 0, 0.02, -0.02); cap.rotation.x = -0.45;
  add(cap, new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, 1.5), shemaghCap, 0, 0, 0, 0.092, 0.118, 0.112);
  const ring = (y: number, rx: number, rz: number) => {
    const r = add(cap, new THREE.TorusGeometry(0.1, 0.0088, 8, 44), dark, 0, y, 0, rx, rz, 1);
    r.rotation.x = Math.PI / 2;
  };
  ring(0.03, 0.94, 1.13);      // العقال: حلقتين
  ring(0.055, 0.865, 1.04);
  // ذيل اليشماغ: يغطي الجانبين والخلف وينزل على الكتفين
  const dg = new THREE.CylinderGeometry(1, 1, 1, 56, 10, true, Math.PI * 0.42, Math.PI * 1.16);
  const dp = dg.attributes.position;
  for (let i = 0; i < dp.count; i++) {
    const t = dp.getY(i) + 0.5, a = Math.atan2(dp.getX(i), dp.getZ(i));
    const rx = lerp(0.185, 0.098, Math.pow(t, 0.85)), rz = lerp(0.13, 0.112, t);
    const f = 1 + 0.07 * (1 - t) * Math.sin(a * 8) + 0.015 * Math.sin(a * 17);
    dp.setXYZ(i, rx * f * Math.sin(a), -0.15 + t * 0.185, rz * f * Math.cos(a));
  }
  dg.computeVertexNormals();
  add(skull, dg, shemaghDrape);

  // ═════════ يد بمفاصل أصابع ═════════
  const buildHand = (hand: THREE.Object3D, s: number) => {
    add(hand, tube(0.031, 0.028, 0.05, 10), skin, 0, -0.01);                    // الرسغ
    add(hand, new THREE.BoxGeometry(0.03, 0.09, 0.08), skin, 0, -0.05);         // الكف
    const lens = [0.036, 0.042, 0.04, 0.032];
    for (let i = 0; i < 4; i++) {
      const L = lens[i], r = 0.0098 - i * 0.0004;
      const f1 = joint(hand, 0, -0.095, (i - 1.5) * 0.02); f1.rotation.z = -s * (0.18 + i * 0.05);
      add(f1, new THREE.CapsuleGeometry(r, L, 3, 8), skin, 0, -(L / 2 + r));
      const f2 = joint(f1, 0, -(L + 2 * r)); f2.rotation.z = -s * 0.4;
      add(f2, new THREE.CapsuleGeometry(r * 0.92, L * 0.7, 3, 8), skin, 0, -(L * 0.35 + r * 0.92));
    }
    const th = joint(hand, -s * 0.008, -0.03, 0.04); th.rotation.x = -0.55; th.rotation.z = -s * 0.25;
    add(th, new THREE.CapsuleGeometry(0.0115, 0.034, 3, 8), skin, 0, -0.026);
    const th2 = joint(th, 0, -0.05); th2.rotation.x = -0.3;
    add(th2, new THREE.CapsuleGeometry(0.0105, 0.026, 3, 8), skin, 0, -0.018);
  };
  // ═════════ ذراع بمفصلين (كتف + كوع) ═════════
  const arm = (s: number) => {
    const shoulder = joint(torso, s * 0.222, 1.43);
    add(shoulder, ball(0.078, 16, 12), cloth, 0, 0, 0, 1, 1.05, 1);
    add(shoulder, tube(0.07, 0.059, 0.3, 16), cloth, 0, -0.15);
    const elbow = joint(shoulder, 0, -0.3);
    add(elbow, ball(0.059, 12, 10), cloth);
    add(elbow, tube(0.059, 0.05, 0.29, 16), cloth, 0, -0.145);
    add(elbow, tube(0.055, 0.055, 0.04, 16), clothTrim, 0, -0.275);              // كفّ الكم
    const hand = joint(elbow, 0, -0.3); hand.scale.setScalar(1.25);
    buildHand(hand, s);
    shoulder.rotation.z = s * 0.04;
    return { shoulder, elbow };
  };
  // ═════════ رجل: ورك + ركبة + كاحل + حذاء ═════════
  const leg = (s: number) => {
    const hip = joint(rig, s * 0.09, 0.93);
    add(hip, tube(0.09, 0.07, 0.46, 16), pants, 0, -0.22);
    const knee = joint(hip, 0, -0.44);
    add(knee, ball(0.066, 12, 10), pants);
    add(knee, tube(0.064, 0.044, 0.43, 16), pants, 0, -0.215);
    add(knee, tube(0.05, 0.054, 0.05, 16), clothTrim, 0, -0.395);                // كفّ البنطلون
    const ankle = joint(knee, 0, -0.43);
    add(ankle, new THREE.BoxGeometry(0.108, 0.022, 0.28), dark, 0, -0.049, 0.05);          // نعل
    add(ankle, ball(1, 16, 12), shoeM, 0, -0.03, 0.055, 0.052, 0.036, 0.125);               // وجه الحذاء
    add(ankle, ball(1, 12, 10), shoeM, 0, -0.028, -0.025, 0.05, 0.05, 0.06);                // الكعب والرقبة
    add(ankle, tube(0.048, 0.052, 0.05, 14), shoeM, 0, 0.0);                                // فتحة الحذاء
    return { hip, knee, ankle };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // ظل دائري خفيف تحت القدمين
  const shadow = add(group, new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }), 0, 0.03);
  shadow.rotation.x = -Math.PI / 2; shadow.castShadow = false;

  scene.add(group);
  const position = new THREE.Vector3(0, 0, 8);
  const facing = new THREE.Vector3(0, 0, -1);
  group.position.copy(position);
  group.rotation.y = Math.PI;
  let phase = 0, blend = 0, idle = 0;
  let sleeping = false;
  let seated = false;
  let blinkIn = 2.5, blinkT = 1;                       // رمش العين
  const bodyBox = new THREE.Box3(), tmpBox = new THREE.Box3();

  // ---- جلسة السواق: ذراعان بمفصلين (IK بسيط) حتى تمسك الأيدي المقود فعلاً ----
  const L1 = 0.30, L2 = 0.30, DOWN = new THREE.Vector3(0, -1, 0);
  const tv = new THREE.Vector3(), vh = new THREE.Vector3(), pole = new THREE.Vector3(), nv = new THREE.Vector3();
  const ep = new THREE.Vector3(), fw = new THREE.Vector3(), qi = new THREE.Quaternion();
  const reachArm = (a: { shoulder: THREE.Object3D; elbow: THREE.Object3D }, s: number, target: THREE.Vector3) => {
    tv.copy(target); torso.worldToLocal(tv); tv.sub(a.shoulder.position);
    const d = THREE.MathUtils.clamp(tv.length(), 0.2, (L1 + L2) * 0.995);
    vh.copy(tv).normalize();
    const A = Math.acos(THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    pole.set(s * 0.7, -1, -0.4);
    nv.copy(pole).addScaledVector(vh, -pole.dot(vh)).normalize();
    ep.copy(vh).multiplyScalar(L1 * Math.cos(A)).addScaledVector(nv, L1 * Math.sin(A));
    a.shoulder.quaternion.setFromUnitVectors(DOWN, ep.clone().normalize());
    fw.copy(vh).multiplyScalar(d).sub(ep).normalize().applyQuaternion(qi.copy(a.shoulder.quaternion).invert());
    a.elbow.quaternion.setFromUnitVectors(DOWN, fw);
  };

  const lieMatrix = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0));
  const setLids = (v: number) => { for (const l of lids) l.rotation.x = v; };

  return {
    group, position, facing, height: PLAYER_HEIGHT,
    get sleeping() { return sleeping; },
    get seated() { return seated; },
    /** يجلس على مقعد الجرار (الرجلين للأمام والركبة مثنية) أو يقوم واقفاً */
    setSeated(on: boolean) {
      seated = on; shadow.visible = !on && !sleeping;
      if (!on) {
        for (const l of [legL, legR]) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); l.ankle.rotation.set(0, 0, 0); }
        armL.shoulder.rotation.set(0, 0, -0.04); armR.shoulder.rotation.set(0, 0, 0.04);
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
      sleeping = on;
      shadow.visible = !on;
      if (on) {
        group.position.set(0, 0, 0);
        group.setRotationFromMatrix(lieMatrix);
        group.updateMatrixWorld(true);
        bodyBox.makeEmpty();
        group.traverse(o => {
          if (o !== shadow && (o as THREE.Mesh).isMesh) bodyBox.union(tmpBox.setFromObject(o));
        });
        position.set(
          bedX - 1.15 - bodyBox.min.x,
          0.4 - bodyBox.min.y,                    // الظهر بالضبط على سطح الفراش (مهما كان طول الشخصية)
          bedZ - (bodyBox.min.z + bodyBox.max.z) / 2);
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
      // رمش العين كل 2.5–5.5 ثانية
      blinkIn -= dt;
      if (blinkIn <= 0 && blinkT >= 1) { blinkT = 0; blinkIn = 2.5 + Math.random() * 3; }
      if (blinkT < 1) { blinkT = Math.min(1, blinkT + dt / 0.17); setLids(-0.45 + 1.6 * Math.sin(blinkT * Math.PI)); }
      if (sleeping) {
        idle += dt; speed = 0; setLids(1.15);
        armL.shoulder.rotation.x = armR.shoulder.rotation.x = 0;
        armL.elbow.rotation.x = armR.elbow.rotation.x = -0.1;
        torso.rotation.x = 0; torso.position.y = Math.sin(idle * 1.5) * 0.01; // تنفّس
        for (const l of [legL, legR]) { l.hip.rotation.x = 0; l.knee.rotation.x = 0; l.ankle.rotation.x = 0; }
        return;
      }
      if (seated) {
        idle += dt;
        legL.hip.rotation.set(-Math.PI / 2, 0, -0.1); legR.hip.rotation.set(-Math.PI / 2, 0, 0.1);
        legL.knee.rotation.set(Math.PI / 2, 0, 0); legR.knee.rotation.set(Math.PI / 2, 0, 0);
        legL.ankle.rotation.x = legR.ankle.rotation.x = 0;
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
      // الكاحل يعوّض ميلان الساق: الكعب ينزل أولاً ثم الأصابع تدفع
      legL.ankle.rotation.x = -(legL.hip.rotation.x + legL.knee.rotation.x) * 0.6;
      legR.ankle.rotation.x = -(legR.hip.rotation.x + legR.knee.rotation.x) * 0.6;
      armL.shoulder.rotation.x = -s * a; armR.shoulder.rotation.x = s * a;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.15 - 0.7 * blend * blend;
      torso.rotation.x = 0.12 * blend * blend + Math.sin(idle * 1.7) * 0.006 * (1 - blend);
      torso.rotation.y = s * 0.09 * blend; torso.rotation.z = c * 0.02 * blend + Math.sin(idle * 0.7) * 0.01 * (1 - blend);
      head.rotation.y = -s * 0.05 * blend + Math.sin(idle * 0.4) * Math.sin(idle * 0.17) * 0.18 * (1 - blend);
      head.rotation.x = Math.sin(idle * 1.1) * 0.012 - 0.04 * blend * blend;
      skirt.rotation.x = -Math.abs(s) * 0.06 * blend; skirt.rotation.z = c * 0.04 * blend; skirt.scale.x = 1 + Math.abs(c) * 0.03 * blend;
      torso.position.y = Math.abs(c) * 0.045 * blend + Math.sin(idle * 2) * 0.006;
    }
  };
}
