import * as THREE from 'three';
import { SEASON_DAYS, DAY_FRAC_SUMMER, DAY_FRAC_WINTER } from '../config';
import { HOUSE_POS } from '../world';
import { houseHalf } from './houseModels';
import { houseRot } from './houseRot';

// ============================================================
//  الجو والطقس: مواسم تلقائية (صيف/شتاء) + ليل ونهار + شمس وقمر ونجوم + غيوم + ضباب + ثلج خفيف (بالشتاء بس)
// ============================================================

export type WeatherType = 'clear' | 'cloudy' | 'fog' | 'snow';
export type Quality = 'low' | 'medium' | 'high';

export interface WeatherDef {
  name: string; icon: string;
  cloud: number;      // تغطية الغيوم 0..1
  fogNear: number; fogFar: number;
  snow: number;       // شدة الثلج 0..1
  wind: number;       // م/ث تقريباً
  dark: number;       // تعتيم الضوء
  temp: number;       // فرق الحرارة عن الجو الصافي
}

export const WEATHER: Record<WeatherType, WeatherDef> = {
  clear:  { name: 'صافي',       icon: '☀️',  cloud: 0.06, fogNear: 60, fogFar: 175, snow: 0,    wind: 1.2, dark: 0,    temp: 0 },
  cloudy: { name: 'غائم',       icon: '☁️',  cloud: 0.62, fogNear: 45, fogFar: 145, snow: 0,    wind: 2.6, dark: 0.25, temp: -2 },
  fog:    { name: 'ضباب',       icon: '🌫️', cloud: 0.4,  fogNear: 3,  fogFar: 42,  snow: 0,    wind: 0.4, dark: 0.2,  temp: -3 },
  snow:   { name: 'ثلج خفيف',   icon: '🌨️', cloud: 0.78, fogNear: 35, fogFar: 120, snow: 0.33, wind: 1.6, dark: 0.3,  temp: -8 }
};

// ============================================================
//  المواسم: تلقائية 100% (صيف ثم شتاء ثم صيف...) حسب رقم اليوم — اللاعب ما يختار شي
// ============================================================
export interface SeasonInfo { winter: number; isWinter: boolean; name: string; icon: string; dayFrac: number; }
/** winter: 0 = صيف كامل ... 1 = شتاء كامل. الانتقال بين الموسمين تدريجي (حوالي يومين) حتى ما يصير قفز بالجو. */
export function seasonAt(day: number, time: number): SeasonInfo {
  const H = 0.2;                                   // نصف عرض الانتقال (بوحدة موسم)
  const t = (day - 1 + time) / SEASON_DAYS;
  let c = (((t + H) % 2) + 2) % 2;                 // 0..1 صيف، 1..2 شتاء (اليوم 1 يبدأ صيف كامل)
  if (c < H) c += 2;
  const winter = sstep(1 - H, 1 + H, c) * (1 - sstep(2 - H, 2 + H, c));
  const isWinter = winter > 0.5;
  return { winter, isWinter, name: isWinter ? 'شتاء' : 'صيف', icon: isWinter ? '❄️' : '☀️', dayFrac: lerp(DAY_FRAC_SUMMER, DAY_FRAC_WINTER, winter) };
}

export const QUALITY_NAMES: Record<Quality, string> = { low: 'خفيف', medium: 'متوسط', high: 'عالي' };
export const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high'];
const QKEY = 'iraqi-farm-quality';
export function getQuality(): Quality {
  try { const q = localStorage.getItem(QKEY); if (q === 'low' || q === 'medium' || q === 'high') return q; } catch { /* ignore */ }
  // أول مرة: نختار الجودة حسب الجهاز (الموبايل ما يتحمل "عالي" افتراضياً)
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (!mobile) return 'high';
  const weak = (nav.deviceMemory ?? 4) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 6;
  return weak ? 'low' : 'medium';
}
export function setQuality(q: Quality) { try { localStorage.setItem(QKEY, q); } catch { /* ignore */ } }

export type WeatherSave = { mode: string; cur: string; snow: number };

// الانتقالات الطبيعية بين الأحوال (احتمالات) — صيف: صافي/غائم بس. شتاء: صافي/غائم/ضباب/ثلج خفيف
const NEXT_SUMMER: Record<WeatherType, [WeatherType, number][]> = {
  clear:  [['clear', 0.5], ['cloudy', 0.5]],
  cloudy: [['clear', 0.7], ['cloudy', 0.3]],
  fog:    [['clear', 0.6], ['cloudy', 0.4]],
  snow:   [['cloudy', 0.7], ['clear', 0.3]]
};
const NEXT_WINTER: Record<WeatherType, [WeatherType, number][]> = {
  clear:  [['clear', 0.2], ['cloudy', 0.55], ['fog', 0.25]],
  cloudy: [['clear', 0.35], ['cloudy', 0.15], ['snow', 0.4], ['fog', 0.1]],
  fog:    [['clear', 0.5], ['cloudy', 0.4], ['snow', 0.1]],
  snow:   [['cloudy', 0.5], ['clear', 0.3], ['snow', 0.2]]
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- مولّد ضجيج ناعم (قابل للتكرار) ----------
function makeNoiseTexture() {
  const N = 256, G = 16;
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const grids = [new Float32Array(G * G), new Float32Array(G * G)];
  for (const g of grids) for (let i = 0; i < g.length; i++) g[i] = rnd();
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = x / N * G, gy = y / N * G;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    let fx = gx - x0, fy = gy - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const xa = x0 % G, xb = (x0 + 1) % G, ya = y0 % G, yb = (y0 + 1) % G;
    const i = (y * N + x) * 4;
    for (let c = 0; c < 2; c++) {
      const g = grids[c];
      const v = lerp(lerp(g[ya * G + xa], g[ya * G + xb], fx), lerp(g[yb * G + xa], g[yb * G + xb], fx), fy);
      data[i + c] = Math.round(v * 255);
    }
    data[i + 2] = 128; data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

function radialTexture(stops: [number, string][], size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function moonTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#dcd9cf'; g.fillRect(0, 0, S, S);
  let seed = 99;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // بحار القمر (البقع الغامقة)
  for (let i = 0; i < 26; i++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 34;
    g.fillStyle = `rgba(110,110,118,${0.12 + rnd() * 0.2})`;
    g.beginPath(); g.ellipse(x, y, r, r * (0.55 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  // فوّهات
  for (let i = 0; i < 160; i++) {
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 5;
    g.strokeStyle = `rgba(90,90,96,${0.25 + rnd() * 0.3})`; g.lineWidth = 0.8;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- الشيدرات ----------
const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGlow; uniform vec3 uSunDir; uniform float uGlowAmt;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHor, uTop, pow(h, 0.5));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uGlow * (pow(sd, 5.0) * 0.45 + pow(sd, 48.0) * 0.55) * uGlowAmt;
  col = mix(col, uHor, smoothstep(0.02, -0.12, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CLOUD_VS = `varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CLOUD_FS = `
uniform sampler2D uNoise; uniform vec2 uOff; uniform float uCover; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHaze; uniform vec3 uCam; uniform vec2 uSunXZ;
varying vec3 vWP;
float fbm(vec2 p){
  float s = texture2D(uNoise, p).r * 0.5;
  s += texture2D(uNoise, p * 2.07 + vec2(0.31, 0.17)).g * 0.25;
  s += texture2D(uNoise, p * 4.13 + vec2(0.71, 0.53)).r * 0.125;
  s += texture2D(uNoise, p * 8.3 + vec2(0.13, 0.91)).g * 0.0625;
  return s / 0.9375;
}
void main(){
  vec2 q = vWP.xz * 0.0035 + uOff;
  float d = fbm(q);
  float thr = mix(0.80, 0.28, uCover);
  float dens = smoothstep(thr, thr + 0.22, d);
  if (dens < 0.003) discard;
  float dl = fbm(q + uSunXZ * 0.018);
  float thick = smoothstep(thr, thr + 0.45, d);
  float inShade = clamp((dl - d) * 6.0, 0.0, 1.0);
  vec3 col = mix(uLit, uShade, clamp(thick * 0.55 + inShade * 0.6, 0.0, 1.0));
  float dist = length(vWP.xz - uCam.xz);
  col = mix(col, uHaze, smoothstep(60.0, 270.0, dist) * 0.6);
  float fade = 1.0 - smoothstep(90.0, 272.0, dist);
  gl_FragColor = vec4(col, dens * fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MOON_VS = `varying vec3 vN; varying vec2 vUv; void main(){ vN = normal; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MOON_FS = `
uniform sampler2D uMap; uniform vec3 uL; uniform float uOpacity;
varying vec3 vN; varying vec2 vUv;
void main(){
  vec3 n = normalize(vN);
  float lit = smoothstep(-0.03, 0.2, dot(n, normalize(uL)));
  vec3 tex = texture2D(uMap, vUv).rgb;
  vec3 col = tex * (0.035 + lit * 1.5);
  gl_FragColor = vec4(col, uOpacity * (0.3 + 0.7 * lit));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SNOW_VS = `
attribute vec4 aRand;
uniform float uTime; uniform vec3 uCenter; uniform vec3 uWind; uniform vec3 uBox; uniform float uSize; uniform float uScale;
varying float vA;
void main(){
  vec3 lo = uCenter - uBox * 0.5;
  vec3 p = aRand.xyz * uBox;
  float sp = 0.9 + aRand.w * 1.4;
  p.y -= uTime * sp;
  p.xz += uWind.xz * uTime * (0.6 + aRand.w * 0.6);
  p.x += sin(uTime * 0.7 + aRand.x * 40.0) * 0.35;
  p.z += cos(uTime * 0.6 + aRand.z * 40.0) * 0.35;
  p = lo + mod(p - lo, uBox);
  vec3 f = (p - lo) / uBox;
  float edge = smoothstep(0.0, 0.1, f.y) * smoothstep(1.0, 0.9, f.y) * smoothstep(0.0, 0.08, f.x) * smoothstep(1.0, 0.92, f.x) * smoothstep(0.0, 0.08, f.z) * smoothstep(1.0, 0.92, f.z);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.1);
  gl_PointSize = clamp(uSize * (0.6 + aRand.w * 0.8) * uScale / depth, 1.4, 16.0);
  vA = edge * (p.y < 0.0 ? 0.0 : 1.0) * smoothstep(0.6, 2.2, depth);
  gl_Position = projectionMatrix * mv;
}`;
const SNOW_FS = `
uniform vec3 uTint; uniform float uOpacity;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d) * vA * uOpacity;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uTint, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SNOW_MAX = 3500;

// ألوان ثابتة
const col = (h: number) => new THREE.Color(h);
const C = {
  topNight: col(0x050914), topDay: col(0x4a8fdc), topTwi: col(0x2f4a86),
  horNight: col(0x0d1630), horDay: col(0xaed4ee), horTwi: col(0xff9a5c),
  greyNight: col(0x141a26), greyDay: col(0x9aa3ad),
  fogNight: col(0x1b2230), fogDay: col(0xc6cdd4),
  hemiSkyNight: col(0x2a3a6a), hemiSkyDay: col(0xddeaff),
  hemiGrNight: col(0x16161c), hemiGrDay: col(0x786044),
  sunWhite: col(0xfff6e6), sunOrange: col(0xffa45e), moonLight: col(0x9db4ff),
  glowDay: col(0xfff0c8), glowTwi: col(0xff8a42),
  cloudNight: col(0x151b2e), cloudMoon: col(0x3c486a), cloudDay: col(0xffffff), cloudTwi: col(0xffb98f), cloudShadeTint: col(0x3a4350),
  tintNight: col(0x8fa3d1), tintDay: col(0xffffff)
};

export class Atmosphere {
  cur: WeatherType = 'clear';
  tempC = 10;
  lampK = 0;   // 0..1 مستوى الظلمة اللي تشغّل أعمدة الإنارة (ليل / ضباب / ثلج قوي)
  icon = '☀️';
  houseLevel = 0;   // يحدّثه main.ts كل فريم: 0 = ماكو بيت. نستخدمه حتى ما يتراكم الثلج على أرضية البيت من داخل

  private p = { cloud: 0.06, fogNear: 60, fogFar: 175, snow: 0, wind: 1.2, dark: 0, temp: 0 };
  private nextChange = 80;
  season: SeasonInfo = seasonAt(1, 0.3);
  private snowCover = 0;
  private clockT = 0;
  private scanT = 0;
  private texel = 0.03;

  private sunDir = new THREE.Vector3(0, 1, 0);
  private moonDir = new THREE.Vector3(0, -1, 0);
  private lightDir = new THREE.Vector3(0, 1, 0);
  private tv1 = new THREE.Vector3(); private tv2 = new THREE.Vector3(); private tv3 = new THREE.Vector3();
  private top = new THREE.Color(); private hor = new THREE.Color(); private grey = new THREE.Color(); private fogC = new THREE.Color();
  private tc = new THREE.Color(); private tc2 = new THREE.Color();

  private snowU = { value: 0 };
  private houseU = { value: new THREE.Vector4(1, -1, 1, -1) };   // حدود داخل البيت (minX, maxX, minZ, maxZ) — فاضي إذا ماكو بيت
  private skyMat: THREE.ShaderMaterial; private dome: THREE.Mesh;
  private sunGlow: THREE.Sprite; private sunCore: THREE.Sprite;
  private moon: THREE.Mesh; private moonMat: THREE.ShaderMaterial;
  private starsGroup = new THREE.Group(); private stars: THREE.Points;
  private cloudMat: THREE.ShaderMaterial; private clouds: THREE.Mesh; private cloudOff = new THREE.Vector2(0.31, 0.62);
  private snowPts: THREE.Points; private snowMat: THREE.ShaderMaterial;

  constructor(
    private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private renderer: THREE.WebGLRenderer,
    private hemi: THREE.HemisphereLight, private sun: THREE.DirectionalLight, readonly quality: Quality
  ) {
    const noise = makeNoiseTexture();

    // القبة (السماء)
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uGlowAmt: { value: 0 } },
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(250, 24, 14), this.skyMat);
    this.dome.renderOrder = -1000; this.dome.frustumCulled = false; this.dome.userData.noShadow = true;
    scene.add(this.dome);

    // النجوم
    const SN = 1600, pos = new Float32Array(SN * 3), colr = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * r * 235; pos[i * 3 + 1] = u * 235; pos[i * 3 + 2] = Math.sin(th) * r * 235;
      const b = 0.25 + Math.pow(Math.random(), 3) * 0.75, warm = Math.random();
      colr[i * 3] = b * (0.85 + warm * 0.15); colr[i * 3 + 1] = b * 0.92; colr[i * 3 + 2] = b * (1.0 - warm * 0.2);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({
      size: 2.4, sizeAttenuation: false, vertexColors: true, map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']], 32),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, opacity: 0
    }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -990;
    this.starsGroup.add(this.stars); this.starsGroup.rotation.x = 0.6; this.starsGroup.userData.noShadow = true;
    scene.add(this.starsGroup);

    // الشمس
    const glowTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']], 256);
    const coreTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.62, 'rgba(255,255,255,1)'], [0.7, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']], 128);
    const spriteMat = (map: THREE.Texture) => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.sunGlow = new THREE.Sprite(spriteMat(glowTex)); this.sunGlow.renderOrder = -985; this.sunGlow.frustumCulled = false;
    this.sunCore = new THREE.Sprite(spriteMat(coreTex)); this.sunCore.renderOrder = -984; this.sunCore.frustumCulled = false;
    scene.add(this.sunGlow, this.sunCore);

    // القمر (بأطوار)
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: moonTexture() }, uL: { value: new THREE.Vector3(0, 0, 1) }, uOpacity: { value: 1 } },
      vertexShader: MOON_VS, fragmentShader: MOON_FS, transparent: true, depthWrite: false, fog: false
    });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 16), this.moonMat);
    this.moon.renderOrder = -983; this.moon.frustumCulled = false; this.moon.userData.noShadow = true;
    scene.add(this.moon);

    // الغيوم
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: noise }, uOff: { value: this.cloudOff }, uCover: { value: 0.1 },
        uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.6, 0.6, 0.65) }, uHaze: { value: new THREE.Color() },
        uCam: { value: new THREE.Vector3() }, uSunXZ: { value: new THREE.Vector2(0, 0) }
      },
      vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
    const cg = new THREE.CircleGeometry(275, 40); cg.rotateX(-Math.PI / 2);
    this.clouds = new THREE.Mesh(cg, this.cloudMat);
    this.clouds.position.y = 85; this.clouds.renderOrder = -980; this.clouds.frustumCulled = false; this.clouds.userData.noShadow = true;
    scene.add(this.clouds);

    // الثلج المتساقط (GPU)
    const sGeo = new THREE.BufferGeometry();
    const rr = new Float32Array(SNOW_MAX * 4);
    for (let i = 0; i < rr.length; i++) rr[i] = Math.random();
    sGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SNOW_MAX * 3), 3));
    sGeo.setAttribute('aRand', new THREE.BufferAttribute(rr, 4));
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(42, 24, 42) },
        uSize: { value: 0.03 }, uScale: { value: 1000 }, uTint: { value: new THREE.Color(1, 1, 1) }, uOpacity: { value: 0.9 }
      },
      vertexShader: SNOW_VS, fragmentShader: SNOW_FS, transparent: true, depthWrite: false, fog: false
    });
    this.snowPts = new THREE.Points(sGeo, this.snowMat);
    this.snowPts.frustumCulled = false; this.snowPts.visible = false; this.snowPts.userData.noShadow = true;
    scene.add(this.snowPts);

    // الظلال
    scene.add(sun.target);
    if (quality !== 'low') {
      const S = quality === 'high' ? 2048 : 1024, E = quality === 'high' ? 30 : 22;
      sun.castShadow = true;
      sun.shadow.mapSize.set(S, S);
      const sc = sun.shadow.camera; sc.left = -E; sc.right = E; sc.top = E; sc.bottom = -E; sc.near = 1; sc.far = 230; sc.updateProjectionMatrix();
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
      this.texel = (2 * E) / S;
    }
    this.scan();
  }

  // ---------- الثلج على الأسطح: نعدّل شيدر المواد القياسية مرة وحدة ----------
  private patch(m: THREE.Material) {
    const sm = m as THREE.MeshStandardMaterial;
    if (!sm.isMeshStandardMaterial || sm.transparent || sm.userData.snowPatched) return;
    sm.userData.snowPatched = true;
    const prevCompile = sm.onBeforeCompile, prevKey = sm.customProgramCacheKey;   // نحافظ على شيدر المادة الأصلي (مثل ريح الأشجار) ونضيف الثلج فوقه
    sm.onBeforeCompile = (shader: any, renderer: any) => {
      prevCompile.call(sm, shader, renderer);
      shader.uniforms.uSnow = this.snowU;
      shader.uniforms.uHouse = this.houseU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSnN;\nvarying vec3 vSnP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSnN = normalize(mat3(modelMatrix) * objectNormal);\n  vSnP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uSnow; uniform vec4 uHouse; varying vec3 vSnN; varying vec3 vSnP;
float snH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snH(i), snH(i + vec2(1.0, 0.0)), f.x), mix(snH(i + vec2(0.0, 1.0)), snH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (uSnow > 0.001) {
    float sUp = smoothstep(0.30, 0.80, normalize(vSnN).y);
    float sn = snN(vSnP.xz * 0.55) * 0.6 + snN(vSnP.xz * 2.3) * 0.4;
    float cov = clamp((uSnow * 1.55 + sn - 1.0) * 5.0, 0.0, 1.0) * sUp;
    // داخل البيت (تحت السقف) ماكو ثلج أبداً
    float inRoom = step(uHouse.x, vSnP.x) * step(vSnP.x, uHouse.y) * step(uHouse.z, vSnP.z) * step(vSnP.z, uHouse.w) * step(vSnP.y, 2.9);
    cov *= 1.0 - inRoom;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.92), cov * 0.94);
  }`);
    };
    sm.customProgramCacheKey = () => 'snowpatch|' + prevKey.call(sm);
    sm.needsUpdate = true;
  }

  /** يمرّ على كل المجسمات: يفعّل الثلج على موادها والظلال (يُستدعى تلقائياً كل نصف ثانية) */
  scan() {
    const shadows = this.quality !== 'low';
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mats) this.patch(mt);
      if (!shadows || m.userData.noShadow || m.userData.shadowSet) return;
      m.userData.shadowSet = true;
      const m0 = mats[0] as THREE.Material & { isMeshBasicMaterial?: boolean };
      const flat = m.geometry.type === 'PlaneGeometry' || m.geometry.type === 'CircleGeometry';
      m.receiveShadow = !m0.isMeshBasicMaterial;
      m.castShadow = !m0.isMeshBasicMaterial && !flat && !(m as THREE.InstancedMesh).isInstancedMesh && !m0.transparent;
    });
  }

  // ---------- الطقس تلقائي بالكامل (حسب الموسم) ----------
  get label() { return WEATHER[this.cur].name; }
  get snow() { return this.snowCover; }   // تغطية الثلج على الأرض 0..1

  serialize(): WeatherSave { return { mode: 'auto', cur: this.cur, snow: Math.round(this.snowCover * 1000) / 1000 }; }
  restore(d?: Partial<WeatherSave>) {
    if (!d) return;
    // حفظ قديم: الثلج المتوسط والقوي انحذفوا، صاروا ثلج خفيف
    const cur = d.cur === 'snow1' || d.cur === 'snow2' || d.cur === 'snow3' ? 'snow' : d.cur;
    if (cur && cur in WEATHER) this.cur = cur as WeatherType;
    if (typeof d.snow === 'number') this.snowCover = clamp(d.snow, 0, 1);
    const t = WEATHER[this.cur];
    Object.assign(this.p, { cloud: t.cloud, fogNear: t.fogNear, fogFar: t.fogFar, snow: t.snow, wind: t.wind, dark: t.dark, temp: t.temp });
  }

  private pickNext(time: number): WeatherType {
    const table = this.season.isWinter ? NEXT_WINTER : NEXT_SUMMER;
    const sunrise = 0.5 - this.season.dayFrac / 2;      // وقت الشروق (من اليوم): الضباب أكثر وگت الفجر
    const dawn = time > sunrise - 0.03 && time < sunrise + 0.12;
    const opts = table[this.cur].map(([w, pr]) => [w, w === 'fog' && dawn ? pr + 0.35 : pr] as [WeatherType, number]);
    let sum = 0; for (const o of opts) sum += o[1];
    let r = Math.random() * sum;
    for (const [w, pr] of opts) { r -= pr; if (r <= 0) return w; }
    return opts[0][0];
  }

  // ---------- التحديث كل فريم ----------
  update(dt: number, time: number, day: number, player: THREE.Vector3, indoors: boolean) {
    this.clockT += dt;

    // 0) الموسم (تلقائي) + مقياس الوقت الشمسي: النهار أطول من الليل بكل المواسم
    const season = this.season = seasonAt(day, time);
    const dayFrac = season.dayFrac;
    const off = Math.sin(Math.PI * (dayFrac - 0.5));   // يرفع مسار الشمس: يطوّل النهار ويقصّر الليل
    const solar = (time - 0.25) * Math.PI * 2;          // زاوية الساعة (0.25 = الساعة 06:00)

    // 1) الطقس التلقائي والانتقال الناعم
    // ثلج وضباب بالشتاء بس: إذا دخل الصيف والطقس ثلج/ضباب نحوله لغائم
    if (!season.isWinter && (this.cur === 'snow' || this.cur === 'fog')) this.cur = 'cloudy';
    this.nextChange -= dt;
    if (this.nextChange <= 0) { this.cur = this.pickNext(time); this.nextChange = 70 + Math.random() * 130; }
    const t = WEATHER[this.cur], p = this.p;
    const k = Math.min(1, dt * 0.12), ks = Math.min(1, dt * 0.18);
    p.cloud += (t.cloud - p.cloud) * k; p.fogNear += (t.fogNear - p.fogNear) * k; p.fogFar += (t.fogFar - p.fogFar) * k;
    p.snow += (t.snow - p.snow) * ks; p.wind += (t.wind - p.wind) * k; p.dark += (t.dark - p.dark) * k; p.temp += (t.temp - p.temp) * k;

    // 2) الشمس والقمر
    const a = solar;
    this.sunDir.set(Math.cos(a), (Math.sin(a) + off) / (1 + off), -0.3).normalize();
    const sunY = this.sunDir.y;
    const ph = ((0.5 + (day - 1 + time) / 29.53) % 1) * Math.PI * 2;   // 0 محاق ... π بدر
    const illum = (1 - Math.cos(ph)) / 2;
    const ma = a + ph;
    this.moonDir.set(Math.cos(ma), (Math.sin(ma) + off * Math.cos(ph)) / (1 + off), -0.3).normalize();
    const moonY = this.moonDir.y;

    const cover = p.cloud, dark = p.dark;
    const fogness = clamp(1 - (p.fogFar - 40) / 110, 0, 1);
    const dayK = sstep(-0.1, 0.3, sunY);
    this.lampK = clamp((1 - sstep(0.02, 0.3, sunY)) + dark * 1.2, 0, 1);
    let twi = Math.max(0, 1 - Math.abs(sunY - 0.03) / 0.3); twi = twi * twi * (3 - 2 * twi);

    // 3) ألوان السماء والضباب
    const top = this.top.copy(C.topNight).lerp(C.topDay, dayK).lerp(C.topTwi, twi * 0.7 * (1 - cover * 0.7));
    const hor = this.hor.copy(C.horNight).lerp(C.horDay, dayK).lerp(C.horTwi, twi * 0.85 * (1 - cover * 0.65) * (1 - fogness * 0.7));
    const grey = this.grey.copy(C.greyNight).lerp(C.greyDay, dayK).multiplyScalar(1 - dark * 0.35);
    top.lerp(grey, cover * 0.85); hor.lerp(grey, cover * 0.75);
    const fogC = this.fogC.copy(C.fogNight).lerp(C.fogDay, dayK).lerp(C.horTwi, twi * 0.12).multiplyScalar(1 - dark * 0.2);
    top.lerp(fogC, fogness * 0.8); hor.lerp(fogC, fogness * 0.92);

    const su = this.skyMat.uniforms;
    su.uTop.value.copy(top); su.uHor.value.copy(hor);
    su.uGlow.value.copy(C.glowDay).lerp(C.glowTwi, twi);
    su.uSunDir.value.copy(this.sunDir);
    su.uGlowAmt.value = (0.4 + twi * 1.1) * (1 - cover * 0.85) * (1 - fogness) * sstep(-0.2, 0.0, sunY);
    this.dome.position.copy(this.camera.position);

    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(hor); fog.near = p.fogNear; fog.far = p.fogFar;
    (this.scene.background as THREE.Color).copy(hor);

    // 4) الإضاءة (شمس بالنهار، قمر بالليل)
    const hs = this.tc.copy(C.hemiSkyNight).lerp(C.hemiSkyDay, dayK).lerp(grey, cover * 0.45);
    this.hemi.color.copy(hs);
    this.hemi.groundColor.copy(C.hemiGrNight).lerp(C.hemiGrDay, dayK);
    this.hemi.intensity = (lerp(0.55, 2.0, dayK) + 0.14 * illum * (1 - dayK) + this.snowCover * 0.25 * dayK) * (1 + cover * 0.12);

    const sunI = 2.1 * sstep(-0.06, 0.28, sunY) * (1 - 0.78 * cover) * (1 - 0.5 * fogness);
    const moonI = 0.6 * (0.25 + 0.75 * illum) * sstep(-0.06, 0.25, moonY) * (1 - 0.6 * cover);
    if (sunY > -0.06) {
      this.sun.color.copy(C.sunWhite).lerp(C.sunOrange, twi * (1 - cover * 0.7)); this.sun.intensity = sunI; this.lightDir.copy(this.sunDir);
    } else {
      this.sun.color.copy(C.moonLight); this.sun.intensity = moonI; this.lightDir.copy(this.moonDir);
    }
    // مكان الضوء يتبع اللاعب (مع تثبيت على شبكة الظل حتى ما تهتز)
    const L = this.lightDir, tgt = this.tv3.set(player.x, 0, player.z);
    if (this.quality !== 'low') {
      const r = this.tv1.set(0, 1, 0).cross(L); if (r.lengthSq() < 1e-6) r.set(1, 0, 0); r.normalize();
      const u = this.tv2.copy(L).cross(r).normalize();
      const sx = Math.round(tgt.dot(r) / this.texel) * this.texel, sy = Math.round(tgt.dot(u) / this.texel) * this.texel, sz = tgt.dot(L);
      tgt.set(0, 0, 0).addScaledVector(r, sx).addScaledVector(u, sy).addScaledVector(L, sz);
    }
    this.sun.target.position.copy(tgt); this.sun.target.updateMatrixWorld();
    this.sun.position.copy(tgt).addScaledVector(L, 90);

    // 5) الشمس والقمر والنجوم بالسماء
    const cam = this.camera.position;
    const sunVis = sstep(-0.1, 0.02, sunY) * (1 - cover * 0.92) * (1 - fogness);
    this.sunGlow.position.copy(cam).addScaledVector(this.sunDir, 215);
    this.sunCore.position.copy(cam).addScaledVector(this.sunDir, 214);
    this.sunGlow.scale.setScalar(130 * (1 + twi * 0.7)); this.sunCore.scale.setScalar(22);
    (this.sunGlow.material as THREE.SpriteMaterial).color.copy(C.glowDay).lerp(C.glowTwi, twi);
    (this.sunGlow.material as THREE.SpriteMaterial).opacity = sunVis * 0.85;
    (this.sunCore.material as THREE.SpriteMaterial).color.copy(C.sunWhite).lerp(C.sunOrange, twi * 0.6);
    (this.sunCore.material as THREE.SpriteMaterial).opacity = sunVis;
    this.sunGlow.visible = this.sunCore.visible = sunVis > 0.01;

    const moonVis = sstep(-0.1, 0.05, moonY) * (1 - cover * 0.9) * (1 - fogness * 0.9) * (1 - dayK * 0.55);
    this.moon.position.copy(cam).addScaledVector(this.moonDir, 205);
    this.moon.lookAt(cam);
    this.moonMat.uniforms.uL.value.set(Math.sin(ph), 0, -Math.cos(ph));
    this.moonMat.uniforms.uOpacity.value = moonVis;
    this.moon.visible = false;   // الليل محذوف

    this.starsGroup.position.copy(cam);
    this.stars.rotation.y = (day - 1 + time) * Math.PI * 2;
    const starVis = (1 - sstep(-0.18, 0.02, sunY)) * (1 - cover) * (1 - fogness);
    (this.stars.material as THREE.PointsMaterial).opacity = starVis * (0.85 + 0.15 * Math.sin(this.clockT * 2.3));
    this.starsGroup.visible = starVis > 0.01;

    // 6) الغيوم
    this.cloudOff.x += p.wind * 0.012 * dt; this.cloudOff.y += p.wind * 0.004 * dt;
    this.clouds.position.set(cam.x, 85, cam.z);
    const cu = this.cloudMat.uniforms;
    cu.uCover.value = cover;
    const lit = this.tc2.copy(C.cloudNight).lerp(C.cloudMoon, illum * sstep(0, 0.3, moonY)).lerp(C.cloudDay, dayK).lerp(C.cloudTwi, twi * 0.75 * (1 - cover * 0.5));
    lit.multiplyScalar(1 - dark * 0.45);
    cu.uLit.value.copy(lit);
    cu.uShade.value.copy(lit).multiplyScalar(0.55 - dark * 0.1).lerp(C.cloudShadeTint, 0.2 * dayK);
    cu.uHaze.value.copy(hor);
    cu.uCam.value.copy(cam);
    cu.uSunXZ.value.set(this.sunDir.x, this.sunDir.z);

    // 7) الثلج: تساقط + تراكم + ذوبان
    const n = p.snow > 0.02 ? Math.floor(SNOW_MAX * Math.pow(p.snow, 1.3)) : 0;
    this.snowPts.visible = n > 0 && !indoors;
    this.snowPts.geometry.setDrawRange(0, n);
    const sm = this.snowMat.uniforms;
    sm.uTime.value = this.clockT;
    sm.uCenter.value.set(player.x, 9, player.z);
    sm.uWind.value.set(p.wind * 0.6, 0, p.wind * 0.2);
    sm.uScale.value = this.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    sm.uOpacity.value = Math.min(1, 0.55 + p.snow * 0.4);
    sm.uTint.value.copy(C.tintNight).lerp(C.tintDay, dayK);
    if (p.snow > 0.05) {
      const cap = 0.45 + 0.55 * p.snow;
      if (this.snowCover < cap) this.snowCover = Math.min(cap, this.snowCover + dt * 0.012 * p.snow);
    } else {
      this.snowCover = Math.max(0, this.snowCover - dt * (0.002 + 0.006 * dayK * (1 - cover * 0.7) + (season.isWinter ? 0 : 0.02)));   // بالصيف يذوب بسرعة
    }
    this.snowU.value = this.snowCover;
    if (this.houseLevel >= 1) {
      const hx = HOUSE_POS.x, hz = HOUSE_POS.z;
      const a = houseHalf(this.houseLevel) + .2, odd = houseRot.r % 2 === 1, ex = odd ? 3.2 : a, ez = odd ? a : 3.2;
      this.houseU.value.set(hx - ex, hx + ex, hz - ez, hz + ez);
    } else this.houseU.value.set(1, -1, 1, -1);

    // 8) للواجهة: الحرارة والأيقونة
    const w = season.winter;
    this.tempC = Math.round(lerp(lerp(29, 4, w), lerp(41, 16, w), dayK) + p.temp);   // صيف حار / شتاء بارد
    if (this.cur === 'clear') {
      if (sunY < -0.05) this.icon = illum > 0.85 ? '🌕' : illum > 0.55 ? (ph < Math.PI ? '🌔' : '🌖') : illum > 0.3 ? (ph < Math.PI ? '🌓' : '🌗') : illum > 0.12 ? (ph < Math.PI ? '🌒' : '🌘') : '🌑';
      else this.icon = twi > 0.6 ? '🌅' : '☀️';
    } else this.icon = sunY < -0.05 && this.cur === 'cloudy' ? '☁️' : WEATHER[this.cur].icon;

    // 9) مسح دوري للمجسمات الجديدة
    this.scanT += dt;
    if (this.scanT > 2) { this.scanT = 0; this.scan(); }   // مسح المشهد كامل مكلف: كل ثانيتين بدل نص ثانية
  }
}
