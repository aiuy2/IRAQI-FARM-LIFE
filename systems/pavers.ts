import * as THREE from 'three';
import type { World } from '../world';

// ============================================================
//  الأرصفة: 8 أنواع، كل قطعة 1 متر × 1 متر، تنوضع مباشرة قدام اللاعب
//  على شبكة بحجم المتر (حتى تتصف جنب بعض)، وتنحفظ مع اللعبة.
//  الصور مرسومة بالكود (ما تحتاج ملفات صور).
// ============================================================

export interface PaverDef {
  id: string; name: string; price: number; desc: string;
  /** ارتفاع القطعة بالمتر */ h: number;
  /** حاجز (بوردر): قطعة طولها 1 متر وضيقة، تنوضع فوق الرصيف */ curb?: boolean;
  rough: number;
  draw: (g: CanvasRenderingContext2D, s: number) => void;
}
export type PaverSave = { t: string; x: number; z: number; r: number };
export type PaverItem = { t: string; x: number; z: number; r: number; mesh: THREE.Mesh };
export type PaverResult = 'ok' | 'bounds' | 'blocked' | 'occupied' | 'crop';

const TEX = 256;
export const PAVER_LIMIT = 44.5;
const LIMIT = PAVER_LIMIT;
const REACH = 1.6;
export const PAVER_REFUND = 0.5;

// أرقام عشوائية ثابتة حتى تبقى الصور نفسها كل مرة
function rng(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const draws: Record<string, PaverDef['draw']> = {
  // الإنترلوك: طابوق رمادي متشابك
  interlock(g, s) {
    const r = rng(11); g.fillStyle = '#6f7275'; g.fillRect(0, 0, s, s);
    const bh = s / 8, bw = s / 4;
    for (let row = 0; row < 8; row++) for (let c = -1; c < 4; c++) {
      const x = c * bw + (row % 2 ? bw / 2 : 0), y = row * bh, k = 120 + Math.floor(r() * 45);
      g.fillStyle = `rgb(${k},${k + 2},${k + 5})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 2, y + 2, bw - 4, 3);
    }
  },
  // بلاط الأرصفة: مربعات بنقش دائري
  tiles(g, s) {
    const n = 2, w = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const dark = (i + j) % 2 === 0, x = i * w, y = j * w;
      g.fillStyle = dark ? '#a8a398' : '#cdc7b8'; g.fillRect(x, y, w, w);
      g.strokeStyle = dark ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.18)'; g.lineWidth = 3;
      for (const rr of [w * 0.42, w * 0.28, w * 0.14]) { g.beginPath(); g.arc(x + w / 2, y + w / 2, rr, 0, Math.PI * 2); g.stroke(); }
      g.strokeStyle = '#6d6a62'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, w - 4, w - 4);
    }
  },
  // المقرنص: بلاط مزخرف أبيض بنقش أزرق رمادي
  muqarnas(g, s) {
    g.fillStyle = '#ecebe6'; g.fillRect(0, 0, s, s);
    const n = 2, w = s / n; g.strokeStyle = '#46506e'; g.fillStyle = '#46506e'; g.lineWidth = 3;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = i * w + w / 2, cy = j * w + w / 2;
      g.beginPath(); g.arc(cx, cy, w * 0.38, 0, Math.PI * 2); g.stroke();
      for (let k = 0; k < 8; k++) {
        g.save(); g.translate(cx, cy); g.rotate((k * Math.PI) / 4);
        g.beginPath(); g.ellipse(0, -w * 0.22, w * 0.07, w * 0.15, 0, 0, Math.PI * 2); g.stroke(); g.restore();
      }
      g.beginPath(); g.arc(cx, cy, w * 0.06, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(i * w, j * w + w * 0.16); g.lineTo(i * w + w * 0.16, j * w); g.stroke();
      g.beginPath(); g.moveTo(i * w + w, j * w + w * 0.16); g.lineTo(i * w + w * 0.84, j * w); g.stroke();
    }
    g.lineWidth = 5; g.strokeRect(0, 0, s, s);
  },
  // الحجر الطبيعي: قطع غير منتظمة (خلايا فورونوي)
  stone(g, s) {
    const r = rng(5), seeds: { x: number; y: number; c: string }[] = [];
    const pal = ['#b7a58a', '#9aa0a6', '#c7b299', '#a89478', '#8f8a80', '#c2b8a3'];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
      seeds.push({ x: (i + 0.15 + r() * 0.7) * s / 4, y: (j + 0.15 + r() * 0.7) * s / 4, c: pal[Math.floor(r() * pal.length)] });
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      let d1 = 1e9, d2 = 1e9, best = seeds[0];
      for (const p of seeds) { const d = Math.hypot(p.x - x, p.y - y); if (d < d1) { d2 = d1; d1 = d; best = p; } else if (d < d2) d2 = d; }
      const edge = d2 - d1 < 4, col = edge ? '#5f5a50' : best.c, o = (y * s + x) * 4, v = parseInt(col.slice(1), 16);
      const n = edge ? 0 : Math.floor(r() * 14) - 7;
      img.data[o] = ((v >> 16) & 255) + n; img.data[o + 1] = ((v >> 8) & 255) + n; img.data[o + 2] = (v & 255) + n; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  },
  // الطابوق: أحمر بترتيب متداخل
  brick(g, s) {
    const r = rng(9); g.fillStyle = '#c9b8a0'; g.fillRect(0, 0, s, s);
    const bh = s / 8, bw = s / 3;
    for (let row = 0; row < 8; row++) for (let c = -1; c < 3; c++) {
      const x = c * bw + (row % 2 ? bw / 2 : 0), y = row * bh, k = Math.floor(r() * 30);
      g.fillStyle = `rgb(${176 + k},${80 + k / 2},${48 + k / 3})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 2, y + bh - 6, bw - 4, 4);
    }
  },
  // الغرانيت: رمادي ببقع صغيرة لامعة
  granite(g, s) {
    const r = rng(3); g.fillStyle = '#9aa0a8'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const k = r(); g.fillStyle = k < 0.4 ? '#6f747a' : k < 0.75 ? '#c8ccd0' : '#4f5359';
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
    }
    g.strokeStyle = '#7c828a'; g.lineWidth = 4; g.strokeRect(0, 0, s, s);
  },
  // المرمر: أبيض بعروق رمادية
  marble(g, s) {
    const r = rng(21); g.fillStyle = '#efeff0'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = `rgba(110,118,130,${0.25 + r() * 0.35})`; g.lineWidth = 1 + r() * 2.5;
      g.beginPath(); g.moveTo(r() * s, 0);
      g.bezierCurveTo(r() * s, s * 0.3, r() * s, s * 0.6, r() * s, s); g.stroke();
    }
    g.strokeStyle = '#cfd0d3'; g.lineWidth = 4; g.strokeRect(0, 0, s, s);
  },
  // حواجز الأرصفة: بيج برسمة موجة
  curb(g, s) {
    g.fillStyle = '#d6b98a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#b08d58'; g.lineWidth = 12; g.beginPath();
    for (let x = 0; x <= s; x += 4) { const y = s / 2 + Math.sin((x / s) * Math.PI * 4) * s * 0.16; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, s - 18, s, 18); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, 0, s, 10);
  }
};

// الأسعار (د.ع للقطعة الواحدة 1م×1م) — المتجر يرتبها من الأرخص للأغلى تلقائياً
export const PAVERS: PaverDef[] = [
  { id: 'interlock', name: 'الإنترلوك', price: 2000, desc: 'طابوق خرساني متشابك', h: 0.06, rough: 0.95, draw: draws.interlock },
  { id: 'tiles', name: 'بلاط الأرصفة', price: 3000, desc: 'بلاط مربع بنقش دائري', h: 0.06, rough: 0.9, draw: draws.tiles },
  { id: 'brick', name: 'الطابوق', price: 4000, desc: 'طابوق أحمر تقليدي', h: 0.07, rough: 0.95, draw: draws.brick },
  { id: 'curb', name: 'حواجز الأرصفة', price: 5000, desc: 'بوردر بطول متر، ينوضع بجنب الرصيف', h: 0.28, curb: true, rough: 0.9, draw: draws.curb },
  { id: 'muqarnas', name: 'المقرنص', price: 7000, desc: 'بلاط مزخرف بنقوش هندسية', h: 0.06, rough: 0.8, draw: draws.muqarnas },
  { id: 'stone', name: 'الحجر الطبيعي', price: 9000, desc: 'حجر طبيعي غير منتظم', h: 0.08, rough: 1, draw: draws.stone },
  { id: 'granite', name: 'الغرانيت', price: 14000, desc: 'حجر غرانيت لامع', h: 0.06, rough: 0.4, draw: draws.granite },
  { id: 'marble', name: 'المرمر', price: 20000, desc: 'مرمر أبيض فاخر', h: 0.06, rough: 0.25, draw: draws.marble }
];
export const PAVER_BY_ID: Record<string, PaverDef> = Object.fromEntries(PAVERS.map(p => [p.id, p]));

const canvases = new Map<string, HTMLCanvasElement>();
function canvasOf(def: PaverDef) {
  let c = canvases.get(def.id);
  if (!c) { c = document.createElement('canvas'); c.width = c.height = TEX; def.draw(c.getContext('2d')!, TEX); canvases.set(def.id, c); }
  return c;
}
/** صورة صغيرة للمتجر */
export function paverThumb(id: string) { return canvasOf(PAVER_BY_ID[id]).toDataURL('image/jpeg', 0.8); }

export class Pavers {
  readonly items: PaverItem[] = [];
  private geo = new Map<string, THREE.BoxGeometry>();
  private mat = new Map<string, THREE.MeshStandardMaterial>();
  armed: PaverItem | null = null;   // أول ضغطة حذف: تأكيد

  /** مربع أخضر/أحمر يبيّن إذا المكان صالح */
  private marker: THREE.Mesh;
  private ghost: THREE.Mesh | null = null;

  constructor(private scene: THREE.Scene, private world: World) {
    this.marker = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x44ff66, transparent: true, opacity: 0.5, depthWrite: false }));
    this.marker.visible = false; this.marker.renderOrder = 5; scene.add(this.marker);
  }

  private mesh(def: PaverDef) {
    let m = this.mat.get(def.id), g = this.geo.get(def.id);
    if (!m) {
      const t = new THREE.CanvasTexture(canvasOf(def)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      m = new THREE.MeshStandardMaterial({ map: t, roughness: def.rough, metalness: def.rough < 0.5 ? 0.12 : 0 }); this.mat.set(def.id, m);
    }
    if (!g) { g = def.curb ? new THREE.BoxGeometry(1, def.h, 0.22) : new THREE.BoxGeometry(1, def.h, 1); this.geo.set(def.id, g); }
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = !!def.curb; return mesh;
  }

  private batch = false;
  /** العشب يختفي تحت الأرصفة (عدا الحواجز لأنها رفيعة) */
  syncGrass() {
    if (this.batch) return;
    this.world.setPaverCells(this.items.filter(i => !PAVER_BY_ID[i.t].curb).map(i => [i.x, i.z] as [number, number]));
  }
  addItem(t: string, x: number, z: number, r: number) { this.add(t, x, z, r); this.syncGrass(); }
  private add(t: string, x: number, z: number, r: number) {
    const def = PAVER_BY_ID[t]; if (!def) return;
    const mesh = this.mesh(def);
    mesh.position.set(x, def.h / 2, z); mesh.rotation.y = r ? Math.PI / 2 : 0;
    this.scene.add(mesh); this.items.push({ t, x, z, r, mesh });
  }

  /** هل النقطة فوق بلاطة/رصيف؟ (الحواجز الرفيعة ما تُحسب) */
  covers(x: number, z: number) {
    return this.items.some(i => !PAVER_BY_ID[i.t].curb && Math.abs(i.x - x) < 0.5 && Math.abs(i.z - z) < 0.5);
  }

  /** خلية المتر اللي قدام اللاعب (مركزها نص متر) */
  cellAhead(pos: THREE.Vector3, facing: THREE.Vector3) {
    return { x: Math.floor(pos.x + facing.x * REACH) + 0.5, z: Math.floor(pos.z + facing.z * REACH) + 0.5 };
  }

  place(t: string, pos: THREE.Vector3, facing: THREE.Vector3, cropIn: (x0: number, x1: number, z0: number, z1: number) => boolean): PaverResult {
    const def = PAVER_BY_ID[t]; if (!def) return 'blocked';
    const { x, z } = this.cellAhead(pos, facing);
    if (Math.abs(x) > LIMIT || Math.abs(z) > LIMIT) return 'bounds';
    if (this.world.isBlocked(x, z, 0.3) || this.world.inside(x, z)) return 'blocked';
    if (cropIn(x - 0.5, x + 0.5, z - 0.5, z + 0.5)) return 'crop';
    const r = def.curb ? (Math.abs(facing.x) > Math.abs(facing.z) ? 0 : 1) : 0;   // الحاجز يمتد باتجاه مشي اللاعب
    if (this.items.some(i => !!PAVER_BY_ID[i.t].curb === !!def.curb && Math.abs(i.x - x) < 0.1 && Math.abs(i.z - z) < 0.1 && (!def.curb || i.r === r))) return 'occupied';
    this.add(t, x, z, r);
    return 'ok';
  }

  /** فحص خلية معيّنة (للتحكم الحر): ignore = القطعة اللي نحركها حتى ما تصدم نفسها */
  check(t: string, x: number, z: number, r: number, ignore: PaverItem | null,
    cropIn: (x0: number, x1: number, z0: number, z1: number) => boolean): PaverResult {
    const def = PAVER_BY_ID[t]; if (!def) return 'blocked';
    if (Math.abs(x) > LIMIT || Math.abs(z) > LIMIT) return 'bounds';
    if (this.world.isBlocked(x, z, 0.3) || this.world.inside(x, z)) return 'blocked';
    if (cropIn(x - 0.5, x + 0.5, z - 0.5, z + 0.5)) return 'crop';
    if (this.items.some(i => i !== ignore && !!PAVER_BY_ID[i.t].curb === !!def.curb && Math.abs(i.x - x) < 0.1 && Math.abs(i.z - z) < 0.1 && (!def.curb || i.r === r))) return 'occupied';
    return 'ok';
  }
  private put(mesh: THREE.Mesh, def: PaverDef, x: number, z: number, r: number) {
    mesh.position.set(x, def.h / 2, z); mesh.rotation.y = r ? Math.PI / 2 : 0;
  }
  showMarker(t: string, x: number, z: number, r: number, ok: boolean) {
    const def = PAVER_BY_ID[t];
    this.marker.visible = true; this.marker.position.set(x, def.h + 0.03, z);
    this.marker.scale.set(def.curb ? (r ? 0.3 : 1.05) : 1.04, 1, def.curb ? (r ? 1.05 : 0.3) : 1.04);
    (this.marker.material as THREE.MeshBasicMaterial).color.set(ok ? 0x44ff66 : 0xff4444);
  }
  hideMarker() { this.marker.visible = false; }
  beginGhost(t: string) { this.endGhost(); const m = this.mesh(PAVER_BY_ID[t]); m.castShadow = false; this.scene.add(m); this.ghost = m; }
  setGhost(t: string, x: number, z: number, r: number) { if (this.ghost) this.put(this.ghost, PAVER_BY_ID[t], x, z, r); }
  endGhost() { if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; } this.hideMarker(); }
  moveItem(it: PaverItem, x: number, z: number, r: number) {
    it.x = x; it.z = z; it.r = r; this.put(it.mesh, PAVER_BY_ID[it.t], x, z, r); this.syncGrass();
  }

  pick(ray: THREE.Raycaster): PaverItem | null {
    const hits = ray.intersectObjects(this.items.map(i => i.mesh), false);
    return hits.length ? this.items.find(i => i.mesh === hits[0].object) ?? null : null;
  }
  remove(it: PaverItem) {
    this.scene.remove(it.mesh);
    const k = this.items.indexOf(it); if (k >= 0) this.items.splice(k, 1);
    if (this.armed === it) this.armed = null;
    this.syncGrass();
  }
  serialize(): PaverSave[] { return this.items.map(i => ({ t: i.t, x: i.x, z: i.z, r: i.r })); }
  restore(list: PaverSave[] | undefined) {
    this.batch = true;
    for (const i of [...this.items]) this.remove(i);
    for (const s of list ?? []) if (PAVER_BY_ID[s.t] && Number.isFinite(s.x) && Number.isFinite(s.z)) this.add(s.t, s.x, s.z, s.r ? 1 : 0);
    this.batch = false; this.syncGrass();
  }
}
