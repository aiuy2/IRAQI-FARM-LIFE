import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

/**
 * شخصية Remy (Mixamo FBX): تنحمّل بعد بدء اللعبة (الشخصية القديمة تبقى بالأثناء).
 * الهيكل العظمي البرمجي القديم (torso/arms/legs) يبقى هو المحرّك لكل الحركات
 * (مشي، ركض، زرع، سقي، حصاد، جلوس بالجرار، نوم) وعظام Remy تتبعه كل فريم.
 */
type J = THREE.Object3D;
type Arm = { shoulder: J; elbow: J };
type Leg = { hip: J; knee: J };
export type RemyRig = {
  group: THREE.Group; torso: J; head: J; armL: Arm; armR: Arm; legL: Leg; legR: Leg;
  forearm: number;   // طول الساعد بالنظام القديم
  shin: number;      // طول الساق السفلى بالنظام القديم
};

const clean = (n: string) => n.replace(/^mixamorig:?/, '');
const NEED = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder',
  'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];

export async function attachRemy(rig: RemyRig, url: string, height = 1.78): Promise<(() => void) | null> {
  const { group } = rig;
  let obj: THREE.Group;
  try { obj = await new FBXLoader().loadAsync(url); }
  catch (e) { console.warn('Remy: تعذّر تحميل الملف، نبقي الشخصية القديمة', e); return null; }

  const B: Record<string, J> = {};
  obj.traverse(o => { if ((o as THREE.Bone).isBone) B[clean(o.name)] = o; });
  const missing = NEED.filter(n => !B[n]);
  if (missing.length) { console.warn('Remy: عظام ناقصة', missing); return null; }

  const V = THREE.Vector3, Q = THREE.Quaternion;
  const root = new THREE.Group();
  root.add(obj);
  group.add(root);

  const gInv = new THREE.Matrix4(), gQ = new Q(), gQi = new Q();
  const upd = () => {
    group.updateMatrixWorld(true);
    gInv.copy(group.matrixWorld).invert();
    group.getWorldQuaternion(gQ); gQi.copy(gQ).invert();
  };
  const gp = (o: J, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(gInv);
  const gq = (o: J, out: THREE.Quaternion) => o.getWorldQuaternion(out).premultiply(gQi);

  // نحسب كل شي والمجموعة واقفة بالنقطة (0,0,0) حتى ما تتأثر القياسات باتجاه اللاعب
  const sp = group.position.clone(), sq = group.quaternion.clone();
  group.position.set(0, 0, 0); group.quaternion.identity();
  upd();

  // الحجم: نخلي الطول الكلي = height
  const box = new THREE.Box3().setFromObject(obj);
  obj.scale.multiplyScalar(height / Math.max(0.01, box.max.y - box.min.y));
  upd();

  // الاتجاه: لازم الشخصية تطالع باتجاه +z (مثل الشخصية القديمة)
  const toe = B['LeftToeBase'] ?? B['RightToeBase'];
  if (toe) {
    const foot = B[toe.name.includes('Left') ? 'LeftFoot' : 'RightFoot'];
    if (gp(toe, new V()).z - gp(foot, new V()).z < 0) { obj.rotation.y += Math.PI; upd(); }
  }

  // القدمين على الأرض والحوض بالمنتصف
  box.setFromObject(obj);
  const hp = gp(B.Hips, new V());
  root.position.set(-hp.x, -box.min.y, -hp.z);
  const baseY = root.position.y;
  upd();

  // حالة الراحة (مفاصل Remy الأصلية)
  const restQ: Record<string, THREE.Quaternion> = {};
  for (const n of NEED) restQ[n] = gq(B[n], new Q());
  const dirOf = (a: string, b: string) => gp(B[b], new V()).sub(gp(B[a], new V())).normalize();
  const procX = gp(rig.armL.shoulder, new V()).x;   // جهة الذراع "L" بالنظام القديم
  const procLegX = gp(rig.legL.hip, new V()).x;
  const sides = ['Left', 'Right'].map(s => ({
    s,
    arm: (gp(B[s + 'Arm'], new V()).x * procX > 0 ? rig.armL : rig.armR),
    leg: (gp(B[s + 'UpLeg'], new V()).x * procLegX > 0 ? rig.legL : rig.legR),
    armDir: dirOf(s + 'Arm', s + 'ForeArm'), foreDir: dirOf(s + 'ForeArm', s + 'Hand'),
    legDir: dirOf(s + 'UpLeg', s + 'Leg'), shinDir: dirOf(s + 'Leg', s + 'Foot'),
  }));

  group.position.copy(sp); group.quaternion.copy(sq);

  obj.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; }
  });
  // نشيل الجسم القديم (المحرّك يبقى)
  for (const ch of [...group.children]) {
    if ((ch as THREE.SkinnedMesh).isSkinnedMesh) { group.remove(ch); (ch as THREE.SkinnedMesh).geometry.dispose(); }
  }

  const I = new Q(), qT = new Q(), qH = new Q(), dg = new Q(), w = new Q(), pq = new Q(), dl = new Q();
  const a = new V(), b = new V(), c = new V(), d1 = new V(), d2 = new V();

  // يضبط دوران عظمة (بإحداثيات المجموعة) مع الحفاظ على أهلها
  const put = (n: string, Dg: THREE.Quaternion) => {
    const o = B[n];
    o.parent!.getWorldQuaternion(pq);
    w.copy(gQ).multiply(Dg);
    o.quaternion.copy(pq.invert().multiply(w));
  };
  const aim = (n: string, rdir: THREE.Vector3, tdir: THREE.Vector3) => {
    dl.setFromUnitVectors(rdir, tdir);
    put(n, dg.copy(dl).multiply(restQ[n]));
    return dl;
  };
  const tip = (o: J, len: number, out: THREE.Vector3) => {
    out.set(0, -len, 0); o.localToWorld(out); return out.applyMatrix4(gInv);
  };

  return () => {
    upd();
    root.position.y = baseY + rig.torso.position.y;
    gq(rig.torso, qT); gq(rig.head, qH);
    const part = (n: string, k: number) => put(n, dg.slerpQuaternions(I, qT, k).multiply(restQ[n]));
    part('Hips', 0.4); part('Spine', 0.7); part('Spine1', 1); part('Spine2', 1);
    part('LeftShoulder', 1); part('RightShoulder', 1);
    put('Neck', dg.slerpQuaternions(qT, qH, 0.4).multiply(restQ.Neck));
    put('Head', dg.copy(qH).multiply(restQ.Head));

    for (const sd of sides) {
      // الذراع
      gp(sd.arm.shoulder, a); gp(sd.arm.elbow, b); tip(sd.arm.elbow, rig.forearm, c);
      d1.copy(b).sub(a).normalize(); d2.copy(c).sub(b).normalize();
      aim(sd.s + 'Arm', sd.armDir, d1);
      const f = aim(sd.s + 'ForeArm', sd.foreDir, d2);
      put(sd.s + 'Hand', dg.copy(f).multiply(restQ[sd.s + 'Hand']));
      // الرجل
      gp(sd.leg.hip, a); gp(sd.leg.knee, b); tip(sd.leg.knee, rig.shin, c);
      d1.copy(b).sub(a).normalize(); d2.copy(c).sub(b).normalize();
      aim(sd.s + 'UpLeg', sd.legDir, d1);
      aim(sd.s + 'Leg', sd.shinDir, d2);
      put(sd.s + 'Foot', dg.copy(restQ[sd.s + 'Foot']));   // القدم تبقى مسطّحة
    }
  };
}
