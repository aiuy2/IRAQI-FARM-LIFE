import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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
const SEG = 16;
const geo = {
  body: new THREE.CapsuleGeometry(0.4, 1.0, 8, SEG),
  mass: new THREE.SphereGeometry(0.42, SEG, 12),
  hump: new THREE.SphereGeometry(0.2, 10, 8),
  hip: new THREE.SphereGeometry(0.11, 8, 6),
  neck: new THREE.CapsuleGeometry(0.2, 0.25, 6, 14),
  skull: new THREE.SphereGeometry(0.2, 16, 12),
  muzzle: new THREE.CylinderGeometry(0.125, 0.105, 0.28, 14),
  eye: new THREE.SphereGeometry(0.03, 8, 6),
  nostril: new THREE.SphereGeometry(0.02, 6, 5),
  ear: new THREE.SphereGeometry(0.13, 10, 8),
  upper: new THREE.CylinderGeometry(0.1, 0.07, 0.42, 10),
  lower: new THREE.CylinderGeometry(0.056, 0.048, 0.3, 8),
  hoof: new THREE.CylinderGeometry(0.055, 0.066, 0.09, 8),
  thigh: new THREE.SphereGeometry(0.19, 12, 10),
  udder: new THREE.SphereGeometry(0.17, 12, 10),
  teat: new THREE.CylinderGeometry(0.015, 0.02, 0.08, 6),
  tail: new THREE.CylinderGeometry(0.02, 0.011, 0.75, 6),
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

/** البقرة البديلة (مجسمات برمجية) إذا فشل تحميل cow.glb */
function buildProceduralCow(): THREE.Group {
  const root = new THREE.Group();
  const r = Math.random();
  const kind: Coat = r < 0.5 ? 'holstein' : r < 0.8 ? 'brownwhite' : 'tan';
  const variant = Math.floor(Math.random() * 3);
  const body = skin(kind, variant);
  const headC = kind === 'holstein' ? 0x1d1c1b : kind === 'brownwhite' ? 0x6b3a1f : 0xa87c52;
  const legC = kind === 'tan' ? 0xa07650 : kind === 'holstein' ? 0xe9e5dc : 0xe6dfd2;
  const muzzleC = kind === 'tan' ? 0x5a4332 : 0xd9a79c;

  // ---- جسم ثقيل عميق: صدر عريض + بطن + مؤخرة ممتلئة ----
  const torso = new THREE.Group(); root.add(torso);
  const barrel = mesh(geo.body, body, 0, 1.05, 0, 1.0, 1, 1.05); barrel.rotation.x = Math.PI / 2; torso.add(barrel);
  torso.add(mesh(geo.mass, body, 0, 1.06, -0.6, 0.98, 1.0, 1.0));      // مؤخرة
  torso.add(mesh(geo.mass, body, 0, 1.02, 0.52, 0.95, 1.02, 1.0));     // صدر
  torso.add(mesh(geo.hump, body, 0, 1.5, 0.42, 0.9, 0.7, 1.7));        // سنام الكتف
  for (const s of [-1, 1]) torso.add(mesh(geo.hip, body, s * 0.22, 1.46, -0.66, 1, 0.8, 1.3));   // عظم الورك
  torso.add(mesh(geo.udder, mat(0xe8b4aa), 0, 0.68, -0.55, 1.0, 0.8, 1.15));   // ضرع
  for (const [tx, tz] of [[-0.07, -0.48], [0.07, -0.48], [-0.07, -0.62], [0.07, -0.62]]) torso.add(mesh(geo.teat, mat(0xd99a90), tx, 0.52, tz));

  // ---- رقبة سميكة ورأس كبير بخطم عريض ----
  const head = new THREE.Group(); head.position.set(0, 1.3, 0.88); torso.add(head);
  const neck = mesh(geo.neck, body, 0, -0.02, 0.25, 1.0, 1.0, 1.2); neck.rotation.x = Math.PI / 2 + 0.2; head.add(neck);
  head.add(mesh(geo.skull, mat(headC), 0, -0.1, 0.62, 0.85, 1.0, 1.25));
  if (kind === 'holstein') head.add(mesh(geo.skull, mat(0xf2efe9), 0, -0.09, 0.68, 0.27, 0.96, 1.15));   // غرّة بيضاء
  const mz = mesh(geo.muzzle, mat(muzzleC), 0, -0.2, 0.9); mz.rotation.x = Math.PI / 2 + 0.55; head.add(mz);
  for (const s of [-1, 1]) {
    head.add(mesh(geo.nostril, mat(0x2a1a17), s * 0.05, -0.27, 1.04));
    head.add(mesh(geo.eye, mat(0x120c0a), s * 0.16, -0.03, 0.66));
    const ear = mesh(geo.ear, mat(headC), s * 0.27, 0.03, 0.52, 1.0, 0.2, 0.6); ear.rotation.z = s * 0.1; head.add(ear);
  }
  head.add(mesh(geo.tuft, mat(headC), 0, 0.08, 0.56, 1.5, 0.7, 1.1));   // خصلة أعلى الجبهة

  // ---- أرجل ثخينة وقصيرة نسبياً ----
  const mkLeg = (x: number, z: number, rear: boolean) => {
    const p = new THREE.Group(); p.position.set(x, 0.78, z);
    p.add(mesh(geo.upper, mat(legC), 0, -0.2, 0));
    if (rear) p.add(mesh(geo.thigh, body, 0, -0.02, -0.04, 0.9, 1.5, 1.3));
    p.add(mesh(geo.lower, mat(legC), 0, -0.57, rear ? -0.03 : 0));
    p.add(mesh(geo.hoof, mat(0x2a2118), 0, -0.72, rear ? -0.03 : 0.01));
    torso.add(p); return p;
  };
  const FL = mkLeg(-0.23, 0.55, false), FR = mkLeg(0.23, 0.55, false);
  const RL = mkLeg(-0.23, -0.62, true), RR = mkLeg(0.23, -0.62, true);

  // ---- الذيل ----
  const tail = new THREE.Group(); tail.position.set(0, 1.42, -0.98); torso.add(tail);
  tail.add(mesh(geo.tail, mat(headC), 0, -0.375, 0));
  tail.add(mesh(geo.tuft, mat(0x1a1918), 0, -0.8, 0, 1, 2.0, 1));

  // ---- الحركة ----
  let t = Math.random() * 10, amp = 0, graze = 0, grazeOn = false, wasMoving = false, headX = 0.1;
  const rig: CowRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) grazeOn = Math.random() < 0.35;
    if (moving) grazeOn = false;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 6);
    const sw = Math.sin(phase) * 0.35 * amp, sw2 = -sw;
    FL.rotation.x = sw; RR.rotation.x = sw; FR.rotation.x = sw2; RL.rotation.x = sw2;
    graze += ((grazeOn ? 1 : 0) - graze) * Math.min(1, dt * 2.5);
    const target = moving ? 0.12 + Math.sin(phase * 0.5) * 0.04 : 0.1 + graze * (0.85 + Math.sin(t * 5) * 0.04);
    headX += (target - headX) * Math.min(1, dt * 4);
    head.rotation.x = headX;
    head.rotation.y = moving ? Math.sin(phase * 0.5) * 0.05 : Math.sin(t * 0.7) * 0.12 * (1 - graze);
    tail.rotation.z = Math.sin(t * 2.1) * 0.3 * (0.5 + 0.5 * amp);
    tail.rotation.x = -0.06 + Math.sin(t * 1.3) * 0.08;
    torso.position.y = Math.abs(Math.sin(phase)) * 0.012 * amp;
    torso.rotation.z = Math.sin(phase) * 0.015 * amp;
  };
  root.userData.rig = rig;
  root.scale.setScalar(1.2);
  return root;
}


// =====================================================================
//  البقرة الحقيقية: موديل cow.glb (مخفّف) + حركات برمجية داخل الـ shader
//  (الموديل جاي بدون هيكل عظمي، فنحرّك الأرجل والراس والذيل بأوزان محسوبة داخل الملف)
//  الاتجاه: الرأس على +z، القدمين على y=0
// =====================================================================
type Proto = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; rigged: boolean };
let proto: Proto | null = null;
let loadFailed = false, loading = false;
const waiting: THREE.Group[] = [];

const COW_VERT_HEAD = /* glsl */ `
#include <common>
attribute vec4 rig0;
attribute vec4 rig1;
uniform vec4 uLeg;
uniform vec4 uLift;
uniform vec2 uHead;
uniform vec2 uTail;
vec3 cRotX(vec3 p, vec3 v, float a){ vec3 d = p - v; float c = cos(a), s = sin(a); return v + vec3(d.x, d.y*c - d.z*s, d.y*s + d.z*c); }
vec3 cRotY(vec3 p, vec3 v, float a){ vec3 d = p - v; float c = cos(a), s = sin(a); return v + vec3(d.x*c + d.z*s, d.y, -d.x*s + d.z*c); }
vec3 cRotZ(vec3 p, vec3 v, float a){ vec3 d = p - v; float c = cos(a), s = sin(a); return v + vec3(d.x*c - d.y*s, d.x*s + d.y*c, d.z); }
vec3 cowDeform(vec3 p){
  p = cRotX(p, vec3(-0.155, 0.95,  0.285), uLeg.x * rig0.x);   // يد يسار
  p = cRotX(p, vec3( 0.140, 0.95,  0.285), uLeg.y * rig0.y);   // يد يمين
  p = cRotX(p, vec3(-0.170, 0.98, -0.790), uLeg.z * rig0.z);   // رجل يسار
  p = cRotX(p, vec3( 0.165, 0.98, -0.790), uLeg.w * rig0.w);   // رجل يمين
  p.y -= dot(rig0, 0.95 * (1.0 - cos(uLeg)));                  // تثبيت القدم بالأرض (الدوران من الورك يرفعها)
  vec4 w3 = rig0 * rig0 * rig0;
  p.y += dot(uLift, w3);                                       // رفع القدم وقت الخطوة
  vec3 hp = vec3(0.0, 1.12, 0.45);
  p = cRotY(p, hp, uHead.y * rig1.x);
  p = cRotX(p, hp, uHead.x * rig1.x);                          // رفع/خفض الراس (رعي)
  vec3 tp = vec3(0.03, 0.98, -1.0);
  p = cRotZ(p, tp, uTail.x * rig1.y);
  p = cRotX(p, tp, uTail.y * rig1.y);
  return p;
}
`;

let shadowTex: THREE.CanvasTexture | null = null;
let shadowGeo: THREE.PlaneGeometry | null = null;
let shadowMat: THREE.MeshBasicMaterial | null = null;
let shadowOpacity = 1;
/** ظل البقرة: يختفي على الثلج */
export function setCowShadowOpacity(o: number) { shadowOpacity = o; if (shadowMat) shadowMat.opacity = o; }
function blobShadow(): THREE.Mesh {
  if (!shadowMat) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const ctx = cv.getContext('2d')!;
    const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
    shadowTex = new THREE.CanvasTexture(cv);
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: shadowOpacity });
  }
  const m = new THREE.Mesh(shadowGeo!, shadowMat);
  m.rotation.x = -Math.PI / 2; m.scale.set(1.25, 2.7, 1); m.position.set(0, 0.04, -0.02); m.renderOrder = 1;
  return m;
}

function populateGLB(holder: THREE.Group) {
  const pr = proto!;
  const mat = pr.material.clone();
  const U = {
    uLeg: { value: new THREE.Vector4() }, uLift: { value: new THREE.Vector4() },
    uHead: { value: new THREE.Vector2() }, uTail: { value: new THREE.Vector2() }
  };
  if (pr.rigged) {
    mat.onBeforeCompile = (shader: any) => {
      shader.uniforms.uLeg = U.uLeg; shader.uniforms.uLift = U.uLift;
      shader.uniforms.uHead = U.uHead; shader.uniforms.uTail = U.uTail;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', COW_VERT_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = cowDeform(transformed);');
    };
    mat.customProgramCacheKey = () => 'cow-rig-v2';
  }
  const mesh = new THREE.Mesh(pr.geometry, mat);
  mesh.frustumCulled = false;
  holder.add(mesh);
  holder.add(blobShadow());
  holder.scale.setScalar(0.95 + Math.random() * 0.1);

  let t = Math.random() * 10, amp = 0, graze = 0, grazeOn = false, wasMoving = false, pitch = 0.05;
  const rig: CowRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) grazeOn = Math.random() < 0.45;      // وقفت: أحياناً ترعى
    if (moving) grazeOn = false;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 5);
    graze += ((grazeOn ? 1 : 0) - graze) * Math.min(1, dt * 1.8);
    const s = Math.sin(phase), c = Math.cos(phase), A = 0.5 * amp;
    // مشية قطرية: (يد يسار + رجل يمين) عكس (يد يمين + رجل يسار)
    U.uLeg.value.set(s * A, -s * A, -s * A, s * A);
    const L = 0.075 * amp;
    U.uLift.value.set(Math.max(0, -c) * L, Math.max(0, c) * L, Math.max(0, c) * L, Math.max(0, -c) * L);
    const target = moving ? 0.1 + Math.sin(phase * 2) * 0.04 : 0.04 + graze * (1.15 + Math.sin(t * 5) * 0.05);
    pitch += (target - pitch) * Math.min(1, dt * 3.5);
    const yaw = moving ? Math.sin(phase) * 0.05 : Math.sin(t * 0.6) * 0.28 * (1 - graze);
    U.uHead.value.set(pitch, yaw);
    U.uTail.value.set(Math.sin(t * 2.2) * (0.3 + 0.2 * amp), -0.05 + Math.sin(t * 1.4) * 0.08);
    mesh.position.y = Math.abs(Math.sin(phase)) * 0.012 * amp;
    mesh.rotation.z = Math.sin(phase) * 0.012 * amp;
  };
  holder.userData.rig = rig;
}

function populateFallback(holder: THREE.Group) {
  const inner = buildProceduralCow();
  holder.add(inner); holder.userData.rig = inner.userData.rig;
}

function startLoad() {
  if (proto || loading || loadFailed) return;
  loading = true;
  new GLTFLoader().load(
    import.meta.env.BASE_URL + 'models/cow.glb',
    (gltf) => {
      const meshes: THREE.Mesh[] = [];
      gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      if (!meshes.length) { loadFailed = true; for (const h of waiting.splice(0)) populateFallback(h); return; }
      const m = meshes[0], g = m.geometry as THREE.BufferGeometry;
      const a0 = g.getAttribute('_rig0') ?? g.getAttribute('_RIG0'), a1 = g.getAttribute('_rig1') ?? g.getAttribute('_RIG1');
      const rigged = !!(a0 && a1);
      if (rigged) { g.setAttribute('rig0', a0!); g.setAttribute('rig1', a1!); }
      const src = m.material as THREE.MeshStandardMaterial;
      const material = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
      if (material.map) material.map.anisotropy = 4;
      proto = { geometry: g, material, rigged };
      for (const h of waiting.splice(0)) populateGLB(h);
    },
    undefined,
    () => { loadFailed = true; for (const h of waiting.splice(0)) populateFallback(h); }
  );
}

/** بقرة حقيقية (cow.glb). تنرجع مباشرة، وتنملي لما يخلص تحميل الموديل (أو تنحط البديلة إذا فشل) */
export function makeRealisticCow(): THREE.Group {
  const holder = new THREE.Group();
  if (proto) populateGLB(holder);
  else if (loadFailed) populateFallback(holder);
  else { waiting.push(holder); startLoad(); }
  return holder;
}

startLoad();

export const cowReady = () => !!proto || loadFailed;
