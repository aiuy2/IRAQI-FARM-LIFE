import * as THREE from 'three';

/**
 * سارية العلم: تظهر من شراء «بوابة حديد مزخرف» (المستوى 3 بالمتجر) وما فوق.
 * - علم أي دولة من دول العالم (عدا إسرائيل وأمريكا)
 * - أعلام خاصة (صور جاهزة بسارية)
 * - صورة يختارها اللاعب من جهازه
 */

export const FLAG_PRICE_GEMS = 2000;   // شراء ميزة العلم مرة وحدة بالجواهر
export const DEFAULT_FLAG = 'c:IQ';

// ---------- الأعلام الخاصة (صور شفافة جاهزة بسارية ذهبية) ----------
type ArtFlag = { id: string; name: string; file: string; aspect: number; pivot: number; cut: number; h: number };   // cut = بداية القماش بالصورة (نقص السارية المرسومة بالصورة، نبدلها بسارية مجسّمة)
export const ART_FLAGS: ArtFlag[] = [
  { id: 'a:sadr-black', name: 'مقتدى الصدر', file: 'sadr-black', aspect: 0.5898, pivot: 0.1098, cut: 0.126, h: 9.5 },
  { id: 'a:sadr-tayyar', name: 'التيار الصدري', file: 'sadr-tayyar', aspect: 0.9271, pivot: 0.075, cut: 0.092, h: 8 },
  { id: 'a:abbas', name: 'العباس عليه السلام', file: 'abbas', aspect: 0.6671, pivot: 0.0863, cut: 0.108, h: 9.5 },
  { id: 'a:ali', name: 'علي عليه السلام', file: 'ali', aspect: 0.6678, pivot: 0.1039, cut: 0.124, h: 9.5 }
];
const artUrl = (f: string, thumb = false) => `${import.meta.env.BASE_URL}flags/${f}${thumb ? '-t' : ''}.webp`;

// ---------- دول العالم (أعضاء الأمم المتحدة + فلسطين + الفاتيكان) — بدون إسرائيل وأمريكا ----------
const CODES = ('AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB UY UZ VU VE VN YE ZM ZW PS VA').split(' ');
const BLOCKED = new Set(['IL', 'US']);
const NAME_FIX: Record<string, string> = { PS: 'فلسطين', IQ: 'العراق', SA: 'السعودية', AE: 'الإمارات', GB: 'بريطانيا', KR: 'كوريا الجنوبية', KP: 'كوريا الشمالية', CD: 'الكونغو الديمقراطية', CG: 'جمهورية الكونغو', SZ: 'إسواتيني', MK: 'مقدونيا الشمالية', CI: 'ساحل العاج', VA: 'الفاتيكان' };

let dn: Intl.DisplayNames | null = null;
try { dn = new Intl.DisplayNames(['ar'], { type: 'region' }); } catch { dn = null; }
const countryName = (c: string) => NAME_FIX[c] ?? (dn ? (dn.of(c) ?? c) : c);
const emoji = (c: string) => String.fromCodePoint(...[...c].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
const flagUrl = (c: string, w = 640) => `https://flagcdn.com/w${w}/${c.toLowerCase()}.png`;

export type CountryFlag = { id: string; code: string; name: string };
export const COUNTRIES: CountryFlag[] = CODES.filter(c => !BLOCKED.has(c)).map(c => ({ id: `c:${c}`, code: c, name: countryName(c) }))
  .sort((a, b) => a.code === 'IQ' ? -1 : b.code === 'IQ' ? 1 : a.name.localeCompare(b.name, 'ar'));

// ---------- الصورة المخصصة (من جهاز اللاعب) ----------
const CUSTOM_KEY = 'iraqi-farm-life-flag-custom';
export const CUSTOM_ID = 'u:custom';
const loadCustom = (): string | null => { try { return localStorage.getItem(CUSTOM_KEY); } catch { return null; } };
const saveCustom = (url: string | null): boolean => {
  try { if (url) localStorage.setItem(CUSTOM_KEY, url); else localStorage.removeItem(CUSTOM_KEY); return true; } catch { return false; }
};
/** يقرأ الصورة ويصغّرها (حد أقصى 768) ويرجع dataURL */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('read'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('img'));
      img.onload = () => {
        const s = Math.min(1, 768 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        let out = c.toDataURL('image/webp', 0.86);
        if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
        resolve(out);
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

// ---------- السارية ----------
const BANNER_H = 9.5;   // ارتفاع سارية أعلام الدول (مثل الأعلام الخاصة)
// السارية فوق حائط جهة البوابة (z=45)، بنص القطعة الغربية (x=-24، بين الأعمدة): ارتفاع قمة الحائط + تاجه حسب مستواه 0..10
const WALL_TOPS = [1.37, 1.5, 1.67, 1.87, 2.02, 2.22, 2.37, 2.52, 2.72, 2.92, 2.75];
const WALL_X_POLE = -24;
const WALL_Z_POLE = 45;
const FLAG_SCALE = .55;

export class FlagPole {
  readonly group = new THREE.Group();
  private holder = new THREE.Group();       // يلف باتجاه الكاميرا حتى يبقى العلم مقروء
  private poleParts = new THREE.Group();
  private cloth: THREE.Mesh | null = null;
  private clothBase: Float32Array | null = null;
  private clothW = 3.6;
  private art: THREE.Mesh | null = null;
  private artBase: Float32Array | null = null;
  private artW = 1;
  private artStart = 0;     // بداية القماش (نسبة من عرض الصورة) — قبلها السارية ثابتة
  private unlocked = false;
  private wallLv = 0;
  private id = DEFAULT_FLAG;
  private yaw = 0;
  private t = 0;
  private texCache = new Map<string, THREE.Texture>();
  private loader = new THREE.TextureLoader();
  private req = 0;
  private bannerTex: THREE.CanvasTexture | null = null;

  constructor(scene: THREE.Scene) {
    this.loader.setCrossOrigin('anonymous');
    this.group.position.set(WALL_X_POLE, WALL_TOPS[0], WALL_Z_POLE); this.group.visible = false;
    this.group.add(this.holder); scene.add(this.group);
  }

  get flagId() { return this.id; }
  get isUnlocked() { return this.unlocked; }

  setUnlocked(v: boolean) {
    this.unlocked = v; this.group.visible = v;
    if (v) this.apply();
  }
  setWallLevel(n: number) { this.wallLv = Math.max(0, Math.min(WALL_TOPS.length - 1, Math.floor(n) || 0)); }
  setFlag(id: string) { this.id = id; if (this.unlocked) this.apply(); }
  customUrl() { return loadCustom(); }

  private mat(map: THREE.Texture, opts: { alpha?: boolean } = {}) {
    return new THREE.MeshStandardMaterial({
      map, roughness: .85, metalness: 0, side: THREE.DoubleSide,
      emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .14,   // يبقى مقروء بالليل (خفيف حتى تبين ظلال الطيّات)
      alphaTest: opts.alpha ? .4 : 0
    });
  }
  private tex(url: string, onLoad: (t: THREE.Texture) => void, onFail?: () => void) {
    const hit = this.texCache.get(url); if (hit) return onLoad(hit);
    this.loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.texCache.set(url, t); onLoad(t); }, undefined, () => onFail?.());
  }
  private clear() {
    for (const g of [this.holder]) for (const c of [...g.children]) { g.remove(c); c.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); }); }
    this.cloth = null; this.clothBase = null; this.art = null; this.artBase = null;
  }
  private gold() { return new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: .32, metalness: .5, emissive: 0x3a2a05, emissiveIntensity: .3 }); }

  /** سارية ذهبية مجسّمة: قاعدة مدرّجة، حلقات زخرفية، وتاج بالأعلى (ارتفاع H) */
  private buildPole(H: number) {
    const P = new THREE.Group();
    const prof: [number, number][] = [
      [0, 0], [.66, 0], [.66, .16], [.5, .26], [.5, .38], [.36, .54], [.26, .8], [.17, 1.1], [.14, 1.5],
      [.14, 2.2], [.21, 2.2], [.21, 2.34], [.14, 2.34],
      [.14, H - 1.5], [.21, H - 1.5], [.21, H - 1.38], [.14, H - 1.38],
      [.14, H - .85], [.27, H - .78], [.31, H - .6], [.23, H - .38], [.12, H - .2], [.05, H - .08], [0, H]
    ];
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
    P.add(new THREE.Mesh(geo, this.gold()));
    return P;
  }

  private apply() {
    this.clear();
    const my = ++this.req, id = this.id;
    const art = ART_FLAGS.find(a => a.id === id);
    if (art) {
      this.holder.add(this.buildPole(art.h));   // سارية مجسّمة حقيقية بدل المرسومة بالصورة
      this.tex(artUrl(art.file), t => {
        if (my !== this.req) return;
        const h = art.h, w = h * art.aspect, cs = art.cut, wc = w * (1 - cs);
        const geo = new THREE.PlaneGeometry(wc, h, 48, 72);   // شبكة كثيفة حتى تطلع الطيّات ناعمة
        const uv = geo.attributes.uv as THREE.BufferAttribute;   // نقص الصورة: نبدأ من القماش بس
        for (let i = 0; i < uv.count; i++) uv.setX(i, cs + uv.getX(i) * (1 - cs));
        const m = new THREE.Mesh(geo, this.mat(t, { alpha: true }));
        m.position.set(.1 + wc / 2, h / 2, 0);   // القماش ملتصق بالسارية
        this.holder.add(m); this.art = m;
        this.artBase = new Float32Array(geo.attributes.position.array as Float32Array);
        this.artW = wc; this.artStart = 0;
      });
      return;
    }
    // أعلام الدول وصورة اللاعب: نفس تصميم الأعلام الخاصة (قماش متموّج بإطار ذهبي وشراشيب على سارية ذهبية)
    this.holder.add(this.buildPole(BANNER_H), this.tassels(BANNER_H));
    const finish = (t: THREE.Texture) => {
      if (my !== this.req) return;
      const img = t.image as CanvasImageSource & { width: number; height: number };
      const aspect = THREE.MathUtils.clamp((img.width || 3) / (img.height || 2), 1.2, 1.9);
      let w = 5.4, h = w / aspect; if (h > 3.9) { h = 3.9; w = h * aspect; }
      this.addCloth(this.banner(img, aspect), w, h);
    };
    if (id === CUSTOM_ID) {
      const url = loadCustom();
      if (url) return this.tex(url, finish, () => this.fallback(my, 'IQ'));
      return this.fallback(my, 'IQ');
    }
    const code = id.startsWith('c:') ? id.slice(2) : 'IQ';
    this.tex(flagUrl(code), finish, () => this.fallback(my, code));
  }

  /** بدون إنترنت: نرسم إيموجي العلم */
  private fallback(my: number, code: string) {
    if (my !== this.req) return;
    const c = document.createElement('canvas'); c.width = 384; c.height = 256; const g = c.getContext('2d')!;
    g.fillStyle = '#f4f1e6'; g.fillRect(0, 0, 384, 256); g.font = '170px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(emoji(code), 192, 138);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.addCloth(this.banner(c, 1.5), 5.4, 3.6);
  }

  /** يرسم الصورة داخل شكل علم متموّج: طيّات ساتان + إطار ذهبي (مثل الأعلام الخاصة) */
  private banner(img: CanvasImageSource & { width: number; height: number }, aspect: number) {
    const W = 1024, H = Math.round(W / aspect), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d')!, m = 14, a = H * .055;   // m = هامش للإطار ، a = ارتفاع التموّج
    const top = (x: number) => m + a + a * Math.sin(x / W * Math.PI * 2.6);
    const bottom = (x: number) => H - m - a + a * Math.sin(x / W * Math.PI * 2.6 + .5);
    const shape = new Path2D(); shape.moveTo(0, top(0));
    for (let x = 0; x <= W - m; x += 16) shape.lineTo(x, top(x));
    shape.quadraticCurveTo(W - m - H * .09, H * .5, W - m, bottom(W - m));
    for (let x = W - m; x >= 0; x -= 16) shape.lineTo(x, bottom(x));
    shape.closePath();
    g.save(); g.clip(shape);
    // الصورة تملي القماش (قص الزايد بدون تمطيط)
    const k = Math.max(W / (img.width || W), H / (img.height || H)), iw = (img.width || W) * k, ih = (img.height || H) * k;
    g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
    const fold = g.createLinearGradient(0, 0, W, H * .25);
    for (let n = 0; n <= 10; n++) fold.addColorStop(n / 10, n % 2 ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.3)');
    g.fillStyle = fold; g.fillRect(0, 0, W, H);
    g.restore();
    const gold = g.createLinearGradient(0, 0, W, H);
    ['#8a6414', '#ffe38a', '#b8860b', '#fff0a8', '#9a7017'].forEach((col, n) => gold.addColorStop(n / 4, col));
    g.lineJoin = 'round'; g.strokeStyle = gold; g.lineWidth = 24; g.stroke(shape);
    g.strokeStyle = 'rgba(80,50,0,.7)'; g.lineWidth = 4; g.stroke(shape);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    this.bannerTex?.dispose(); this.bannerTex = t;
    return t;
  }

  /** شراشيب ذهبية متدلية من أعلى السارية */
  private tassels(H: number) {
    const g = new THREE.Group(), gold = this.gold();
    for (const [x, len] of [[.24, 1.5], [.42, 2.1]]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, len, 6), gold); cord.position.set(x, H - .9 - len / 2, .14); g.add(cord);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), gold); knot.position.set(x, H - .9 - len, .14); g.add(knot);
      const fringe = new THREE.Mesh(new THREE.ConeGeometry(.15, .5, 10), gold); fringe.position.set(x, H - 1.2 - len, .14); g.add(fringe);
    }
    return g;
  }

  private addCloth(t: THREE.Texture, w: number, h: number) {
    const geo = new THREE.PlaneGeometry(w, h, 48, 32);
    const m = new THREE.Mesh(geo, this.mat(t, { alpha: true }));
    m.position.set(.09 + w / 2, BANNER_H - .75 - h / 2, 0);
    this.holder.add(m); this.cloth = m; this.clothW = w;
    this.clothBase = new Float32Array(geo.attributes.position.array as Float32Array);
  }

  /**
   * موجة قماش واقعية: ثابت عند السارية، والسعة تكبر باتجاه الطرف،
   * مع هبّات ريح، وموجات صغيرة سريعة، وانكماش بالعرض، وارتخاء للأسفل.
   * c = 0 عند السارية .. 1 طرف العلم، L = طول القماش، y = الارتفاع المحلي
   */
  private wave(c: number, L: number, y: number, T: number, out: number[]) {
    if (c <= 0) { out[0] = out[1] = out[2] = 0; return; }
    const ramp = Math.pow(c, 1.35);
    const gust = .78 + .22 * Math.sin(T * .65) + .12 * Math.sin(T * 1.7 + 1.3) + .08 * Math.sin(T * 3.1 + 4);
    const ph = c * L * 1.05 - T * 3.3;
    const yy = y * .42;
    const z = L * .105 * ramp * gust * (
      Math.sin(ph + yy * 1.4) +
      .38 * Math.sin(ph * 2.05 - T * 1.2 + yy * 2.6) +
      .13 * Math.sin(c * L * 4.6 - T * 7.2 + yy * 5)
    );
    out[2] = z;
    out[0] = -.2 * Math.abs(z) * ramp - .02 * L * ramp * (1 - gust * .6);   // انكماش من الطيّات + سحب الريح
    out[1] = -.035 * L * ramp * ramp + .045 * L * ramp * Math.sin(ph * .8 + 1.1 + yy) * gust;  // ارتخاء + رفرفة
  }

  /** تلويح العلم + تدويره نحو الكاميرا */
  update(dt: number, camX: number, camZ: number) {
    if (!this.unlocked) return;
    this.t += dt;
    this.group.position.set(WALL_X_POLE, WALL_TOPS[this.wallLv], WALL_Z_POLE); this.group.scale.setScalar(FLAG_SCALE);
    const want = Math.atan2(camX - this.group.position.x, camZ - this.group.position.z);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 2.5);
    const T = this.t, o = [0, 0, 0];
    // زاوية بسيطة عن الكاميرا حتى تبين الطيّات والعمق، ومعها تمايل خفيف مع الهواء
    this.holder.rotation.y = this.yaw + .12 + .03 * Math.sin(T * .8);
    if (this.cloth && this.clothBase) {
      const pos = this.cloth.geometry.attributes.position as THREE.BufferAttribute, b = this.clothBase, W = this.clothW;
      for (let i = 0; i < pos.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], u = (x + W / 2) / W;   // 0 عند السارية .. 1 طرف العلم
        this.wave(u, W, y, T, o);
        pos.setXYZ(i, x + o[0], y + o[1], o[2]);
      }
      pos.needsUpdate = true; this.cloth.geometry.computeVertexNormals();
    }
    if (this.art && this.artBase) {
      const pos = this.art.geometry.attributes.position as THREE.BufferAttribute, b = this.artBase, W = this.artW, s0 = this.artStart;
      const L = W * (1 - s0);
      for (let i = 0; i < pos.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], u = (x + W / 2) / W;
        const c = THREE.MathUtils.clamp((u - s0) / (1 - s0), 0, 1);
        this.wave(c, L, y, T, o);
        pos.setXYZ(i, x + o[0], y + o[1], o[2]);
      }
      pos.needsUpdate = true; this.art.geometry.computeVertexNormals();
    }
  }
}

// ---------- نافذة الاختيار ----------
let panel: HTMLDivElement | null = null;
/** lock: الميزة بعدها ما مشتراة — الصفحة كلها رمادية وما تشتغل لحد الشراء. buy ترجع رسالة الخطأ أو null إذا تم */
export function openFlagPanel(pole: FlagPole, onPick: (id: string) => void, lock?: { price: string; buy: () => string | null }) {
  panel?.remove();
  const p = panel = document.createElement('div'); p.id = 'flagPanel'; p.dir = 'rtl';
  const cur = () => pole.flagId;
  p.innerHTML = `
    <div class="fl-head"><b>🚩 علم المزرعة</b><button class="fl-close" aria-label="إغلاق">✕</button></div>
    <div class="fl-body">
      <div class="fl-sec">📷 صورتك</div>
      <div class="fl-row">
        <label class="fl-up">📷 اختيار صورة من الجهاز<input type="file" accept="image/*" hidden></label>
        <div class="fl-custom"></div>
      </div>
      <div class="fl-sec">⭐ أعلام خاصة</div>
      <div class="fl-grid fl-art"></div>
      <div class="fl-sec">🌍 أعلام دول العالم</div>
      <input class="fl-search" type="search" placeholder="ابحث عن دولة..." autocomplete="off">
      <div class="fl-grid fl-countries"></div>
    </div>`;
  document.body.appendChild(p);
  const q = <T extends HTMLElement>(s: string) => p.querySelector<T>(s)!;
  const mark = () => p.querySelectorAll<HTMLElement>('.fl-card').forEach(c => c.classList.toggle('on', c.dataset.id === cur()));
  const pick = (id: string) => { onPick(id); mark(); };
  const card = (id: string, label: string, img: string, fallbackEmoji = '🚩') => {
    const b = document.createElement('button'); b.className = 'fl-card'; b.dataset.id = id;
    const im = document.createElement('img'); im.src = img; im.loading = 'lazy'; im.alt = '';
    im.onerror = () => { const s = document.createElement('span'); s.textContent = fallbackEmoji; s.className = 'fl-emoji'; im.replaceWith(s); };
    const l = document.createElement('small'); l.textContent = label; b.append(im, l);
    b.addEventListener('click', () => pick(id)); return b;
  };
  const art = q('.fl-art'); for (const a of ART_FLAGS) art.append(card(a.id, a.name, artUrl(a.file, true)));
  const list = q('.fl-countries');
  const fill = (f: string) => {
    list.textContent = ''; const s = f.trim();
    for (const c of COUNTRIES) if (!s || c.name.includes(s) || c.code.toLowerCase() === s.toLowerCase()) list.append(card(c.id, c.name, flagUrl(c.code, 80), emoji(c.code)));
    mark();
  };
  fill(''); q<HTMLInputElement>('.fl-search').addEventListener('input', e => fill((e.target as HTMLInputElement).value));
  const custom = q('.fl-custom');
  const showCustom = () => {
    custom.textContent = ''; const u = pole.customUrl(); if (!u) { custom.textContent = 'ما اخترت صورة بعد'; return; }
    custom.append(card(CUSTOM_ID, 'صورتي', u));
    const del = document.createElement('button'); del.className = 'fl-del'; del.textContent = '🗑️ حذف';
    del.addEventListener('click', () => { saveCustom(null); if (cur() === CUSTOM_ID) pick(DEFAULT_FLAG); showCustom(); mark(); });
    custom.append(del); mark();
  };
  showCustom();
  q<HTMLInputElement>('input[type=file]').addEventListener('change', async e => {
    const inp = e.target as HTMLInputElement, f = inp.files?.[0]; inp.value = ''; if (!f) return;
    try {
      const url = await readImage(f);
      if (!saveCustom(url)) { custom.textContent = '⚠ ما كدرت أحفظ الصورة (مساحة الجهاز)'; return; }
      pick(CUSTOM_ID); showCustom();
    } catch { custom.textContent = '⚠ ما كدرت أقرأ هاي الصورة'; }
  });
  q('.fl-close').addEventListener('click', () => { p.remove(); panel = null; });
  mark();
  if (!lock) return;
  const body = q('.fl-body'), content = document.createElement('div'); content.className = 'fl-locked';
  content.append(...body.childNodes); content.setAttribute('inert', ''); body.append(content);
  const bar = document.createElement('div'); bar.className = 'fl-buy';
  const note = document.createElement('small'); note.textContent = '🔒 افتح ميزة العلم حتى تختار علم أو صورة';
  const btn = document.createElement('button'), label = `فتح العلم — ${lock.price} 💎`; btn.textContent = label;
  let armed = 0;
  btn.addEventListener('click', () => {
    if (Date.now() - armed > 4000) { armed = Date.now(); btn.textContent = `اضغط مرة ثانية للتأكيد (${lock.price} 💎)`; setTimeout(() => { btn.textContent = label; }, 4000); return; }
    armed = 0;
    const err = lock.buy();
    if (err) { note.textContent = err; btn.textContent = label; return; }
    content.classList.remove('fl-locked'); content.removeAttribute('inert'); bar.remove(); mark();
  });
  bar.append(note, btn); p.append(bar);
}
