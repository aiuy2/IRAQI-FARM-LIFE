import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/** موديلات الحيوانات البرية (مضغوطة، بعظام وحركات: idle · walk · run · death) */
type Clip = 'idle' | 'walk' | 'run' | 'death';
export type WildModel = 'boar' | 'wolf' | 'hyena';
const STRIDE: Record<WildModel, number> = { boar: 0.5, wolf: 0.75, hyena: 0.65 };   // متر بكل دورة مشي (كبّره إذا الرجلين أسرع من الجسم)
const cache = new Map<WildModel, Promise<GLTF>>();
const load = (name: WildModel) => {
  let p = cache.get(name);
  if (!p) {
    p = new GLTFLoader().loadAsync(import.meta.env.BASE_URL + `models/${name}.glb`);
    p.catch(() => cache.delete(name));   // يعيد المحاولة ويا أول حيوان جديد
    cache.set(name, p);
  }
  return p;
};

export class WildRig {
  readonly holder = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<Clip, THREE.AnimationAction>> = {};
  private cur: Clip | null = null;
  private name: WildModel;
  constructor(name: WildModel) {
    this.name = name;
    load(name).then((gltf) => {
      const model = clone(gltf.scene);
      model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
      this.holder.add(model);
      this.mixer = new THREE.AnimationMixer(model);
      for (const c of gltf.animations) this.actions[c.name as Clip] = this.mixer.clipAction(c);
      const d = this.actions.death;
      if (d) { d.setLoop(THREE.LoopOnce, 1); d.clampWhenFinished = true; }
    }).catch((e) => console.warn('wild model', name, e));
  }
  update(dt: number, speed: number, dead: boolean) {
    if (!this.mixer) return;
    const next: Clip = dead ? 'death' : speed > 3 ? 'run' : speed > 0.1 ? 'walk' : 'idle';
    const a = this.actions[next];
    if (!a) return;
    if (next !== this.cur) {
      const prev = this.cur ? this.actions[this.cur] : undefined;
      a.reset().play();
      if (prev) a.crossFadeFrom(prev, dead ? 0.12 : 0.25, false);
      else if (!dead) a.time = Math.random() * a.getClip().duration;
      this.cur = next;
    }
    a.timeScale = next === 'walk' ? THREE.MathUtils.clamp(speed / STRIDE[this.name], 0.6, 2.2) : next === 'run' ? 1.1 + speed * 0.17 : 1;
    this.mixer.update(dt);
  }
}
