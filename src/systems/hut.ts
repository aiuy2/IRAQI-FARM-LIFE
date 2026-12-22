import * as THREE from 'three';
import { TV_ALBUMS } from '../config';

/** 🛖 الكوخ والبلازما: 10 مستويات · مسطبة يگعد عليها اللاعب والشاشة گبالة */
export type HutSave = { level: number; max: number; x: number; z: number };
export const HUT_PRICES = [50000, 120000, 250000, 1700, 1800, 1850, 1900, 2000, 2500, 3000];
export const hutInGems = (lv: number) => lv >= 4;

export function createHut(scene: THREE.Scene, saved?: HutSave) {
  const s: HutSave = { level: 0, max: 0, x: 0, z: 0, ...saved };
  const group = new THREE.Group(); scene.add(group);
  let roof = new THREE.Group(), benchZ = 1, tvZ = -1.5, tvY = 1.3;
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
  const size = (lv: number) => [[2.2, 2.0], [3.0, 2.5], [4.0, 3.1]][tier(lv)];

  function build(lv: number) {
    group.clear();
    if (!lv) return;
    const t = tier(lv), [hw, hd] = size(lv), wall = [0xb08d62, 0xd9c19a, 0xf1e6cc][t], wood = 0x6b4423;
    box(hw * 2, 0.08, hd * 2, [0x8a7456, 0x9b6b43, 0x8b2f3a][t], 0, 0.05, 0);
    box(hw * 2, 3, 0.2, wall, 0, 1.5, -hd);
    for (const sx of [-1, 1]) {
      box(0.2, 1.3, hd * 1.5, wall, sx * hw, 0.65, -hd * 0.25);
      for (const z of [-hd, hd]) cyl(0.11, 3.1, wood, sx * hw, 1.55, z);
    }
    roof = new THREE.Group(); group.add(roof);
    for (const sz of [-1, 1]) box(hw * 2 + 0.6, 0.18, hd + 0.45, [0xc9a95c, 0xb8862f, 0x8b3a2b][t], 0, 3.4, sz * hd * 0.5, roof).rotation.x = sz * 0.22;
    // التلفزيون / البلازما على الحايط
    const [w, h] = t === 0 ? [0.7, 0.54] : t === 1 ? [1.5, 0.86] : [2.5, 1.42];
    tvZ = -hd + 0.2; tvY = t === 0 ? 1.15 : 1.0 + h / 2;
    box(w + (t ? 0.1 : 0.34), h + (t ? 0.1 : 0.2), t ? 0.08 : 0.4, t ? 0x0b0b0d : 0x4e3320, 0, tvY, tvZ);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
    screen.position.set(0, tvY, tvZ + (t ? 0.05 : 0.21)); group.add(screen);
    if (!t) { box(1.1, 0.8, 0.5, wood, 0, 0.45, tvZ); for (const sx of [-1, 1]) cyl(0.012, 0.6, 0x222222, sx * 0.15, tvY + 0.6, tvZ).rotation.z = -sx * 0.5; }
    // الطاولة والمسطبة
    const tw = [1.2, 1.9, 2.6][t], z = tvZ + [1.5, 1.8, 2.1][t], top = 0.72;
    box(tw, 0.1, 0.8, [wood, 0x8a5a2f, 0xf4efe6][t], 0, top, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.1, top, 0.1, wood, sx * (tw / 2 - 0.1), top / 2, z + sz * 0.3);
    const y = top + 0.05;
    cyl(0.07, 0.34, 0x9fd8ff, -tw / 2 + 0.2, y + 0.17, z); cyl(0.03, 0.08, 0x1f6fd0, -tw / 2 + 0.2, y + 0.38, z);   // بطل ماي
    if (t) { cyl(0.08, 0.3, 0xff9a1f, -tw / 2 + 0.42, y + 0.15, z); flowers(t === 1 ? 0.55 : 0, y, z - 0.15); }
    if (t === 2) {
      cyl(0.3, 0.08, 0xffffff, 0.55, y + 0.04, z, 0.2);                                      // صحن فواكه
      [0xd7263d, 0xf4a300, 0x6dbf3a, 0xffdd33, 0x7b2d8e].forEach((c, i) => ball(0.1, c, 0.55 + Math.cos(i * 1.26) * 0.15, y + 0.15, z + Math.sin(i * 1.26) * 0.13));
      box(0.26, 0.34, 0.12, 0xe8202a, -0.4, y + 0.17, z); box(0.2, 0.1, 0.13, 0xffd23f, -0.4, y + 0.2, z);   // چبس
      for (let i = 0; i < 4; i++) box(0.12, 0.24, 0.05, 0x58b83f, 1.02 + (i - 1.5) * 0.06, y + 0.12, z).rotation.z = (i - 1.5) * 0.35;   // خس
      flowers(-0.85, y, z - 0.1);
    }
    benchZ = z + 0.95;
    box(tw, 0.14, 0.5, wood, 0, 0.46, benchZ);
    for (const sx of [-1, 1]) box(0.14, 0.42, 0.44, wood, sx * (tw / 2 - 0.2), 0.21, benchZ);
    if (t) box(tw - 0.2, 0.07, 0.44, 0xa8323e, 0, 0.56, benchZ);
    // زينة تزيد ويه كل مستوى: فوانيس، وبالمستويات العالية ورد داخل وخارج
    for (let i = 0; i < lv; i++) ball(0.07, 0xffd36b, -hw + 0.3 + i * ((hw * 2 - 0.6) / 9), 2.75, -hd + 0.2);
    if (t) for (const sx of [-1, 1]) flowers(sx * (hw - 0.4), 0.08, -hd + 0.45);
    if (t === 2) {
      for (let i = -hd; i <= hd; i += 1.1) for (const sx of [-1, 1]) flowers(sx * (hw + 0.4), 0, i);
      for (let x = -hw; x <= hw; x += 0.4) ball(0.11, [0xe0245e, 0xff7ab6, 0xffffff][Math.abs(Math.round(x * 5)) % 3], x, 2.95, hd);
      for (const sx of [-1, 1]) for (let k = 0.4; k < 2.9; k += 0.35) ball(0.1, k % 0.7 < 0.35 ? 0xe0245e : 0x3f7a32, sx * hw, k, hd + 0.1);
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
    covers(x: number, z: number, r: number) { const [dx, dz] = local(x, z); return s.max > 0 && Math.abs(dx) < 4.4 + r && Math.abs(dz) < 3.5 + r; },
    /** العوائق الصلبة للاعب: الحيطان والطاولة */
    blocks(x: number, z: number, r: number) {
      if (!s.level) return false;
      const [dx, dz] = local(x, z), [hw, hd] = size(s.level);
      const back = Math.abs(dz + hd) < 0.2 + r && Math.abs(dx) < hw + r;
      const side = Math.abs(Math.abs(dx) - hw) < 0.15 + r && dz > -hd && dz < hd * 0.5;
      const table = Math.abs(dx) < [0.6, 0.95, 1.3][tier(s.level)] && dz > -hd && dz < benchZ - 0.6;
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
