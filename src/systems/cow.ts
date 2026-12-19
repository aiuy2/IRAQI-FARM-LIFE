import * as THREE from 'three';

/**
 * بقرة واقعية: جسم ناعم (كبسولات وكرات) + جلد ببقع طبيعية + رأس بخطم وعيون وأذون وقرون صغيرة
 * + ضرع بحلمات + ذيل بخصلة + أرجل بمفاصل وحوافر.
 * الاتجاه: الرأس على +z. تتحرك الأرجل والذيل والرأس (رعي) عبر userData.rig
 */

type Coat = 'holstein' | 'brownwhite' | 'tan';
const COAT_BASE: Record<Coat, [string, string]> = {
  holstein: ['#f2efe9', '#1a1918'],
  brownwhite: ['#f0ebe2', '#6b3a1f'],
  tan: ['#b98b5e', '#8d6240']
};

// ---------- جلد بقع طبيعي (يتولد مرة وحدة لكل نوع ويُشارك بين كل البقرات) ----------
const coatCache = new Map<string, THREE.CanvasTexture>();
function coatTexture(kind: Coat, variant: number) {
  const key = kind + variant;
  const hit = coatCache.get(key); if (hit) return hit;
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const [base, spot] = COAT_BASE[kind];
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  let seed = (variant + 1) * 9301 + kind.length * 49297;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const blob = (cx: number, cy: number, r: number) => {
    // بقعة غير منتظمة: عدة بيضويات متداخلة، ترسم مع نسخ ملفوفة عشان الخيط ما يبين
    for (const ox of [-W, 0, W]) {
      ctx.fillStyle = spot; ctx.beginPath();
      const n = 10, pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, rr = r * (0.65 + rnd() * 0.6);
        pts.push([cx + ox + Math.cos(a) * rr * 1.25, cy + Math.sin(a) * rr]);
      }
      ctx.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2);
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      ctx.closePath(); ctx.fill();
    }
  };
  if (kind === 'tan') {
    for (let i = 0; i < 60; i++) { ctx.fillStyle = rnd() < 0.5 ? '#c49a6c' : '#a67c52'; ctx.globalAlpha = 0.25; ctx.fillRect(rnd() * W, rnd() * H, 18 + rnd() * 30, 10 + rnd() * 20); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#e8dcc6'; ctx.fillRect(0, H * 0.78, W, H * 0.22);   // بطن أفتح
  } else {
    const count = 6 + Math.floor(rnd() * 4);
    for (let i = 0; i < count; i++) blob(rnd() * W, 12 + rnd() * (H - 24), 14 + rnd() * 20);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 2;
  coatCache.set(key, t); return t;
}

// ---------- هندسات ومواد مشتركة ----------
const SEG = 14;
const geo = {
  body: new THREE.CapsuleGeometry(0.36, 1.05, 6, SEG),
  hip: new THREE.SphereGeometry(0.1, 8, 6),
  neck: new THREE.CapsuleGeometry(0.165, 0.32, 5, 12),
  skull: new THREE.SphereGeometry(0.16, 14, 12),
  muzzle: new THREE.CylinderGeometry(0.1, 0.082, 0.3, 14),
  eye: new THREE.SphereGeometry(0.026, 8, 6),
  nostril: new THREE.SphereGeometry(0.016, 6, 5),
  ear: new THREE.SphereGeometry(0.12, 10, 8),
  horn: new THREE.ConeGeometry(0.024, 0.13, 8),
  upper: new THREE.CylinderGeometry(0.085, 0.06, 0.5, 10),
  lower: new THREE.CylinderGeometry(0.045, 0.04, 0.38, 8),
  hoof: new THREE.CylinderGeometry(0.045, 0.055, 0.08, 8),
  thigh: new THREE.SphereGeometry(0.16, 10, 8),
  shoulder: new THREE.SphereGeometry(0.15, 10, 8),
  udder: new THREE.SphereGeometry(0.15, 12, 10),
  teat: new THREE.CylinderGeometry(0.014, 0.019, 0.075, 6),
  tail: new THREE.CylinderGeometry(0.02, 0.011, 0.9, 6),
  tuft: new THREE.SphereGeometry(0.05, 8, 6)
};
const matCache = new Map<number, THREE.MeshLambertMaterial>();
const mat = (c: number) => { let m = matCache.get(c); if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); } return m; };
const skinMats = new Map<string, THREE.MeshLambertMaterial>();
const skin = (kind: Coat, variant: number) => {
  const k = kind + variant; let m = skinMats.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ map: coatTexture(kind, variant) }); skinMats.set(k, m); }
  return m;
};

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); return o;
}

export type CowRig = (dt: number, moving: boolean, phase: number) => void;

export function makeRealisticCow(): THREE.Group {
  const root = new THREE.Group();
  const r = Math.random();
  const kind: Coat = r < 0.5 ? 'holstein' : r < 0.8 ? 'brownwhite' : 'tan';
  const variant = Math.floor(Math.random() * 3);
  const body = skin(kind, variant);
  const headC = kind === 'holstein' ? 0x1d1c1b : kind === 'brownwhite' ? 0x6b3a1f : 0xa87c52;
  const legC = kind === 'tan' ? 0xa07650 : kind === 'holstein' ? 0xe9e5dc : 0xe6dfd2;
  const muzzleC = kind === 'tan' ? 0x5a4332 : 0xd9a79c;

  // ---- الجسم: برميل طويل أنحف مع بطن مرتفع عن الأرض ----
  const torso = new THREE.Group(); root.add(torso);
  const barrel = mesh(geo.body, body, 0, 1.12, 0, 0.95, 1, 1.2); barrel.rotation.x = Math.PI / 2; torso.add(barrel);
  for (const s of [-1, 1]) {
    torso.add(mesh(geo.hip, body, s * 0.2, 1.5, -0.62, 1, 0.8, 1.3));              // عظم الورك
    torso.add(mesh(geo.shoulder, body, s * 0.2, 1.1, 0.5, 0.85, 1.4, 1.2));        // كتف
  }
  torso.add(mesh(geo.udder, mat(0xe8b4aa), 0, 0.7, -0.5, 1.0, 0.8, 1.15));          // ضرع
  for (const [tx, tz] of [[-0.065, -0.43], [0.065, -0.43], [-0.065, -0.57], [0.065, -0.57]]) torso.add(mesh(geo.teat, mat(0xd99a90), tx, 0.54, tz));

  // ---- الرقبة والرأس: مرفوعين للأمام (مفصل عند الكتف) ----
  const head = new THREE.Group(); head.position.set(0, 1.36, 0.78); torso.add(head);
  const neck = mesh(geo.neck, body, 0, 0.0, 0.26, 1.0, 1.0, 1.15); neck.rotation.x = Math.PI / 2 + 0.12; head.add(neck);
  head.add(mesh(geo.skull, mat(headC), 0, -0.04, 0.6, 0.85, 1.0, 1.25));
  if (kind === 'holstein') head.add(mesh(geo.skull, mat(0xf2efe9), 0, -0.035, 0.66, 0.26, 0.95, 1.15));   // غرّة بيضاء
  const mz = mesh(geo.muzzle, mat(muzzleC), 0, -0.13, 0.86); mz.rotation.x = Math.PI / 2 + 0.5; head.add(mz);
  for (const s of [-1, 1]) {
    head.add(mesh(geo.nostril, mat(0x2a1a17), s * 0.04, -0.2, 1.0));
    head.add(mesh(geo.eye, mat(0x120c0a), s * 0.135, 0.0, 0.64));
    const ear = mesh(geo.ear, mat(headC), s * 0.24, 0.07, 0.5, 1.0, 0.2, 0.6); ear.rotation.z = s * 0.12; head.add(ear);
    const horn = mesh(geo.horn, mat(0xe9dfc8), s * 0.09, 0.14, 0.52); horn.rotation.z = -s * 0.5; head.add(horn);
  }
  head.add(mesh(geo.tuft, mat(headC), 0, 0.11, 0.55, 1.3, 0.7, 1));   // خصلة بين القرون

  // ---- الأرجل الطويلة النحيفة (مفصل عند الورك/الكتف) ----
  const mkLeg = (x: number, z: number, rear: boolean) => {
    const p = new THREE.Group(); p.position.set(x, 0.94, z);
    p.add(mesh(geo.upper, mat(legC), 0, -0.25, 0));
    if (rear) p.add(mesh(geo.thigh, body, 0, -0.02, -0.02, 0.85, 1.5, 1.2));
    p.add(mesh(geo.lower, mat(legC), 0, -0.69, rear ? -0.03 : 0));
    p.add(mesh(geo.hoof, mat(0x2a2118), 0, -0.9, rear ? -0.03 : 0.01));
    torso.add(p); return p;
  };
  const FL = mkLeg(-0.21, 0.52, false), FR = mkLeg(0.21, 0.52, false);
  const RL = mkLeg(-0.21, -0.6, true), RR = mkLeg(0.21, -0.6, true);

  // ---- الذيل الطويل بخصلة ----
  const tail = new THREE.Group(); tail.position.set(0, 1.45, -0.9); torso.add(tail);
  tail.add(mesh(geo.tail, mat(headC), 0, -0.45, 0));
  tail.add(mesh(geo.tuft, mat(0x1a1918), 0, -0.95, 0, 1, 2.2, 1));

  // ---- الحركة ----
  let t = Math.random() * 10, amp = 0, graze = 0, grazeOn = false, wasMoving = false, headX = 0.1;
  const rig: CowRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) grazeOn = Math.random() < 0.4;
    if (moving) grazeOn = false;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 6);
    const sw = Math.sin(phase) * 0.4 * amp, sw2 = -sw;
    FL.rotation.x = sw; RR.rotation.x = sw; FR.rotation.x = sw2; RL.rotation.x = sw2;
    graze += ((grazeOn ? 1 : 0) - graze) * Math.min(1, dt * 2.5);
    const target = moving ? 0.1 + Math.sin(phase * 0.5) * 0.04 : 0.1 + graze * (0.85 + Math.sin(t * 5) * 0.04);
    headX += (target - headX) * Math.min(1, dt * 4);
    head.rotation.x = headX;
    head.rotation.y = moving ? Math.sin(phase * 0.5) * 0.05 : Math.sin(t * 0.7) * 0.12 * (1 - graze);
    tail.rotation.z = Math.sin(t * 2.1) * 0.3 * (0.5 + 0.5 * amp);
    tail.rotation.x = -0.08 + Math.sin(t * 1.3) * 0.08;
    torso.position.y = Math.abs(Math.sin(phase)) * 0.015 * amp;
    torso.rotation.z = Math.sin(phase) * 0.018 * amp;
  };
  root.userData.rig = rig;
  root.scale.setScalar(1.15);
  return root;
}
