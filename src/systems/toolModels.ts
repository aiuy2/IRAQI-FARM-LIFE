import * as THREE from 'three';

// =====================================================================
//  مجسمات أدوات الزراعة (واقعية، مبنية بالكود بدون صور خارجية)
//  كل أداة: نقطة المسك (الكف) = نقطة الأصل (0,0,0)، ومحور +Y = من الإيد باتجاه رأس الأداة
//  الأبعاد بالمتر (اللاعب طوله ~1.8)
// =====================================================================

export type ToolId = 'bucket' | 'gloves' | 'hoe' | 'axe' | 'hose' | 'sickle' | 'fertilizer' | 'shears' | 'sprinkler' | 'basket' | 'cart';
export type Slot = 'main' | 'off' | 'worn' | 'cart';

export const TOOL_SLOT: Record<ToolId, Slot> = {
  bucket: 'main', hoe: 'main', axe: 'main', hose: 'main', sickle: 'main', fertilizer: 'main', shears: 'main', sprinkler: 'main',
  gloves: 'worn', basket: 'off', cart: 'cart'
};
export const isToolId = (id: string): id is ToolId => id in TOOL_SLOT;

/** وضع حمل الأداة بالمشي: theta = ميلان الأداة المطلق، abd = إبعاد الذراع، swing = نسبة حركة الذراع */
export const CARRY: Partial<Record<ToolId, { theta: number; abd: number; swing: number }>> = {
  bucket: { theta: 0, abd: 0.28, swing: 0.3 },
  fertilizer: { theta: 0, abd: 0.28, swing: 0.3 },
  hoe: { theta: 2.2, abd: 0.12, swing: 0.35 },
  axe: { theta: 2.3, abd: 0.12, swing: 0.35 },
  sickle: { theta: 2.6, abd: 0.2, swing: 0.4 },
  hose: { theta: 2.0, abd: 0.2, swing: 0.4 },
  sprinkler: { theta: 2.3, abd: 0.2, swing: 0.4 },
  shears: { theta: 2.0, abd: 0.15, swing: 0.4 },
  basket: { theta: 0, abd: 0.3, swing: 0.3 }
};

export interface ToolModel {
  group: THREE.Group;
  /** جزء يتعلق بجسم اللاعب (لفة خرطوم، خزان ظهر) إحداثياته بفضاء الجذع */
  body?: THREE.Group;
  tip?: THREE.Object3D;       // نقطة الفعل (حد الفأس، فم الدلو، فوهة الرش...)
  inlet?: THREE.Object3D;     // وصلة الخرطوم بالأداة
  outlet?: THREE.Object3D;    // مخرج الخرطوم من الجزء المعلّق بالجسم
  route?: THREE.Vector3[];    // نقاط مرور الخرطوم بفضاء الجذع
  hoseColor?: number; hoseR?: number;
  setOpen?(v: number): void;  // المقص: 0 مغلق .. 1 مفتوح
  setLoad?(f: number): void;  // السلة والعربة: نسبة الامتلاء 0..1
  gripL?: THREE.Object3D; gripR?: THREE.Object3D;   // مقبضا العربة
  wheel?: THREE.Object3D;
}

// ---------------------------------------------------------------- نسيج بالكود
const rnd = (() => { let s = 20240611; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function woodTex() {
  return canvasTex(64, 256, g => {
    g.fillStyle = '#a06f40'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 70; i++) {   // ألياف الخشب طولية
      const x = rnd() * 64, dark = rnd() < 0.7;
      g.strokeStyle = dark ? `rgba(70,40,18,${0.1 + rnd() * 0.3})` : `rgba(210,160,100,${0.1 + rnd() * 0.25})`;
      g.lineWidth = 0.6 + rnd() * 2.2; g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= 256; y += 32) g.lineTo(x + Math.sin(y * 0.05 + i) * 2.2, y);
      g.stroke();
    }
    for (let k = 0; k < 3; k++) {   // عقد
      const x = 10 + rnd() * 44, y = 20 + rnd() * 216;
      g.strokeStyle = 'rgba(60,32,12,.55)'; g.lineWidth = 1.2;
      for (let r = 2; r < 8; r += 2) { g.beginPath(); g.ellipse(x, y, r * 0.8, r * 2.2, 0, 0, Math.PI * 2); g.stroke(); }
    }
  });
}
function leatherTex() {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#9a6234'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '60,30,10' : '200,140,80'},${0.05 + rnd() * 0.12})`;
      g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    g.strokeStyle = 'rgba(40,20,8,.35)'; g.lineWidth = 1;
    for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(rnd() * 128, rnd() * 128); g.lineTo(rnd() * 128, rnd() * 128); g.stroke(); }
  });
}
function wickerTex() {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#7d5128'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 16) {
      const off = (y / 8) % 2 ? 8 : 0;
      g.fillStyle = (x / 16 + y / 8) % 2 ? '#c99a5b' : '#b08045';
      g.fillRect(x + off, y, 14, 7);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + off, y + 6, 14, 1.5);
    }
  }, 3, 1);
}
function wovenBagTex() {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#ece8dc'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(150,140,120,.45)'; g.lineWidth = 1;
    for (let i = 0; i < 128; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  });
}
function bagLabelTex() {
  return canvasTex(256, 256, g => {
    g.fillStyle = '#ece8dc'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2e7d32'; g.fillRect(0, 36, 256, 150);
    g.fillStyle = '#fbc02d'; g.fillRect(0, 36, 256, 12); g.fillRect(0, 174, 256, 12);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 62px Arial, sans-serif'; g.fillText('سماد زراعي', 128, 100);
    g.font = 'bold 28px Arial, sans-serif'; g.fillText('NPK 20-20-20', 128, 150);
    g.fillStyle = '#333'; g.font = 'bold 22px Arial, sans-serif'; g.fillText('50 kg', 128, 218);
  });
}

// ---------------------------------------------------------------- مواد
type Mats = ReturnType<typeof makeMats>;
function makeMats() {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  return {
    wood: std({ map: woodTex(), roughness: 0.82 }),
    steel: std({ color: 0xd3dade, metalness: 0.5, roughness: 0.36 }),
    steelDark: std({ color: 0x6d757b, metalness: 0.55, roughness: 0.5 }),
    iron: std({ color: 0x4a4f54, metalness: 0.45, roughness: 0.6 }),
    zinc: std({ color: 0xc3cacf, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide }),
    brass: std({ color: 0xd8a93a, metalness: 0.55, roughness: 0.38 }),
    rubber: std({ color: 0x1d1d1d, roughness: 0.9 }),
    redRubber: std({ color: 0xc23b22, roughness: 0.6 }),
    orangeRubber: std({ color: 0xf08a1c, roughness: 0.6 }),
    leather: std({ map: leatherTex(), roughness: 0.85, side: THREE.DoubleSide }),
    stitch: std({ color: 0xf0e6c8, roughness: 0.9 }),
    wicker: std({ map: wickerTex(), roughness: 0.95, side: THREE.DoubleSide }),
    wickerDark: std({ color: 0x6b4423, roughness: 0.95 }),
    bag: std({ map: wovenBagTex(), roughness: 0.9 }),
    label: std({ map: bagLabelTex(), roughness: 0.8 }),
    hoseGreen: std({ color: 0x2e8b3d, roughness: 0.45 }),
    plasticYellow: std({ color: 0xe6b422, roughness: 0.45 }),
    water: new THREE.MeshStandardMaterial({ color: 0x3f9ad8, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85 }),
    cartGreen: std({ color: 0x2f7d3b, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
    tire: std({ color: 0x151515, roughness: 0.95 })
  };
}
let _m: Mats | null = null;
const MT = () => (_m ??= makeMats());

// ---------------------------------------------------------------- أدوات بناء
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m;
}
const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
/** قضيب أسطواني بين نقطتين */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, seg = 8) {
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
/** شكل مسطح بحواف مشطوفة: النقاط (u,v) بالمستوى XY وعمق الإخراج على Z (متمركز) */
function flat(pts: [number, number][], depth: number, mat: THREE.Material, bevel = 0.003) {
  const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, mat);
}
const handle = (len: number, r0: number, r1: number, m: Mats, y0: number) => {
  const h = mesh(new THREE.CylinderGeometry(r1, r0, len, 12), m.wood, 0, y0 + len / 2, 0);
  return h;
};
const tipAt = (parent: THREE.Object3D, x: number, y: number, z: number) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };

// ---------------------------------------------------------------- الدلو (زنك مموّج + عروة سلكية + مقبض خشب)
function makeBucket(): ToolModel {
  const m = MT(), g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.position.y = 0.018;
  const rimY = -0.17, rTop = 0.152, rBot = 0.108, yBot = -0.45;
  inner.add(mesh(lathe([[0, yBot], [rBot - 0.01, yBot], [rBot, yBot + 0.012], [rTop, rimY]]), m.zinc));
  const rr = (y: number) => rBot + (rTop - rBot) * ((y - yBot) / (rimY - yBot));
  const ring = (y: number, r: number, t: number) => { const o = mesh(new THREE.TorusGeometry(r, t, 8, 32), m.zinc, 0, y, 0); o.rotation.x = Math.PI / 2; inner.add(o); };
  ring(rimY, rTop, 0.009); ring(yBot + 0.004, rBot, 0.008); ring(-0.255, rr(-0.255) + 0.002, 0.005); ring(-0.34, rr(-0.34) + 0.002, 0.005);
  const water = mesh(new THREE.CircleGeometry(rTop - 0.012, 24), m.water, 0, rimY - 0.035, 0); water.rotation.x = -Math.PI / 2; inner.add(water);
  const bail = mesh(new THREE.TorusGeometry(rTop, 0.0045, 6, 28, Math.PI), m.steelDark, 0, rimY, 0); inner.add(bail);
  for (const s of [-1, 1]) inner.add(mesh(new THREE.SphereGeometry(0.011, 8, 6), m.steelDark, s * rTop, rimY, 0));   // أذن العروة
  const grip = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 10), m.wood, 0, rimY + rTop, 0); grip.rotation.z = Math.PI / 2; inner.add(grip);
  const tip = tipAt(inner, 0, rimY, rTop);   // الحافة الأمامية (فم الصب)
  return { group: g, tip };
}

// ---------------------------------------------------------------- القفازات (جلد + حياكة + سوار) — تلبس على الساعد
export function makeGlove(): THREE.Group {
  const m = MT(), g = new THREE.Group();
  const cuff = mesh(new THREE.CylinderGeometry(0.07, 0.074, 0.075, 14, 1, true), m.leather, 0, -0.262, 0); g.add(cuff);
  const cuffRim = mesh(new THREE.TorusGeometry(0.072, 0.006, 6, 18), m.stitch, 0, -0.226, 0); cuffRim.rotation.x = Math.PI / 2; g.add(cuffRim);
  const palm = mesh(new THREE.SphereGeometry(0.062, 14, 12), m.leather, 0, -0.335, 0); palm.scale.set(1.0, 1.25, 0.78); g.add(palm);
  for (let i = 0; i < 4; i++) {   // أصابع
    const x = (i - 1.5) * 0.029, len = i === 1 || i === 2 ? 0.07 : 0.06;
    const f = mesh(new THREE.CapsuleGeometry(0.0135, len, 4, 8), m.leather, x, -0.4 - len / 2 + 0.012, 0.012);
    f.rotation.x = -0.22; g.add(f);
    const k = mesh(new THREE.SphereGeometry(0.0145, 8, 6), m.leather, x, -0.4 - len + 0.012, 0.012 + len * 0.1); g.add(k);
  }
  const th = mesh(new THREE.CapsuleGeometry(0.0145, 0.045, 4, 8), m.leather, 0.052, -0.345, 0.03); th.rotation.set(-0.5, 0, 0.7); g.add(th);
  for (let i = 0; i < 4; i++) {   // خياطة على ظهر الكف
    const s = mesh(new THREE.BoxGeometry(0.004, 0.02, 0.003), m.stitch, (i - 1.5) * 0.026, -0.3, -0.049); g.add(s);
  }
  return g;
}
function makeGloves(): ToolModel {   // للأيقونة فقط: قفازان متجاوران
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const gl = makeGlove(); gl.position.set(s * 0.09, 0.3, 0); gl.rotation.z = s * 0.15; g.add(gl); }
  return { group: g };
}

// ---------------------------------------------------------------- المسحاة العراقية (يد خشب + عنق حديد + شفرة عريضة)
function makeHoe(): ToolModel {
  const m = MT(), g = new THREE.Group();
  g.add(handle(1.15, 0.021, 0.017, m, -0.25));
  g.add(mesh(new THREE.SphereGeometry(0.023, 10, 8), m.wood, 0, -0.25, 0));
  const fer = mesh(new THREE.CylinderGeometry(0.027, 0.023, 0.14, 12), m.iron, 0, 0.83, 0); g.add(fer);
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12), m.steelDark, 0, 0.9, 0));
  // عنق مثني للأمام ثم الشفرة بزاوية ~100° عن اليد
  g.add(rod(V(0, 0.9, 0), V(0, 0.95, 0.06), 0.014, m.iron));
  const blade = flat([[-0.07, 0], [0.07, 0], [0.145, 0.22], [0.1, 0.235], [-0.1, 0.235], [-0.145, 0.22]], 0.007, m.steel, 0.004);
  const bp = new THREE.Group(); bp.position.set(0, 0.95, 0.06); bp.rotation.x = Math.PI / 2 + 0.3; bp.add(blade); g.add(bp);
  for (const x of [-0.025, 0.025]) { const rv = mesh(new THREE.SphereGeometry(0.007, 6, 5), m.steelDark, x, 0.03, 0.006); bp.add(rv); }
  const tip = tipAt(bp, 0, 0.235, 0);   // حد الشفرة
  return { group: g, tip };
}

// ---------------------------------------------------------------- الفأس (يد خشب + رأس فولاذ بحد مشطوف)
function makeAxe(): ToolModel {
  const m = MT(), g = new THREE.Group();
  const h = handle(0.78, 0.024, 0.017, m, -0.12); h.scale.set(0.85, 1, 1.1); g.add(h);
  g.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), m.wood, 0, -0.12, 0));
  const head = flat([[-0.05, 0.77], [-0.05, 0.64], [0.0, 0.6], [0.07, 0.565], [0.15, 0.52], [0.17, 0.6], [0.18, 0.7], [0.17, 0.8], [0.15, 0.87], [0.07, 0.81], [0, 0.79]], 0.034, m.steel, 0.006);
  head.rotation.y = -Math.PI / 2;   // يمتد الحد باتجاه +Z
  g.add(head);
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12), m.steelDark, 0, 0.7, 0));   // طوق الرأس
  const tip = tipAt(g, 0, 0.7, 0.18);
  return { group: g, tip };
}

// ---------------------------------------------------------------- المنجل (يد خشب قصيرة + شفرة مقوّسة بحد داخلي)
function makeSickle(): ToolModel {
  const m = MT(), g = new THREE.Group();
  const h = mesh(new THREE.CylinderGeometry(0.019, 0.024, 0.2, 12), m.wood, 0, 0, 0); g.add(h);
  g.add(mesh(new THREE.SphereGeometry(0.025, 10, 8), m.wood, 0, -0.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.025, 10), m.iron, 0, 0.1, 0));
  // الشفرة: قوس يلتف نحو +X (داخل الجسم لليد اليمنى) ويرق نحو الطرف
  const C = { x: 0.19, y: 0.13 }, R = 0.19, outer: [number, number][] = [], inner: [number, number][] = [];
  for (let i = 0; i <= 18; i++) {
    const s = i / 18, a = Math.PI - s * Math.PI * 0.88, w = 0.024 * (1 - s) + 0.0025;
    outer.push([C.x + (R + w) * Math.cos(a), C.y + (R + w) * Math.sin(a)]);
    inner.push([C.x + (R - w) * Math.cos(a), C.y + (R - w) * Math.sin(a)]);
  }
  const blade = flat([...outer, ...inner.reverse()], 0.004, m.steel, 0.0015);
  g.add(blade);
  const a1 = Math.PI - Math.PI * 0.88;
  const tip = tipAt(g, C.x + R * Math.cos(a1), C.y + R * Math.sin(a1), 0);
  return { group: g, tip };
}

// ---------------------------------------------------------------- كيس السماد (نسيج بولي + ملصق عربي)
function makeFertilizer(): ToolModel {
  const m = MT(), g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(1, 22, 16), m.bag, 0, -0.29, 0); body.scale.set(0.16, 0.26, 0.085); g.add(body);
  const label = mesh(new THREE.PlaneGeometry(0.2, 0.2), m.label, 0, -0.28, 0.0858); g.add(label);
  const labelBack = mesh(new THREE.PlaneGeometry(0.2, 0.2), m.label, 0, -0.28, -0.0858); labelBack.rotation.y = Math.PI; g.add(labelBack);
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.08, 12), m.bag, 0, -0.04, 0));   // رقبة الكيس المجموعة
  const tie = mesh(new THREE.TorusGeometry(0.034, 0.006, 6, 14), m.hoseGreen, 0, -0.02, 0); tie.rotation.x = Math.PI / 2; g.add(tie);
  const top = mesh(new THREE.SphereGeometry(0.036, 10, 8), m.bag, 0, 0.01, 0); top.scale.set(1, 0.7, 0.8); g.add(top);
  const tip = tipAt(g, 0, -0.1, 0.06);   // مكان نثر الحبيبات
  return { group: g, tip };
}

// ---------------------------------------------------------------- مقص التقليم (فكّان يتحركان)
function makeShears(): ToolModel {
  const m = MT(), g = new THREE.Group();
  const jaw = (side: number): THREE.Group => {
    const j = new THREE.Group();
    const hm = side > 0 ? m.redRubber : m.orangeRubber;
    j.add(mesh(new THREE.CapsuleGeometry(0.0125, 0.12, 4, 8), hm, 0, -0.095, 0));
    j.add(mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.04, 8), m.steelDark, 0, -0.01, 0));
    const pts: [number, number][] = side > 0
      ? [[-0.012, 0], [0.011, 0], [0.014, 0.05], [0.008, 0.09], [-0.002, 0.115], [-0.01, 0.07]]    // نصل القطع (حاد)
      : [[-0.011, 0], [0.011, 0], [0.012, 0.04], [0.006, 0.085], [-0.005, 0.1], [-0.012, 0.05]];   // فك السند (معقوف)
    const bl = flat(pts, 0.005, side > 0 ? m.steel : m.steelDark, 0.0012); bl.position.z = side * 0.0045; j.add(bl);
    return j;
  };
  const a = jaw(1), b = jaw(-1); g.add(a, b);
  const bolt = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.024, 10), m.brass, 0, 0.0, 0); bolt.rotation.x = Math.PI / 2; g.add(bolt);
  const spring = mesh(new THREE.TorusGeometry(0.014, 0.0025, 5, 12, Math.PI * 1.5), m.steelDark, 0, -0.045, 0); g.add(spring);
  const setOpen = (v: number) => { a.rotation.z = v * 0.32; b.rotation.z = -v * 0.32; };
  setOpen(0);
  const tip = tipAt(g, 0, 0.11, 0);
  return { group: g, tip, setOpen };
}

// ---------------------------------------------------------------- خرطوم الماء: مسدس نحاسي بيد + لفة خرطوم بالحزام
function makeHose(): ToolModel {
  const m = MT(), g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.14, 12), m.rubber, 0, -0.01, 0));        // المقبض المطاطي
  for (let i = 0; i < 4; i++) { const r = mesh(new THREE.TorusGeometry(0.024, 0.003, 6, 14), m.iron, 0, -0.05 + i * 0.03, 0); r.rotation.x = Math.PI / 2; g.add(r); }
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.023, 0.07, 12), m.brass, 0, 0.095, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.05, 14), m.brass, 0, 0.155, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.014, 0.03, 0.06, 14), m.brass, 0, 0.21, 0));
  const lever = mesh(new THREE.BoxGeometry(0.012, 0.075, 0.01), m.steelDark, 0, 0.0, -0.034); lever.rotation.x = 0.35; g.add(lever);
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), m.brass, 0, -0.095, 0));       // وصلة الخرطوم
  const inlet = tipAt(g, 0, -0.11, 0), tip = tipAt(g, 0, 0.245, 0);
  // لفة الخرطوم معلّقة بالحزام (الجهة اليسرى للشخصية x>0)
  const body = new THREE.Group();
  for (let i = -3; i <= 3; i++) {
    const lp = mesh(new THREE.TorusGeometry(0.16 - Math.abs(i) * 0.002, 0.0165, 8, 30), m.hoseGreen, 0.37 + i * 0.027, 0.98, 0.02);
    lp.rotation.y = Math.PI / 2; body.add(lp);
  }
  body.add(rod(V(0.37, 1.13, 0.0), V(0.26, 1.03, 0.0), 0.01, m.leather));   // حمالة الحزام
  const outlet = tipAt(body, 0.37, 1.06, 0.15);
  return { group: g, body, tip, inlet, outlet, route: [V(0.2, 0.98, 0.33), V(-0.08, 0.93, 0.36), V(-0.3, 0.96, 0.3)], hoseColor: 0x2e8b3d, hoseR: 0.0125 };
}

// ---------------------------------------------------------------- الرشاشة الظهرية (خزان + رمح بخاخ)
function makeSprinkler(): ToolModel {
  const m = MT(), g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.13, 12), m.rubber, 0, 0, 0));
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.05, 0.04), m.brass, 0, 0.09, 0));
  g.add(rod(V(0, 0.1, 0), V(0, 0.62, 0), 0.0085, m.steel));
  g.add(mesh(new THREE.CylinderGeometry(0.0125, 0.0085, 0.03, 10), m.brass, 0, 0.64, 0));
  const lever = mesh(new THREE.BoxGeometry(0.01, 0.07, 0.01), m.redRubber, 0, 0.0, -0.032); lever.rotation.x = 0.3; g.add(lever);
  const inlet = tipAt(g, 0, -0.075, 0), tip = tipAt(g, 0, 0.665, 0);
  const body = new THREE.Group();
  const tank = new THREE.Group(); tank.position.set(0, 1.1, -0.37); body.add(tank);
  const tm = mesh(lathe([[0, -0.23], [0.12, -0.23], [0.165, -0.2], [0.18, -0.1], [0.182, 0.1], [0.165, 0.19], [0.1, 0.225], [0.0, 0.228]], 24), m.plasticYellow);
  tm.scale.set(1, 1, 0.72); tank.add(tm);
  tank.add(mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.035, 14), m.rubber, 0, 0.24, 0));   // غطاء الخزان
  const ribA = mesh(new THREE.TorusGeometry(0.182, 0.006, 6, 28), m.plasticYellow, 0, 0.0, 0); ribA.rotation.x = Math.PI / 2; ribA.scale.set(1, 0.72, 1); tank.add(ribA);
  tank.add(rod(V(0.2, -0.06, 0), V(0.3, 0.3, 0.0), 0.012, m.rubber));                          // ذراع المضخة
  tank.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10), m.iron, 0.2, -0.04, 0));
  const outlet = tipAt(tank, -0.17, 0.02, 0.06);
  for (const s of [-1, 1]) {   // حمّالات الكتف
    const curve = new THREE.CatmullRomCurve3([V(s * 0.12, 1.28, -0.28), V(s * 0.2, 1.5, -0.1), V(s * 0.265, 1.545, 0.03), V(s * 0.215, 1.42, 0.16), V(s * 0.31, 1.1, 0.02), V(s * 0.14, 0.94, -0.3)]);
    const strap = mesh(new THREE.TubeGeometry(curve, 28, 0.017, 6, false), m.rubber); strap.scale.set(1, 1, 0.8); body.add(strap);
  }
  return { group: g, body, tip, inlet, outlet, route: [V(-0.5, 1.08, -0.2), V(-0.47, 0.98, 0.1)], hoseColor: 0x15151a, hoseR: 0.009 };
}

// ---------------------------------------------------------------- سلة الحصاد (خوص مجدول + عروة)
function makeBasket(): ToolModel {
  const m = MT(), g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); inner.position.y = 0.02;
  const rimY = -0.17, rTop = 0.19, rBot = 0.13, yBot = -0.43;
  inner.add(mesh(lathe([[0, yBot], [rBot, yBot], [rTop - 0.01, rimY - 0.02], [rTop, rimY]], 32), m.wicker));
  const rim = mesh(new THREE.TorusGeometry(rTop, 0.012, 8, 32), m.wickerDark, 0, rimY, 0); rim.rotation.x = Math.PI / 2; inner.add(rim);
  const base = mesh(new THREE.TorusGeometry(rBot, 0.01, 8, 28), m.wickerDark, 0, yBot, 0); base.rotation.x = Math.PI / 2; inner.add(base);
  inner.add(mesh(new THREE.TorusGeometry(0.17, 0.011, 8, 24, Math.PI), m.wickerDark, 0, rimY, 0));
  // محتوى السلة (طماطم/خيار/باذنجان) يظهر حسب المخزون
  const load = new THREE.Group(); inner.add(load);
  const cols = [0xd32f2f, 0xc62828, 0x558b2f, 0x4a148c, 0xe53935, 0x7cb342];
  const items: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, rad = Math.sqrt(rnd()) * 0.145, k = i % 6;
    const it = new THREE.Mesh(k === 2 ? new THREE.CapsuleGeometry(0.022, 0.07, 4, 8) : new THREE.SphereGeometry(0.04, 10, 8),
      new THREE.MeshStandardMaterial({ color: cols[k], roughness: 0.45 }));
    it.position.set(Math.cos(a) * rad, rimY - 0.05 + (i % 3) * 0.02, Math.sin(a) * rad);
    if (k === 2) it.rotation.set(rnd() * 3, 0, rnd() * 3);
    load.add(it); items.push(it);
  }
  const setLoad = (f: number) => { const n = Math.round(THREE.MathUtils.clamp(f, 0, 1) * items.length); items.forEach((it, i) => (it.visible = i < n)); };
  setLoad(0);
  return { group: g, setLoad };
}

// ---------------------------------------------------------------- عربة النقل (عربة يد بدولاب واحد ومقبضين)
function makeCart(): ToolModel {
  const m = MT(), g = new THREE.Group();
  const wd = new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.8 });
  // صينية: جانبان + قاع + مقدمة + مؤخرة بميلان حقيقي
  const side: [number, number][] = [[0.72, 0.8], [0.78, 0.58], [1.42, 0.5], [1.62, 0.82]];
  for (const s of [-1, 1]) {
    const p = flat(side, 0.012, m.cartGreen, 0); p.rotation.y = -Math.PI / 2; p.position.x = s * 0.31 + 0.006; g.add(p);
    g.add(rod(V(s * 0.31, 0.8, 0.72), V(s * 0.31, 0.82, 1.62), 0.012, m.steelDark));
  }
  const panel = (a: [number, number], b: [number, number]) => {
    const dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy);
    const p = mesh(new THREE.BoxGeometry(0.62, 0.012, len), m.cartGreen, 0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
    p.rotation.x = -Math.atan2(dy, dz); g.add(p);
  };
  panel([0.78, 0.58], [1.42, 0.5]); panel([1.42, 0.5], [1.62, 0.82]); panel([0.78, 0.58], [0.72, 0.8]);
  g.add(rod(V(-0.31, 0.8, 0.72), V(0.31, 0.8, 0.72), 0.012, m.steelDark));
  g.add(rod(V(-0.31, 0.82, 1.62), V(0.31, 0.82, 1.62), 0.012, m.steelDark));
  // مقبضان خشبيان من الأمام (عند السواق) حتى الشوكة
  for (const s of [-1, 1]) {
    const a = V(s * 0.27, 0.9, 0.28), b = V(s * 0.15, 0.56, 1.4);
    g.add(rod(a, b, 0.017, wd));
    g.add(rod(a, a.clone().lerp(b, 0.14), 0.0215, m.rubber));
    g.add(rod(V(s * 0.2, 0.71, 0.9), V(s * 0.235, 0, 0.84), 0.014, m.steelDark));   // رجل الاستناد
    g.add(rod(V(s * 0.17, 0.52, 1.38), V(s * 0.06, 0.22, 1.5), 0.013, m.steelDark)); // شوكة الدولاب
  }
  g.add(rod(V(-0.216, 0.748, 0.78), V(0.216, 0.748, 0.78), 0.014, wd));
  g.add(rod(V(-0.06, 0.22, 1.5), V(0.06, 0.22, 1.5), 0.008, m.iron));
  // الدولاب
  const wheel = new THREE.Group(); wheel.position.set(0, 0.22, 1.5); g.add(wheel);
  const tire = mesh(new THREE.TorusGeometry(0.185, 0.045, 10, 28), m.tire); tire.rotation.y = Math.PI / 2; wheel.add(tire);
  const rim = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 20), m.steel); rim.rotation.z = Math.PI / 2; wheel.add(rim);
  const hub = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), m.iron); hub.rotation.z = Math.PI / 2; wheel.add(hub);
  for (let k = 0; k < 4; k++) { const sp = mesh(new THREE.BoxGeometry(0.012, 0.3, 0.012), m.steelDark); sp.rotation.x = (k * Math.PI) / 4; wheel.add(sp); }
  // حمولة
  const load = new THREE.Group(); g.add(load);
  const cols = [0xd32f2f, 0x558b2f, 0x6a1b9a, 0xe53935, 0x7cb342, 0xff7043];
  const items: THREE.Mesh[] = [];
  for (let i = 0; i < 34; i++) {
    const it = mesh(new THREE.SphereGeometry(0.055 + rnd() * 0.015, 10, 8), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.45 }),
      (rnd() - 0.5) * 0.46, 0.64 + Math.floor(i / 17) * 0.07 + rnd() * 0.02, 0.88 + rnd() * 0.5);
    load.add(it); items.push(it);
  }
  const setLoad = (f: number) => { const n = Math.round(THREE.MathUtils.clamp(f, 0, 1) * items.length); items.forEach((it, i) => (it.visible = i < n)); };
  setLoad(0);
  const gripL = tipAt(g, -0.27, 0.9, 0.28), gripR = tipAt(g, 0.27, 0.9, 0.28);
  return { group: g, gripL, gripR, wheel, setLoad };
}

// ---------------------------------------------------------------- واجهة البناء
export function buildTool(id: ToolId): ToolModel {
  switch (id) {
    case 'bucket': return makeBucket();
    case 'gloves': return makeGloves();
    case 'hoe': return makeHoe();
    case 'axe': return makeAxe();
    case 'hose': return makeHose();
    case 'sickle': return makeSickle();
    case 'fertilizer': return makeFertilizer();
    case 'shears': return makeShears();
    case 'sprinkler': return makeSprinkler();
    case 'basket': return makeBasket();
    case 'cart': return makeCart();
  }
}

// ---------------------------------------------------------------- أيقونات حقيقية للمتجر والقائمة (تُرسم مرة وحدة من المجسمات نفسها)
const ICON_ROT: Partial<Record<ToolId, number>> = { hoe: -0.75, axe: -0.7, sickle: -0.2, hose: 0, sprinkler: -0.5 };
let iconCache: Record<string, string> | null = null;
export function toolIcons(): Record<string, string> {
  if (iconCache) return iconCache;
  const out: Record<string, string> = {};
  try {
    const S = 192;
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(S, S, false); r.setPixelRatio(1); r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x6b5a46, 2.1));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6); key.position.set(-2, 4, 3); sc.add(key);
    const fill = new THREE.DirectionalLight(0xbcd8ff, 0.9); fill.position.set(3, 1, -2); sc.add(fill);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
    for (const id of Object.keys(TOOL_SLOT) as ToolId[]) {
      const mdl = buildTool(id), root = new THREE.Group();
      mdl.setLoad?.(id === 'cart' ? 0.6 : 0.7);
      root.add(mdl.group);
      if (mdl.body) {   // الجزء المعلّق بالجسم يظهر جنب الأداة بالأيقونة
        const b = mdl.body; b.position.set(id === 'hose' ? -0.37 : 0, id === 'hose' ? -0.98 : -1.1, id === 'hose' ? 0 : 0.37);
        root.add(b); mdl.group.position.set(id === 'hose' ? 0.2 : 0.45, 0, 0.1);
        if (id === 'hose') mdl.group.position.set(0.25, -0.35, 0.1);
        if (id === 'sprinkler') { b.children.slice(1).forEach(c => (c.visible = false)); mdl.group.rotation.z = -0.4; }
      }
      root.rotation.z = ICON_ROT[id] ?? 0;
      if (id === 'cart') root.rotation.y = -0.6;
      else root.rotation.y = 0.5;
      sc.add(root); root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
      const dist = (size / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.12;
      cam.position.copy(c).add(new THREE.Vector3(0.45, 0.35, 1).normalize().multiplyScalar(dist)); cam.lookAt(c);
      r.render(sc, cam);
      out[id] = r.domElement.toDataURL('image/png');
      sc.remove(root);
    }
    r.dispose(); r.forceContextLoss();
  } catch { /* لو فشل WebGL الثاني يبقى الإيموجي */ }
  iconCache = out;
  return out;
}
