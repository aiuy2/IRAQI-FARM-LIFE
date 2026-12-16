import * as THREE from 'three';

type B = THREE.Object3D;
type Limb = { shoulder: B; elbow: B };
type Leg = { hip: B; knee: B };
/** حلقة مقطع: العظم، الارتفاع، نصف العرض، نصف العمق، اللون، إزاحة x/z، عظم ثاني ووزنه */
type Ring = { b: B; y: number; rx: number; rz: number; c: number; x?: number; z?: number; b2?: B; w?: number };

const SKIN = 0xb9805a, HAIR = 0x17100c, SHIRT = 0x8d9aa0, PANTS = 0x3b3f4a, BOOT = 0x3a2517,
  BELT = 0x2a1a10, STRAW = 0xc9a55c, WHITE = 0xe9e4da, IRIS = 0x2b1a0e, LIP = 0x8a4a3c;

export function buildCharacter(group: THREE.Group, r: { torso: B; pelvis: B; head: B; armL: Limb; armR: Limb; legL: Leg; legR: Leg }) {
  const { torso: T, pelvis: P, head: H } = r;
  group.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  group.traverse(o => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });

  const pos: number[] = [], col: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3(), color = new THREE.Color();
  const tube = (rings: Ring[], seg = 20) => {
    const base = pos.length / 3, up = rings[rings.length - 1].y > rings[0].y;
    for (const g of rings) {
      color.setHex(g.c);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        v.set((g.x ?? 0) + Math.cos(a) * g.rx, g.y, (g.z ?? 0) + Math.sin(a) * g.rz).applyMatrix4(g.b.matrixWorld);
        pos.push(v.x, v.y, v.z); col.push(color.r, color.g, color.b);
        const w = g.b2 ? g.w ?? 0.5 : 0;
        si.push(bones.indexOf(g.b as THREE.Bone), g.b2 ? bones.indexOf(g.b2 as THREE.Bone) : 0, 0, 0);
        sw.push(1 - w, w, 0, 0);
      }
    }
    for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < seg; k++) {
      const a = base + j * (seg + 1) + k, b = a + seg + 1;
      if (up) idx.push(a, b, a + 1, b, b + 1, a + 1);
      else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  const ball = (b: B, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: number) =>
    tube(Array.from({ length: 9 }, (_, i) => {
      const t = -Math.PI / 2 + (i / 8) * Math.PI, k = Math.cos(t);
      return { b, x, z, y: y + Math.sin(t) * ry, rx: rx * k, rz: rz * k, c };
    }), 14);
  const R = (b: B, y: number, rx: number, rz: number, c: number, more: Partial<Ring> = {}): Ring => ({ b, y, rx, rz, c, ...more });

  // الحوض والجذع (y محلي: الحوض حول مفصل الورك، الجذع من الأرض)
  const hy = P.position.y;
  tube([R(P, -0.13, 0, 0, PANTS), R(P, -0.09, 0.12, 0.09, PANTS), R(P, 0, 0.17, 0.115, PANTS), R(P, 0.08, 0.15, 0.1, PANTS)]);
  tube([
    R(T, hy + 0.04, 0.154, 0.104, BELT, { b2: P }), R(T, hy + 0.09, 0.152, 0.102, BELT, { b2: P, w: 0.3 }),
    R(T, hy + 0.09, 0.148, 0.1, SHIRT), R(T, hy + 0.17, 0.145, 0.098, SHIRT), R(T, hy + 0.28, 0.182, 0.122, SHIRT, { z: 0.008 }),
    R(T, hy + 0.36, 0.205, 0.115, SHIRT), R(T, hy + 0.41, 0.17, 0.09, SHIRT), R(T, hy + 0.45, 0.07, 0.065, SHIRT),
  ], 28);
  // الرقبة والرأس
  tube([R(H, -0.09, 0.062, 0.06, SKIN, { b2: T }), R(H, 0, 0.052, 0.052, SKIN, { b2: T, w: 0.3 }), R(H, 0.07, 0.052, 0.052, SKIN)]);
  tube([
    R(H, 0.035, 0, 0, HAIR, { z: 0.035 }), R(H, 0.045, 0.045, 0.05, HAIR, { z: 0.028 }), R(H, 0.075, 0.075, 0.082, HAIR, { z: 0.014 }),
    R(H, 0.083, 0.08, 0.087, SKIN, { z: 0.012 }), R(H, 0.125, 0.095, 0.103, SKIN), R(H, 0.17, 0.103, 0.108, SKIN),
    R(H, 0.215, 0.099, 0.106, SKIN), R(H, 0.255, 0.075, 0.082, HAIR), R(H, 0.275, 0, 0, HAIR),
  ], 28);
  ball(H, 0, 0.19, -0.028, 0.108, 0.085, 0.095, HAIR);
  for (const s of [-1, 1]) {
    ball(H, s * 0.103, 0.15, -0.005, 0.017, 0.033, 0.022, SKIN);        // أذن
    ball(H, s * 0.037, 0.165, 0.098, 0.017, 0.009, 0.008, WHITE);       // عين
    ball(H, s * 0.036, 0.165, 0.105, 0.007, 0.008, 0.003, IRIS);
    ball(H, s * 0.038, 0.185, 0.101, 0.028, 0.007, 0.009, HAIR);        // حاجب
    ball(H, s * 0.022, 0.108, 0.098, 0.027, 0.01, 0.012, HAIR);         // شارب
  }
  ball(H, 0, 0.14, 0.106, 0.014, 0.032, 0.018, SKIN);                   // أنف
  ball(H, 0, 0.093, 0.094, 0.024, 0.006, 0.008, LIP);
  tube([R(H, 0.222, 0.215, 0.215, STRAW), R(H, 0.233, 0.215, 0.215, STRAW), R(H, 0.238, 0.118, 0.122, BELT),
    R(H, 0.268, 0.113, 0.117, BELT), R(H, 0.268, 0.11, 0.114, STRAW), R(H, 0.325, 0.09, 0.094, STRAW), R(H, 0.335, 0, 0, STRAW)], 28);
  tube([R(H, 0.222, 0, 0, STRAW), R(H, 0.222, 0.215, 0.215, STRAW)], 28);

  // الذراعين والكفوف بخمس أصابع
  ([[r.armL, -1], [r.armR, 1]] as [Limb, number][]).forEach(([a, s]) => {
    const u = a.shoulder, f = a.elbow, len = -f.position.y;
    tube([R(u, 0.05, 0, 0, SHIRT, { b2: T }), R(u, 0.025, 0.06, 0.062, SHIRT, { b2: T }), R(u, -0.06, 0.058, 0.058, SHIRT),
      R(u, -len * 0.7, 0.043, 0.043, SHIRT), R(u, -len, 0.04, 0.04, SHIRT, { b2: f }), R(f, -0.05, 0.043, 0.042, SHIRT),
      R(f, -0.065, 0.044, 0.043, SHIRT), R(f, -0.065, 0.035, 0.033, SKIN), R(f, -0.14, 0.033, 0.029, SKIN), R(f, -0.215, 0.022, 0.019, SKIN)]);
    ball(f, 0, -0.245, 0, 0.022, 0.042, 0.038, SKIN);
    [-0.027, -0.009, 0.009, 0.027].forEach((z, i) => {
      const l = [0.052, 0.064, 0.068, 0.058][3 - i];
      tube([R(f, -0.27, 0.01, 0.0095, SKIN, { z }), R(f, -0.27 - l * 0.6, 0.009, 0.0085, SKIN, { z }), R(f, -0.27 - l, 0, 0, SKIN, { z })], 8);
    });
    tube([R(f, -0.23, 0.014, 0.013, SKIN, { x: -s * 0.005, z: 0.028 }), R(f, -0.265, 0.011, 0.011, SKIN, { z: 0.052 }), R(f, -0.29, 0, 0, SKIN, { z: 0.058 })], 8);
  });

  // الرجلين والجزمة
  [r.legL, r.legR].forEach(({ hip: h, knee: k }) => {
    const thigh = -k.position.y, ankle = -(hy - thigh - 0.085);
    tube([R(h, 0.05, 0.08, 0.09, PANTS, { b2: P, w: 0.7 }), R(h, -0.05, 0.088, 0.093, PANTS, { b2: P, w: 0.2 }),
      R(h, -thigh * 0.6, 0.068, 0.072, PANTS), R(h, -thigh + 0.04, 0.057, 0.06, PANTS), R(h, -thigh, 0.056, 0.06, PANTS, { b2: k }),
      R(k, -0.05, 0.055, 0.06, PANTS), R(k, -0.14, 0.058, 0.066, PANTS, { z: -0.008 }), R(k, ankle + 0.13, 0.05, 0.053, PANTS),
      R(k, ankle + 0.13, 0.06, 0.064, BOOT), R(k, ankle, 0.048, 0.052, BOOT), R(k, ankle - 0.05, 0.05, 0.055, BOOT)]);
    ball(k, 0, ankle - 0.04, 0.045, 0.062, 0.045, 0.125, BOOT);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  group.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
}
