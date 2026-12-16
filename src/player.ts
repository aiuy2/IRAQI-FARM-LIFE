import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createActions, type ActionKind } from './systems/actions';

// مقاس المجسم داخل اللعبة (public/models/farmer.glb) ومفاصله بإحداثيات الملف
const S = 0.87;
const HIP = [0.16, 1.17], KNEE_Y = 0.58, SHOULDER = [0.28, 1.54], ELBOW = [0.53, 1.42], HAND = [0.86, 1.55], NECK_Y = 1.75;
const HIP_Y = HIP[1] * S, SEAT_DROP = HIP_Y - 0.92;   // حتى يگعد على مقعد الجرار مضبوط

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const joint = (parent: THREE.Object3D, x: number, y: number) => {
    const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p;
  };
  const torso = new THREE.Group(); group.add(torso);
  const skirt = joint(torso, 0, HIP_Y);   // باقي للحركات
  const head = joint(torso, 0, NECK_Y * S);
  const upperLen = Math.hypot(ELBOW[0] - SHOULDER[0], ELBOW[1] - SHOULDER[1]) * S;
  const arm = (s: number) => {
    const shoulder = joint(torso, s * SHOULDER[0] * S, SHOULDER[1] * S);
    const elbow = joint(shoulder, 0, -upperLen);
    shoulder.rotation.z = s * 0.22;
    return { shoulder, elbow };
  };
  const leg = (s: number) => {
    const hip = joint(group, s * HIP[0] * S, HIP_Y);
    const knee = joint(hip, 0, (KNEE_Y - HIP[1]) * S);
    return { hip, knee };
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // تحميل المجسم وتوزيع قطعه على المفاصل
  const smooth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const flat = smooth.clone(); flat.flatShading = true;
  new GLTFLoader().load(`${import.meta.env.BASE_URL}models/farmer.glb`, gltf => {
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      const src = o as THREE.Mesh;
      if (!src.isMesh) return;
      const n = src.name, side = /_R/.test(n) ? 1 : -1;
      const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
      geo.computeVertexNormals();
      let parent: THREE.Object3D = torso, px = 0, py = 0;
      const q = new THREE.Quaternion();
      const hang = (from: number[], to: number[]) =>   // ينزّل الذراع من وضع الفتح إلى جنب الجسم
        q.setFromUnitVectors(new THREE.Vector3(side * (to[0] - from[0]), to[1] - from[1], 0).normalize(), new THREE.Vector3(0, -1, 0));
      const l = side < 0;
      if (/^trouser/.test(n)) { parent = (l ? legL : legR).hip; px = side * HIP[0]; py = HIP[1]; }
      else if (/^(knee|boot)/.test(n)) { parent = (l ? legL : legR).knee; px = side * HIP[0]; py = KNEE_Y; }
      else if (/^sleeve_upper/.test(n)) { parent = (l ? armL : armR).shoulder; [px, py] = [side * SHOULDER[0], SHOULDER[1]]; hang(SHOULDER, ELBOW); }
      else if (/^(elbow|sleeve_forearm|cuff|hand|finger|thumb)/.test(n)) { parent = (l ? armL : armR).elbow; [px, py] = [side * ELBOW[0], ELBOW[1]]; hang(ELBOW, HAND); }
      else if (/^(head|ear|hair|eye|pupil|brow|nose|smile|wide_straw|hat)/.test(n)) { parent = head; py = NECK_Y; }
      geo.translate(-px, -py, 0).applyQuaternion(q).scale(S, S, S);
      const mesh = new THREE.Mesh(geo, geo.attributes.position.count < 30 ? flat : smooth);
      mesh.castShadow = true;
      parent.add(mesh);
    });
  }, undefined, err => console.error('farmer.glb', err));

  // ظل دائري خفيف تحت القدمين
  const shadow = new THREE.Object3D();   // الظل الدائري تحت القدمين انلغى (يبقى ظل الشمس الطبيعي)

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
  const L1 = Math.hypot(ELBOW[0] - SHOULDER[0], ELBOW[1] - SHOULDER[1]) * S, L2 = Math.hypot(HAND[0] - ELBOW[0], HAND[1] - ELBOW[1]) * S, DOWN = new THREE.Vector3(0, -1, 0);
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

  return {
    group, position, facing,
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
      actions.stop();
      seated = on; shadow.visible = !on && !sleeping;
      legL.hip.position.y = legR.hip.position.y = on ? HIP_Y - SEAT_DROP : HIP_Y;
      if (!on) {
        torso.position.y = 0;
        legL.hip.rotation.set(0, 0, 0); legR.hip.rotation.set(0, 0, 0);
        legL.knee.rotation.set(0, 0, 0); legR.knee.rotation.set(0, 0, 0);
        armL.shoulder.rotation.set(0, 0, -0.22); armR.shoulder.rotation.set(0, 0, 0.22);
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
      actions.stop();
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
        torso.rotation.x = 0.04; torso.position.y = Math.sin(idle * 1.6) * 0.006 - SEAT_DROP;
        return;
      }
      if (actions.busy) {   // أي حركة مشي تلغي الفعل فوراً
        if (speed > 0.02) actions.stop(); else { actions.update(dt); return; }
      }
      blend += (speed - blend) * Math.min(1, dt * 10);
      const run = THREE.MathUtils.smoothstep(blend, 0.72, 0.98);   // 0 مشي، 1 ركض
      phase += dt * (4.5 + 5 * blend + 3 * run) * (blend > 0.02 ? 1 : 0);
      idle += dt;
      const s = Math.sin(phase), c = Math.cos(phase), a = 0.6 * blend + 0.3 * run;
      legL.hip.rotation.x = s * a; legR.hip.rotation.x = -s * a;
      legL.knee.rotation.x = Math.max(0, c) * (blend * 0.9 + run * 0.8);
      legR.knee.rotation.x = Math.max(0, -c) * (blend * 0.9 + run * 0.8);
      armL.shoulder.rotation.x = -s * a; armR.shoulder.rotation.x = s * a;
      armL.elbow.rotation.x = armR.elbow.rotation.x = -0.15 - 0.35 * blend - 1.05 * run;
      torso.rotation.x = 0.07 * blend + 0.13 * run + Math.sin(idle * 1.7) * 0.006 * (1 - blend);
      torso.rotation.y = s * 0.09 * blend; torso.rotation.z = c * 0.02 * blend + Math.sin(idle * 0.7) * 0.01 * (1 - blend);
      head.rotation.y = -s * 0.05 * blend + Math.sin(idle * 0.4) * Math.sin(idle * 0.17) * 0.18 * (1 - blend);
      head.rotation.x = Math.sin(idle * 1.1) * 0.012 - 0.04 * blend * blend;
      skirt.rotation.x = -Math.abs(s) * 0.06 * blend; skirt.rotation.z = c * 0.04 * blend; skirt.scale.x = 1 + Math.abs(c) * 0.03 * blend;
      torso.position.y = Math.abs(c) * (0.035 * blend + 0.05 * run) + Math.sin(idle * 2) * 0.006;
    }
  };
}
