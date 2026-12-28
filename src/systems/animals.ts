import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * الدجاجة والعنزة الحقيقية: موديلات مخفّفة (chicken.glb / goat.glb) بألوان على الرؤوس (بدون صور).
 * الاتجاه: الرأس على +z، القدمين على y=0 (مثل البقرة).
 * الموديل جاي بدون هيكل عظمي، فنحرّك الأرجل والراس والذيل بأوزان محسوبة داخل الملف (_RIG0/_RIG1)
 * وتتحرك داخل الـ shader (نفس فكرة البقرة):
 *   العنزة:  _RIG0 = (يد يسار، يد يمين، رجل يسار، رجل يمين)   _RIG1 = (راس، ذيل)
 *   الدجاجة: _RIG0 = (رجل يسار، رجل يمين)                       _RIG1 = (راس)
 */
export type AnimalRig = (dt: number, moving: boolean, phase: number) => void;
export type RealAnimal = 'chicken' | 'goat';

const FILE: Record<RealAnimal, string> = { chicken: 'models/chicken-v2.glb', goat: 'models/goat-v2.glb' };
const SCALE: Record<RealAnimal, number> = { chicken: 1.5, goat: 1.0 };
const SHADOW: Record<RealAnimal, [number, number]> = { chicken: [0.5, 0.85], goat: [0.85, 1.7] };

// ---------- الـ shader: تحريك الأرجل والراس والذيل ----------
const HEAD_COMMON = /* glsl */ `
#include <common>
attribute vec4 rig0;
attribute vec4 rig1;
uniform vec4 uLeg;
uniform vec4 uLift;
uniform vec3 uHead;   // x = ميلان الراس لتحت، y = لفّة، z = حركة أمام/ورا
uniform float uTail;
vec3 aRotX(vec3 p, vec3 v, float a){ vec3 d = p - v; float c = cos(a), s = sin(a); return v + vec3(d.x, d.y*c - d.z*s, d.y*s + d.z*c); }
vec3 aRotY(vec3 p, vec3 v, float a){ vec3 d = p - v; float c = cos(a), s = sin(a); return v + vec3(d.x*c + d.z*s, d.y, -d.x*s + d.z*c); }
`;
const DEFORM: Record<RealAnimal, string> = {
  goat: /* glsl */ `
vec3 animalDeform(vec3 p){
  p = aRotX(p, vec3(-0.145, 0.62,  0.23), uLeg.x * rig0.x);   // يد يسار
  p = aRotX(p, vec3( 0.145, 0.62,  0.23), uLeg.y * rig0.y);   // يد يمين
  p = aRotX(p, vec3(-0.145, 0.62, -0.34), uLeg.z * rig0.z);   // رجل يسار
  p = aRotX(p, vec3( 0.145, 0.62, -0.34), uLeg.w * rig0.w);   // رجل يمين
  p.y -= dot(rig0, 0.62 * (1.0 - cos(uLeg)));                  // تثبيت القدم بالأرض
  p.y += dot(uLift, rig0 * rig0 * rig0);                       // رفع القدم وقت الخطوة
  vec3 hp = vec3(0.0, 0.80, 0.30);
  p = aRotY(p, hp, uHead.y * rig1.x);
  p = aRotX(p, hp, uHead.x * rig1.x);                          // رفع/خفض الراس (رعي)
  p = aRotY(p, vec3(0.0, 0.65, -0.55), uTail * rig1.y);        // هزّ الذيل
  return p;
}`,
  chicken: /* glsl */ `
vec3 animalDeform(vec3 p){
  p = aRotX(p, vec3(-0.053, 0.115, 0.01), uLeg.x * rig0.x);   // رجل يسار
  p = aRotX(p, vec3( 0.053, 0.115, 0.01), uLeg.y * rig0.y);   // رجل يمين
  p.y -= dot(rig0.xy, 0.115 * (1.0 - cos(uLeg.xy)));
  p.y += dot(uLift.xy, rig0.xy * rig0.xy * rig0.xy);
  vec3 hp = vec3(0.0, 0.28, 0.08);
  p.z += uHead.z * rig1.x;                                     // الراس يروح ويجي مع الخطوة
  p = aRotY(p, hp, uHead.y * rig1.x);
  p = aRotX(p, hp, uHead.x * rig1.x);                          // النقر
  return p;
}`
};

type Proto = { geometry: THREE.BufferGeometry; rigged: boolean };
const protos: Partial<Record<RealAnimal, Proto>> = {};
const failed: Partial<Record<RealAnimal, boolean>> = {};
const loading: Partial<Record<RealAnimal, boolean>> = {};
type Waiter = { holder: THREE.Group; fallback: () => THREE.Group };
const waiting: Record<RealAnimal, Waiter[]> = { chicken: [], goat: [] };

let shadowMat: THREE.MeshBasicMaterial | null = null;
let shadowGeo: THREE.PlaneGeometry | null = null;
let shadowOpacity = 1;
/** ظل الدجاج والماعز: يختفي على الثلج */
export function setAnimalShadowOpacity(o: number) { shadowOpacity = o; if (shadowMat) shadowMat.opacity = o; }
function blobShadow(w: number, l: number): THREE.Mesh {
  if (!shadowMat) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const ctx = cv.getContext('2d')!;
    const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: shadowOpacity });
  }
  const m = new THREE.Mesh(shadowGeo!, shadowMat);
  m.rotation.x = -Math.PI / 2; m.scale.set(w, l, 1); m.position.set(0, 0.04, 0); m.renderOrder = 1;
  return m;
}

function populate(kind: RealAnimal, holder: THREE.Group) {
  const pr = protos[kind]!;
  const U = {
    uLeg: { value: new THREE.Vector4() }, uLift: { value: new THREE.Vector4() },
    uHead: { value: new THREE.Vector3() }, uTail: { value: 0 }
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  if (pr.rigged) mat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uLeg = U.uLeg; shader.uniforms.uLift = U.uLift;
    shader.uniforms.uHead = U.uHead; shader.uniforms.uTail = U.uTail;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', HEAD_COMMON + DEFORM[kind])
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = animalDeform(transformed);');
  };
  mat.customProgramCacheKey = () => 'animal-rig-' + kind + '-v1';

  const mesh = new THREE.Mesh(pr.geometry, mat);
  mesh.frustumCulled = false;
  const body = new THREE.Group(); body.add(mesh);
  holder.add(body);
  holder.add(blobShadow(...SHADOW[kind]));
  holder.scale.setScalar(SCALE[kind] * (0.93 + Math.random() * 0.14));

  let t = Math.random() * 10, amp = 0, wasMoving = false;
  let idleAct = 0;              // 0 = واقفة، 1 = تنقر/ترعى
  let act = 0, pitch = 0, yaw = 0;

  const chickenRig: AnimalRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) idleAct = Math.random() < 0.65 ? 1 : 0;
    if (moving) idleAct = 0;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 8);
    act += ((idleAct ? 1 : 0) - act) * Math.min(1, dt * 6);
    const ph = phase * 2.6;                                   // الدجاجة أرجلها قصيرة فتتحرك أسرع
    const s = Math.sin(ph), c = Math.cos(ph), A = 0.55 * amp, L = 0.03 * amp;
    U.uLeg.value.set(s * A, -s * A, 0, 0);
    U.uLift.value.set(Math.max(0, -c) * L, Math.max(0, c) * L, 0, 0);
    const peck = Math.pow(Math.max(0, Math.sin(t * 7.5)), 2) * 1.05 * act;      // نقر سريع
    const lookY = (1 - amp) * Math.sin(t * 1.7) * 0.5 * (1 - act);               // تلفّت
    pitch += ((moving ? 0 : peck) - pitch) * Math.min(1, dt * 30);
    yaw += (lookY - yaw) * Math.min(1, dt * 8);
    U.uHead.value.set(pitch, yaw, Math.sin(ph - 0.6) * 0.028 * amp);            // الراس يروح ويجي
    body.position.y = Math.abs(Math.sin(ph)) * 0.006 * amp;
    body.rotation.x = peck * 0.1;
    body.rotation.z = Math.sin(ph) * 0.03 * amp;
  };

  const goatRig: AnimalRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) idleAct = Math.random() < 0.3 ? 1 : 0;   // وقفت: أحياناً ترعى
    if (moving) idleAct = 0;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 5);
    act += ((idleAct ? 1 : 0) - act) * Math.min(1, dt * (moving ? 8 : 1.8));   // وقت المشي ترجع الراس بسرعة
    const s = Math.sin(phase), c = Math.cos(phase), A = 0.42 * amp, L = 0.06 * amp;
    // مشية قطرية: (يد يسار + رجل يمين) عكس (يد يمين + رجل يسار)
    U.uLeg.value.set(s * A, -s * A, -s * A, s * A);
    U.uLift.value.set(Math.max(0, -c) * L, Math.max(0, c) * L, Math.max(0, c) * L, Math.max(0, -c) * L);
    // الراس: وقت المشي مستوي (مع هزّة خفيفة)، وبس وقت الوقوف ممكن ترعى
    const tp = moving ? -0.03 + Math.sin(phase * 2) * 0.03 : act * (0.6 + Math.sin(t * 5) * 0.04);
    pitch += (tp - pitch) * Math.min(1, dt * (moving ? 8 : 3.5));
    const ty = moving ? Math.sin(phase) * 0.05 : Math.sin(t * 0.6) * 0.25 * (1 - act);
    yaw += (ty - yaw) * Math.min(1, dt * (moving ? 8 : 4));
    U.uHead.value.set(pitch, yaw, 0);
    U.uTail.value = Math.sin(t * (moving ? 9 : 4)) * (moving ? 0.5 : 0.25);
    body.position.y = Math.abs(Math.sin(phase)) * 0.012 * amp;
    body.rotation.z = Math.sin(phase) * 0.012 * amp;
  };

  // موديل قديم بدون أوزان حركة (كاش/ملف قديم): نعرضه كموديل حقيقي بهزّة جسم بسيطة بدل المكعبات
  const staticRig: AnimalRig = (dt, moving, phase) => {
    t += dt;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 6);
    body.position.y = Math.abs(Math.sin(phase)) * 0.03 * amp;
    body.rotation.z = Math.sin(phase) * 0.05 * amp;
    body.rotation.x = Math.sin(phase * 2) * 0.03 * amp;
  };
  holder.userData.rig = !pr.rigged ? staticRig : kind === 'chicken' ? chickenRig : goatRig;
}

function useFallback(w: Waiter) {
  const inner = w.fallback();
  w.holder.add(inner);
  if (inner.userData.rig) w.holder.userData.rig = inner.userData.rig;
}

function startLoad(kind: RealAnimal) {
  if (protos[kind] || loading[kind] || failed[kind]) return;
  loading[kind] = true;
  const flush = (ok: boolean) => { for (const w of waiting[kind].splice(0)) ok ? populate(kind, w.holder) : useFallback(w); };
  new GLTFLoader().load(
    import.meta.env.BASE_URL + FILE[kind],
    (gltf) => {
      const meshes: THREE.Mesh[] = [];
      gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      if (!meshes.length) { failed[kind] = true; flush(false); return; }
      const geometry = meshes[0].geometry as THREE.BufferGeometry;
      const a0 = geometry.getAttribute('_rig0') ?? geometry.getAttribute('_RIG0');
      const a1 = geometry.getAttribute('_rig1') ?? geometry.getAttribute('_RIG1');
      const rigged = !!(a0 && a1);
      if (rigged) { geometry.setAttribute('rig0', a0!); geometry.setAttribute('rig1', a1!); }
      else console.warn('[animals] ' + FILE[kind] + ' جاي بدون أوزان الحركة (_RIG0/_RIG1)، يمكن ملف قديم');
      protos[kind] = { geometry, rigged };
      flush(true);
    },
    undefined,
    (err) => { console.warn('[animals] فشل تحميل ' + FILE[kind], err); failed[kind] = true; flush(false); }
  );
}

/** حيوان حقيقي (دجاجة/عنزة). يرجع مباشرة ويتملى لما يخلص التحميل، وإذا فشل يستعمل المجسم البديل */
export function makeRealisticAnimal(kind: RealAnimal, fallback: () => THREE.Group): THREE.Group {
  const holder = new THREE.Group();
  if (protos[kind]) populate(kind, holder);
  else if (failed[kind]) useFallback({ holder, fallback });
  else { waiting[kind].push({ holder, fallback }); startLoad(kind); }
  return holder;
}

startLoad('chicken');
startLoad('goat');

/** الموديل جاهز (أو فشل وتستعمل البديلة) */
export const animalReady = (kind: RealAnimal) => !!protos[kind] || !!failed[kind];
