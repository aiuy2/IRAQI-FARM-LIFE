// ============================================================================
//  Octahedral Impostor للأشجار البعيدة (نخيل / حمضيات / أشجار)
//  - تُبنى الصورة مرة وحدة لكل صنف (بشكل كسول وموزّع على فريمات، بدون تهنيج) من 8×8 = 64 زاوية
//    على نصف الكرة العلوي (hemi-octahedral) داخل أطلس واحد 512×512.
//  - الشجرة البعيدة تصير كرت واحد (مثلثين) يختار أقرب زاوية لاتجاه الكاميرا بالشيدر.
//  - الإضاءة محفوظة بالصورة (نفس إضاءة اللعبة بالنهار) ويُضرب لونها بشدة الضوء ليلاً.
//  - staticOf: نسخة Lambert بدون ريح ولا SSS ولا Standard للمستوى المتوسط (أخف بكثير).
// ============================================================================
import * as THREE from 'three';
import { foliageLight } from './trees';

const N = 8;            // عدد الزوايا بكل محور (N×N)
const CELL = 64;        // دقة كل زاوية بالبكسل
const SIZE = N * CELL;  // الأطلس 512×512

// ---------- مواد ثابتة (بدون ريح) للمستوى المتوسط ----------
const staticMats = new Map<THREE.Material, THREE.Material>();
export function staticOf(m: THREE.Material): THREE.Material {
  let s = staticMats.get(m);
  if (s) return s;
  const o = m as THREE.MeshStandardMaterial;
  s = new THREE.MeshLambertMaterial({
    vertexColors: !!o.vertexColors, map: o.map ?? null, alphaTest: o.alphaTest ?? 0, side: o.side,
    color: o.color ? o.color.clone() : new THREE.Color(0xffffff)
  });
  staticMats.set(m, s);
  return s;
}

// ---------- ترميز hemi-octahedral (نفس المعادلة بالشيدر) ----------
function decode(u: number, v: number, out: THREE.Vector3) {
  const ex = u * 2 - 1, ey = v * 2 - 1, px = (ex + ey) / 2, pz = (ex - ey) / 2;
  return out.set(px, 1 - Math.abs(px) - Math.abs(pz), pz).normalize();
}
function basis(fd: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3) {
  const ref = Math.abs(fd.y) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  right.crossVectors(ref, fd).normalize();
  up.crossVectors(fd, right);
}

export interface Imp {
  rt: THREE.WebGLRenderTarget; mat: THREE.MeshBasicMaterial;
  radius: number; center: THREE.Vector3; ready: boolean;
}
interface Job { imp: Imp; scene: THREE.Scene; cam: THREE.OrthographicCamera; next: number }

let R: THREE.WebGLRenderer | null = null;
const imps = new Map<string, Imp>();
const queue: Job[] = [];
const PLANE = new THREE.PlaneGeometry(1, 1);
export function initImpostors(r: THREE.WebGLRenderer) { R = r; }

/** يطلب صورة impostor لهذا المفتاح (يبدأ البناء إذا ما موجودة). يرجع الكائن، وجاهزيته بـ .ready */
export function requestImpostor(key: string, parts: THREE.Mesh[]): Imp | undefined {
  const old = imps.get(key);
  if (old) return old;
  if (!R || !parts.length) return undefined;
  try {
    const scene = new THREE.Scene(), group = new THREE.Group();
    for (const p of parts) {
      const src = (p.userData.mat ?? p.userData.fullMat ?? p.material) as THREE.Material;
      const m = new THREE.Mesh(p.geometry, staticOf(src));
      m.position.copy(p.position); m.quaternion.copy(p.quaternion); m.scale.copy(p.scale);
      group.add(m);
    }
    scene.add(group);
    scene.add(new THREE.HemisphereLight(0xddeeff, 0x786044, 2.0));   // نفس إضاءة اللعبة
    const sun = new THREE.DirectionalLight(0xffedc7, 2.0); sun.position.set(-25, 45, 20); scene.add(sun);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group), sph = new THREE.Sphere();
    box.getBoundingSphere(sph);
    const radius = Math.max(0.5, sph.radius * 1.03), center = sph.center.clone();
    const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uCenter = { value: center }; sh.uniforms.uRad = { value: radius };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
uniform vec3 uCenter; uniform float uRad;
const float OCT_N = ${N}.0;`)
        .replace('#include <uv_vertex>', `
vec3 uc = (modelMatrix * vec4(uCenter, 1.0)).xyz;
float us = length(modelMatrix[0].xyz);
vec3 vd = cameraPosition - uc; vd.y = max(vd.y, length(vd) * 0.02); vd = normalize(vd);
vec2 pp = vd.xz / (abs(vd.x) + abs(vd.y) + abs(vd.z));
vec2 fr = floor((vec2(pp.x + pp.y, pp.x - pp.y) * 0.5 + 0.5) * (OCT_N - 1.0) + 0.5);
vec2 fe = fr / (OCT_N - 1.0) * 2.0 - 1.0;
vec2 fp = vec2(fe.x + fe.y, fe.x - fe.y) * 0.5;
vec3 fd = normalize(vec3(fp.x, 1.0 - abs(fp.x) - abs(fp.y), fp.y));
vec3 rf = abs(fd.y) > 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
vec3 ir = normalize(cross(rf, fd)); vec3 iu = cross(fd, ir);
vec3 wp = uc + (ir * position.x + iu * position.y) * 2.0 * uRad * us;
vMapUv = (fr + position.xy + 0.5) / OCT_N;`)
        .replace('#include <project_vertex>', `
vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
gl_Position = projectionMatrix * mvPosition;`);
    };
    mat.customProgramCacheKey = () => 'octa-impostor-v1';
    const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.05, radius * 6);
    const imp: Imp = { rt, mat, radius, center, ready: false };
    imps.set(key, imp);
    queue.push({ imp, scene, cam, next: 0 });
    return imp;
  } catch (e) {
    console.warn('impostor: فشل البناء', e);
    return undefined;
  }
}

/** كرت الشجرة البعيدة (يُضاف داخل body حتى يتبع حجم النمو) */
export function impostorMesh(imp: Imp): THREE.Mesh {
  const m = new THREE.Mesh(PLANE, imp.mat);
  m.frustumCulled = false; m.castShadow = false; m.userData.impostor = true; m.userData.noShadow = true;
  return m;
}

const _cc = new THREE.Color(), _fd = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
/** يُستدعى كل فريم: يبني جزء بسيط من الصور المطلوبة (ميزانية ms) + يضبط سطوع الصور حسب ضوء النهار */
export function tickImpostors(budgetMs = 5) {
  const k = 0.3 + 0.7 * foliageLight.value;
  for (const im of imps.values()) im.mat.color.setScalar(k);
  if (!R || !queue.length) return;
  const job = queue[0], rt = job.imp.rt, t0 = performance.now();
  const prevRT = R.getRenderTarget(), prevAuto = R.autoClear, prevA = R.getClearAlpha();
  R.getClearColor(_cc); const prevC = _cc.getHex();
  R.autoClear = false; R.setClearColor(0x3d5a2c, 0);   // خلفية شفافة بلون ورق (حتى ما تطلع حافة سودة)
  rt.scissorTest = true;
  while (job.next < N * N && performance.now() - t0 < budgetMs) {
    const i = job.next % N, j = Math.floor(job.next / N); job.next++;
    decode(i / (N - 1), j / (N - 1), _fd); basis(_fd, _r, _u);
    job.cam.position.copy(job.imp.center).addScaledVector(_fd, job.imp.radius * 3);
    job.cam.up.copy(_u); job.cam.lookAt(job.imp.center); job.cam.updateMatrixWorld();
    rt.viewport.set(i * CELL, j * CELL, CELL, CELL); rt.scissor.copy(rt.viewport);
    R.setRenderTarget(rt); R.clear(true, true, false); R.render(job.scene, job.cam);
  }
  rt.scissorTest = false;
  R.setRenderTarget(prevRT); R.autoClear = prevAuto; R.setClearColor(prevC, prevA);
  if (job.next >= N * N) { job.imp.ready = true; queue.shift(); }
}
