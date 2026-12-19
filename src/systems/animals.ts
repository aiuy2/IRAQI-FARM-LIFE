import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * الدجاجة والعنزة الحقيقية: موديلات مخفّفة (chicken.glb / goat.glb) بألوان على الرؤوس (بدون صور).
 * الاتجاه: الرأس على +z، القدمين على y=0 (مثل البقرة).
 * الموديل بدون هيكل عظمي، فالحركة برمجية على الجسم كله (هزّة مشي + نقر للدجاجة + ميلان خفيف للعنزة).
 */
export type AnimalRig = (dt: number, moving: boolean, phase: number) => void;
export type RealAnimal = 'chicken' | 'goat';

const FILE: Record<RealAnimal, string> = { chicken: 'models/chicken.glb', goat: 'models/goat.glb' };
const SCALE: Record<RealAnimal, number> = { chicken: 1.5, goat: 1.0 };
const SHADOW: Record<RealAnimal, [number, number]> = { chicken: [0.5, 0.85], goat: [0.85, 1.7] };

type Proto = { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial };
const protos: Partial<Record<RealAnimal, Proto>> = {};
const failed: Partial<Record<RealAnimal, boolean>> = {};
const loading: Partial<Record<RealAnimal, boolean>> = {};
type Waiter = { holder: THREE.Group; fallback: () => THREE.Group };
const waiting: Record<RealAnimal, Waiter[]> = { chicken: [], goat: [] };

let shadowMat: THREE.MeshBasicMaterial | null = null;
let shadowGeo: THREE.PlaneGeometry | null = null;
function blobShadow(w: number, l: number): THREE.Mesh {
  if (!shadowMat) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const ctx = cv.getContext('2d')!;
    const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  const m = new THREE.Mesh(shadowGeo!, shadowMat);
  m.rotation.x = -Math.PI / 2; m.scale.set(w, l, 1); m.position.set(0, 0.04, 0); m.renderOrder = 1;
  return m;
}

function populate(kind: RealAnimal, holder: THREE.Group) {
  const pr = protos[kind]!;
  const mesh = new THREE.Mesh(pr.geometry, pr.material);
  mesh.frustumCulled = false;
  const body = new THREE.Group(); body.add(mesh);
  holder.add(body);
  holder.add(blobShadow(...SHADOW[kind]));
  holder.scale.setScalar(SCALE[kind] * (0.93 + Math.random() * 0.14));

  let t = Math.random() * 10, amp = 0, peck = 0, peckOn = 0, wasMoving = false;
  const rig: AnimalRig = (dt, moving, phase) => {
    t += dt;
    if (wasMoving && !moving) peckOn = Math.random() < 0.6 ? 1 : 0;   // وقفت: أحياناً تنقر/ترعى
    if (moving) peckOn = 0;
    wasMoving = moving;
    amp += ((moving ? 1 : 0) - amp) * Math.min(1, dt * 5);
    if (kind === 'chicken') {
      const target = peckOn ? Math.max(0, Math.sin(t * 7)) * 0.42 : 0;
      peck += (target - peck) * Math.min(1, dt * 14);
      body.position.y = Math.abs(Math.sin(phase)) * 0.035 * amp;
      body.rotation.x = peck + Math.sin(phase * 2) * 0.05 * amp;
      body.rotation.z = Math.sin(phase) * 0.07 * amp;
      body.rotation.y = moving ? 0 : Math.sin(t * 1.3) * 0.12;
    } else {
      const target = peckOn ? 0.1 + Math.sin(t * 1.6) * 0.04 : 0;
      peck += (target - peck) * Math.min(1, dt * 3);
      body.position.y = Math.abs(Math.sin(phase)) * 0.02 * amp;
      body.rotation.x = peck * 0.5 + Math.sin(phase * 2) * 0.012 * amp;
      body.rotation.z = Math.sin(phase) * 0.02 * amp;
      body.rotation.y = moving ? 0 : Math.sin(t * 0.7) * 0.06;
    }
  };
  holder.userData.rig = rig;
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
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
      protos[kind] = { geometry, material };
      flush(true);
    },
    undefined,
    () => { failed[kind] = true; flush(false); }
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
