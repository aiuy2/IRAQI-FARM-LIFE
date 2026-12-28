import { bindVideo } from './audio';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TV_ALBUMS } from '../config';

/** 🛖 الكوخ والبلازما: 10 مستويات · مسطبة يگعد عليها اللاعب والشاشة گبالة */
export type HutSave = { level: number; max: number; x: number; z: number; rot?: number };
// أسعار مستويات الكوخ بالترتيب: من 1 إلى 5 بالعملات، ومن 6 إلى 10 بالجواهر
export const HUT_PRICES = [50000, 120000, 250000, 500000, 1000000, 100, 350, 500, 750, 3000];
export const hutInGems = (lv: number) => lv >= 6; // الشراء بالجواهر يبدأ من لفل 6

/** المساحة المحجوزة لكل مستوى: [نص العرض، العمق لورا، العمق لگدّام] (على گد الكوخ) */
export const hutArea = (lv: number): [number, number, number] => {
  const hw = 2.2 + lv * 0.2, hd = 2.1 + lv * 0.12;
  return [hw + (lv >= 6 ? 0.5 : 0.32), hd + 0.35, hd + (lv >= 7 ? 1 : 0.4)];
};

export function createHut(scene: THREE.Scene, saved?: HutSave) {
  const s: HutSave = { level: 0, max: 0, x: 0, z: 0, ...saved };
  const group = new THREE.Group(); scene.add(group);
  let roof = new THREE.Group(), benchZ = 1, tvZ = -1.5, tvY = 1.3, tr = 0.7, tz = 0;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x070707 });
  let video: HTMLVideoElement | null = null, tex: THREE.VideoTexture | null = null;
  let night = false;
  // 3 أضوية ديسكو (تبقى بالمشهد وشدتها صفر من تكون طافية) · نشرات بـ 6 ألوان
  const lights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 11, 1.4); scene.add(l); return l; });
  const hues = [0, 0.09, 0.16, 0.36, 0.58, 0.83];
  const bulbs = hues.map(h => new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(h, 0.9, 0.55) }));
  let seated = false, lookYaw = 0, lookPitch = 0, album = 0, picking = false;
  const list = TV_ALBUMS.map(a => ({ name: a.name, src: './' + a.file }));

  const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const add = (p: THREE.Object3D, g: THREE.BufferGeometry, c: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(g, mat(c)); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m;
  };
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, p: THREE.Object3D = group) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z);
  const cyl = (r: number, h: number, c: number, x: number, y: number, z: number, r2 = r, p: THREE.Object3D = group) => add(p, new THREE.CylinderGeometry(r, r2, h, 10), c, x, y, z);
  const ball = (r: number, c: number, x: number, y: number, z: number) => add(group, new THREE.SphereGeometry(r, 8, 6), c, x, y, z);
  const flowers = (x: number, y: number, z: number) => {
    cyl(0.12, 0.2, 0xb5653a, x, y + 0.1, z, 0.08);
    [0xe0245e, 0xffd23f, 0xffffff, 0xc13bd1].forEach((c, i) => ball(0.07, c, x + Math.cos(i * 1.6) * 0.09, y + 0.3 + (i % 2) * 0.06, z + Math.sin(i * 1.6) * 0.09));
  };
  const tier = (lv: number) => (lv >= 8 ? 2 : lv >= 4 ? 1 : 0);
  const size = (lv: number) => [2.2 + lv * 0.2, 2.1 + lv * 0.12];

  const cache = new Map<string, THREE.CanvasTexture>();
  /** خامات مرسومة: طابوق · خشب · قرميد · رخام · سعف */
  function tex2(kind: 'brick' | 'wood' | 'tile' | 'marble' | 'straw', base: string, line: string, rx: number, ry: number) {
    const k = [kind, base, rx, ry].join();
    let t = cache.get(k);
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = base; g.fillRect(0, 0, 128, 128); g.strokeStyle = line; g.lineWidth = 3;
    const ln = (a: number, b: number, d: number, e: number) => { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); };
    if (kind === 'brick') for (let y = 0; y < 128; y += 16) { ln(0, y, 128, y); for (let x = (y / 16) % 2 ? 16 : 0; x < 128; x += 32) ln(x, y, x, y + 16); }
    if (kind === 'wood') for (let x = 0; x < 128; x += 21) { ln(x, 0, x, 128); ln(x, (x * 7) % 128, x + 21, (x * 7) % 128); }
    if (kind === 'tile') for (let y = 0; y < 128; y += 21) for (let x = 0; x < 128; x += 16) { g.beginPath(); g.arc(x + 8, y + 10, 9, 0, Math.PI); g.stroke(); }
    if (kind === 'marble') { g.lineWidth = 1.2; for (let i = 0; i < 9; i++) { ln((i * 37) % 128, 0, (i * 71) % 128, 128); } g.lineWidth = 2; ln(0, 0, 128, 0); ln(0, 0, 0, 128); }
    if (kind === 'straw') for (let i = 0; i < 260; i++) { const x = (i * 53) % 128, y = (i * 29) % 128; ln(x, y, x + 3, y + 18); }
    t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace;
    cache.set(k, t); return t;
  }
  const skin = (m: THREE.Mesh, t: THREE.Texture) => { m.material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }); return m; };
  const palm = (x: number, z: number) => {
    cyl(0.1, 2.2, 0x7a5230, x, 1.1, z, 0.15);
    for (let i = 0; i < 7; i++) { const a = i * 0.9, f = box(1.0, 0.05, 0.22, 0x3f8a32, x + Math.cos(a) * 0.45, 2.15, z - Math.sin(a) * 0.45); f.rotation.set(0, a, -0.35); }
  };
  const fountain = (x: number, z: number) => {
    cyl(0.6, 0.3, 0xe8e2d0, x, 0.15, z); cyl(0.5, 0.05, 0x39b6e8, x, 0.32, z); cyl(0.08, 0.7, 0xe8e2d0, x, 0.6, z);
    cyl(0.28, 0.08, 0xd4af37, x, 0.95, z, 0.12); cyl(0.02, 0.45, 0xbfefff, x, 1.2, z, 0.1);
  };

  function build(lv: number) {
    group.clear();
    if (!lv) return;
    const t = tier(lv), [hw, hd] = size(lv), wood = 0x6b4423, gold = 0xd4af37;
    // الأرضية
    const floor = box(hw * 2, 0.08, hd * 2, 0x9a8260, 0, 0.05, 0);
    if (lv >= 8) skin(floor, tex2('marble', lv === 10 ? '#f7f1e3' : '#dfe6e8', '#a8a49a', 4, 4));
    else if (lv >= 2) skin(floor, tex2('wood', lv >= 5 ? '#8a5a34' : '#a87c4f', '#4a2e18', 3, 3));
    // الحيطان
    const wallT = lv >= 10 ? tex2('marble', '#f3e7c9', '#c9a86a', 2, 1) : lv === 9 ? tex2('brick', '#e8dcc0', '#b49a6c', 4, 2)
      : lv === 8 ? tex2('brick', '#d9d4c8', '#8f897c', 4, 2) : lv >= 4 ? tex2('brick', lv >= 7 ? '#c98a4b' : '#b96f4a', '#e9d8bd', 4, 2) : null;
    const wall = (m: THREE.Mesh) => (wallT ? skin(m, wallT) : m);
    wall(box(hw * 2, 3, 0.2, [0xa9845a, 0xbd9a6c, 0xd8bd8e][lv - 1] ?? 0xb08d62, 0, 1.5, -hd));
    for (const sx of [-1, 1]) {
      wall(box(0.2, lv >= 4 ? 1.4 : 1.0, hd * 1.5, 0xb08d62, sx * hw, lv >= 4 ? 0.7 : 0.5, -hd * 0.25));
      for (const z of [-hd, hd]) {
        if (lv >= 8) { cyl(0.16, 3.1, lv >= 10 ? 0xfff8e8 : 0xece8dd, sx * hw, 1.55, z); cyl(0.25, 0.16, gold, sx * hw, 0.14, z); cyl(0.25, 0.16, gold, sx * hw, 3.02, z); }
        else cyl(0.11, 3.1, wood, sx * hw, 1.55, z);
      }
    }
    // السقف: سعف ثم خشب ثم قرميد بألوان مختلفة
    roof = new THREE.Group(); group.add(roof);
    const roofT = lv >= 7 ? tex2('tile', ['#a83a2a', '#1f7a6d', '#22467f', '#6a2352'][lv - 7], '#00000066', 5, 3)
      : lv >= 4 ? tex2('wood', ['#7a4a26', '#8f5b2b', '#5f3a22'][lv - 4], '#2e1a0c', 6, 1) : tex2('straw', ['#b89a55', '#cdb165', '#d9c27a'][lv - 1], '#7d6430', 4, 2);
    for (const sz of [-1, 1]) {
      const r = skin(box(hw * 2 + 0.6, 0.18, hd + 0.45, 0, 0, 3.4, sz * hd * 0.5, roof), roofT); r.rotation.x = sz * 0.22;
      if (lv >= 9) box(hw * 2 + 0.64, 0.1, 0.1, gold, 0, 3.24, sz * (hd + 0.15), roof);
    }
    if (lv >= 10) for (const sx of [-1, 1]) { cyl(0.03, 0.9, gold, sx * hw, 3.9, 0, 0.03, roof); box(0.55, 0.32, 0.04, 0xb3202e, sx * hw + 0.28, 4.18, 0, roof); }
    for (let x = -hw; x <= hw + 0.01; x += hw / 2) for (const sz of [-1, 1]) {   // جسور السقف
      box(0.12, 0.1, hd + 0.2, lv >= 10 ? gold : wood, x, 3.25, sz * hd * 0.5, roof).rotation.x = sz * 0.22;
    }
    box(hw * 2, 0.14, 0.16, wood, 0, 3.5, 0, roof);
    for (const c of roof.children) { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial; m.emissive.set(m.map ? 0x333333 : 0x1a1008); if (m.map) m.emissiveMap = m.map; }
    // النشرات: أقواس على الحايط الوراني والجوانب وگدّام
    const bulbGeo = new THREE.SphereGeometry(0.05, 10, 8);
    const string = (a: number[], b: number[]) => {
      const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.22), pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n, p = new THREE.Vector3(a[0] + (b[0] - a[0]) * k, a[1] - Math.abs(Math.sin(k * Math.PI * 3)) * 0.18, a[2] + (b[2] - a[2]) * k);
        pts.push(p);
        const m = new THREE.Mesh(bulbGeo, bulbs[i % bulbs.length]); m.position.copy(p); m.position.y -= 0.05; group.add(m);
      }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x151515 })));
    };
    const e = 0.15, hy = 2.95;
    if (lv >= 5) {   // ماكو نشرة من لفل 1 إلى 4
    string([-hw + e, hy, -hd + e], [hw - e, hy, -hd + e]);
    for (const sx of [-1, 1]) string([sx * (hw - e), hy, -hd + e], [sx * (hw - e), hy, hd - e]);
    string([-hw + e, hy, hd - e], [hw - e, hy, hd - e]);
    }
    // التلفزيون
    const [w, h] = t === 0 ? [0.7, 0.54] : t === 1 ? [1.5, 0.86] : [2.5, 1.42];
    tvZ = -hd + 0.2; tvY = t === 0 ? 1.45 : 1.15 + h / 2;
    box(w + (t ? 0.1 : 0.34), h + (t ? 0.1 : 0.2), t ? 0.08 : 0.3, t ? (lv >= 10 ? gold : 0x0b0b0d) : 0x4e3320, 0, tvY, tvZ);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
    screen.position.set(0, tvY, tvZ + (t ? 0.05 : 0.16)); group.add(screen);
    if (!t) { box(1.0, 1.1, 0.4, wood, 0, 0.55, tvZ); for (const sx of [-1, 1]) cyl(0.012, 0.6, 0x222222, sx * 0.15, tvY + 0.6, tvZ).rotation.z = -sx * 0.5; }
    // طاولة واقعية: خشب/رخام بحافة، شرشف منقوش، وأغراض مفصلة
    tr = 0.68 + lv * 0.075; tz = tvZ + 0.55 + tr;
    const top = 0.74, y = top + 0.066;
    const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const env = canvasTex(256, 128, g => {   // بيئة للانعكاس: سما وشمس وأرض
      const gr = g.createLinearGradient(0, 0, 0, 128);
      [[0, '#8fb8e8'], [0.47, '#f4f1e6'], [0.53, '#a89878'], [1, '#4a4034']].forEach(([p, c]) => gr.addColorStop(p as number, c as string));
      g.fillStyle = gr; g.fillRect(0, 0, 256, 128); g.fillStyle = '#fff';
      for (const x of [40, 150]) { g.beginPath(); g.arc(x, 28, 9, 0, 7); g.fill(); }
    });
    env.mapping = THREE.EquirectangularReflectionMapping;
    const shade = canvasTex(64, 64, g => {
      const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, '#000a'); gr.addColorStop(1, '#0000');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    const pbr = (c: number, rough = 0.5, metal = 0, op = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, transparent: op < 1, opacity: op, depthWrite: op === 1, envMap: env, envMapIntensity: 0.7 });
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, py: number, z: number) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, py, z); o.castShadow = !m.transparent; o.receiveShadow = true; group.add(o); return o;
    };
    const disc = (r: number, h: number, m: THREE.Material, x: number, py: number, z: number, r2 = r) => put(new THREE.CylinderGeometry(r, r2, h, 40), m, x, py, z);
    const sph = (r: number, m: THREE.Material, x: number, py: number, z: number) => put(new THREE.SphereGeometry(r, 20, 14), m, x, py, z);
    const lathe = (pts: number[][], m: THREE.Material, x: number, py: number, z: number) => put(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 28), m, x, py, z);
    const topMat = lv >= 8 ? new THREE.MeshStandardMaterial({ map: tex2('marble', '#fbf7ee', '#b9b0a0', 1, 1), roughness: 0.18 })
      : new THREE.MeshStandardMaterial({ map: tex2('wood', '#8a5a34', '#4a2e18', 2, 2), roughness: 0.45 });
    const legMat = lv >= 8 ? pbr(gold, 0.25, 0.8) : pbr(wood, 0.55);
    disc(tr, 0.07, topMat, 0, top, tz);
    put(new THREE.TorusGeometry(tr, 0.035, 10, 48), legMat, 0, top, tz).rotation.x = Math.PI / 2;
    lathe([[0, 0], [tr * 0.55, 0], [tr * 0.5, 0.06], [0.13, 0.14], [0.08, 0.35], [0.13, 0.55], [0.09, 0.72], [0, 0.72]], legMat, 0, 0, tz);
    if (lv >= 3) {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
      g.fillStyle = ['#8e1f28', '#245a75', '#d8c393', '#256448', '#651a33', '#18335f', '#731a48', '#a8842c'][lv - 3]; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#f3dfae'; g.lineWidth = 3;
      for (const r of [122, 112, 70, 26]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
      for (let i = 0; i < 24; i++) { const q = i * Math.PI / 12; g.beginPath(); g.arc(128 + Math.cos(q) * 92, 128 + Math.sin(q) * 92, 9, 0, 7); g.stroke(); }
      for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? '#ffffff14' : '#00000018'; g.fillRect((i * 97) % 256, (i * 57 + i % 13) % 256, 2, 2); }
      const t2 = new THREE.CanvasTexture(c); t2.colorSpace = THREE.SRGBColorSpace;
      disc(tr * 0.8, 0.008, new THREE.MeshStandardMaterial({ map: t2, roughness: 0.95 }), 0, top + 0.04, tz);
    }
    const at = (q: number, f: number) => [Math.cos(q) * tr * f, tz + Math.sin(q) * tr * f] as const;
    const item = (q: number, f: number, fn: (x: number, z: number) => void) => {
      const [x, z] = at(q, f), n = group.children.length;
      fn(x, z);
      const g = new THREE.Group(); g.position.set(x, y, z);
      for (const o of group.children.slice(n)) { o.position.sub(g.position); g.add(o); }
      g.scale.setScalar(1.3); group.add(g);
      const sh = put(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }), x, y + 0.001, z);
      sh.rotation.x = -Math.PI / 2; sh.castShadow = false;
    };
    const glass = pbr(0xdff4ff, 0.05, 0.1, 0.35), white = pbr(0xfaf7f0, 0.2), green = pbr(0x3f8a32, 0.7), steel = pbr(0xcfd3d8, 0.25, 0.85);
    item(1.22, 0.65, (x, z) => {   // بطل ماي يم اللاعب
      lathe([[0, 0], [0.065, 0], [0.07, 0.03], [0.064, 0.09], [0.07, 0.14], [0.07, 0.24], [0.028, 0.31], [0.026, 0.35]], glass, x, y, z);
      disc(0.06, 0.2, pbr(0x8fd0f5, 0.1, 0, 0.45), x, y + 0.11, z); disc(0.072, 0.07, pbr(0x1f6fd0, 0.5), x, y + 0.18, z); disc(0.03, 0.035, white, x, y + 0.365, z);
    });
    for (let i = 0; i < Math.min(lv, 6); i++) item(0.3 + i * 1.05, 0.82, (x, z) => {   // استكانات چاي بصحونها
      disc(0.075, 0.012, white, x, y + 0.006, z, 0.055);
      lathe([[0, 0], [0.03, 0], [0.036, 0.02], [0.025, 0.055], [0.04, 0.115]], glass, x, y + 0.012, z);
      lathe([[0, 0.006], [0.031, 0.022], [0.022, 0.055], [0.031, 0.085], [0, 0.085]], pbr(0x9c3b0d, 0.15, 0, 0.88), x, y + 0.012, z);
      put(new THREE.TorusGeometry(0.04, 0.003, 6, 24), pbr(gold, 0.2, 0.9), x, y + 0.126, z).rotation.x = Math.PI / 2;
    });
    if (lv >= 4) item(1.92, 0.65, (x, z) => {   // عصير
      disc(0.058, 0.17, pbr(0xff9a1f, 0.2, 0, 0.92), x, y + 0.095, z, 0.046); disc(0.066, 0.22, glass, x, y + 0.11, z, 0.05);
      disc(0.008, 0.3, pbr(0xd7263d), x + 0.02, y + 0.17, z).rotation.z = -0.25;
    });
    if (lv >= 5) item(0, 0, (x, z) => {   // مزهرية ورد
      lathe([[0, 0], [0.07, 0], [0.11, 0.08], [0.05, 0.19], [0.07, 0.23]], pbr(0x1d5f8a, 0.15, 0.2), x, y, z);
      [0xc91f45, 0xf4c430, 0xfff1f4, 0xa23bb5, 0xe85d8f].forEach((col, i) => {
        const q = i * 1.26, fx = x + Math.cos(q) * 0.08, fz = z + Math.sin(q) * 0.08, fy = y + 0.33 + (i % 2) * 0.05;
        disc(0.006, 0.16, green, fx, fy - 0.08, fz);
        for (let k = 0; k < 5; k++) sph(0.028, pbr(col, 0.8), fx + Math.cos(k * 1.26) * 0.028, fy, fz + Math.sin(k * 1.26) * 0.028).scale.y = 0.5;
        sph(0.018, pbr(0xffb000, 0.8), fx, fy + 0.012, fz);
        sph(0.05, green, fx, fy - 0.07, fz).scale.set(1, 0.18, 0.5);
      });
    });
    if (lv >= 6) item(5.6, 0.55, (x, z) => {   // صحن فواكه
      lathe([[0, 0], [0.09, 0], [0.19, 0.05], [0.21, 0.075], [0.19, 0.065], [0, 0.02]], white, x, y, z);
      [[-0.08, 0, 0xb5121b], [0.07, -0.05, 0xf28c12], [0.05, 0.08, 0x8fb82e]].forEach(([dx, dz, col]) => {
        sph(0.065, pbr(col, 0.35), x + dx, y + 0.09, z + dz).scale.y = 0.93; disc(0.004, 0.03, pbr(0x4a2e18), x + dx, y + 0.16, z + dz);
      });
      for (let i = 0; i < 12; i++) sph(0.024, pbr(0x55205e, 0.3), x - 0.02 + (i % 4) * 0.028, y + 0.075 + Math.floor(i / 4) * 0.025, z - 0.09 + Math.floor(i / 4) * 0.018 + (i % 2) * 0.012);
    });
    if (lv >= 7) item(2.5, 0.6, (x, z) => {   // كيس چبس
      const geo = new THREE.BoxGeometry(0.17, 0.25, 0.09, 8, 10, 4), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {   // منفوخ بالنص ومكبوس من فوگ وجوه
        const k = Math.cos(p.getY(i) / 0.125 * 1.45);
        p.setZ(i, p.getZ(i) * (0.12 + k) + Math.sin(i * 7) * 0.003);
      }
      geo.computeVertexNormals();
      const label = canvasTex(128, 192, g => {
        g.fillStyle = '#c8101c'; g.fillRect(0, 0, 128, 192); g.fillStyle = '#ffd23f'; g.beginPath(); g.ellipse(64, 80, 54, 36, -0.15, 0, 7); g.fill();
        g.fillStyle = '#9a0b14'; g.font = 'bold 44px system-ui'; g.textAlign = 'center'; g.fillText('چبس', 64, 95);
        g.fillStyle = '#e8a82a'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(24 + i * 20, 148 + (i % 2) * 14, 18, 12, i, 0, 7); g.fill(); }
      });
      put(geo, new THREE.MeshStandardMaterial({ map: label, roughness: 0.3, metalness: 0.3, envMap: env }), x, y + 0.127, z);
    });
    if (lv >= 2) item(0.3, 0.48, (x, z) => {   // قوري چاي
      const m = pbr(0xd9dde2, 0.16, 0.95);
      lathe([[0, 0], [0.07, 0], [0.12, 0.06], [0.115, 0.12], [0.06, 0.18], [0.065, 0.19], [0, 0.22]], m, x, y, z);
      sph(0.022, pbr(0x222222, 0.4), x, y + 0.23, z);
      put(new THREE.CylinderGeometry(0.012, 0.028, 0.14, 14), m, x + 0.14, y + 0.12, z).rotation.z = -0.85;
      put(new THREE.TorusGeometry(0.065, 0.012, 10, 24, Math.PI), pbr(0x222222, 0.4), x - 0.11, y + 0.11, z).rotation.z = Math.PI / 2;
    });
    if (lv >= 3) item(4.0, 0.62, (x, z) => {   // صحن تمر
      lathe([[0, 0], [0.11, 0], [0.16, 0.035], [0.145, 0.03], [0, 0.012]], pbr(0xf5f1e8, 0.15), x, y, z);
      for (let i = 0; i < 16; i++) {
        const q = i * 2.4, r = 0.026 * Math.sqrt(i), d = sph(0.027, pbr(i % 3 ? 0x5a2708 : 0x7d3c0c, 0.25), x + Math.cos(q) * r, y + 0.075 - r * 0.35, z + Math.sin(q) * r);
        d.scale.set(1.6, 0.85, 0.85); d.rotation.y = q * 1.7;
      }
    });
    if (lv >= 4) item(0.78, 0.53, (x, z) => {   // خبز تنور
      const crust = canvasTex(128, 128, g => {
        g.fillStyle = '#d9a75c'; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 70; i++) { g.fillStyle = i % 3 ? '#a8651f88' : '#f2d59a'; g.beginPath(); g.arc((i * 53) % 128, (i * 31) % 128, 2 + (i % 6), 0, 7); g.fill(); }
      });
      for (let i = 0; i < 3; i++) disc(0.15, 0.016, new THREE.MeshStandardMaterial({ map: crust, roughness: 0.9 }), x + i * 0.012, y + 0.01 + i * 0.018, z - i * 0.008);
    });
    if (lv >= 8) item(3.6, 0.6, (x, z) => {   // خس بصحن
      disc(0.16, 0.015, white, x, y + 0.008, z, 0.12);
      for (let i = 0; i < 9; i++) { const q = i * 0.7, l = sph(0.075, pbr(i % 2 ? 0x6fae3a : 0x8cc63f, 0.8), x + Math.cos(q) * 0.04, y + 0.09, z + Math.sin(q) * 0.04); l.scale.set(0.55, 1.2, 0.14); l.rotation.set(Math.sin(q) * 0.45, -q, -Math.cos(q) * 0.45); }
    });
    if (lv >= 9) item(3.0, 0.4, (x, z) => {   // شمعدان
      const gm = pbr(gold, 0.22, 0.9);
      lathe([[0, 0], [0.09, 0], [0.03, 0.04], [0.016, 0.2], [0.03, 0.25], [0.014, 0.3], [0.045, 0.34], [0, 0.34]], gm, x, y, z);
      disc(0.018, 0.13, white, x, y + 0.4, z); sph(0.022, new THREE.MeshBasicMaterial({ color: 0xffc14d }), x, y + 0.49, z).scale.set(0.7, 1.5, 0.7);
    });
    if (lv >= 10) item(4.8, 0.45, (x, z) => {   // كيكة
      disc(0.21, 0.015, steel, x, y + 0.008, z); disc(0.17, 0.13, pbr(0xc98a4b, 0.8), x, y + 0.08, z); disc(0.175, 0.035, pbr(0xff7fab, 0.25), x, y + 0.16, z);
      for (let i = 0; i < 10; i++) { const q = i * 0.628; sph(0.024, pbr(0xb5121b, 0.2), x + Math.cos(q) * 0.13, y + 0.195, z + Math.sin(q) * 0.13); sph(0.02, white, x + Math.cos(q) * 0.17, y + 0.145, z + Math.sin(q) * 0.17).scale.y = 1.6; }
    });
    // المگعد: 1-3 مسطبة · 4-6 كرسي سفنج · 7-10 كرسي فخم (كل مستوى أحلى)
    benchZ = tz + tr + 0.4;
    const std = (c: number, rough: number, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
    const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, py: number, z: number) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, py, benchZ + z); o.castShadow = o.receiveShadow = true; group.add(o); return o;
    };
    const soft = (w: number, h: number, d: number, m: THREE.Material, x: number, py: number, z: number) =>
      part(new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.4), m, x, py, z);
    const trim = std(gold, 0.25, 0.85), woodM = std(0x5a3418, 0.5);
    if (lv <= 3) {
      const cloth = std([0x2f6f8f, 0x9c2a35, 0x2e7d52][lv - 1], 0.9), bw = 1.5 + lv * 0.12;
      soft(bw, 0.1, 0.5, woodM, 0, 0.44, 0);
      soft(bw - 0.06, 0.12, 0.46, cloth, 0, 0.54, 0);
      for (const z of [-0.25, 0.25]) part(new THREE.BoxGeometry(bw, 0.045, 0.03), trim, 0, 0.45, z);
      for (const sx of [-1, 1]) for (const z of [-0.17, 0.17]) part(new THREE.BoxGeometry(0.1, 0.4, 0.1), woodM, sx * (bw / 2 - 0.12), 0.2, z);
    } else {
      const fancy = lv >= 7;
      const col = [0x8d6e63, 0x3f6f86, 0x6a7f45, 0xe6d3b0, 0x0f6b5c, 0x1e2f6e, 0x8e0f2a][lv - 4];
      const cloth = std(col, fancy ? 0.6 : 0.95), dark = std(new THREE.Color(col).multiplyScalar(0.75).getHex(), 0.7);
      soft(1.12, 0.22, 0.62, dark, 0, 0.36, 0);                     // القاعدة
      soft(0.8, 0.16, 0.58, cloth, 0, 0.52, -0.02);                 // سفنجة المگعد
      const bh = fancy ? 0.62 + (lv - 7) * 0.05 : 0.5;
      soft(1.0, bh, 0.18, cloth, 0, 0.48 + bh / 2, 0.36).rotation.x = 0.08;   // الظهر
      for (const sx of [-1, 1]) {
        soft(0.2, 0.36, 0.62, cloth, sx * 0.52, 0.55, 0);           // التكايات
        if (fancy) {
          const roll = part(new THREE.CylinderGeometry(0.12, 0.12, 0.64, 24), cloth, sx * 0.54, 0.74, 0); roll.rotation.x = Math.PI / 2;
          part(new THREE.TorusGeometry(0.1, 0.018, 8, 24), trim, sx * 0.54, 0.74, -0.33);
        }
        for (const z of [-0.23, 0.25]) part(new THREE.CylinderGeometry(0.05, fancy ? 0.025 : 0.05, 0.25, 16), fancy ? trim : woodM, sx * 0.47, 0.125, z);
      }
      if (fancy) {
        for (let r = 0; r < 3; r++) for (let i = -2; i <= 2; i++) part(new THREE.SphereGeometry(0.022, 12, 8), trim, i * 0.17 + (r % 2) * 0.085, 0.7 + r * 0.14, 0.46);   // أزرار على ظهر الكرسي
        part(new THREE.BoxGeometry(1.14, 0.035, 0.025), trim, 0, 0.27, -0.32);
        const top = part(new THREE.TorusGeometry(0.5, 0.035, 10, 40, Math.PI), trim, 0, 0.46 + bh, 0.4); top.scale.y = 0.3;
      }
      if (lv >= 8) for (const sx of [-1, 1]) soft(0.24, 0.24, 0.1, std(lv === 10 ? gold : 0xf0e2c0, 0.6, lv === 10 ? 0.5 : 0), sx * 0.34, 0.73, 0.23).rotation.z = sx * 0.3;
      if (lv >= 9) for (const sx of [-1, 1]) part(new THREE.SphereGeometry(0.06, 20, 14), trim, sx * 0.5, 0.52 + bh, 0.38);
      if (lv >= 10) {   // الملكي: تاج وحافات ذهب وسجادة
        const cy = 0.62 + bh;
        part(new THREE.CylinderGeometry(0.14, 0.11, 0.08, 24), trim, 0, cy, 0.4);
        for (let i = -2; i <= 2; i++) part(new THREE.ConeGeometry(0.028, 0.14 - Math.abs(i) * 0.02, 10), trim, i * 0.055, cy + 0.09, 0.4);
        part(new THREE.SphereGeometry(0.035, 16, 12), std(0x1ec8e0, 0.1, 0.4), 0, cy, 0.27);
        for (const sx of [-1, 1]) part(new THREE.BoxGeometry(0.03, bh, 0.03), trim, sx * 0.51, 0.48 + bh / 2, 0.38);
        part(new THREE.BoxGeometry(1.7, 0.012, 1.1), trim, 0, 0.095, 0);
        part(new THREE.BoxGeometry(1.6, 0.014, 1.0), std(0x6e0b1f, 0.95), 0, 0.1, 0);
      }
    }
    // إضافات كل مستوى
    if (lv >= 2) for (const sx of [-1, 1]) { const x = sx * (hw * 0.72); box(0.8, 0.8, 0.05, wood, x, 1.9, -hd + 0.12); box(0.66, 0.66, 0.06, 0x9fd4f0, x, 1.9, -hd + 0.13); box(0.05, 0.66, 0.08, wood, x, 1.9, -hd + 0.14); }   // شبابيج
    if (lv >= 5) for (const sx of [-1, 1]) { ball(0.13, 0xffd36b, sx * (hw - 0.15), 2.45, hd); box(0.22, 0.06, 0.22, 0x222222, sx * (hw - 0.15), 2.6, hd); }   // فوانيس
    if (lv >= 4) for (const sx of [-1, 1]) flowers(sx * (hw - 0.4), 0.08, -hd + 0.45);
    if (lv >= 5) for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) box(0.14, 2.3 - k * 0.12, 0.08, lv >= 9 ? 0x7a1f3d : 0x2f6f8f, sx * (hw - 0.3 - k * 0.15), 1.75, hd - 0.05 - k * 0.03);   // برادي
    if (lv >= 5) box(2, 0.1, 0.6, 0x8a5a34, 0, 0.05, hd + 0.3);   // عتبة
    if (lv >= 6) for (const sx of [-1, 1]) palm(sx * (hw + 0.35), hd - 0.3);
    if (lv >= 7) for (let x = 1.3; x <= hw; x += 0.4) for (const sx of [-1, 1]) { box(0.08, 0.6, 0.08, 0xffffff, sx * x, 0.3, hd + 0.6); box(0.42, 0.07, 0.05, 0xffffff, sx * x, 0.48, hd + 0.6); }   // سياج
    if (lv >= 8) for (let x = -hw; x <= hw; x += 0.35) ball(0.07, Math.round(x * 3) % 2 ? 0xffe27a : 0xff8fb1, x, 2.95 - Math.abs(Math.sin(x * 2)) * 0.2, hd + 0.1);   // نشرة ضوئية
    if (lv >= 9) { fountain(-hw + 0.7, hd + 0.2); for (let i = -hd; i <= hd - 1; i += 1.1) for (const sx of [-1, 1]) flowers(sx * (hw + 0.35), 0, i); }
    if (lv >= 10) {
      fountain(hw - 0.7, hd + 0.2); box(1.5, 0.03, 1.6, 0x8c1f2e, 0, 0.1, hd + 0.8);   // سجادة المدخل
      for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI; ball(0.13, [0xe0245e, 0xffffff, 0xff7ab6, 0x3f8a32][i % 4], Math.cos(a) * 1.1, 1.7 + Math.sin(a) * 1.2, hd + 0.35); }   // قوس ورد
      for (const sx of [-1, 1]) for (let k = 0.2; k < 1.8; k += 0.25) ball(0.12, k % 0.5 < 0.25 ? 0xe0245e : 0x3f8a32, sx * 1.1, k, hd + 0.35);
    }
  }

  const sync = () => { group.position.set(s.x, 0, s.z); group.rotation.y = s.rot ?? 0; group.visible = s.level > 0; build(s.level); };
  sync();

  const btn = document.createElement('button');
  btn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(28px,env(safe-area-inset-bottom)) + 230px);z-index:30;display:none;padding:10px 18px;border-radius:14px;border:2px solid #fff9;background:#3c230fe6;color:#fff;font-size:16px;font-weight:bold';
  document.body.appendChild(btn);
  function sit(on: boolean) {
    seated = on;
    lookYaw = lookPitch = 0; showList(); showNight();
    if (on && list[album]) {
      if (!video) {
        video = document.createElement('video'); video.loop = true; video.playsInline = true; video.src = list[album].src; bindVideo(video);
        video.onplay = video.onpause = () => draw();
        tex = new THREE.VideoTexture(video); tex.colorSpace = THREE.SRGBColorSpace;
      }
      screenMat.map = tex; screenMat.color.set(0xffffff);
      video.play().catch(() => { video!.muted = true; video!.play().catch(() => {}); });
    } else { video?.pause(); screenMat.map = null; screenMat.color.set(0x070707); }
    screenMat.needsUpdate = true; draw();
  }
  // 🌙 زر الأجواء الليلية (يطلع من يگعد)
  const nightBtn = document.createElement('button');
  nightBtn.style.cssText = 'position:fixed;left:72px;top:calc(env(safe-area-inset-top) + 134px);z-index:30;display:none;padding:8px 12px;border-radius:12px;border:1px solid #fff5;background:#10241ae0;color:#fff;font:700 13px system-ui';
  const showNight = () => { nightBtn.style.display = seated && s.level >= 5 ? 'block' : 'none'; nightBtn.textContent = night ? '💡 إطفاء الإضاءة' : '💡 تشغيل الإضاءة'; };
  nightBtn.onclick = () => { night = !night; showNight(); };
  document.body.appendChild(nightBtn);
  // 🎬 قائمة التشغيل على جنب
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:72px;top:calc(env(safe-area-inset-top) + 178px);z-index:30;display:none;flex-direction:column;gap:6px;width:160px;max-height:38vh;overflow-y:auto;padding:8px;border-radius:14px;background:#10241ae0;border:1px solid #fff3';
  document.body.appendChild(panel);
  // زر إظهار/إخفاء القائمة (يطلع بس وهو گاعد)
  let open = false;
  const toggle = document.createElement('button');
  toggle.style.cssText = 'position:fixed;left:72px;top:calc(env(safe-area-inset-top) + 90px);z-index:30;display:none;padding:8px 12px;border-radius:12px;border:1px solid #fff5;background:#10241ae0;color:#fff;font:700 13px system-ui';
  const showList = () => {
    toggle.style.display = seated ? 'block' : 'none';
    panel.style.display = seated && open ? 'flex' : 'none';
    toggle.textContent = open ? '✖ إخفاء القائمة' : '🎬 قائمة التشغيل';
  };
  toggle.onclick = () => { open = !open; showList(); };
  document.body.appendChild(toggle);
  const remove = (i: number) => {
    const [v] = list.splice(i, 1);
    const current = i === album;
    if (i < album) album--;
    if (album >= list.length) album = 0;
    if (current && video) {
      if (list.length) play(album);
      else { video.pause(); video.removeAttribute('src'); video.load(); screenMat.map = null; screenMat.color.set(0x070707); screenMat.needsUpdate = true; }
    }
    if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src);
    draw();
  };
  const file = document.createElement('input'); file.type = 'file'; file.accept = 'video/*'; file.multiple = true;
  const play = (i: number) => {
    if (!list.length) return;
    album = (i + list.length) % list.length;
    if (video) {
      video.src = list[album].src; video.play().catch(() => {});
      if (seated) { screenMat.map = tex; screenMat.color.set(0xffffff); screenMat.needsUpdate = true; }
    } else if (seated) sit(true);
    draw();
  };
  file.onchange = () => {
    picking = false;
    const first = list.length;
    for (const f of Array.from(file.files ?? [])) list.push({ name: f.name, src: URL.createObjectURL(f) });
    if (list.length > first) play(first);
    file.value = '';
  };
  function draw() {
    panel.textContent = '';
    const b = (label: string, fn: () => void, on = false) => {
      const e = document.createElement('button'); e.textContent = label; e.onclick = fn;
      e.style.cssText = `flex:none;padding:8px 6px;border-radius:10px;border:1px solid #fff4;background:${on ? '#2e8b4f' : '#ffffff1c'};color:#fff;font:700 12px system-ui;overflow:hidden;white-space:nowrap;text-overflow:ellipsis`;
      panel.appendChild(e);
    };
    b(video?.paused ? '▶ تشغيل' : '⏸ إيقاف', () => { if (video?.paused) video.play().catch(() => {}); else video?.pause(); });
    b('⏭ التالي', () => play(album + 1));
    list.forEach((v, i) => {
      b('🎬 ' + v.name, () => play(i), i === album);
      const row = document.createElement('div'); row.style.cssText = 'display:flex;flex:none;gap:4px';
      const name = panel.lastElementChild as HTMLElement; name.style.flex = '1'; name.style.minWidth = '0';
      b('🗑️', () => remove(i));
      row.append(name, panel.lastElementChild!); panel.appendChild(row);
    });
    b('📂 من موبايلي', () => { picking = true; file.click(); });
  }
  window.addEventListener('focus', () => setTimeout(() => { picking = false; }, 500));
  btn.onclick = () => sit(true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && seated && !picking) sit(false); });

  // تحويل بين إحداثيات العالم وإحداثيات الكوخ (حسب دورانه)
  const local = (x: number, z: number) => {
    const r = s.rot ?? 0, c = Math.cos(r), n = Math.sin(r), dx = x - s.x, dz = z - s.z;
    return [dx * c - dz * n, dx * n + dz * c];
  };
  const world = (lx: number, lz: number) => {
    const r = s.rot ?? 0, c = Math.cos(r), n = Math.sin(r);
    return { x: s.x + lx * c + lz * n, z: s.z - lx * n + lz * c };
  };
  return {
    group, save: s,
    get seated() { return seated; },
    /** أجواء الديسكو: تحرّك الأضوية وتغمز النشرات (بس وهو گاعد) */
    get night() {
      const on = seated && night && s.level >= 5, t = performance.now() / 1000, step = Math.floor(t * 3);
      bulbs.forEach((m, i) => m.color.setHSL(hues[(i + (on ? step : 0)) % hues.length], 0.95, on ? ((i + step) % 3 ? 0.6 : 0.32) : 0.5));
      lights.forEach((l, i) => {
        const a = t * 1.7 + i * 2.09;
        l.intensity = on ? 11 : 0; l.color.setHSL((t * 0.25 + i / 3) % 1, 1, 0.5);
        l.position.set(s.x + Math.cos(a) * 1.8, 2.4, s.z + Math.sin(a) * 1.5);
      });
      return on;
    },
    /** مكان گعدة اللاعب على المسطبة */
    get seat() { return world(0, benchZ); },
    get rot() { return s.rot ?? 0; },
    stand() { if (seated) sit(false); },
    setLevel(lv: number) { sit(false); s.level = lv; s.max = Math.max(s.max, lv); sync(); },
    place(x: number, z: number, rot = s.rot ?? 0) { sit(false); s.x = x; s.z = z; s.rot = rot; group.position.set(x, 0, z); group.rotation.y = rot; },
    /** المساحة المحجوزة كلها (للزراعة والعامل) */
    covers(x: number, z: number, r: number) { const [dx, dz] = local(x, z); const [w, back, front] = hutArea(s.level || 1); return s.level > 0 && Math.abs(dx) < w + r && dz > -back - r && dz < front + r; },
    /** العوائق الصلبة للاعب: الحيطان والطاولة */
    blocks(x: number, z: number, r: number) {
      if (!s.level) return false;
      const [dx, dz] = local(x, z), [hw, hd] = size(s.level);
      const back = Math.abs(dz + hd) < 0.2 + r && Math.abs(dx) < hw + r;
      const side = Math.abs(Math.abs(dx) - hw) < 0.15 + r && dz > -hd && dz < hd * 0.5;
      const table = Math.hypot(dx, dz - tz) < tr + r * 0.5;
      return back || side || table;
    },
    update(player: THREE.Vector3) {
      const near = s.level > 0 && Math.hypot(player.x - world(0, benchZ).x, player.z - world(0, benchZ).z) < 2.2;
      btn.style.display = near && !seated ? 'block' : 'none';
      btn.textContent = '🪑 اگعد';
      const [dx, dz] = local(player.x, player.z), [hw, hd] = size(s.level || 1);
      roof.visible = seated || !(Math.abs(dx) < hw && Math.abs(dz) < hd + 0.5);
    },
    /** سحب الإصبع وهو گاعد: يفر الكاميرا حول الطاولة */
    look(dx: number, dy: number) {
      lookYaw = THREE.MathUtils.clamp(lookYaw - dx * 0.006, -1.75, 1.75);
      lookPitch = THREE.MathUtils.clamp(lookPitch + dy * 0.004, -0.3, 0.8);
    },
    camera(cam: THREE.Camera) {
      const R = benchZ + 2.1 - tz, k = Math.abs(lookYaw) / 1.75;
      const p = world(Math.sin(lookYaw) * R, tz + Math.cos(lookYaw) * R);
      const t = world(0, THREE.MathUtils.lerp(tvZ, tz, Math.max(k, lookPitch)));
      cam.position.set(p.x, 2.35 + lookPitch * 0.6, p.z);
      cam.lookAt(t.x, THREE.MathUtils.lerp(tvY, 0.85, Math.max(k, lookPitch)), t.z);
      cam.updateMatrixWorld();
    }
  };
}
