import * as THREE from 'three';
import { TV_ALBUMS } from '../config';

/** 🛖 الكوخ والبلازما: 10 مستويات · مسطبة يگعد عليها اللاعب والشاشة گبالة */
export type HutSave = { level: number; max: number; x: number; z: number };
export const HUT_PRICES = [50000, 120000, 250000, 1700, 1800, 1850, 1900, 2000, 2500, 3000];
export const hutInGems = (lv: number) => lv >= 4;

export function createHut(scene: THREE.Scene, saved?: HutSave) {
  const s: HutSave = { level: 0, max: 0, x: 0, z: 0, ...saved };
  const group = new THREE.Group(); scene.add(group);
  let roof = new THREE.Group(), benchZ = 1, tvZ = -1.5, tvY = 1.3, tr = 0.7, tz = 0;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x070707 });
  let video: HTMLVideoElement | null = null, tex: THREE.VideoTexture | null = null;
  let seated = false;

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
    // التلفزيون
    const [w, h] = t === 0 ? [0.7, 0.54] : t === 1 ? [1.5, 0.86] : [2.5, 1.42];
    tvZ = -hd + 0.2; tvY = t === 0 ? 1.45 : 1.15 + h / 2;
    box(w + (t ? 0.1 : 0.34), h + (t ? 0.1 : 0.2), t ? 0.08 : 0.3, t ? (lv >= 10 ? gold : 0x0b0b0d) : 0x4e3320, 0, tvY, tvZ);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
    screen.position.set(0, tvY, tvZ + (t ? 0.05 : 0.16)); group.add(screen);
    if (!t) { box(1.0, 1.1, 0.4, wood, 0, 0.55, tvZ); for (const sx of [-1, 1]) cyl(0.012, 0.6, 0x222222, sx * 0.15, tvY + 0.6, tvZ).rotation.z = -sx * 0.5; }
    // طاولة دائرية تكبر ويه كل مستوى
    tr = 0.68 + lv * 0.075; tz = tvZ + 0.55 + tr;
    const top = 0.74, y = top + 0.05;
    const tm = cyl(tr, 0.1, [wood, 0x9a6b3d, 0xf4efe6][t], 0, top, tz);
    tm.geometry = new THREE.CylinderGeometry(tr, tr, 0.1, 36);
    if (lv >= 8) skin(tm, tex2('marble', '#fbf7ee', '#b9b0a0', 1, 1));
    if (lv >= 3) { const cl = cyl(tr * 0.72, 0.012, [0xb3202e, 0x2f6f8f, 0xe8d5a8, 0x2e7d5b, 0x7a1f3d, 0x1d3f7a, 0x8c1f5a, gold][lv - 3], 0, top + 0.056, tz); cl.geometry = new THREE.CylinderGeometry(tr * 0.72, tr * 0.72, 0.012, 36); }
    cyl(0.12, top, lv >= 8 ? gold : wood, 0, top / 2, tz); cyl(tr * 0.5, 0.08, lv >= 8 ? gold : wood, 0, 0.12, tz);
    const at = (a: number, f: number) => [Math.cos(a) * tr * f, tz + Math.sin(a) * tr * f] as const;
    const item = (a: number, f: number, fn: (x: number, z: number) => void) => fn(...at(a, f));
    item(3.6, 0.7, (x, z) => { cyl(0.07, 0.34, 0x9fd8ff, x, y + 0.17, z); cyl(0.03, 0.08, 0x1f6fd0, x, y + 0.38, z); });   // ماي
    for (let i = 0; i < Math.min(lv, 6); i++) item(0.3 + i * 1.05, 0.82, (x, z) => cyl(0.05, 0.11, 0xe8f6ff, x, y + 0.05, z, 0.04));   // استكانات
    if (lv >= 4) item(4.3, 0.65, (x, z) => cyl(0.08, 0.3, 0xff9a1f, x, y + 0.15, z));                       // عصير
    if (lv >= 5) item(0, 0, (x, z) => flowers(x, y, z));
    if (lv >= 6) item(5.6, 0.6, (x, z) => { cyl(0.22, 0.07, 0xffffff, x, y + 0.04, z, 0.14); [0xd7263d, 0xf4a300, 0x6dbf3a].forEach((c, i) => ball(0.09, c, x + (i - 1) * 0.11, y + 0.14, z)); });
    if (lv >= 7) item(2.5, 0.6, (x, z) => { box(0.24, 0.32, 0.12, 0xe8202a, x, y + 0.16, z); box(0.18, 0.1, 0.13, 0xffd23f, x, y + 0.18, z); });   // چبس
    if (lv >= 8) item(1.3, 0.55, (x, z) => { for (let i = 0; i < 4; i++) box(0.12, 0.24, 0.05, 0x58b83f, x + (i - 1.5) * 0.07, y + 0.12, z).rotation.z = (i - 1.5) * 0.35; });   // خس
    if (lv >= 9) item(3.0, 0.45, (x, z) => { cyl(0.06, 0.05, gold, x, y, z); cyl(0.02, 0.4, gold, x, y + 0.2, z); ball(0.1, 0xffd36b, x, y + 0.45, z); });   // شمعدان
    if (lv >= 10) item(4.8, 0.45, (x, z) => { cyl(0.2, 0.18, 0xfff4e6, x, y + 0.09, z); cyl(0.2, 0.04, 0xff6f9f, x, y + 0.2, z); ball(0.05, 0xd7263d, x, y + 0.27, z); });   // كيكة
    // المسطبة
    const bw = 1.3 + lv * 0.16; benchZ = tz + tr + 0.4;
    box(bw, 0.14, 0.48, lv >= 8 ? gold : wood, 0, 0.46, benchZ);
    for (const sx of [-1, 1]) box(0.14, 0.42, 0.42, wood, sx * (bw / 2 - 0.15), 0.21, benchZ);
    if (lv >= 3) box(bw - 0.15, 0.08, 0.44, [0xa8323e, 0x2f6f8f, 0x2e7d5b][lv % 3], 0, 0.56, benchZ);
    // إضافات كل مستوى
    if (lv >= 2) for (const sx of [-1, 1]) { const x = sx * (hw * 0.72); box(0.8, 0.8, 0.05, wood, x, 1.9, -hd + 0.12); box(0.66, 0.66, 0.06, 0x9fd4f0, x, 1.9, -hd + 0.13); box(0.05, 0.66, 0.08, wood, x, 1.9, -hd + 0.14); }   // شبابيج
    if (lv >= 3) for (const sx of [-1, 1]) { ball(0.13, 0xffd36b, sx * (hw - 0.15), 2.45, hd); box(0.22, 0.06, 0.22, 0x222222, sx * (hw - 0.15), 2.6, hd); }   // فوانيس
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

  const sync = () => { group.position.set(s.x, 0, s.z); group.visible = s.level > 0; build(s.level); };
  sync();

  const btn = document.createElement('button');
  btn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(28px,env(safe-area-inset-bottom)) + 230px);z-index:30;display:none;padding:10px 18px;border-radius:14px;border:2px solid #fff9;background:#3c230fe6;color:#fff;font-size:16px;font-weight:bold';
  document.body.appendChild(btn);
  function sit(on: boolean) {
    seated = on;
    const al = TV_ALBUMS[0];
    if (on && al) {
      if (!video) {
        video = document.createElement('video'); video.loop = true; video.playsInline = true; video.src = './' + al.file;
        tex = new THREE.VideoTexture(video); tex.colorSpace = THREE.SRGBColorSpace;
      }
      screenMat.map = tex; screenMat.color.set(0xffffff);
      video.play().catch(() => { video!.muted = true; video!.play().catch(() => {}); });
    } else { video?.pause(); screenMat.map = null; screenMat.color.set(0x070707); }
    screenMat.needsUpdate = true;
  }
  btn.onclick = () => sit(!seated);
  document.addEventListener('visibilitychange', () => { if (document.hidden && seated) sit(false); });

  const local = (x: number, z: number) => [x - s.x, z - s.z];
  return {
    group, save: s,
    get seated() { return seated; },
    /** مكان گعدة اللاعب على المسطبة */
    get seat() { return { x: s.x, z: s.z + benchZ }; },
    stand() { if (seated) sit(false); },
    setLevel(lv: number) { sit(false); s.level = lv; s.max = Math.max(s.max, lv); sync(); },
    place(x: number, z: number) { sit(false); s.x = x; s.z = z; group.position.set(x, 0, z); },
    /** المساحة المحجوزة كلها (للزراعة والعامل) */
    covers(x: number, z: number, r: number) { const [dx, dz] = local(x, z); return s.max > 0 && Math.abs(dx) < 4.8 + r && Math.abs(dz) < 4.2 + r; },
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
      const near = s.level > 0 && Math.hypot(player.x - s.x, player.z - (s.z + benchZ)) < 2.2;
      btn.style.display = near || seated ? 'block' : 'none';
      btn.textContent = seated ? '🚶 گوم' : '🪑 اگعد';
      const [dx, dz] = local(player.x, player.z), [hw, hd] = size(s.level || 1);
      roof.visible = !(seated || (Math.abs(dx) < hw && Math.abs(dz) < hd + 0.5));
    },
    camera(cam: THREE.Camera) {
      cam.position.set(s.x, 3.1, s.z + benchZ + 2.8);
      cam.lookAt(s.x, tvY - 0.25, s.z + tvZ);
      cam.updateMatrixWorld();
    }
  };
}
