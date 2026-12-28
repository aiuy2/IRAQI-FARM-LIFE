import { WALL_BLOCKS, WALL_LV, WALL_MAX, wallCount, wallFlagLv, wallThumb, startPeek, peekCamera } from './wall';
import * as THREE from 'three';
import './style.css';
import { createWorld, PUMP_POS, WELL_POS, TANK_POS, MARKET_POS, HOUSE_POS, type PlaceKind } from './world';
import { houseToWorld, houseToLocal } from './systems/houseRot';
import { createPlayer } from './player';
import { initWardrobe } from './systems/wardrobe';
import { initLevels, track } from './systems/levels';
import { loadGame, saveGame, visiting, endVisit, type SaveData } from './systems/save';
import { FarmSystems, type Crop } from './systems/farm';
import { setFoliageLight } from './systems/trees';
import { HouseUpgrade } from './systems/houseUpgrade';
import { FlagPole, openFlagPanel, FLAG_PRICE_GEMS, DEFAULT_FLAG } from './systems/flag';
import { initStore, type ShopRow, type PaverShop } from './store';
import { initSocial } from './systems/social';
import { buyOnWhatsApp, watchGems } from './systems/gemshop';
import { initAds } from './systems/ads';
import { initProfile, titleText } from './systems/profile';
import { initAudio } from './systems/audio';
import { Pavers, PAVERS, PAVER_BY_ID, PAVER_REFUND, paverThumb, PAVER_LIMIT, type PaverItem, type PaverResult } from './systems/pavers';
import { Hunting, TOWER } from './systems/hunting';
import { createWorker, WORKER_PRICE_GEMS, HELPER_PRICE_GEMS, type WorkerOps } from './systems/worker';
import { towerThumb } from './systems/towerLevels';
import { snapshot, snapshotModel } from './systems/thumbs';
import { animalReady } from './systems/animals';
import { cowReady } from './systems/cow';
import { createHut, HUT_PRICES, hutInGems, hutArea } from './systems/hut';
import { Atmosphere, QUALITY_NAMES, QUALITY_ORDER, getQuality, setQuality } from './systems/weather';
import {
  CROPS, CROP_ORDER, CROP_BY_NAME, REFUND_RATE, type CropType, START_MONEY, TANK_TIERS, PUMP_TIERS,
  PUMP_COST_PER_LITRE, WATER_USE_MULT, DAY_SECONDS, HOUSE_NAMES, HOUSE_COSTS, HOUSE_HOURS, DRIP_COST, DRIP_TANK_FACTOR, ESTATE, ESTATE_KINDS, PEN_KINDS, ANIMAL_TYPES, COIN_ANIMALS, ANIMAL_CARE, PRODUCE_HOURS, FEED_DRAIN_HOURS, type EstateKind,
  PLANT_FREE_LIMIT, PLANT_GEM_COST, PALM_GEM_COST, CITRUS_GEM_COST, TREE_GEM_COST, limitGroupOf,
  START_GEMS, DAILY_GEMS, BOOST_BONUS, BOOST_MINUTES, BOOST_COST, SPEED_COST_PER_LEVEL, FILL_TANK_COSTS, GEM_PACKS, GEM_TOPUPS
} from './config';

// ---------- المشهد ----------
const host = document.querySelector<HTMLDivElement>('#game')!;
const scene = new THREE.Scene();
const quality = getQuality();   // خفيف / متوسط / عالي (من القائمة)
scene.background = new THREE.Color(0x9cc9df);
scene.fog = new THREE.Fog(0x9cc9df, 55, 150);
let outside = false;
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 340);
// إذا فشل إنشاء WebGL (ذاكرة الكرت ممتلئة أو تبويب عالق) نعيد المحاولة بإعدادات أخف بدل ما تنهار اللعبة
const makeRenderer = () => {
  const tries: THREE.WebGLRendererParameters[] = [
    { antialias: quality !== 'low', powerPreference: 'high-performance' },
    { antialias: false, powerPreference: 'default' },
    { antialias: false, powerPreference: 'low-power', precision: 'mediump' }
  ];
  let err: unknown;
  for (const o of tries) { try { return new THREE.WebGLRenderer(o); } catch (e) { err = e; } }
  throw err;
};
const renderer = makeRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1));
if (visiting) renderer.setPixelRatio(Math.min(devicePixelRatio, 2.5));   // الزيارة: دقة عالية حتى يشوف براحته   // دقة أقل = أسرع بكثير عند الاقتراب من الأشجار
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality !== 'low';
renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
if (quality !== 'low') { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
// إذا الموبايل سحب ذاكرة الكرت (هذا سبب "توقف اللعبة")، نحفظ ونعيد التحميل تلقائياً بدل ما تتجمد
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); try { save(false); } catch { /* ignore */ } });
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());

const hemi = new THREE.HemisphereLight(0xddeeff, 0x786044, 2.0);
const sun = new THREE.DirectionalLight(0xffedc7, 2.0);
sun.position.set(-25, 45, 20);
scene.add(hemi, sun);

const world = createWorld(scene);
const flagPole = new FlagPole(scene);   // سارية العلم (تنفتح من باب المستوى 3)
const player = createPlayer(scene);
initWardrobe(player);
const farm = new FarmSystems(scene, world);
const pavers = new Pavers(scene, world);
farm.paved = (x, z) => pavers.covers(x, z) || world.onTrack(x, z);   // ممنوع الزراعة على الأرصفة
// وضع التحكم الحر بالأرصفة (وضع جديدة أو نقل قطعة موجودة)
type PaverEdit = { kind: 'new' | 'move'; t: string; item: PaverItem | null; x: number; z: number; r: number;
  ox: number; oz: number; or: number; ok: boolean; dx: number; dz: number; armDel: boolean };
let pe: PaverEdit | null = null;

// ---------- الحالة والتحميل ----------
const saved = loadGame();
let levels: ReturnType<typeof initLevels> | undefined;
const hut = createHut(scene, saved.hut);
{ const paved0 = farm.paved; farm.paved = (x, z) => paved0!(x, z) || hut.covers(x, z, 0.3); }
const clampLv = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
const tankLv0 = clampLv(saved.tankLevel, TANK_TIERS.length - 1);
// الكهرباء والإنارة انحذفت: نرجع للاعب فلوس أعمدة الإنارة اللي اشتراها (40,000 للعمود)
const legacyRefund = (Array.isArray(saved.poles) ? saved.poles.length : 0) * 40000;
const state = {
  money: (saved.money ?? START_MONEY) + legacyRefund,
  gems: Math.max(0, Math.floor(Number(saved.gems ?? START_GEMS)) || 0),   // جواهر المزرعة 💎
  boostEnds: Number(saved.boostEnds) || 0,   // نهاية بونص البيع
  towerOwned: saved.towerOwned ?? (Number(saved.estateMax?.tower) || Number(saved.estate?.tower) || 0) > 0,
  usedTopupGifts: (Array.isArray(saved.usedTopupGifts) ? saved.usedTopupGifts : []) as string[],
  tankLevel: tankLv0,
  tankColor: (typeof saved.tankColor === 'number' ? saved.tankColor : null) as number | null,
  pumpLevel: clampLv(saved.pumpLevel, PUMP_TIERS.length - 1),
  tank: Math.min(TANK_TIERS[tankLv0].cap, saved.waterLitres ?? 0),
  pumpOn: false,
  dripOwned: saved.dripOwned ?? false,
  dripOn: (saved.dripOwned ?? false) && (saved.dripOn ?? true),
  time: (typeof saved.time === 'number' && saved.time >= 0.3 && saved.time < 0.7) ? saved.time : 0.3,   // ما فيه ليل: اليوم نهار بس (07:12 → 16:48)
  day: saved.day ?? 1,
  selected: 'tomato' as CropType,
  estate: Object.fromEntries(ESTATE_KINDS.map(k => [k, k === 'wall' ? 1000 + wallCount(Number(saved.estate?.wall)) : clampLv(saved.estate?.[k], ESTATE[k].tiers.length - 1)])) as Record<EstateKind, number>,   // تطوير السوق/البوابة/الحائط
  estateMax: Object.fromEntries(ESTATE_KINDS.map(k => [k, k === 'wall' ? 1000 + wallCount(Number(saved.estate?.wall)) : Math.max(clampLv(saved.estate?.[k], ESTATE[k].tiers.length - 1), clampLv(saved.estateMax?.[k], ESTATE[k].tiers.length - 1))])) as Record<EstateKind, number>,   // أعلى مستوى اشتراه اللاعب (يقدر يرجع لأي مستوى أقل منه)
  flag: (typeof saved.flag === 'string' && saved.flag ? saved.flag : DEFAULT_FLAG) as string,   // العلم المختار
  flagOwned: saved.flagOwned === true || (!!visiting && saved.flagOwned === undefined && Number(saved.estateMax?.gate) >= 2),
  paverSel: null as string | null,   // آخر رصيف اشتراه اللاعب (زر «قطعة ثانية»)
  inventory: { ...Object.fromEntries(CROP_ORDER.map(t => [t, 0])), ...Object.fromEntries(Object.entries(saved.inventory ?? {}).filter(([k, v]) => CROPS[k] && Number.isFinite(v))) } as Record<CropType, number>
};
for (const k of PEN_KINDS) state.estate[k] = Math.max(state.estate[k], state.estateMax[k]);   // الحظائر: ترجع لأعلى مستوى اشتراه (ما اكو نزول لمستوى أقل)
// السوق انحذف: نرجّع للاعب كل الفلوس اللي دفعها عليه (مرة وحدة)
const marketRefund = ESTATE.market.tiers.slice(1, state.estateMax.market + 1).reduce((n, t) => n + t.cost, 0);
state.money += marketRefund; state.estate.market = state.estateMax.market = 0;
// 🚚 موقف الشاحنة الثابت على الممر (قبل نهاية المزرعة)
const TRUCK_STOP_Z = -24;
let buildEndsAt = Number(saved.buildEndsAt) || 0;
const tankCap = () => TANK_TIERS[state.tankLevel].cap;
world.setHouseLevel(saved.houseLevel ?? (saved.houseBuilt ? 1 : 0));
world.setHouseRot(saved.houseRot ?? 0);   // قبل الأماكن: الحدود تعتمد على الاتجاه
world.setPlaces(saved.marketV === 5 ? saved.places : (saved.places ? { house: saved.places.house, well: saved.places.well } : undefined));   // مكان السوق القديم يُتجاهل مرة وحدة
if (saved.marketName) world.setMarketName(saved.marketName);
const ANIMAL_DEFAULTS: Record<string, string> = { chicken: 'دجاج', goat: 'ماعز', cow: 'بقرة' };
const animalNames: Record<string, string> = { ...ANIMAL_DEFAULTS };
for (const k of Object.keys(ANIMAL_DEFAULTS)) { const v = saved.animalNames?.[k]; if (typeof v === 'string' && v.trim()) animalNames[k] = v.trim().slice(0, 20); }
world.setPenRots(saved.penRot);
// عدد الحيوانات بكل حظيرة (محفوظ)
const animalCount: Record<string, number> = { chicken: 0, goat: 0, cow: 0 };
for (const a of ANIMAL_TYPES) { const v = Number(saved.animals?.[a.id]); if (Number.isFinite(v) && v > 0) animalCount[a.id] = Math.floor(v); }
const animalGems: Record<string, number> = { chicken: 0, goat: 0, cow: 0 };
for (const a of ANIMAL_TYPES) animalGems[a.id] = Math.min(animalCount[a.id], Math.max(0, Math.floor(Number(saved.animalGems?.[a.id]) || 0)));
// الحيوانات الزايدة عن السعة الجديدة تنشال وترجع فلوسها (المشترى بالجواهر يرجع جواهر)
for (const a of ANIMAL_TYPES) {
  const extra = animalCount[a.id] - (a.caps[state.estate[a.pen] - 1] ?? 0);
  if (visiting || state.estate[a.pen] < 1 || extra <= 0) continue;
  const g = Math.min(extra, animalGems[a.id]);
  state.gems += g * a.gemPrice; state.money += (extra - g) * a.oldPrice;
  animalGems[a.id] -= g; animalCount[a.id] -= extra;
}
world.setAnimals(animalCount);
// منتجات الحيوانات (بيض/حليب) بالمخزن لحد ما تنباع بالشاحنة
const produce: Record<string, number> = { egg: 0, goatMilk: 0, cowMilk: 0 };
for (const k of Object.keys(produce)) { const v = Number(saved.produce?.[k]); if (Number.isFinite(v) && v > 0) produce[k] = Math.floor(v); }
// علف كل نوع: وقت جاهزية الإنتاج (ms حقيقي) وعدد القطع اللي راح تنتج
const care: Record<string, { readyAt: number; pending: number; feed: number; feedAt: number }> = {};
let lastCareTick = Date.now();
for (const a of ANIMAL_TYPES) {
  const c = saved.care?.[a.id];
  const pend = Math.max(0, Math.floor(Number(c?.pending)) || 0);
  care[a.id] = { readyAt: Number(c?.readyAt) || 0, pending: pend, feed: Number.isFinite(Number(c?.feed)) && c?.feed !== undefined ? Math.max(0, Math.min(1, Number(c.feed))) : (pend > 0 ? 1 : 0), feedAt: Number(c?.feedAt) || Date.now() };
}
const upgrade = new HouseUpgrade(scene);
upgrade.setLevel(world.houseLevel, world.houseGroup);
// أعلى مستوى بيت يملكه اللاعب (المعروض ممكن يكون أقل إذا رجع لبيت قديم)
let houseMax = Math.max(Number(saved.houseMax) || 0, world.houseLevel);
farm.restore(saved.crops);
pavers.restore(saved.pavers);
if (saved.player) player.position.set(saved.player[0], 0, saved.player[2]);
world.setTankStyle(state.tankColor);
world.setTankLevel(state.tankLevel);
world.setTankFraction(state.tank / tankCap());
world.setPumpOn(false);
farm.setDrip(state.dripOn);
// ---------- تأثير أدوات الزراعة (كل أداة تشتغل بمجرد شرائها) ----------
const tool = {
  irrigateRadius: () => 5,
  waterFactor: () => 1,
  harvestRadius: () => 4,
  yieldMult: () => 1,
  sellRange: () => 9,
  sellBonus: () => (Date.now() < state.boostEnds ? BOOST_BONUS : 0),
  refundRate: () => REFUND_RATE
};

// ---------- 👷 العامل: يحصد ويسقي ويطعم الحيوانات (بدون تشغيل المضخة) ----------
const farmCrops = () => farm['crops'] as Crop[];
const penFeedCost = (id: string) => {
  const a = ANIMAL_TYPES.find(t => t.id === id)!, n = animalCount[id], cr = care[id], cfg = ANIMAL_CARE[a.id];
  if (a.id === 'chicken') return cr.pending > 0 ? 0 : cfg.feedCost * n;
  return Math.ceil(cfg.feedCost * n * (1 - feedLevel(id)) / 10) * 10;
};
const workerOps: WorkerOps = {
  ripe: () => farmCrops().filter(c => c.fruit >= 1 && !CROPS[c.type].decor).map(c => ({ x: c.x, z: c.z })),
  thirsty: () => state.tank < 1 ? [] : farmCrops().filter(c => (1 - c.water) * CROPS[c.type].litres >= 1).map(c => ({ x: c.x, z: c.z })),
  harvestAt(x, z) {
    const got = farm.harvest(new THREE.Vector3(x, 0, z), 2.8), ym = tool.yieldMult(), parts: string[] = [];
    for (const t of CROP_ORDER) { const raw = got[t]; if (raw) { const n = Math.max(raw, Math.round(raw * ym)); state.inventory[t] += n; parts.push(`${n} ${CROPS[t].product}`); } }
    if (!parts.length) return null;
    save(false); return `حصد ${parts.join('، ')} 🧺`;
  },
  waterAt(x, z) {
    const wf = tool.waterFactor() * WATER_USE_MULT, r = farm.irrigate(new THREE.Vector3(x, 0, z), 2.8, state.tank / wf);
    if (!r.count) return null;
    state.tank = Math.max(0, state.tank - Math.round(r.litres * wf)); world.setTankFraction(state.tank / tankCap());
    return `سقى ${r.count} نبات 💧`;
  },
  penTask() {
    const now = Date.now();
    for (const a of ANIMAL_TYPES) if (animalCount[a.id] > 0 && care[a.id].pending > 0 && now >= care[a.id].readyAt) return { pen: a.pen, kind: 'collect' as const };
    for (const a of ANIMAL_TYPES) {
      const n = animalCount[a.id], cr = care[a.id]; if (n < 1) continue;
      const need = a.id === 'chicken' ? cr.pending === 0 : (cr.pending === 0 || feedLevel(a.id) < 0.5);
      if (need && state.money >= penFeedCost(a.id)) return { pen: a.pen, kind: 'feed' as const };
    }
    return null;
  },
  penSpot: pen => world.penSpot(pen),
  doPen(pen, kind, x, z) {
    const a = penAnimal(pen); if (!a) return null;
    const n = animalCount[a.id], cr = care[a.id], cfg = ANIMAL_CARE[a.id]; if (n < 1) return null;
    if (kind === 'collect') {
      if (cr.pending < 1 || Date.now() < cr.readyAt) return null;
      const k = cr.pending; produce[cfg.produce] += k; cr.pending = 0; track('collect', true); save(false); updateHud();
      return `استلم ${k} ${cfg.unit} ${cfg.emoji}`;
    }
    const cost = penFeedCost(a.id);
    if (state.money < cost) return null;
    state.money -= cost;
    if (a.id !== 'chicken') { cr.feed = 1; cr.feedAt = Date.now(); }
    if (cr.pending === 0) { cr.pending = n; cr.readyAt = Date.now() + PRODUCE_HOURS * 3600000; }
    world.feedPen(pen, x, z); track('feed', true); save(false); updateHud();
    return `طعم ${animalNames[a.id]} ${a.id === 'chicken' ? '🌾' : '🌿'}${cost ? ` (دفع ${fmt(cost)})` : ''}`;
  },
  blocked: (x, z, fx, fz) => (world.isBlocked(x, z, 0.4) && !world.isBlocked(fx, fz, 0.4)) || farm.blockedAt(x, z, fx, fz) || (hut.covers(x, z, 0.3) && !hut.covers(fx, fz, 0.3)),
  say: t => message(t, 4200),
  money: () => state.money,
  pay: n => { if (state.money < n) return false; state.money -= n; updateHud(); return true; }
};
const worker = createWorker(scene, workerOps, saved.worker);
const shaghool = createWorker(scene, workerOps, saved.worker, true);
worker.setPartner(shaghool); shaghool.setPartner(worker);
worker.setBuyHelperHandler(() => {
  if (!worker.owned || shaghool.owned) return false;
  if (state.gems < HELPER_PRICE_GEMS) { message(`شاغول سعره ${fmt(HELPER_PRICE_GEMS)} جوهرة 💎 وعندك ${fmt(state.gems)} بس.`, 4500); return false; }
  state.gems -= HELPER_PRICE_GEMS; shaghool.hire(); worker.welcome(); save(false); updateHud();
  const r = world.getPlaces().rest; player.position.set(r[0] + 3.2, 0, r[1] + 3.2);
  message('👨‍🌾 وصل شاغول ابن عمة العامل!', 4500); return true;
});
world.setRestOwned(worker.owned);
world.onRestMove((x, z) => { worker.moveTo(x, z); shaghool.moveTo(x, z); });
/** يدور أقرب مكان فاضي (بدون مباني أو محاصيل) للاعب حتى تنبني الاستراحة عليه */
function placeRestFree() {
  const px = player.position.x, pz = player.position.z; let best: [number, number] | null = null, bd = Infinity;
  for (let x = -42; x <= 42; x += 3) for (let z = -42; z <= 42; z += 3) {
    const c = world.clampTarget('rest', x, z); if (c.x !== x || c.z !== z) continue;
    const d = Math.hypot(x - px, z - pz); if (d >= bd || d < 5) continue;
    if (world.placeCheck('rest', x, z, (a, b, c2, d2) => farm.anyIn(a, b, c2, d2)).ok) { bd = d; best = [x, z]; }
  }
  if (best) world.setPosition('rest', best[0], best[1]);
}
setTimeout(() => {   // بعد ما تتهيأ الحظائر والمباني: إذا مكان الاستراحة محفوظ وصالح نخليه، وإلا ندوّر مكان فاضي
  if (!worker.owned) return;
  const sp = saved.places?.rest;
  if (!sp || !world.placeCheck('rest', sp[0], sp[1], (a, b, c2, d2) => farm.anyIn(a, b, c2, d2)).ok) { placeRestFree(); save(false); }
}, 0);
worker.setGotoHandler(() => { const r = world.getPlaces().rest; player.position.set(r[0] + 3.2, 0, r[1] + 3.2); message('وصلت لاستراحة العامل 🛖', 3000); });
worker.setBuyHandler(() => {
  if (worker.owned) return false;
  if (state.gems < WORKER_PRICE_GEMS) { message(`العامل سعره ${fmt(WORKER_PRICE_GEMS)} جوهرة 💎 وعندك ${fmt(state.gems)} بس. اشحن جواهر من المتجر.`, 4500); return false; }
  state.gems -= WORKER_PRICE_GEMS; world.setRestOwned(true); placeRestFree(); worker.hire(); save(false); updateHud(); return true;
});
document.querySelector('[data-store="worker"]')?.addEventListener('click', () => { $('#store').classList.add('hidden'); worker.openCard(state.gems); });
farm.mods.growth = 1;
farm.mods.treeRegrow = 1;
const atm = new Atmosphere(scene, camera, renderer, hemi, sun, quality);
atm.restore(saved.weather);
let penSignsReady = false;   // لوحات العدد فوق الحظائر (تتفعل بعد تعريف penCap)
const applyEstate = (k: EstateKind) => {
  world.setEstate(k, state.estate[k]);
  if (penSignsReady) refreshPenSigns();
  if (k === 'gate') { flagPole.setFlag(state.flag); flagPole.setUnlocked(state.flagOwned); }
};
ESTATE_KINDS.forEach(applyEstate);
world.relayoutPens();   // أبعاد الحظائر الموحّدة بعد ما تنبني كلها
atm.scan();

// ---------- واجهة ----------
const $ = (id: string) => document.querySelector<HTMLElement>(id)!;
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const COIN = '<i class="coin"></i>';   // العملة الصفراء (بدل كتابة د.ع) بكل اللعبة
const GEM = '<i class="gem"></i>';     // جواهر المزرعة 💎 (العملة الثانية)
/** إضافة جواهر مع تأثير بصري (نبضة + رقم يطلع) */
function addGems(n: number) {
  if (n <= 0) return;
  state.gems += n; updateHud();
  const pill = $('#gems'); pill.classList.remove('pulse'); void pill.offsetWidth; pill.classList.add('pulse');
  const r = pill.getBoundingClientRect();
  const f = document.createElement('div'); f.className = 'gem-float'; f.innerHTML = `+${fmt(n)}${GEM}`;
  f.style.left = `${r.left + r.width / 2 - 20}px`; f.style.top = `${r.bottom + 2}px`;
  document.body.appendChild(f); setTimeout(() => f.remove(), 1700);
}
let msgTimer = 0;
/** كل رسالة تختفي لحالها بعد ثواني (حسب طولها). ms اختياري لتحديد المدة يدوياً */
let curMsg = '';
function message(text: string, ms?: number) {
  const el = $('#message'); curMsg = text; clearTimeout(msgTimer);
  // "د.ع" بالرسائل تتحول لعملة صفراء
  el.innerHTML = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/ ?د\.ع/g, ' ' + COIN);
  const t = ms ?? Math.min(6500, Math.max(2500, 1500 + text.length * 55));
  if (text) msgTimer = window.setTimeout(() => { if (curMsg === text) { el.textContent = ''; curMsg = ''; } }, t);
}
/** مدى ظهور اسم النبتة وزر التعديل: ما يطلع وانت ماشي على الرصيف، فقط لمن تنزل منه وتقرّب من النبتة */
const PLANT_REACH = 2.0;
function plantReach() { return world.onPaver(player.position.x, player.position.z) ? 0 : PLANT_REACH; }

// ---------- برج القنص 🎯 (يتبنى بالمزرعة؛ السلاح يطلع فقط لمن اللاعب يصعد لفوق) ----------
{ const tp = world.getPlaces().tower; TOWER.x = tp[0]; TOWER.z = tp[1]; }   // مكان البرج المحفوظ (اللاعب ينقله من قائمة النقل)
const hunt = new Hunting({
  scene, camera, world, player, visiting: !!visiting,
  getMoney: () => state.money, setMoney: v => { state.money = v; updateHud(); },
  message, fmt,
  canUse: () => !player.sleeping && !mv && !pm && !pe && $('#store').classList.contains('hidden') && $('#plantMenu').classList.contains('hidden') && $('#moveBar').classList.contains('hidden'),
  onChange: () => { save(false); updateHud(); },
  setLook: (a, p) => { cameraAngle = a; cameraPitch = p; },
  stopAuto: () => { autoOn = false; },
  saved: saved.hunt
});
world.onTowerMove((x, z) => { if (state.towerOwned) hunt.setTowerPos(x, z); });
const TOWER_PRICE = 100000;
function setTowerOwned(v: boolean) {
  state.towerOwned = v; world.setTowerOwned(v);
  const p = world.getPlaces().tower; hunt.setTowerPos(v ? p[0] : 9999, v ? p[1] : 9999);   // غير مشترى: ينشال من المزرعة
}
world.onTowerLevel(lv => hunt.setLevel(lv));
setTowerOwned(state.towerOwned);

function updateHud() {
  $('#money').innerHTML = `${COIN}<b class="cur-n">${fmt(state.money)}</b>`;
  $('#gems').innerHTML = `${GEM}<b class="cur-n">${fmt(state.gems)}${Date.now() < state.boostEnds ? ' 📈' : ''}</b><b class="gem-plus">+</b>`;
  world.setTankLabel(state.tank, tankCap(), state.pumpOn);   // عداد الماء صار فوق الخزان بالعالم
  const seasonText = `${atm.season.icon} ${atm.season.name}`, seasonEl = $('#season');
  if (seasonEl.textContent !== seasonText) {   // يطلع بس من يتغير الموسم، ويختفي بعد ثواني
    seasonEl.textContent = seasonText;
    seasonEl.classList.remove('show'); void seasonEl.offsetWidth; seasonEl.classList.add('show');
  }
  document.querySelector<HTMLButtonElement>('[data-action="quality"]')!.textContent = `🎨 الرسوميات: ${QUALITY_NAMES[quality]}`;
  $('#house').textContent = buildEndsAt ? `🔨 مستوى ${houseMax + 1} · باقي ${timeLeft()}` : '';   // اسم البيت انشال من الشاشة (يبين بس وقت الترقية)
  const buildBtn = document.querySelector<HTMLButtonElement>('[data-action="build"]')!;
  const cost = HOUSE_COSTS[houseMax] ?? 0;
  buildBtn.textContent = buildEndsAt ? `🔨 باقي ${timeLeft()}` : cost ? `🏠 ${world.houseLevel ? 'تطوير' : 'بناء'} (${fmt(cost)})` : '🏠 البيت مكتمل';
  buildBtn.classList.toggle('hidden', !buildEndsAt && !cost);   // البيت المكتمل ما يطلع بالقائمة
  const pumpBtn = document.querySelector<HTMLButtonElement>('[data-action="water"]')!;
  pumpBtn.textContent = state.pumpOn ? '⏹ إيقاف المضخة' : '💧 تشغيل المضخة';
  document.querySelector<HTMLButtonElement>('[data-action="drip"]')!.textContent = !state.dripOwned ? `💦 شراء منظومة التنقيط (${fmt(DRIP_COST)})` : state.dripOn ? '💦 التنقيط التلقائي: شغّال ✅' : '💦 التنقيط التلقائي: متوقف ⏸';
  document.querySelectorAll<HTMLButtonElement>('[data-crop]').forEach(b =>
    b.classList.toggle('selected', b.dataset.crop === state.selected));
  $('#seedBtn').textContent = CROPS[state.selected].icon;
  const free = $('#plantMenu').classList.contains('hidden') && $('#moveBar').classList.contains('hidden') && $('#store').classList.contains('hidden') && !player.sleeping && !pe;
  $('#editBtn').classList.toggle('hidden', !(free && farm.nearestCrop(player.position, plantReach())));
  const pd = state.paverSel ? PAVER_BY_ID[state.paverSel] : null;
  $('#paverBar').classList.toggle('hidden', !(pd && free));
  if (pd) $('#paverMore').textContent = `🔲 قطعة ثانية: ${pd.name} (${fmt(pd.price)})`;
  const doorBtn = $('#doorBtn');
  doorBtn.classList.add('hidden'); // الباب أوتوماتيكي
  // أزرار الحظيرة: تطلع لمن توكف قرب حظيرة مبنية
  const np = (!visiting && free && !mv && !pm) ? world.nearPen(player.position.x, player.position.z) : null;
  const pa = np ? penAnimal(np) : undefined;
  const penBox = $('#penBox');
  if (!visiting) {   // عداد العلف (ماعز وبقر): يخلص مع الوقت، والإنتاج يتوقف إذا فضى
    const nowC = Date.now(), dtC = Math.min(nowC - lastCareTick, 5000); lastCareTick = nowC;
    for (const a2 of ANIMAL_TYPES) {
      if (a2.id === 'chicken') continue;
      const c2 = care[a2.id], lv2 = feedLevel(a2.id);
      if (c2.pending > 0 && nowC < c2.readyAt && lv2 <= 0) c2.readyAt += dtC;
      else if (c2.pending === 0 && animalCount[a2.id] > 0 && lv2 > 0) { c2.pending = animalCount[a2.id]; c2.readyAt = nowC + PRODUCE_HOURS * 3600000; }
    }
  }
  { const nowP = Date.now(), pc: Record<string, number> = {};   // المنتج الجاهز يظهر بالحظيرة مباشرة (بيض / سطل حليب)
    for (const a2 of ANIMAL_TYPES) { const c2 = care[a2.id]; pc[a2.pen] = !visiting && c2.pending > 0 && nowP >= c2.readyAt ? c2.pending : 0; }
    world.setPenProduce(pc); }
  { const pf: Record<string, number> = {};   // عداد العلف فوق جملون الماعز والبقر
    for (const a2 of ANIMAL_TYPES) if (a2.id !== 'chicken') pf[a2.pen] = !visiting && animalCount[a2.id] > 0 ? feedLevel(a2.id) : -1;
    world.setPenFeed(pf); }
  if (np && pa) {
    const cfg = ANIMAL_CARE[pa.id], cr = care[pa.id], n = animalCount[pa.id], now = Date.now();
    const ready = cr.pending > 0 && now >= cr.readyAt;
    const bc = $('#penCollect'), bf = $('#penFeed'), st = $('#penStatus');
    bc.classList.toggle('hidden', !ready); bc.textContent = `${cfg.emoji} ${cfg.collectBtn} (${cr.pending})`;
    const isCh = pa.id === 'chicken', lvl = isCh ? 1 : feedLevel(pa.id), feedCostNow = isCh ? (cr.pending > 0 ? 0 : cfg.feedCost * n) : Math.ceil(cfg.feedCost * n * (1 - lvl) / 10) * 10;
    bf.classList.toggle('hidden', !(n > 0 && (isCh || lvl < 0.98)));   // الدجاج: اعلف بأي وقت · الماعز والبقر: إذا العداد مو ممتلي
    bf.textContent = `${isCh ? '🌾' : '🌿'} ${cfg.feedBtn}${feedCostNow ? ` — ${fmt(feedCostNow)}` : ''}`;
    $('#penMeter').classList.add('hidden');   // العداد انتقل فوق الجملون بالعالم
    st.classList.toggle('hidden', n !== 0); st.textContent = `${pa.emoji} الحظيرة فاضية — اشتر ${pa.name} من المتجر`;   // انشال نص «يجهز بعد…» نهائياً
    penBox.classList.remove('hidden'); penBox.dataset.pen = np;
  } else penBox.classList.add('hidden');
  const n = farm.nearest(player.position, plantReach());
  $('#hint').textContent = n
    ? CROPS[n.type].decor ? `${CROPS[n.type].icon} ${plantName(n.type)} · للزينة 🌸` : `${CROPS[n.type].icon} ${plantName(n.type)} · ${n.fruit >= 1 ? 'ناضج — اضغط حصاد' : n.growth < 1 ? `نمو ${Math.round(n.growth * 100)}%` : `الثمر ${Math.round(n.fruit * 100)}%`} · ماء ${Math.round(n.water * 100)}%${n.water < 0.12 ? ' ⚠ عطشان' : ''}`
    : '';
}

// ---------- متجر المضخة والماي (خزانات + مضخات) ----------
const TANK_ICONS = ['🛢️', '🏗️', '🏗️', '🏭'];
const waterShop = {
  money: () => state.money,
  getStyle: () => ({ color: state.tankColor }),
  setStyle(color: number | null) {
    state.tankColor = color;
    world.setTankStyle(color); save(false);
    message(color == null ? 'رجع الخزان لشكله الأصلي.' : 'تم تغيير لون الخزان 🎨');
  },
  rows(): ShopRow[] {
    const rows: ShopRow[] = [];
    TANK_TIERS.forEach((t, i) => rows.push({
      id: `tank:${i}`, name: t.name, emoji: TANK_ICONS[i], bg: ['#5c8fb8', '#3b7bb8', '#2f64a8', '#244f8f'][i],
      desc: i === 0 ? 'الخزان الأساسي' : `خزان أطول وأكبر — يشيل الخزان الحالي ويحط هذا مكانه`,
      price: t.gems ?? t.cost, gem: !!t.gems, status: i === state.tankLevel ? 'current' : i < state.tankLevel ? 'owned' : 'available'
    }));
    PUMP_TIERS.forEach((p, i) => rows.push({
      id: `pump:${i}`, name: p.name, emoji: '🔌', bg: ['#5d6d7e', '#7a6a3a', '#a0522d'][i],
      desc: `${fmt(p.lps)} لتر بالثانية`,
      price: p.gems ?? p.cost, gem: !!p.gems, status: i === state.pumpLevel ? 'current' : i < state.pumpLevel ? 'owned' : 'available'
    }));
    rows.push(state.dripOwned
      ? { id: 'drip', name: 'منظومة التنقيط', emoji: '💦', bg: '#2f7fa8', price: 0, status: 'owned',
          desc: state.dripOn ? 'شغّالة ✅ تسقي كل مزروعاتك تلقائياً' : 'متوقفة ⏸ اضغط لتشغيلها', btn: state.dripOn ? '⏸ إيقاف' : '▶ تشغيل' }
      : { id: 'drip', name: 'منظومة التنقيط', emoji: '💦', bg: '#2f7fa8', price: DRIP_COST, status: 'available',
          desc: `ري موفّر للماء: تسقي كل مزروعاتك تلقائياً وتصرف ${Math.round(DRIP_TANK_FACTOR * 100)}% بس من الماء` });
    return rows;
  },
  buy(id: string) {
    if (id === 'drip') { actions.drip(); return; }
    const [kind, idx] = id.split(':'); const lv = Number(idx);
    if (kind === 'tank') {
      const t = TANK_TIERS[lv]; if (!t || lv <= state.tankLevel) return message('عندك خزان بهذا الحجم أو أكبر.');
      if (t.gems ? state.gems < t.gems : state.money < t.cost) return message(t.gems ? `${t.name} سعره ${fmt(t.gems)} جوهرة 💎، وعندك ${fmt(state.gems)}.` : `${t.name} سعره ${fmt(t.cost)} د.ع، رصيدك ما يكفي.`);
      if (t.gems) state.gems -= t.gems; else state.money -= t.cost;
      updateHud(); state.tankLevel = lv;
      world.setTankLevel(lv); world.setTankFraction(state.tank / tankCap());
      save(false); return message(`تم شراء ${t.name} ✅ وانتصب مكان الخزان القديم.`);
    }
    const p = PUMP_TIERS[lv]; if (!p || lv <= state.pumpLevel) return message('عندك مضخة بهذه القوة أو أقوى.');
    if (p.gems ? state.gems < p.gems : state.money < p.cost) return message(p.gems ? `${p.name} سعرها ${fmt(p.gems)} جوهرة 💎، وعندك ${fmt(state.gems)}.` : `${p.name} سعرها ${fmt(p.cost)} د.ع، رصيدك ما يكفي.`);
    if (p.gems) state.gems -= p.gems; else state.money -= p.cost;
      updateHud(); state.pumpLevel = lv; save(false);
    message(`تم شراء ${p.name} ✅ (${fmt(p.lps)} لتر بالثانية).`);
  }
};
// ---------- تطوير البيت (وقت حقيقي، يستمر حتى لو اللعبة مسدودة) ----------
function duration(h: number) { return h >= 48 ? `${h / 24} يوم` : `${h} ساعة`; }
function timeLeft() {
  const s = Math.max(0, Math.ceil((buildEndsAt - Date.now()) / 1000));
  const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60);
  return d ? `${d} يوم ${hh} س` : `${hh}:${String(mm).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function startUpgrade() {
  if (buildEndsAt) return message(`العمال يشتغلون 👷 باقي ${timeLeft()}.`);
  const cost = HOUSE_COSTS[houseMax] ?? 0;
  if (!cost) return message('بيتك واصل آخر مستوى 👑');
  if (state.money < cost) return message(`تحتاج ${fmt(cost)} د.ع للتطوير.`);
  state.money -= cost; buildEndsAt = Date.now() + HOUSE_HOURS[houseMax] * 3600000;
  upgrade.setBuilding(houseMax + 1); save(false);
  message(`بدأ العمال بالبناء 👷 المدة ${duration(HOUSE_HOURS[houseMax])}.`);
}
function checkBuild() {
  if (!buildEndsAt || Date.now() < buildEndsAt) return;
  buildEndsAt = 0; world.setHouseLevel(++houseMax); upgrade.setBuilding(0);
  upgrade.setLevel(world.houseLevel, world.houseGroup); atm.scan(); save(false);
  message(`مبروك 🎉 اكتمل البناء: ${HOUSE_NAMES[world.houseLevel]}`);
}
// ---------- صور مصغرة للبيت والباب (تنرسم مرة وحدة من المجسمات نفسها) ----------
const thumbs = new Map<string, string | undefined>();
function houseThumb(lv: number) {
  const k = 'house' + lv;
  if (!thumbs.has(k)) {
    const cur = world.houseLevel;
    world.setHouseLevel(lv); upgrade.setLevel(lv, world.houseGroup);
    const p = HOUSE_POS, z = lv <= 3 ? 0.6 : lv <= 7 ? 0.8 : 1;   // البيت الصغير نقرب عليه أكثر
    thumbs.set(k, snapshot(scene, new THREE.Vector3(6 * z, 4 + 5 * z, 27 * z).applyAxisAngle(new THREE.Vector3(0, 1, 0), world.houseRot * Math.PI / 2).add(p), new THREE.Vector3(p.x, p.y + (lv >= 3 ? 3.4 : 2.2), p.z), [world.houseGroup, upgrade.group]));
    world.setHouseLevel(cur); upgrade.setLevel(cur, world.houseGroup);
  }
  return thumbs.get(k);
}
function gateThumb(lv: number) {
  const k = 'gate' + lv;
  if (!thumbs.has(k)) {
    world.setEstate('gate', lv);
    thumbs.set(k, snapshot(scene, new THREE.Vector3(0, 7, 78), new THREE.Vector3(0, 4, 45)));
    world.setEstate('gate', state.estate.gate);
  }
  return thumbs.get(k);
}
// ---------- 🛖 الكوخ والبلازما ----------
let hutSat = false;
const HUT_DESC = ['سقف سعف وطاولة دائرية وبطل ماي', 'أرضية خشب وشبابيج', 'فوانيس وغطا طاولة وفرشة مسطبة', 'حيطان طابوق وبلازما 42 وعصير', 'برادي وعتبة وورد ع الطاولة', 'نخلتين وصحن فواكه', 'سقف قرميد أحمر وسياج أبيض وچبس', 'أعمدة وأرضية رخام وبلازما 75 ونشرة ضوئية', 'نافورة وورد حول الكوخ وشمعدان', 'قصر: قوس ورد ونافورتين ورايات وكيكة'];
/** الوجه الداخلي للحائط */
const HUT_EDGE = 44.6;
/** يوگف الكوخ عند الحائط (يلزگ بيه) وما يخليه يعبره */
function hutClamp(x: number, z: number, rot: number, lv: number): [number, number] {
  const [w, back, front] = hutArea(lv), c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const xs: number[] = [], zs: number[] = [];
  for (const dx of [-w, w]) for (const dz of [-back, front]) { xs.push(dx * c + dz * s); zs.push(-dx * s + dz * c); }
  return [
    THREE.MathUtils.clamp(x, -HUT_EDGE - Math.min(...xs), HUT_EDGE - Math.max(...xs)),
    THREE.MathUtils.clamp(z, -HUT_EDGE - Math.min(...zs), HUT_EDGE - Math.max(...zs))
  ];
}
/** هل مساحة الكوخ بهذا المستوى فاضية؟ */
function hutFree(x: number, z: number, rot: number, lv: number) {
  const [w, back, front] = hutArea(lv), c = Math.cos(rot), s = Math.sin(rot), nx = Math.ceil(w * 2), nz = Math.ceil(back + front);
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
    const dx = -w + (2 * w * i) / nx, dz = -back + ((back + front) * k) / nz, px = x + dx * c + dz * s, pz = z - dx * s + dz * c;
    if (world.isBlocked(px, pz, 0.05) || pavers.covers(px, pz) || world.onTrack(px, pz) || worker.blocks(px, pz, 0.05) || farmCrops().some(p => Math.hypot(p.x - px, p.z - pz) <= 0.8)) return false;
  }
  return true;
}
/** للتطوير: نفس المكان، وإذا ما يكفي يتزحزح لأقرب مكان (لحد 6 متر) */
function hutFit(lv: number): [number, number] | null {
  const { x, z } = hut.save, rot = hut.rot;
  for (let r = 0; r <= 6; r += 0.5) for (let i = 0; i < (r ? 16 : 1); i++) {
    const q = (i / 16) * Math.PI * 2, [px, pz] = hutClamp(x + Math.cos(q) * r, z + Math.sin(q) * r, rot, lv);
    if (hutFree(px, pz, rot, lv)) return [px, pz];
  }
  return null;
}
/** أقرب مكان فاضي يكفي الكوخ */
function hutSpot(lv: number): [number, number] | null {
  let best: [number, number] | null = null, bd = Infinity;
  for (let x = -40; x <= 40; x += 2) for (let z = -40; z <= 40; z += 2) {
    const d = Math.hypot(x - player.position.x, z - player.position.z);
    if (d < bd && d >= 5 && hutFree(x, z, 0, lv)) { best = [x, z]; bd = d; }
  }
  return best;
}
function hutThumb(lv: number) {
  const k = 'hut' + lv;
  if (!thumbs.has(k)) {
    const { level, max, x, z } = hut.save, rot = hut.rot;
    hut.place(x, z, 0);
    hut.setLevel(lv);
    thumbs.set(k, snapshot(scene, new THREE.Vector3(x + 3.5, 5.5, z + 14), new THREE.Vector3(x, 1.5, z), [hut.group]));
    hut.setLevel(level); hut.save.max = max; hut.place(x, z, rot);
  }
  return thumbs.get(k);
}
const hutShop = {
  money: () => state.money,
  rows: (): ShopRow[] => {
    const { level, max } = hut.save;
    const rows: ShopRow[] = HUT_PRICES.map((price, i) => {
      const lv = i + 1;
      return {
        id: String(lv), name: `${lv}. كوخ مستوى ${lv}`, emoji: '🛖', bg: '#7a6a3a', price, gem: hutInGems(lv), thumb: hutThumb(lv),
        desc: HUT_DESC[i],
        status: lv === level ? 'current' : lv <= max ? 'owned' : lv === max + 1 ? 'available' : 'locked',
        btn: lv !== level && lv <= max ? 'تفعيل' : undefined
      };
    });
    return rows;
  },
  buy: (id: string) => {
    const lv = Number(id), price = HUT_PRICES[lv - 1];
    const needSpot = !hut.save.max;
    const spot = needSpot ? hutSpot(lv) : null;
    if (needSpot && !spot) return message('ماكو مكان فاضي يكفي للكوخ. فرّغ مساحة وجرّب مرة ثانية.');
    const fit = !needSpot && lv > hut.save.level ? hutFit(lv) : undefined;
    if (fit === null) return message('ماكو مكان كافي للتوسيع. انقل الكوخ أو فرّغ المكان حواليه.');
    if (lv > hut.save.max) {
      if (lv !== hut.save.max + 1) return;
      if (hutInGems(lv)) { if (state.gems < price) return message(`تحتاج ${price} جوهرة 💎`); state.gems -= price; }
      else { if (state.money < price) return message(`تحتاج ${fmt(price)} د.ع`); state.money -= price; }
    }
    if (spot) hut.place(spot[0], spot[1], 0);
    if (fit) hut.place(fit[0], fit[1]);
    hut.setLevel(lv);
    save(false); updateHud(); message('🛖 الكوخ جاهز، روح اگعد على المسطبة');
  }
};
const houseShop = {
  money: () => state.money,
  rows: (): ShopRow[] => HOUSE_COSTS.map((price, i) => {
    const lv = i + 1, cur = world.houseLevel;
    const status = lv === cur ? 'current' : lv <= houseMax ? 'owned' : lv === houseMax + 1 && !buildEndsAt ? 'available' : 'locked';
    return {
      id: String(lv), name: `${lv}. ${HOUSE_NAMES[lv]}`, emoji: lv >= 9 ? '🏰' : lv >= 4 ? '🏘️' : '🏠',
      bg: lv >= 9 ? '#b8962e' : '#7a6a3a', price, status, thumb: houseThumb(lv),
      desc: `📺 ${lv >= 7 ? 'بلازما 75 بوصة' : lv >= 4 ? 'بلازما 32 بوصة' : 'تلفزيون قديم أبو الهوائي'} · مدة البناء: ${duration(HOUSE_HOURS[i])}`,
      btn: lv !== cur && lv <= houseMax ? 'تفعيل' : undefined,
      label: buildEndsAt && lv === houseMax + 1 ? `👷 ${timeLeft()}` : undefined
    };
  }),
  buy: (id: string) => {
    const lv = Number(id);
    if (lv > houseMax) return startUpgrade();
    world.setHouseLevel(lv); upgrade.setLevel(lv, world.houseGroup); atm.scan(); save(false); updateHud();
    message(`تم تفعيل: ${HOUSE_NAMES[lv]} 🏠`);
  }
};
if (buildEndsAt) upgrade.setBuilding(houseMax + 1);

// ---------- الحائط: شراء بلوكة بلوكة ----------
let wallArmed = 0;
const wallShop = {
  money: () => state.money,
  rows: (): ShopRow[] => {
    const n = wallCount(state.estate.wall), cur = Math.floor(n / WALL_BLOCKS), done = n % WALL_BLOCKS;
    return WALL_LV.slice(1).map((s, i): ShopRow => {
      const lv = i + 1, gem = lv === WALL_MAX;
      const base = { id: `one:${lv}`, name: `لفل ${lv} · ${s.name}`, emoji: '🧱', bg: '#a88c5e', thumb: wallThumb(lv), price: s.price, gem,
        desc: `${WALL_BLOCKS} بلوكة · اللفل كامل ${fmt(s.price * WALL_BLOCKS)} ${gem ? 'جوهرة' : 'عملة'}` };
      if (lv <= cur) return { ...base, status: 'owned', label: '✅ مكتمل' };
      if (lv > cur + 1) return { ...base, status: 'locked' };
      const all = Math.min(WALL_BLOCKS - done, Math.floor((gem ? state.gems : state.money) / s.price));
      return { ...base, status: 'available', desc: `${done} / ${WALL_BLOCKS} بلوكة · السعر للبلوكة`, btn: 'بلوكة', showPrice: true,
        btn2: { id: `max:${lv}`, text: wallArmed ? 'أكّد ✅' : `الكل (${all})` } };
    });
  },
  buy(id: string) {
    const [mode, l] = id.split(':'), lv = Number(l), n = wallCount(state.estate.wall);
    if (lv !== Math.floor(n / WALL_BLOCKS) + 1 || lv > WALL_MAX) return;
    const gem = lv === WALL_MAX, price = WALL_LV[lv].price, have = gem ? state.gems : state.money;
    const k = Math.min(mode === 'max' ? WALL_BLOCKS : 1, WALL_BLOCKS - n % WALL_BLOCKS, Math.floor(have / price));
    if (k < 1) return message(`البلوكة سعرها ${fmt(price)} ${gem ? 'جوهرة 💎' : 'عملة'}، رصيدك ما يكفي.`);
    if (mode === 'max' && !wallArmed) { wallArmed = window.setTimeout(() => wallArmed = 0, 4000); return; }
    clearTimeout(wallArmed); wallArmed = 0;
    if (gem) state.gems -= k * price; else state.money -= k * price;
    state.estate.wall = state.estateMax.wall = 1000 + n + k;
    applyEstate('wall'); save(false); updateHud();
    const first = n % WALL_BLOCKS;
    $('#store').classList.add('hidden');
    startPeek(scene, first, first + k - 1, () => $('#store').classList.remove('hidden'));
    message(`تطورت ${k} بلوكة 🧱 (${(n + k) % WALL_BLOCKS || WALL_BLOCKS} / ${WALL_BLOCKS} باللفل ${lv})`);
  }
};

// ---------- تطوير المزرعة: السوق · باب المزرعة · الحائط · إضاءة الكهرباء ----------
// صورة كل لفل من الحظاير (نفس المجسم اللي يطلع باللعبة)
const penThumbs = new Map<string, string>();
function penThumb(kind: 'coop' | 'goatpen' | 'cowpen', lv: number) {
  const key = `${kind}:${lv}`;
  const hit = penThumbs.get(key);
  if (hit) return hit;
  const model = world.penPreview(kind, lv);
  // الإطار ثابت تقريباً حتى يبين فرق الحجم بين المستويات
  const depth = { coop: 6, goatpen: 8, cowpen: 9 }[kind] * (1 + 0.14 * (Math.min(lv, 7) - 1));
  const url = snapshotModel(model, 12, depth * 0.55 + { coop: 6, goatpen: 8, cowpen: 9 }[kind] * 0.55);
  const ready = kind === 'cowpen' ? cowReady() : animalReady(kind === 'coop' ? 'chicken' : 'goat');
  if (url && ready) penThumbs.set(key, url);   // إذا الموديل بعده ما محمّل نرجع نصورها المرة الجاية
  return url;
}

const estateShop = (kind: EstateKind) => ({
  money: () => state.money,
  rows: (): ShopRow[] => ESTATE[kind].tiers.map((t, lv) => {
    const cur = state.estate[kind], max = state.estateMax[kind];
    const base = { id: `${kind}:${lv}`, name: `${PEN_KINDS.includes(kind) ? lv : lv + 1}. ${t.name}`, emoji: ESTATE[kind].icon, bg: ESTATE[kind].bg, price: t.gems ? t.gems : t.cost, gem: !!t.gems, desc: t.desc, thumb: kind === 'tower' ? towerThumb(lv) : kind === 'gate' ? gateThumb(lv) : undefined };
    if ((kind === 'coop' || kind === 'goatpen' || kind === 'cowpen') && lv > 0) {
      const a = ANIMAL_TYPES.find(x => x.pen === kind)!;
      Object.assign(base, { thumb: penThumb(kind, lv), banner: true, badge: `لفل ${lv} · تتسع ${a.caps[lv - 1]} ${a.emoji}` });
    }
    if (kind === 'tower' && !state.towerOwned) return { ...base, price: lv === 0 ? TOWER_PRICE : base.price, status: lv === 0 ? 'available' : 'locked' } as ShopRow;
    if (lv === cur) return { ...base, status: 'current' } as ShopRow;
    if (PEN_KINDS.includes(kind) && lv < cur) return { ...base, status: 'owned', dim: true } as ShopRow;   // الحظائر: المستوى الأقل يطلع رمادي بدون زر (ما اكو رجوع)
    if (lv <= max) return { ...base, status: 'owned', btn: 'تفعيل' } as ShopRow;   // مملوك: تقدر ترجع له أو تبدّل بأي وقت
    return { ...base, status: lv === max + 1 ? 'available' : 'locked' } as ShopRow;
  }).filter((_r, lv) => !(PEN_KINDS.includes(kind) && lv === 0)),   // الحظيرة: ما نعرض «غير مبنية»
  buy(id: string) {
    const lv = Number(id.split(':')[1]), t = ESTATE[kind].tiers[lv];
    if (!t) return;
      if (kind === 'tower' && !state.towerOwned) {   // أول شراء للبرج: اللاعب يختار مكانه
        if (lv !== 0) return message('اشترِ البرج الأول وبعدين طوّره.');
        if (mv || pm) return message('أنت تنقل شيئاً الآن: ثبّته أو ألغِ أول.');
        if (state.money < TOWER_PRICE) return message(`البرج سعره ${fmt(TOWER_PRICE)}، رصيدك ما يكفي.`);
        state.money -= TOWER_PRICE; setTowerOwned(true); save(false); updateHud();
        $('#store').classList.add('hidden'); $('#side').classList.add('hidden');
        return beginMove('tower', TOWER_PRICE);
      }
    if (PEN_KINDS.includes(kind) && lv === 0) return;
    if (PEN_KINDS.includes(kind) && lv <= state.estateMax[kind]) return;   // الحظائر: ما اكو تفعيل لمستوى أقل (حتى ما تصير فوضى بالسعة)
    if (lv <= state.estateMax[kind]) {   // مستوى مملوك: تبديل بدون دفع
      if (lv === state.estate[kind]) return;
      let swMoves: [string, number, number][] = [];
      if (PEN_KINDS.includes(kind) && lv >= 2 && lv > state.estate[kind]) {   // تفعيل مستوى أكبر = تكبير: نفس التخطيط
        if (mv || pm || hm) return message('أنت تنقل شيئاً الآن: ثبّته أو ألغِ أول.');
        const plan = world.planPenGrow(kind as 'coop' | 'goatpen' | 'cowpen', lv, (a, b2, c2, d) => farm.anyIn(a, b2, c2, d));
        if (plan.fail) return message(plan.fail === 'crops' ? 'ما كفى المكان لتكبير الحظيرة: في محاصيل (نخيل أو شتلات) بكل الأماكن القريبة. انقل بعض المحاصيل وجرب.'
          : 'ما كفى المكان لتكبير الحظيرة بالمزرعة. انقل بعض المحاصيل أو المباني وجرب.');
        swMoves = plan.moves as [string, number, number][];
      }
      state.estate[kind] = lv; applyEstate(kind);
      if (swMoves.length) world.applyPenMoves(swMoves as ['coop' | 'goatpen' | 'cowpen', number, number][]);
      save(false); updateHud();
      return message(`تم تفعيل ${t.name} ✅`);
    }
    if (lv !== state.estateMax[kind] + 1) return message('اشترِ المستويات بالترتيب.');
    const gemCost = t.gems ?? 0;
    if (gemCost > 0 ? state.gems < gemCost : state.money < t.cost)
      return message(gemCost > 0 ? `${t.name} سعره ${fmt(gemCost)} جوهرة 💎، وعندك ${fmt(state.gems)}.` : `${t.name} سعره ${fmt(t.cost)} د.ع، رصيدك ما يكفي.`);
    if (PEN_KINDS.includes(kind) && (mv || pm)) return message('أنت تنقل شيئاً الآن: ثبّته أو ألغِ أول.');
    let growMoves: [string, number, number][] = [];
    if (PEN_KINDS.includes(kind) && lv >= 2) {   // تطوير حظيرة: تكبر مكانها، والحظائر القريبة تتزحزح لحدها تلقائياً
      const plan = world.planPenGrow(kind as 'coop' | 'goatpen' | 'cowpen', lv, (a, b2, c2, d) => farm.anyIn(a, b2, c2, d));
      if (plan.fail) return message(plan.fail === 'crops' ? 'ما كفى المكان لتكبير الحظيرة: المحاصيل (نخيل أو شتلات) سادّة المكان. انقل بعض المحاصيل وجرب.'
        : 'ما كفى المكان لتكبير الحظيرة بالمزرعة. انقل بعض المحاصيل أو المباني وجرب.');
      growMoves = plan.moves as [string, number, number][];
    }
    if (gemCost > 0) state.gems -= gemCost; else state.money -= t.cost;
    state.estate[kind] = lv; state.estateMax[kind] = lv; applyEstate(kind);
    if (growMoves.length) world.applyPenMoves(growMoves as ['coop' | 'goatpen' | 'cowpen', number, number][]);
    save(false); updateHud();
    if (PEN_KINDS.includes(kind)) {
      const pk = kind as PlaceKind;
      if (lv === 1) {   // حظيرة جديدة: اللاعب يختار مكانها (إلغاء = استرجاع الفلوس)
        $('#store').classList.add('hidden'); $('#side').classList.add('hidden');
        beginMove(pk, t.cost, undefined, 0);
        return;
      }
      return message(growMoves.length ? `تم تطوير الحظيرة: ${t.name} ✅ — وتزحزحت الحظائر القريبة تلقائياً.` : `تم تطوير الحظيرة: ${t.name} ✅`);
    }
    message(`تم شراء ${t.name} ✅`);
  }
});


// ---------- شراء الحيوانات: كل حيوان يدخل حظيرته مباشرة ----------
const penCap = (a: typeof ANIMAL_TYPES[number]) => a.caps[state.estate[a.pen] - 1] ?? 0;   // الأعداد لكل مستوى: ANIMAL_TYPES.caps
/** لوحة عدد الحيوانات فوق كل حظيرة: العدد الحقيقي / السعة حسب مستوى الحظيرة */
function refreshPenSigns() {
  const caps: Record<string, number> = {};
  for (const a of ANIMAL_TYPES) caps[a.id] = penCap(a);
  world.setPenSigns(animalCount, caps);
}
penSignsReady = true; refreshPenSigns();
const animalShop = {
  money: () => state.money,
  rows: (): ShopRow[] => {
    const rows: ShopRow[] = [];
    for (const a of ANIMAL_TYPES) {
      const built = state.estate[a.pen] >= 1, cap = penCap(a), n = animalCount[a.id];
      const gem = n >= COIN_ANIMALS;
      const base = { id: `buy:${a.id}`, name: a.name, emoji: a.emoji, bg: ESTATE[a.pen].bg, price: gem ? a.gemPrice : a.price, gem };
      if (!built) {
        rows.push({ ...base, desc: `ما عندك ${ESTATE[a.pen].name} — ابنها أول وبعدين اشتري الحيوان`, price: ESTATE[a.pen].tiers[1].cost, gem: false, showPrice: true, status: 'available', btn: 'ابنِ الحظيرة' });
      } else if (n >= cap) {
        rows.push({ ...base, desc: `الحظيرة ممتلئة (${n}/${cap}) — طوّرها لتزيد السعة`, status: 'owned', label: 'ممتلئة' });
      } else {
        rows.push({ ...base, desc: `عندك ${n} من ${cap} — تروح مباشرة لـ${ESTATE[a.pen].name}`, status: 'available', btn: 'شراء', showPrice: true });
      }
    }
    for (const a of ANIMAL_TYPES) if (state.estate[a.pen] >= 1)
      rows.push({ id: `pen:${a.pen}`, name: `تطوير ${ESTATE[a.pen].name}`, emoji: '🏗️', bg: ESTATE[a.pen].bg, price: 0, desc: `المستوى ${state.estate[a.pen]} من 10 · ترقية`, status: 'available', btn: 'فتح' });
    return rows;
  },
  buy(id: string) {
    const a = ANIMAL_TYPES.find(x => `buy:${x.id}` === id); if (!a) return;
    if (state.estate[a.pen] < 1) { message(`ابني ${ESTATE[a.pen].name} أول، وبعدها اشتري الحيوان 🏗️`); estateShop(a.pen).buy(`${a.pen}:1`); return; }
    if (animalCount[a.id] >= penCap(a)) return message(`${ESTATE[a.pen].name} ممتلئة. طوّرها لتزيد السعة.`);
    if (animalCount[a.id] >= COIN_ANIMALS) {
      if (state.gems < a.gemPrice) return message(`سعر ${a.name} ${fmt(a.gemPrice)} جوهرة 💎، وعندك ${fmt(state.gems)}.`);
      state.gems -= a.gemPrice; animalGems[a.id]++;
    } else {
      if (state.money < a.price) return message(`سعر ${a.name} ${fmt(a.price)} د.ع، رصيدك ما يكفي.`);
      state.money -= a.price;
    }
    animalCount[a.id]++; world.addAnimal(a.id); refreshPenSigns();
    save(false); updateHud();
    message(`اشتريت ${a.name} ${a.emoji} ودخلت مباشرة لـ${ESTATE[a.pen].name} ✅`);
  },
  names: { get: (a: string) => animalNames[a] ?? '', set: (a: string, n: string) => { animalNames[a] = n.trim().slice(0, 20) || ANIMAL_DEFAULTS[a]; save(false); message(`تم تغيير الاسم إلى «${animalNames[a]}» ✅`); } }
};


// ---------- الأرصفة: شراء قطعة 1م×1م وتنوضع قدام اللاعب مباشرة ----------
function buyPaver(id: string) {
  const d = PAVER_BY_ID[id]; if (!d) return;
  $('#store').classList.add('hidden');
  if (state.money < d.price) return message(`${d.name} سعره ${fmt(d.price)} د.ع للقطعة، رصيدك ما يكفي.`);
  state.paverSel = id;
  startPaverEdit('new', id, null);
}
const PAVER_MSG: Record<PaverResult, string> = {
  ok: '✅ مكان صالح', occupied: '⛔ هنا توجد قطعة', crop: '⛔ هنا نبتة', bounds: '⛔ خارج حدود الأرض', blocked: '⛔ عائق أو داخل البيت'
};
const snap = (a: number, b: number): [number, number] => Math.abs(a) >= Math.abs(b) ? [Math.sign(a) || 1, 0] : [0, Math.sign(b) || 1];
function paverRefresh() {
  if (!pe) return;
  const res = pavers.check(pe.t, pe.x, pe.z, pe.r, pe.item, (a, b, c, e) => farm.anyIn(a, b, c, e));
  pe.ok = res === 'ok';
  if (pe.item) pavers.moveItem(pe.item, pe.x, pe.z, pe.r); else pavers.setGhost(pe.t, pe.x, pe.z, pe.r);
  pavers.showMarker(pe.t, pe.x, pe.z, pe.r, pe.ok);
  const d = PAVER_BY_ID[pe.t];
  $('#padInfo').textContent = `${d.name}${pe.kind === 'new' ? ` (${fmt(d.price)})` : ''} · ${PAVER_MSG[res]}`;
  $('#padOk').textContent = pe.kind === 'new' ? '✓ تثبيت + التالية' : '✓ تثبيت';
  $('#padRot').classList.toggle('hidden', !d.curb);
  $('#padDel').classList.toggle('hidden', pe.kind !== 'move');
  $('#padDel').classList.toggle('armed', pe.armDel);
  $('#padDel').textContent = pe.armDel ? '⚠️ تأكيد' : '🗑️';
}
function startPaverEdit(kind: 'new' | 'move', t: string, item: PaverItem | null) {
  closePlantMenu();
  let x: number, z: number, r = 0;
  const f = snap(player.facing.x, player.facing.z);
  if (item) { x = item.x; z = item.z; r = item.r; }
  else {
    const c = pavers.cellAhead(player.position, player.facing);
    x = Math.max(-PAVER_LIMIT, Math.min(PAVER_LIMIT, c.x)); z = Math.max(-PAVER_LIMIT, Math.min(PAVER_LIMIT, c.z));
    r = PAVER_BY_ID[t].curb ? (f[0] !== 0 ? 0 : 1) : 0;
    pavers.beginGhost(t);
  }
  pe = { kind, t, item, x, z, r, ox: x, oz: z, or: r, ok: false, dx: f[0], dz: f[1], armDel: false };
  $('#paverPad').classList.remove('hidden'); $('#paverBar').classList.add('hidden'); $('#editBtn').classList.add('hidden');
  paverRefresh();
  message(kind === 'new' ? 'حرّك المربع بالأسهم لين المكان اللي تريده، ثم «تثبيت». تگدر تمشي وتدوّر الكاميرا براحتك.' : 'حرّك القطعة بالأسهم، «تثبيت» للحفظ أو 🗑️ للحذف.');
}
// المربع يتبع اللاعب: وين ما تمشي ينتقل گدامك (والأسهم تبقى للتعديل وانت واگف)
let paverAt = '';
function paverFollow() {
  if (!pe || pe.kind !== 'new') { paverAt = ''; return; }
  const c = pavers.cellAhead(player.position, player.facing), key = `${c.x},${c.z}`;
  if (!paverAt) { paverAt = key; return; }
  if (key === paverAt) return;
  paverAt = key;
  pe.x = Math.max(-PAVER_LIMIT, Math.min(PAVER_LIMIT, c.x)); pe.z = Math.max(-PAVER_LIMIT, Math.min(PAVER_LIMIT, c.z));
  [pe.dx, pe.dz] = snap(player.facing.x, player.facing.z);
  paverRefresh();
}
function endPaverEdit(restore: boolean) {
  if (!pe) return;
  if (pe.kind === 'new') pavers.endGhost();
  else { if (restore && pe.item) pavers.moveItem(pe.item, pe.ox, pe.oz, pe.or); pavers.hideMarker(); }
  pe = null; paverAt = ''; $('#paverPad').classList.add('hidden'); updateHud();
}
function padNudge(dir: string) {
  if (!pe) return;
  const f = snap(-Math.sin(cameraAngle), -Math.cos(cameraAngle));      // للأمام (باتجاه نظر الكاميرا)
  const rt = snap(Math.cos(cameraAngle), -Math.sin(cameraAngle));      // لليمين
  const [dx, dz] = dir === 'up' ? f : dir === 'down' ? [-f[0], -f[1]] : dir === 'right' ? rt : [-rt[0], -rt[1]];
  const nx = pe.x + dx, nz = pe.z + dz;
  if (Math.abs(nx) > PAVER_LIMIT || Math.abs(nz) > PAVER_LIMIT) return message('وصلت حدّ الأرض (الجدار).');
  pe.x = nx; pe.z = nz; pe.dx = dx; pe.dz = dz; pe.armDel = false; paverRefresh();
}
document.querySelectorAll<HTMLButtonElement>('[data-pad]').forEach(b => b.addEventListener('click', () => padNudge(b.dataset.pad!)));
$('#padRot').addEventListener('click', () => { if (pe) { pe.r = pe.r ? 0 : 1; paverRefresh(); } });
$('#padCancel').addEventListener('click', () => { const nw = pe?.kind === 'new'; endPaverEdit(true); if (nw) state.paverSel = null; updateHud(); });
$('#padOk').addEventListener('click', () => {
  if (!pe) return;
  if (!pe.ok) return message('المكان غير صالح (أحمر): حرّك المربع لمكان ثاني.');
  const d = PAVER_BY_ID[pe.t];
  if (pe.kind === 'move') { endPaverEdit(false); save(false); return message('تم تثبيت القطعة بمكانها الجديد.'); }
  if (state.money < d.price) { endPaverEdit(true); return message(`رصيدك ما يكفي لقطعة ${d.name} (${fmt(d.price)} د.ع).`); }
  pavers.addItem(pe.t, pe.x, pe.z, pe.r);
  state.money -= d.price; state.paverSel = pe.t; save(false);
  // تنتقل للخلية اللي بعدها باتجاه آخر حركة حتى تكمل الصف، وما تطلع برا الجدار
  const ax = pe.x + pe.dx, az = pe.z + pe.dz;
  if (Math.abs(ax) <= PAVER_LIMIT && Math.abs(az) <= PAVER_LIMIT) { pe.x = ax; pe.z = az; }
  else message('وصلت الجدار، غيّر الاتجاه بالأسهم.');
  paverRefresh(); updateHud();
});
$('#padDel').addEventListener('click', () => {
  if (!pe || !pe.item) return;
  if (!pe.armDel) { pe.armDel = true; paverRefresh(); const bk = Math.round(PAVER_BY_ID[pe.t].price * PAVER_REFUND); return message(`اضغط تأكيد للحذف (يرجع لك ${fmt(bk)} د.ع).`); }
  const it = pe.item, back = Math.round(PAVER_BY_ID[pe.t].price * PAVER_REFUND), nm = PAVER_BY_ID[pe.t].name;
  pavers.hideMarker(); pe = null; $('#paverPad').classList.add('hidden');
  pavers.remove(it); state.money += back; save(false); updateHud();
  message(`تم حذف ${nm} ورجع لك ${fmt(back)} د.ع.`);
});
const paverShop: PaverShop = {
  money: () => state.money,
  rows: () => PAVERS.map(p => ({ id: p.id, name: p.name, price: p.price, thumb: paverThumb(p.id) })),
  buy: buyPaver
};
$('#paverMore').addEventListener('click', () => { if (state.paverSel) buyPaver(state.paverSel); updateHud(); });
$('#paverOff').addEventListener('click', () => { state.paverSel = null; updateHud(); });

// ---------- متجر جواهر المزرعة 💎 ----------
const speedCost = () => SPEED_COST_PER_LEVEL * (houseMax + 1);
const fillCost = () => FILL_TANK_COSTS[state.tankLevel];
function spendGems(cost: number): boolean {
  if (state.gems < cost) { message(`جواهرك ما تكفي 💎 تحتاج ${fmt(cost)} وعندك ${fmt(state.gems)}.`); return false; }
  state.gems -= cost; return true;
}
const gemShop = {
  money: () => state.gems,
  topups: () => GEM_TOPUPS.map(g => state.usedTopupGifts.includes(g.id) ? { ...g, bonus: 0 } : g),
  topup(id: string): number {
    const pk = GEM_TOPUPS.find(g => g.id === id); if (!pk) return 0;
    buyOnWhatsApp(id, pk.gems + (state.usedTopupGifts.includes(id) ? 0 : pk.bonus), t => message(t, 4000));
    return 0;   // الجواهر توصل بعد موافقة الأدمن
  },
  rows(): ShopRow[] {
    const boostOn = Date.now() < state.boostEnds;
    const rows: ShopRow[] = [];
    rows.push(buildEndsAt
      ? { id: 'speed', name: 'تسريع البناء', emoji: '⚡', bg: '#7b3fe4', price: speedCost(), status: 'available', showPrice: true, desc: `ينهي بناء البيت فوراً (باقي ${timeLeft()})` }
      : { id: 'speed', name: 'تسريع البناء', emoji: '⚡', bg: '#7b3fe4', price: 0, status: 'locked', label: 'ماكو بناء', desc: 'يتفعّل لما يكون عندك بناء شغّال' });
    rows.push(state.tank >= tankCap() - 1
      ? { id: 'fill', name: 'تعبئة الخزان', emoji: '💧', bg: '#2f7fa8', price: 0, status: 'locked', label: 'ممتلئ', desc: 'يعبّي الخزان للآخر فوراً' }
      : { id: 'fill', name: 'تعبئة الخزان', emoji: '💧', bg: '#2f7fa8', price: fillCost(), status: 'available', desc: 'يعبّي الخزان للآخر فوراً بدون مضخة ولا كهرباء' });
    rows.push({ id: 'boost', name: `بونص بيع +${Math.round(BOOST_BONUS * 100)}%`, emoji: '📈', bg: '#b8731f', price: BOOST_COST, status: 'available', showPrice: true,
      btn: boostOn ? 'تمديد' : 'شراء', desc: boostOn ? `شغّال ✅ باقي ${Math.ceil((state.boostEnds - Date.now()) / 60000)} دقيقة — الشراء يمدّد ${BOOST_MINUTES} دقيقة` : `يزيد أسعار بيع الشاحنة لمدة ${BOOST_MINUTES} دقيقة` });
    GEM_PACKS.forEach(g => rows.push({ id: g.id, name: g.name, emoji: g.icon, bg: '#a8742a', price: g.gems, oldPrice: g.oldGems, status: 'available', desc: `تستلم ${fmt(g.money)} عملة فوراً` }));
    return rows;
  },
  buy(id: string) {
    if (id === 'speed') {
      if (!buildEndsAt) return message('ماكو بناء شغّال حتى تسرّعه.');
      if (!spendGems(speedCost())) return;
      buildEndsAt = Date.now() - 1; checkBuild(); updateHud(); return;
    }
    if (id === 'fill') {
      if (state.tank >= tankCap() - 1) return message('الخزان ممتلئ أصلاً 💧');
      if (!spendGems(fillCost())) return;
      state.tank = tankCap(); world.setTankFraction(1); save(false); updateHud(); return message('انملى الخزان للآخر 💧');
    }
    if (id === 'boost') {
      if (!spendGems(BOOST_COST)) return;
      state.boostEnds = Math.max(Date.now(), state.boostEnds) + BOOST_MINUTES * 60000;
      save(false); updateHud(); return message(`تفعّل بونص البيع +${Math.round(BOOST_BONUS * 100)}% 📈 لمدة ${BOOST_MINUTES} دقيقة.`);
    }
    const pk = GEM_PACKS.find(g => g.id === id); if (!pk) return;
    if (!spendGems(pk.gems)) return;
    state.money += pk.money; save(false); updateHud(); message(`استلمت ${fmt(pk.money)} عملة من ${pk.name} ${pk.icon}`);
  }
};
// مكافأة الدخول اليومية (يوم حقيقي)
const today = new Date().toLocaleDateString('en-CA');
let lastDaily = typeof saved.lastDaily === 'string' ? saved.lastDaily : '';
if (lastDaily !== today && !visiting) {
  lastDaily = today;
  setTimeout(() => { addGems(DAILY_GEMS); save(false); message(`🎁 مكافأة الدخول اليومية: ${DAILY_GEMS} جواهر 💎`, 4500); }, 1500);
}

const plantStore = initStore(name => {
  const id = CROP_BY_NAME[name];
  if (!id) return message(`المتجر: ${name}`);
  state.selected = id; $('#store').classList.add('hidden');
  if (CROPS[id].decor) { plantCrop(id); return updateHud(); }   // الورد والزهور: تشتريها وتظهر قدامك مباشرة
  message(`اخترت ${CROPS[id].name} — سعر الشتلة ${priceText(priceOf(id))}. وقف بالمكان اللي تريده واضغط «زراعة».`);
  updateHud();
}, waterShop, () => state.selected, houseShop, paverShop,
  Object.assign(Object.fromEntries(ESTATE_KINDS.filter(k => k !== 'market').map(k => [k, {
    icon: ESTATE[k].icon, name: ESTATE[k].name, shop: k === 'wall' ? wallShop : estateShop(k),
    extra: k === 'gate' ? { label: () => 'علم المزرعة', run: () => actions.flag() } : undefined,
    animals: PEN_KINDS.includes(k) ? { get: (a: string) => animalNames[a] ?? '', set: (a: string, n: string) => { animalNames[a] = n.trim().slice(0, 20) || ANIMAL_DEFAULTS[a]; save(false); message(`تم تغيير الاسم إلى «${animalNames[a]}» ✅`); } } : undefined
  }])), { hut: { icon: '🛖', name: 'الكوخ والبلازما', shop: hutShop } }) as unknown as Record<EstateKind, { icon: string; name: string; shop: ReturnType<typeof estateShop>; rename?: { get(): string; set(n: string): void }; animals?: { get(a: string): string; set(a: string, n: string): void }; extra?: { label(): string; run(): void }; note?: () => string }>,
  gemShop, name => priceOf(CROP_BY_NAME[name] ?? ''), animalShop);
$('#gems').addEventListener('click', () => plantStore.openGems('topup'));   // علامة + بجنب العداد تفتح الشحن مباشرة
if (legacyRefund) { save(false); setTimeout(() => message(`انحذفت الكهرباء والإنارة من اللعبة، ورجعنا لك ${fmt(legacyRefund)} د.ع ثمن أعمدة الإنارة 💰`), 800); }
if (marketRefund && !visiting) { save(false); setTimeout(() => message(`انحذف السوق من اللعبة، ورجعنا لك ${fmt(marketRefund)} د.ع 💰`, 5000), 2500); }
$('#menuToggle').addEventListener('click', () => $('#side').classList.toggle('hidden'));
// ---------- الأصدقاء والمراسلة ----------
const social = initSocial();
if (!visiting) initAds(n => { addGems(n); save(false); }, t => message(t, 3500));
if (!visiting) watchGems((n, pack) => {
  if (pack && !state.usedTopupGifts.includes(pack)) state.usedTopupGifts.push(pack);
  addGems(n); save(false); message(`✅ انشحن حسابك: ${n} جوهرة 💎`, 5000);
});
$('#friendsBtn').addEventListener('click', () => social.open());
$('#friendsSide').addEventListener('click', () => { $('#side').classList.add('hidden'); social.open(); });
// ---------- الإعدادات والبروفايل (زر الترس) ----------
initAudio();
const playerBadges = () => levels ? { ...levels.info(), coins: state.money, chickens: animalCount.chicken, cattle: animalCount.cow + animalCount.goat, hunted: Object.values(hunt.kills).reduce((n, v) => n + v, 0) } : null;
const profile = initProfile({
  social, gems: () => state.gems, message,
  spendGems: n => { const ok = spendGems(n); if (ok) { save(false); updateHud(); } return ok; },
  badges: playerBadges,
  quality: () => quality, onQuality: q => { if (q === quality) return; setQuality(q); save(false); message(`الرسوميات: ${QUALITY_NAMES[q]} — جاري إعادة تحميل اللعبة...`); setTimeout(() => location.reload(), 700); }, onSave: () => save(true), onChange: () => { save(false); updateHud(); showOwner(); }
});
// لوحة البوابة: «مزرعة + اسم اللاعب» (وبالزيارة اسم صاحب المزرعة). الاسم الافتراضي ما ينكتب
function showOwner() { const n = visiting ? visiting.name : profile.name; world.setOwnerName(n === 'مزارع' ? '' : n); thumbs.forEach((_, k) => { if (k.startsWith('gate')) thumbs.delete(k); }); }
showOwner();
$('#settingsBtn').addEventListener('click', () => profile.open());

// ---------- الحفظ ----------
function collect(): SaveData {
  return {
    money: state.money, gems: state.gems, usedTopupGifts: state.usedTopupGifts, towerOwned: state.towerOwned, boostEnds: state.boostEnds, lastDaily, waterLitres: Math.round(state.tank),
    player: [player.position.x, player.position.y, player.position.z],
    houseBuilt: world.houseBuilt, houseLevel: world.houseLevel, houseMax, hut: hut.save, buildEndsAt, places: world.getPlaces(), penRot: world.getPenRots(), houseRot: world.houseRot, marketV: 5,
    crops: farm.serialize(), pavers: pavers.serialize(), inventory: state.inventory, pumpOn: state.pumpOn,
    tankLevel: state.tankLevel, pumpLevel: state.pumpLevel, tankColor: state.tankColor,
    dripOwned: state.dripOwned, dripOn: state.dripOn, weather: atm.serialize(),
    time: state.time, day: state.day, estate: state.estate, estateMax: state.estateMax, marketName: world.marketName, animalNames: { ...animalNames }, animals: { ...animalCount }, animalGems: { ...animalGems }, flag: state.flag, flagOwned: state.flagOwned,
    produce: { ...produce }, care: JSON.parse(JSON.stringify(care)), hunt: hunt.serialize(), worker: { ...worker.serialize(), helper: shaghool.owned },
    progress: levels?.serialize() ?? saved.progress
  };
}
function save(manual: boolean) {
  if (visiting) return;   // وضع الزيارة: ما نحفظ شي
  const ok = saveGame(collect());
  $('#saveInfo').textContent = ok ? '💾 تم الحفظ' : '⚠ فشل الحفظ';
  setTimeout(() => { $('#saveInfo').textContent = ''; }, 1800);
  if (manual) message(ok ? 'تم حفظ تقدمك على هذا الجهاز.' : 'تعذر الحفظ: مساحة التخزين غير متاحة.');
}
// لقطة مزرعتك للزوار: بس الشكل (مزروعات/بيت/أرصفة/بوابة…) بدون فلوس ولا جواهر ولا مخزون
social.setFarmSource(() => {
  const { money, gems, usedTopupGifts, boostEnds, lastDaily, inventory, player: _p, buildEndsAt: _b, weather, ...farmData } = collect() as ReturnType<typeof collect> & Record<string, unknown>;
  return { ...farmData, flag: farmData.flag === 'u:custom' ? DEFAULT_FLAG : farmData.flag, time: 0.4 };
});
// ---------- وضع الزيارة: كاميرا فقط تجول فوق مزرعة لاعب ثاني ----------
let visitR = 18;
const touches = new Map<number, { x: number; y: number }>();
let pinchD = 0;
if (visiting) {
  document.body.classList.add('visiting');
  social.mountVisitBar();
}
levels = initLevels(saved.progress, collect, message, () => titleText(playerBadges()));
setInterval(() => save(false), 15000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(false); });
addEventListener('pagehide', () => save(false));

// ---------- الإدخال ----------
const keys = new Set<string>();
let cameraAngle = 0, cameraPitch = visiting ? 0.85 : 0.55;
addEventListener('keydown', e => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; keys.add(e.key.toLowerCase()); });   // لا تتحرك اللاعب أثناء كتابة اسم السوق
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
// ---------- عصا التحكم الدائرية ----------
const zone = document.querySelector<HTMLElement>('#joyZone')!;
const base = document.querySelector<HTMLElement>('#joyBase')!;
const knob = document.querySelector<HTMLElement>('#joyKnob')!;
const stick = { x: 0, y: 0, id: -1, cx: 0, cy: 0 };
const JOY_R = 55;
function moveStick(e: PointerEvent) {
  let x = e.clientX - stick.cx, y = e.clientY - stick.cy;
  const len = Math.hypot(x, y);
  if (len > JOY_R) { x *= JOY_R / len; y *= JOY_R / len; }
  knob.style.transform = `translate(${x}px, ${y}px)`;
  stick.x = x / JOY_R; stick.y = y / JOY_R;
}
// مشي تلقائي للأمام (زر): يمشي باتجاه الكاميرا لين يلكي عائق أو تضغط الزر ثانية أو تلمس العصا
let autoOn = false;
const autoBtn = document.querySelector<HTMLButtonElement>('#autoBtn')!;
autoBtn.addEventListener('click', () => {
  if (player.sleeping || mv || pm) return;
  autoOn = !autoOn;
});
function resetStick() {
  stick.id = -1; stick.x = stick.y = 0;
  knob.style.transform = '';
  base.classList.remove('active', 'run');
}
zone.addEventListener('pointerdown', e => {
  if (stick.id !== -1) return;
  autoOn = false;   // لمس العصا يلغي المشي التلقائي
  e.preventDefault();
  stick.id = e.pointerId; zone.setPointerCapture(e.pointerId);
  const z = base.getBoundingClientRect();
  stick.cx = z.left + z.width / 2; stick.cy = z.top + z.height / 2;
  moveStick(e);
  base.classList.add('active');
});
zone.addEventListener('pointermove', e => { if (e.pointerId === stick.id) moveStick(e); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  zone.addEventListener(ev, (e: PointerEvent) => { if (e.pointerId === stick.id) resetStick(); });
addEventListener('blur', () => { keys.clear(); resetStick(); autoOn = false; });
let dragId = -1, lastX = 0, lastY = 0;
const canvas = renderer.domElement;
canvas.style.touchAction = 'none';
let downX = 0, downY = 0, downT = 0;
canvas.addEventListener('pointerdown', e => { dragId = e.pointerId; lastX = downX = e.clientX; lastY = downY = e.clientY; downT = performance.now(); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (visiting && touches.size >= 2) { lastX = e.clientX; lastY = e.clientY; return; }   // قرص بإصبعين = تكبير/تصغير فقط
  if (e.pointerId !== dragId) return;
  if (hut.seated) { hut.look(e.clientX - lastX, e.clientY - lastY); lastX = e.clientX; lastY = e.clientY; return; }
  cameraAngle -= (e.clientX - lastX) * 0.006;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + (e.clientY - lastY) * 0.004, 0.15, 1.1);
  lastX = e.clientX; lastY = e.clientY;
});
const endDrag = (e: PointerEvent) => { if (e.pointerId === dragId) dragId = -1; };
canvas.addEventListener('pointerup', e => {
  const tap = e.pointerId === dragId && Math.hypot(e.clientX - downX, e.clientY - downY) < 8 && performance.now() - downT < 450;
  endDrag(e);
  if (tap) onCanvasTap(e.clientX, e.clientY);
});
canvas.addEventListener('pointercancel', endDrag);
if (visiting) {   // بالزيارة: بس العصا والتقريب والتبعيد وزر خروج صغير
  document.body.appendChild($('#joyZone'));
  canvas.classList.add('vs-keep');
  const ctl = document.createElement('div'); ctl.className = 'vs-ctl';
  for (const [text, fn] of [['✕', () => endVisit()], ['＋', () => { visitR = Math.max(4, visitR * 0.75); }], ['－', () => { visitR = Math.min(46, visitR * 1.33); }]] as [string, () => void][]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', fn); ctl.appendChild(b);
  }
  document.body.appendChild(ctl);
}
if (visiting) {   // التكبير والتصغير بالإصبعين (أو عجلة الماوس)
  canvas.addEventListener('pointerdown', e => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinchD = 0; });
  canvas.addEventListener('pointermove', e => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size !== 2) return;
    const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD > 0 && d > 0) visitR = THREE.MathUtils.clamp(visitR * pinchD / d, 4, 46);
    pinchD = d;
  });
  const lift = (e: PointerEvent) => { touches.delete(e.pointerId); pinchD = 0; };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', e => { visitR = THREE.MathUtils.clamp(visitR + Math.sign(e.deltaY) * 2, 4, 46); }, { passive: true });
}

const dist = (v: THREE.Vector3) => Math.hypot(v.x - player.position.x, v.z - player.position.z);

// ---------- الإجراءات ----------
function togglePump() {
  if (state.pumpOn) { state.pumpOn = false; world.setPumpOn(false); return message('تم إيقاف المضخة ⏹', 2200); }
  if (Math.min(dist(PUMP_POS), dist(WELL_POS), dist(TANK_POS)) > 9) return message('اقترب من المضخة الكهربائية قرب البئر.');   // يكفي تكون قرب المضخة أو البئر أو الخزان
  if (state.tank >= tankCap()) return message('الخزان ممتلئ.');
  if (state.money < 1) return message('لا يوجد رصيد لفاتورة الكهرباء.');
  state.pumpOn = true; world.setPumpOn(true);
  message('تم تشغيل المضخة ✅', 2200);
}
let dripWarnAt = 0;
function runDrip(dt: number) {
  // تنقيط تلقائي: يبقى شغّال دائماً ويعوّض أي ماء تصرفه النخلة، ما يوقف إذا كملت
  if (!state.dripOwned || !state.dripOn) return;
  if (state.tank < 1) {
    if (farm.palmCount && performance.now() - dripWarnAt > 30000) { dripWarnAt = performance.now(); message('الخزان فارغ: التنقيط واگف. شغّل المضخة.'); }
    return;
  }
  const used = farm.drip(dt, state.tank / (DRIP_TANK_FACTOR * WATER_USE_MULT));   // لترات وصلت للنخيل
  if (used > 0) { state.tank = Math.max(0, state.tank - used * DRIP_TANK_FACTOR * WATER_USE_MULT); world.setTankFraction(state.tank / tankCap()); }
}
let elecDebt = 0;
function runPump(dt: number) {
  if (!state.pumpOn) return;
  const litres = Math.min(PUMP_TIERS[state.pumpLevel].lps * dt, tankCap() - state.tank);
  state.tank += litres; elecDebt += litres * PUMP_COST_PER_LITRE;
  const pay = Math.floor(elecDebt); if (pay > 0) { state.money = Math.max(0, state.money - pay); elecDebt -= pay; }
  world.setTankFraction(state.tank / tankCap());
  if (state.tank >= tankCap()) { state.pumpOn = false; world.setPumpOn(false); message(`امتلأ الخزان (${fmt(tankCap())} لتر) وتوقفت المضخة.`); }
  else if (state.money <= 0) { state.pumpOn = false; world.setPumpOn(false); message('توقفت المضخة: نفد الرصيد.'); }
}

/** سعر النبتة: ضمن الحد المجاني = عملات، فوق الحد = جواهر فقط (ignore = النبتة اللي راح تنبدل) */
function priceOf(id: CropType, ignore?: Crop): { coins: number; gems: number } {
  const def = CROPS[id];
  if (!def) return { coins: 0, gems: 0 };
  const g = limitGroupOf(def.kind);
  const coins = def.seedCost;
  if (!g) return { coins, gems: 0 };
  const grp = (c: Crop) => c !== ignore && limitGroupOf(CROPS[c.type].kind) === g;
  if (g === 'veg') {
    const same = farm.countWhere(c => c !== ignore && c.type === id);
    return same >= PLANT_FREE_LIMIT.vegPerType ? { coins: 0, gems: PLANT_GEM_COST.veg } : { coins, gems: 0 };
  }
  const n = farm.countWhere(grp);
  return n >= PLANT_FREE_LIMIT[g] ? { coins: 0, gems: g === 'palm' ? (PALM_GEM_COST[id] ?? PLANT_GEM_COST.palm) : g === 'citrus' ? (CITRUS_GEM_COST[id] ?? PLANT_GEM_COST.citrus) : g === 'tree' ? (TREE_GEM_COST[id] ?? PLANT_GEM_COST.tree) : PLANT_GEM_COST[g] } : { coins, gems: 0 };
}
const priceText = (p: { coins: number; gems: number }) => p.gems > 0 ? `${fmt(p.gems)} جوهرة 💎` : `${fmt(p.coins)} د.ع`;
const GROUP_NAMES = { palm: 'النخيل', citrus: 'الحمضيات', tree: 'الأشجار', veg: 'هذا النوع من الخضروات', bloom: 'الورود والزهور' } as const;

function plantCrop(id: CropType) {
  if (world.inside(player.position.x + player.facing.x * 1.5, player.position.z + player.facing.z * 1.5)) return message('ما تگدر تزرع داخل البيت.');
  const def = CROPS[id];
  const pr = priceOf(id);
  if (pr.gems > 0) { if (state.gems < pr.gems) return message(`وصلت الحد المجاني لـ${GROUP_NAMES[limitGroupOf(def.kind)!]}، والنبتة الزايدة بـ ${fmt(pr.gems)} جوهرة 💎 وعندك ${fmt(state.gems)}.`); }
  else if (state.money < pr.coins) return message(`الرصيد لا يكفي لشراء ${def.name} (${fmt(pr.coins)} د.ع).`);
  const r = farm.plant(id, player.position, player.facing, pr.gems);
  if (r === 'ok') {
    track('plant');
    // النبتة تبين بعد ما المزارع يغطي البذرة
    const planted = farm['crops'][farm['crops'].length - 1];
    if (!def.decor && planted) { planted.group.visible = false; player.act('plant', planted.group.position, () => { planted.group.visible = true; }); }
    atm.scan();
    if (pr.gems > 0) { state.gems -= pr.gems; message(`زرعت ${def.name} بـ ${fmt(pr.gems)} جوهرة 💎 (فوق الحد المجاني).`, 3500); } else state.money -= pr.coins;
    if (def.decor) { save(false); message(`تم وضع ${def.name} قدامك 🌸 (للزينة فقط، ما تحتاج سگي ولا حصاد).`); }
    else message(state.dripOwned && state.dripOn ? `تمت زراعة ${def.name} وانربطت بالتنقيط تلقائياً.` : `تمت زراعة ${def.name}. اسقها بالري وانتظر النضج.`);
  }
  else if (r === 'occupied') message('هذا المكان مزروع بالفعل، ابتعد خطوة وجرب مرة ثانية (النخلة تحتاج 4 أمتار من النخلة اللي گبلها).');
  else if (r === 'paved') message('ما تگدر تزرع على الممر أو الرصيف، ابتعد عنه شوي وازرع بالتراب.');
  else if (r === 'blocked') message('لا يمكن الزراعة هنا (عائق).');
  else message('هذا خارج حدود الأرض الزراعية.');
}
// ---------- رعاية الحيوانات: علف ← 24 ساعة ← استلام البيض/الحليب ----------
let penBusyUntil = 0;
const penAnimal = (pen: string) => ANIMAL_TYPES.find(a => a.pen === pen);
const feedLevel = (id: string) => { const c = care[id]; return Math.max(0, Math.min(1, c.feed - (Date.now() - c.feedAt) / (FEED_DRAIN_HOURS * 3600000))); };
function feedAnimals(pen: string) {
  const a = penAnimal(pen); if (!a || Date.now() < penBusyUntil) return;
  const n = animalCount[a.id], cr = care[a.id], cfg = ANIMAL_CARE[a.id];
  if (n < 1) return message(`ما عندك ${a.name} بالحظيرة. اشتريها من المتجر 🐾`);
  const isCh = a.id === 'chicken', lv = isCh ? 0 : feedLevel(a.id);
  if (!isCh && lv >= 0.98) return message('العلف ممتلي ✅');
  const cost = isCh ? (cr.pending > 0 ? 0 : cfg.feedCost * n) : Math.ceil(cfg.feedCost * n * (1 - lv) / 10) * 10;   // الدجاج: بأي وقت · الماعز والبقر: تدفع بس على الناقص
  if (state.money < cost) return message(`العلف يكلّف ${fmt(cost)} د.ع (${fmt(cfg.feedCost)} لكل واحد)، رصيدك ما يكفي.`);
  state.money -= cost;
  if (!isCh) { cr.feed = 1; cr.feedAt = Date.now(); }
  if (cr.pending === 0) { cr.pending = n; cr.readyAt = Date.now() + PRODUCE_HOURS * 3600000; }
  penBusyUntil = Date.now() + 3300;
  const c = world.penCenter(pen as 'coop' | 'goatpen' | 'cowpen');
  player.act(pen === 'coop' ? 'feed' : 'feedHay', c); track('feed');   // الدجاج حبوب · الماعز والبقر تبن
  setTimeout(() => world.feedPen(pen as 'coop' | 'goatpen' | 'cowpen', player.position.x, player.position.z), 1100);   // الحبوب توصل مع رمية اليد
  save(false); updateHud();
  message(`${pen === 'coop' ? 'نثرت الحبوب 🌾' : 'رميت التبن والبرسيم 🌿'} ${cost ? ` (دفعت ${fmt(cost)} د.ع)` : ''}`);
}
function collectProduce(pen: string) {
  const a = penAnimal(pen); if (!a || Date.now() < penBusyUntil) return;
  const cr = care[a.id], cfg = ANIMAL_CARE[a.id];
  if (cr.pending < 1) return;
  if (Date.now() < cr.readyAt) return;
  const n = cr.pending; produce[cfg.produce] += n; cr.pending = 0;
  penBusyUntil = Date.now() + 3300;
  track('collect');
  player.act('harvest', world.penCenter(pen as 'coop' | 'goatpen' | 'cowpen'));
  save(false); updateHud();
  message(`${cfg.emoji} استلمت ${n} ${cfg.unit}. بيعها من ☰ ← «اطلب شاحنة البيع».`, 4500);
}
const actions: Record<string, () => void> = {
  flag() {
    $('#side').classList.add('hidden');
    openFlagPanel(flagPole, id => { state.flag = id; flagPole.setFlag(id); save(false); message('تم تغيير العلم 🚩'); }, state.flagOwned ? undefined : {
      price: fmt(FLAG_PRICE_GEMS),
      buy: () => {
        if (state.gems < FLAG_PRICE_GEMS) return `جواهرك ما تكفي 💎 عندك ${fmt(state.gems)} بس.`;
        state.gems -= FLAG_PRICE_GEMS; state.flagOwned = true; flagPole.setFlag(state.flag); flagPole.setUnlocked(true); save(false); updateHud();
        message('تم شراء ميزة العلم ✅ 🚩'); return null;
      }
    });
  },
  door() { world.toggleDoor(); message(world.doorOpen ? 'انفتح الباب، تفضل.' : 'انسد الباب.'); },
  seeds() { plantStore.openPlant(); },
  plant() { plantCrop(state.selected); },
  water: togglePump,
  quality() {
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(quality) + 1) % QUALITY_ORDER.length];
    setQuality(next); save(false);
    message(`الرسوميات: ${QUALITY_NAMES[next]} — جاري إعادة تحميل اللعبة...`);
    setTimeout(() => location.reload(), 700);
  },
  drip() {
    if (!state.dripOwned) {
      if (state.money < DRIP_COST) return message(`منظومة التنقيط سعرها ${fmt(DRIP_COST)} د.ع، رصيدك ما يكفي.`);
      state.money -= DRIP_COST; state.dripOwned = true; state.dripOn = true; farm.setDrip(true);
      save(false);
      return message('تم شراء منظومة التنقيط ✅ صارت تسقي كل النخيل تلقائياً من الخزان.');
    }
    state.dripOn = !state.dripOn; farm.setDrip(state.dripOn);
    message(state.dripOn ? 'تم تشغيل التنقيط التلقائي.' : 'تم إيقاف التنقيط التلقائي.');
  },
  irrigate() {
    if (state.tank < 1) return message('الخزان فارغ. شغّل المضخة أولاً.');
    const wf = tool.waterFactor() * WATER_USE_MULT;   // الرشاش يوفّر ماء: النبات ياخذ الكمية كاملة والخزان ينقص أقل
    const thirsty = farm['crops'].filter(c => (1 - c.water) * CROPS[c.type].litres >= 1)
      .sort((a, b) => a.group.position.distanceTo(player.position) - b.group.position.distanceTo(player.position))[0];
    const r = farm.irrigate(player.position, tool.irrigateRadius(), state.tank / wf);
    if (!r.count) return message('لا توجد نباتات عطشانة قريبة منك.');
    const spent = Math.round(r.litres * wf);
    player.act('water', thirsty?.group.position ?? null); track('water');
    state.tank = Math.max(0, state.tank - spent); world.setTankFraction(state.tank / tankCap());
    message(`تم ري ${r.count} نبات باستخدام ${fmt(spent)} لتر.`);
  },
  harvest() {
    const ripe = farm['crops'].filter(c => c.fruit >= 1 && !CROPS[c.type].decor)
      .sort((a, b) => a.group.position.distanceTo(player.position) - b.group.position.distanceTo(player.position))[0];
    const got = farm.harvest(player.position, tool.harvestRadius());
    if (Object.keys(got).length) track('harvest');
    if (Object.keys(got).length) player.act('harvest', ripe?.group.position ?? null);
    const parts: string[] = [];
    const ym = tool.yieldMult();
    for (const t of CROP_ORDER) { const raw = got[t]; if (raw) { const n = Math.max(raw, Math.round(raw * ym)); state.inventory[t] += n; parts.push(`${n} ${CROPS[t].product}`); } }
    message(parts.length ? `تم الحصاد: ${parts.join('، ')}.` : 'لا يوجد محصول ناضج قريب منك.');
  },
  sell() {
    if (world.truckBusy) return message('الشاحنة بالطريق، انتظرها 🚚');
    const has = CROP_ORDER.some(t => state.inventory[t] > 0) || ANIMAL_TYPES.some(a => produce[ANIMAL_CARE[a.id].produce] > 0);
    if (!has) return message('لا توجد محاصيل أو منتجات للبيع. احصد أو استلم البيض والحليب أولاً.');
    $('#side').classList.add('hidden');
    world.callTruck(() => {   // الشاحنة خلصت التحميل: ناخذ المحاصيل ونكتب المبلغ
      let total = 0;
      for (const t of CROP_ORDER) { total += state.inventory[t] * CROPS[t].unitPrice; state.inventory[t] = 0; }
      for (const a of ANIMAL_TYPES) { const pk = ANIMAL_CARE[a.id].produce; total += produce[pk] * ANIMAL_CARE[a.id].price; produce[pk] = 0; }
      if (!total) return message('الشاحنة ما لقت محاصيل.');
      track('sell');
      const bonus = tool.sellBonus(); total = Math.round(total * (1 + bonus));
      state.money += total;
      save(false); updateHud();   // مبيعات الشاحنة بالعملات فقط (بدون جواهر)
      message(`🚚 الشاحنة أخذت المحاصيل ودفعت ${fmt(total)} د.ع.${bonus ? ` (زيادة +${Math.round(bonus * 100)}%)` : ''}`);
    }, player.position.x, player.position.z, TRUCK_STOP_Z);
    message('تم طلب الشاحنة 🚚 — جاية من الباب لعندك.');
  },
  build: startUpgrade,
  move() {
    if (mv || pm || hm) return message('أنت تنقل شيئاً الآن: ثبّته أو ألغِ.');
    if (player.sleeping) return message('قم من النوم أولاً.');
    $('#side').classList.add('hidden'); $('#seedBar').classList.add('hidden');
    document.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(b => {   // الحظائر تظهر بالقائمة بس إذا مشتراة
      const k = b.dataset.move as EstateKind;
      if (PEN_KINDS.includes(k)) b.style.display = state.estate[k] >= 1 ? '' : 'none';
    });
    document.querySelectorAll<HTMLButtonElement>('[data-move="rest"]').forEach(b => { b.style.display = worker.owned ? '' : 'none'; });
    $('[data-move="tower"]').style.display = state.towerOwned ? '' : 'none';
    $('[data-move="hut"]').style.display = hut.save.level ? '' : 'none';
    $('#moveMenu').classList.toggle('hidden');
    message('اختر المبنى الذي تريد نقله.');
  },
  save() { save(true); }
};

// ---------- تعديل نبتة: ضغطة على النبتة أو زر «تعديل» ← نقل / تبديل / حذف ----------
const ray = new THREE.Raycaster();
let editing: Crop | null = null;
const pmDelete = $('#pmDelete');
const refundOf = (type: CropType) => Math.round(CROPS[type].seedCost * tool.refundRate());
const refundText = (c: Crop) => fmt(refundOf(c.type));   // الحذف يرجّع عملات حسب سعر الشتلة، حتى لو انشترت بالجواهر
/** اسم الصنف كما يظهر على الزرعة: «نخيل البرحي» بالمتجر ← «نخلة البرحي» */
function plantName(type: CropType) { return CROPS[type].name.replace(/^نخيل /, 'نخلة '); }
function openPlantMenu(c: Crop) {
  editing = c;
  const def = CROPS[c.type];
  $('#pmTitle').textContent = `${def.icon} ${plantName(c.type)}`;
  const st = c.growth < 1 ? `نمو ${Math.round(c.growth * 100)}%` : c.fruit >= 1 ? 'ناضج ✅' : `الثمر ${Math.round(c.fruit * 100)}%`;
  $('#pmInfo').textContent = def.decor ? 'للزينة فقط 🌸' : `${st} · ماء ${Math.round(c.water * 100)}%`;
  pmDelete.classList.remove('armed'); pmDelete.textContent = '🗑️ حذف';
  $('#plantMenu').classList.remove('hidden'); $('#editBtn').classList.add('hidden');
}
function closePlantMenu() { editing = null; $('#plantMenu').classList.add('hidden'); pmDelete.classList.remove('armed'); }
function onCanvasTap(cx: number, cy: number) {
  if (visiting || hunt.busy) return;
  if (mv || pm || pe || player.sleeping || !$('#store').classList.contains('hidden')) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
  const c = farm.pick(ray);
  if (!c) {
    closePlantMenu();
    const pv = pavers.pick(ray);
    if (!pv) return;
    if (Math.hypot(pv.x - player.position.x, pv.z - player.position.z) > 8) return message('قرّب من القطعة (أقل من 8 أمتار) حتى تحرّكها.');
    return startPaverEdit('move', pv.t, pv);
  }
  pavers.armed = null;
  if (Math.hypot(c.x - player.position.x, c.z - player.position.z) > 6) return message('قرّب من النبتة (أقل من 6 أمتار) حتى تعدّلها.');
  openPlantMenu(c); updateHud();
}
$('#editBtn').addEventListener('click', () => {
  const c = farm.nearestCrop(player.position, plantReach());
  if (c) openPlantMenu(c);
});
$('#plantMenu').querySelectorAll<HTMLButtonElement>('[data-pm]').forEach(b => b.addEventListener('click', () => {
  const c = editing, act = b.dataset.pm;
  if (act === 'close' || !c) return closePlantMenu();
  const def = CROPS[c.type];
  if (act === 'move') { closePlantMenu(); return startPlantMove(c); }
  if (act === 'delete') {
    if (!pmDelete.classList.contains('armed')) {   // أول ضغطة: تأكيد
      pmDelete.classList.add('armed'); pmDelete.textContent = `⚠️ تأكيد الحذف (+${refundText(c)})`;
      return;
    }
    const back = refundOf(c.type);
    farm.removeCrop(c); atm.scan(); state.money += back; save(false); closePlantMenu(); updateHud();
    return message(`تم حذف ${def.name} ورجع لك ${fmt(back)} د.ع.`);
  }
  if (act === 'swap') {
    closePlantMenu();
    message(`اختر الصنف الجديد بدل ${def.name} (يرجع لك ${refundText(c)} من القديم).`);
    plantStore.openPlant(name => {
      const id = CROP_BY_NAME[name];
      if (!id) return message(`المتجر: ${name}`);
      if (id === c.type) return message('هذا نفس الصنف، اختر صنف ثاني.');
      const np = priceOf(id, c);                                   // سعر الجديد (بدون حساب القديم بالعدّ)
      const coinNet = np.coins - refundOf(c.type);   // العملات: الجديد - اللي يرجع من القديم (القديم يرجع عملات دائماً)
      const gemNet = np.gems;                         // الجواهر: بس سعر الجديد إذا فوق الحد
      if (coinNet > 0 && state.money < coinNet) return message(`الرصيد لا يكفي: التبديل يكلّف ${fmt(coinNet)} د.ع.`);
      if (gemNet > 0 && state.gems < gemNet) return message(`جواهرك ما تكفي: التبديل يكلّف ${fmt(gemNet)} جوهرة 💎 وعندك ${fmt(state.gems)}.`);
      if (!farm.canReplace(c, id)) return message('ما يكفي مكان للصنف الجديد: يحتاج مسافة أكبر عن النباتات القريبة.');
      farm.replaceCrop(c, id, np.gems); atm.scan(); state.money -= coinNet; state.gems -= gemNet; save(false);
      $('#store').classList.add('hidden'); updateHud();
      const parts: string[] = [];
      if (coinNet) parts.push(coinNet > 0 ? `دفعت ${fmt(coinNet)} د.ع` : `رجع لك ${fmt(-coinNet)} د.ع`);
      if (gemNet) parts.push(gemNet > 0 ? `دفعت ${fmt(gemNet)} 💎` : `رجع لك ${fmt(-gemNet)} 💎`);
      message(`تم تبديل ${def.name} بـ ${CROPS[id].name}${parts.length ? ` (${parts.join(' · ')})` : ''}.`);
    }, c.type);
  }
}));

// ---------- نقل البيت / البئر / السوق ----------
const MOVE_NAMES: Record<PlaceKind, string> = { house: 'البيت', well: 'البئر والمضخة', tank: 'خزان الماء', tower: 'برج القنص', rest: 'استراحة العامل', market: 'السوق', coop: 'حظيرة الدجاج', goatpen: 'حظيرة الماعز', cowpen: 'حظيرة البقر' };
const MOVE_DIST: Record<PlaceKind, number> = { house: 10, well: 7, tank: 7, tower: 8, rest: 6, market: 6, coop: 6, goatpen: 7, cowpen: 8 };
let mv: { kind: PlaceKind; orig: [number, number]; origRot: number; x: number; z: number; ok: boolean; nx: number; nz: number; why?: PlaceKind | 'crops'; refund?: number; refundGems?: number; revert?: { lv: number; max: number } } | null = null;
// ---------- نقل نبتة (نخلة أو أي شتلة) ----------
let pm: { crop: Crop; ox: number; oz: number; ok: boolean } | null = null;
// 🛖 نقل الكوخ: يتبع اللاعب، أخضر = صالح
let hm: { ox: number; oz: number; or: number; nx: number; nz: number; ok: boolean; mark: THREE.Mesh } | null = null;
function hutMark(lv: number) {
  const [w, back, front] = hutArea(lv);
  return new THREE.PlaneGeometry(w * 2, back + front).translate(0, (back - front) / 2, 0);
}
function startHutMove() {
  const mark = new THREE.Mesh(hutMark(hut.save.level), new THREE.MeshBasicMaterial({ color: 0x33dd55, transparent: true, opacity: 0.35, depthWrite: false }));
  mark.rotation.x = -Math.PI / 2; scene.add(mark);
  hm = { ox: hut.save.x, oz: hut.save.z, or: hut.rot, nx: 0, nz: 0, ok: false, mark };
  $('#moveMenu').classList.add('hidden'); $('#moveBar').classList.remove('hidden');
  message('امشِ ودوّر الكاميرا: الكوخ يتبعك. أخضر = صالح، أحمر = غير صالح، وبعدين تثبيت.');
}
function updateHutMove() {
  if (!hm) return;
  // الباب دائماً باتجاه اللاعب (بخطوات 90 درجة)
  const rot = Math.round(cameraAngle / (Math.PI / 2)) * (Math.PI / 2);
  const [x, z] = hutClamp(
    Math.round(player.position.x - Math.sin(cameraAngle) * 6.5) + hm.nx,
    Math.round(player.position.z - Math.cos(cameraAngle) * 6.5) + hm.nz, rot, hut.save.level);
  hut.place(x, z, rot); hm.mark.position.set(x, 0.12, z); hm.mark.rotation.z = rot;
  hm.ok = hutFree(x, z, rot, hut.save.level);
  (hm.mark.material as THREE.MeshBasicMaterial).color.set(hm.ok ? 0x33dd55 : 0xee3333);
}
function endHutMove(restore: boolean) {
  if (!hm) return;
  if (restore) hut.place(hm.ox, hm.oz, hm.or);
  scene.remove(hm.mark); hm = null; $('#moveBar').classList.add('hidden');
}
function startPlantMove(target?: Crop) {
  const c = target ?? farm.nearestCrop(player.position, 4.5);
  if (!c) return message('قرّب من النبتة اللي تريد تنقلها (أقل من 4 أمتار) وجرب مرة ثانية.');
  pm = { crop: c, ox: c.x, oz: c.z, ok: true };
  $('#moveMenu').classList.add('hidden'); $('#moveBar').classList.remove('hidden');
  message('امشِ ودوّر الكاميرا: النبتة تتبعك. أخضر = مكان صالح، أحمر = غير صالح، ثم اضغط تثبيت.');
}
function endPlantMove(restore: boolean) {
  if (!pm) return;
  if (restore) farm.restoreCrop(pm.crop, pm.ox, pm.oz); else farm.finishMove(pm.crop);
  pm = null; $('#moveBar').classList.add('hidden');
}
function updatePlantMove() {
  if (!pm) return;
  const D = 2.8;
  pm.ok = farm.moveCrop(pm.crop, player.position.x - Math.sin(cameraAngle) * D, player.position.z - Math.cos(cameraAngle) * D);
}
// refund: إذا كانت حظيرة جديدة لسا ما تثبتت، الإلغاء يرجّع الفلوس ويشيلها
function beginMove(kind: PlaceKind, refund?: number, revert?: { lv: number; max: number }, refundGems = 0) {
  const p = world.getPlaces()[kind];
  if (kind === 'tower' && hunt.busy) return message('انزل من البرج أول وبعدين انقله.');
  mv = { kind, origRot: world.houseRot, orig: [p[0], p[1]], x: NaN, z: NaN, ok: true, nx: 0, nz: 0, refund, refundGems, revert };
  world.startMove(kind);
  if (state.pumpOn && kind === 'well') { state.pumpOn = false; world.setPumpOn(false); }
  $('#moveMenu').classList.add('hidden'); $('#moveBar').classList.remove('hidden');
  message(refund !== undefined
    ? `اختر مكان ${MOVE_NAMES[kind]}: امشِ ودوّر الكاميرا، الأخضر = صالح، الأحمر = غير صالح، والأسهم ⬆️⬇️⬅️➡️ تحرّكه متر متر، وبعدين تثبيت. (الإلغاء يرجّع فلوسك)`
    : `انقل ${MOVE_NAMES[kind]} لأي مكان تريده: امشِ ودوّر الكاميرا، الأخضر = صالح، الأحمر = غير صالح، والأسهم تحرّكه متر متر.`);
}
document.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.move === 'plant') return startPlantMove();
  if (b.dataset.move === 'hut') return startHutMove();
  beginMove(b.dataset.move as PlaceKind);
}));
// أسهم التحريك الدقيق: تزحزح المبنى متر متر بالنسبة لاتجاه الكاميرا (تبقى الإزاحة وانت تمشي)
document.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach(b => b.addEventListener('click', () => {
  if (hm) { const f = snap(-Math.sin(cameraAngle), -Math.cos(cameraAngle)), r = snap(Math.cos(cameraAngle), -Math.sin(cameraAngle)), d = b.dataset.nudge, [dx, dz] = d === 'up' ? f : d === 'down' ? [-f[0], -f[1]] : d === 'right' ? r : [-r[0], -r[1]]; hm.nx += dx; hm.nz += dz; return; }
  if (!mv) return message('الأسهم تحرّك المباني بس (مو النبتة).');
  const f = snap(-Math.sin(cameraAngle), -Math.cos(cameraAngle)), rt = snap(Math.cos(cameraAngle), -Math.sin(cameraAngle));
  const d = b.dataset.nudge, [dx, dz] = d === 'up' ? f : d === 'down' ? [-f[0], -f[1]] : d === 'right' ? rt : [-rt[0], -rt[1]];
  mv.nx += dx; mv.nz += dz; mv.x = NaN; mv.z = NaN;
}));
$('#moveMenuCancel').addEventListener('click', () => { $('#moveMenu').classList.add('hidden'); message('تم إلغاء النقل.', 2000); });
function endMove() { world.endMove(); mv = null; $('#moveBar').classList.add('hidden'); }
$('#moveOk').addEventListener('click', () => {
  if (hm) {
    if (!hm.ok) return message('المكان غير صالح (أحمر) للكوخ.');
    endHutMove(false); save(false); return message('تم نقل الكوخ وتثبيته.');
  }
  if (pm) {
    if (!pm.ok) return message('المكان غير صالح (أحمر): قريب من نبتة ثانية أو من عائق.');
    endPlantMove(false); save(false); return message('تم نقل النبتة وتثبيتها.');
  }
  if (!mv) return;
  if (!mv.ok) return message(mv.why === 'crops' ? 'المكان غير صالح (أحمر): توجد محاصيل (نخيل أو شتلات) بالمنطقة. انقلها أو غيّر المكان.' : mv.why ? `المكان غير صالح (أحمر): يتداخل مع ${MOVE_NAMES[mv.why]}. حرّكه بالأسهم أو غيّر المكان.` : 'المكان غير صالح (أحمر).');
  const name = MOVE_NAMES[mv.kind];
  endMove(); save(false); message(`تم نقل ${name} وتثبيته.`);
});
$('#moveCancel').addEventListener('click', () => {
  if (hm) { endHutMove(true); return message('تم إلغاء نقل الكوخ.'); }
  if (pm) { endPlantMove(true); return message('تم إلغاء نقل النبتة.'); }
  if (!mv) return;
  if (mv.kind === 'house') world.setHouseRot(mv.origRot);
  world.setPosition(mv.kind, mv.orig[0], mv.orig[1]);
  const fresh = mv, k = fresh.kind as EstateKind;
  endMove();
  if (fresh.refund !== undefined) {   // حظيرة جديدة ما تثبتت: نشيلها ونرجّع الفلوس (أو الجواهر)
    if (k === 'tower') setTowerOwned(false);
    state.money += fresh.refund; state.gems += fresh.refundGems ?? 0; state.estate[k] = fresh.revert?.lv ?? 0; state.estateMax[k] = fresh.revert?.max ?? 0; applyEstate(k); save(false); updateHud();
    return message(fresh.revert ? 'تم إلغاء التطوير ورجعت لك فلوسك.' : 'تم إلغاء الشراء ورجعت لك فلوسك.');
  }
  message('تم إلغاء النقل.');
});
// المبنى يتبع نظر الكاميرا أمام اللاعب (مع تقريب للشبكة)
function updateMove() {
  if (!mv) return;
  const D = MOVE_DIST[mv.kind];
  const tx = Math.round(player.position.x - Math.sin(cameraAngle) * D) + mv.nx;
  const tz = Math.round(player.position.z - Math.cos(cameraAngle) * D) + mv.nz;
  // البيت: الواجهة تواجه اللاعب دائماً أثناء النقل
  let turned = false;
  if (mv.kind === 'house' && Number.isFinite(mv.x)) {
    const ex = player.position.x - mv.x, ez = player.position.z - mv.z;
    const r = Math.abs(ex) > Math.abs(ez) ? (ex > 0 ? 1 : 3) : (ez > 0 ? 0 : 2);
    if (r !== world.houseRot) { world.setHouseRot(r); turned = true; }
  }
  // الحظيرة: الباب يواجه اللاعب دائماً أثناء النقل
  if (PEN_KINDS.includes(mv.kind as EstateKind)) {
    const ex = player.position.x - mv.x, ez = player.position.z - mv.z;
    if (Number.isFinite(ex)) world.setPenRot(mv.kind as 'coop' | 'goatpen' | 'cowpen', Math.abs(ex) > Math.abs(ez) ? (ex > 0 ? 1 : 3) : (ez > 0 ? 0 : 2));
  }
  const c = world.clampTarget(mv.kind, tx, tz);
  if (c.x === mv.x && c.z === mv.z && !turned) return;
  mv.x = c.x; mv.z = c.z;
  world.setPosition(mv.kind, c.x, c.z);
  const chk = world.placeCheck(mv.kind, c.x, c.z, (a, b2, c2, d) => farm.anyIn(a, b2, c2, d));
  mv.ok = chk.ok; mv.why = chk.with;
  world.showFootprint(mv.kind, c.x, c.z, mv.ok);
}
$('#penFeed').addEventListener('click', () => { feedAnimals($('#penBox').dataset.pen ?? ''); updateHud(); });
$('#penCollect').addEventListener('click', () => { collectProduce($('#penBox').dataset.pen ?? ''); updateHud(); });
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => { actions[btn.dataset.action!]?.(); updateHud(); });
});


// ---------- الحلقة الرئيسية ----------
function tryMove(dx: number, dz: number) {
  const nx = player.position.x + dx, nz = player.position.z + dz;
  if ((world.isBlocked(nx, nz, 0.45) && !world.isBlocked(player.position.x, player.position.z, 0.45)) || worker.blocks(nx, nz, 0.45) || hut.blocks(nx, nz, 0.45)) return;
  player.position.x = nx; player.position.z = nz;
}
let sleepReady = false;
let lastSeason = '';
let camR = 8.5, camPitch = 0.55;
const clock = new THREE.Clock();
let hudTimer = 0;
const up = new THREE.Vector3(0, 1, 0);
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);

  const f = keys.has('w') || keys.has('arrowup');
  const b = keys.has('s') || keys.has('arrowdown');
  const l = keys.has('a') || keys.has('arrowleft');
  const r = keys.has('d') || keys.has('arrowright');
  const move = new THREE.Vector3(Number(r) - Number(l) + stick.x, 0, Number(b) - Number(f) + stick.y);
  const power = Math.min(1, move.length());
  const moving = power > 0.12;
  if (moving && hut.seated) hut.stand();
  const running = power > 0.9;
  base.classList.toggle('run', running && stick.id !== -1);
  if (visiting) {   // كاميرا حرة فوق المزرعة: بدون لاعب ولا تفاعل
    if (moving) {
      move.normalize().applyAxisAngle(up, cameraAngle);
      const sp = dt * (running ? 26 : 5 + 14 * power);
      player.position.x = THREE.MathUtils.clamp(player.position.x + move.x * sp, -75, 75);
      player.position.z = THREE.MathUtils.clamp(player.position.z + move.z * sp, -75, 75);
    }
    player.position.y = 0; player.group.visible = false;
    const vp = Math.max(cameraPitch, 0.5), vx = player.position.x, vz = player.position.z;
    camera.position.set(vx + Math.sin(cameraAngle) * Math.cos(vp) * visitR, 1.2 + Math.sin(vp) * visitR, vz + Math.cos(cameraAngle) * Math.cos(vp) * visitR);
    camera.lookAt(vx, 0.5, vz); camera.updateMatrixWorld();
    state.time += dt / DAY_SECONDS * 0.4;
    if (state.time >= 0.7) { state.time = 0.3 + (state.time - 0.7); state.day++; }
    world.update(dt, vx, vz, false);
    flagPole.setWallLevel(wallFlagLv(state.estate.wall));
    flagPole.update(dt, camera.position.x, camera.position.z);
    atm.houseLevel = world.houseLevel;
    atm.update(dt, state.time, state.day, player.position, false);
    world.setShelter(atm.cur === 'snow'); world.setSnowCover(atm.snow);
    setFoliageLight(hemi.intensity / 2.0 - 0.18);
    upgrade.update(dt, 0, false);
    farm.update(dt);
    renderer.render(scene, camera);
    return;
  }
  // ---------- برج القنص: صعود / فوق البرج / السكوب (الكاميرا واللاعب بإيد الموديل) ----------
  if (hunt.update(dt, move, cameraAngle, cameraPitch)) {
    state.time += dt / DAY_SECONDS * 0.4;
    if (state.time >= 0.7) { state.time = 0.3 + (state.time - 0.7); state.day++; }
    world.update(dt, player.position.x, player.position.z, false);
    flagPole.setWallLevel(wallFlagLv(state.estate.wall));
    flagPole.update(dt, camera.position.x, camera.position.z);
    atm.houseLevel = world.houseLevel;
    atm.update(dt, state.time, state.day, player.position, false);
    hunt.postAtmosphere(scene.fog as THREE.Fog | null);
    world.setShelter(atm.cur === 'snow'); world.setSnowCover(atm.snow);
    setFoliageLight(hemi.intensity / 2.0 - 0.18);
    checkBuild();
    upgrade.update(dt, buildEndsAt ? 1 - (buildEndsAt - Date.now()) / (HOUSE_HOURS[houseMax] * 3600000) : 0, false);
    runPump(dt); runDrip(dt); farm.update(dt);
    hudTimer += dt; if (hudTimer > 0.25) { hudTimer = 0; updateHud(); }
    renderer.render(scene, camera);
    return;
  }
  if (moving || player.sleeping || mv || pm) autoOn = false;   // أي تحكم يدوي يلغي المشي التلقائي
  const auto = autoOn;
  base.classList.toggle('auto', auto);
  autoBtn.classList.toggle('on', auto);
  if ((moving || auto) && !player.sleeping) {
    if (auto) move.set(-Math.sin(cameraAngle), 0, -Math.cos(cameraAngle)); else move.normalize().applyAxisAngle(up, cameraAngle);
    const step = dt * (auto ? 5.5 : running ? 5.5 : 1.4 + 1.8 * power);   // متر/ثانية: تلقائي، ركض، مشي
    const px = player.position.x, pz = player.position.z;
    if (auto) {
      const nx = px + move.x * step * 2, nz = pz + move.z * step * 2;   // نشوف قدامه شوية
      if ((world.isBlocked(nx, nz, 0.5) && !world.isBlocked(px, pz, 0.5)) || worker.blocks(nx, nz, 0.5) || hut.blocks(nx, nz, 0.5) || farm.blockedAt(nx, nz, px, pz) || Math.abs(nx) > 60 || Math.abs(nz) > 60) {
        autoOn = false;
      }
    }
    if (!(auto && !autoOn)) { tryMove(move.x * step, 0); tryMove(0, move.z * step); }
    if (auto && autoOn && Math.hypot(player.position.x - px, player.position.z - pz) < step * 0.3) { autoOn = false; }
    // مساعدة الدخول والخروج: سحب خفيف لوسط الباب لمن يمشي باتجاهه
    if (world.houseBuilt && !mv) {
      const [lx, lz] = houseToLocal(player.position.x - HOUSE_POS.x, player.position.z - HOUSE_POS.z);
      const [, mz] = houseToLocal(move.x, move.z);
      if (Math.abs(mz) > 0.5 && Math.abs(lx) < 2.4 && lz > 1.5 && lz < 4.6) {
        const [dx, dz] = houseToWorld(-lx * Math.min(1, dt * 4), 0);
        tryMove(dx, dz);
      }
    }
    player.turn(move, dt); player.facing.copy(move);
  }
  // النوم على الجربايه: يتمدد أوتوماتيكياً، ويقوم بتحريك العصا
  if (player.sleeping) {
    if (!moving) sleepReady = true;          // لازم يترك العصا أولاً
    if (moving && sleepReady) {
      const bp = world.bedPos;
      player.setSleeping(false);
      const a = world.houseRot * Math.PI / 2;
      player.position.set(bp.x + 1.5 * Math.sin(a), 0, bp.z + 1.5 * Math.cos(a));
      message('صحيت من النوم.');
    }
  } else if (world.nearBed(player.position.x, player.position.z)) {
    const bp = world.bedPos;
    player.setSleeping(true, bp.x, bp.z, world.houseRot * Math.PI / 2); sleepReady = false;
    message('نمت على الجربايه 😴 — حرّك العصا حتى تقوم.');
  }
  // الخروج من البوابة الكبيرة إلى الشارع (الممر بعرض 5 فقط)
  const px = player.position.x, pz = player.position.z;
  if (!outside && pz > 46.2) outside = true;
  if (outside && Math.abs(px) < 2.4 && pz < 46) outside = false;
  if (outside) {
    player.position.x = THREE.MathUtils.clamp(px, -120, 120);
    player.position.z = THREE.MathUtils.clamp(pz, Math.abs(px) < 2.4 ? 40 : 46.2, 63.2);   // يبقى بالكراج/الرصيف (مو بنص الشارع)
  } else {
    const inGate = Math.abs(px) < 2.4;
    player.position.x = THREE.MathUtils.clamp(px, -43, 43);
    player.position.z = THREE.MathUtils.clamp(pz, -43, inGate ? 63.2 : 43);
  }
  if (!player.sleeping) player.position.y = 0;   // أثناء النوم يبقى على سطح الجربايه (كان ينزل داخل الفراش ويختفي)
  player.group.position.copy(player.position);
  player.animate(dt, auto ? 1 : moving ? (running ? 1 : power * 0.7) : 0);

  world.update(dt, player.position.x, player.position.z, player.sleeping);
  flagPole.setWallLevel(wallFlagLv(state.estate.wall));
  flagPole.update(dt, camera.position.x, camera.position.z);
  const inHouse = player.sleeping || world.inside(player.position.x, player.position.z);   // النايم داخل البيت دائماً: الطوابق العلوية تختفي ويبقى ظاهر
  const basePitch = inHouse ? Math.max(cameraPitch, 1.05) : cameraPitch;
  const Rwant = inHouse ? 7 : 8.5;
  // الكاميرا ما تلطش بالحيطان: نفحص خط النظر من اللاعب للكاميرا. إذا الجدار/السقف
  // بالطريق نرفع الكاميرا للأعلى (تطلع فوق الجدار) أو نقرّبها من اللاعب،
  // وبكل الأحوال اللاعب يبقى ظاهر.
  const tgtY = player.position.y + 1.2;
  // لما تكون ملصوق بجدار: الكاميرا ترتفع بس لا تصير فوق الراس تماماً ولا تقرب أكثر من اللازم
  const CAM_MAX_PITCH = inHouse ? 1.45 : 1.2, CAM_MIN_DIST = inHouse ? 1.0 : 3.0;
  const clearDist = (pt: number) => {
    const hxv = Math.sin(cameraAngle) * Math.cos(pt), hzv = Math.cos(cameraAngle) * Math.cos(pt), vy = Math.sin(pt);
    for (let t = 0.5; t <= Rwant; t += 0.2)
      if (world.camBlocked(player.position.x + hxv * t, tgtY + vy * t, player.position.z + hzv * t, 0.25) ||
          upgrade.camBlocked(player.position.x + hxv * t, tgtY + vy * t, player.position.z + hzv * t, 0.25))
        return Math.max(t - 0.45, CAM_MIN_DIST);
    return Rwant;
  };
  let wantPitch = basePitch, bestR = clearDist(basePitch);
  if (bestR < Rwant * 0.85) {
    let bestP = basePitch;
    for (let pt = basePitch + 0.15; pt <= CAM_MAX_PITCH; pt += 0.15) {
      const c = clearDist(pt);
      if (c > bestR) { bestR = c; bestP = pt; }
      if (c >= Rwant * 0.85) break;
    }
    wantPitch = bestP;
  }
  camPitch += (wantPitch - camPitch) * Math.min(1, dt * 6);
  // المسافة تُحسب على الزاوية الحالية الفعلية حتى ما تدخل بجدار أثناء الانتقال
  const Rok = clearDist(camPitch);
  camR = Rok < camR ? Rok : camR + (Rok - camR) * Math.min(1, dt * 4);
  const R = camR, pitch = camPitch;
  camera.position.set(
    player.position.x + Math.sin(cameraAngle) * Math.cos(pitch) * R,
    tgtY + Math.sin(pitch) * R,
    player.position.z + Math.cos(cameraAngle) * Math.cos(pitch) * R);
  // الحائط الخارجي (±45): إذا اللاعب جوه السور، الكاميرا تبقى جوه وياه وترتفع بدل ما تطلع ورا الحائط
  const IN = 44.2, pp = player.position;
  if (wallCount(state.estate.wall) > 0 && Math.abs(pp.x) < 45 && Math.abs(pp.z) < 45) {
    const cx = THREE.MathUtils.clamp(camera.position.x, -IN, IN), cz = THREE.MathUtils.clamp(camera.position.z, -IN, IN);
    const lost = Math.hypot(camera.position.x - cx, camera.position.z - cz);
    camera.position.set(cx, camera.position.y + lost * 0.7, cz);
  }
  camera.lookAt(player.position.x, 1.2, player.position.z);
  peekCamera(camera);
  paverFollow();
  updateHutMove();
  hut.update(player.position);
  if (hut.seated) {
    if (!hutSat) { hutSat = true; player.setSeated(true); }
    const q = hut.seat; player.position.set(q.x, -0.3, q.z); player.facing.set(-Math.sin(hut.rot), 0, -Math.cos(hut.rot)); player.group.rotation.y = Math.PI + hut.rot;
    hut.camera(camera);
  } else if (hutSat) { hutSat = false; player.setSeated(false); player.position.y = 0; }
  camera.updateMatrixWorld(); world.tvPlace(camera);   // قائمة التلفزيون فوق التلفزيون

  // الوقت والإضاءة
  state.time += dt / DAY_SECONDS * 0.4;   // النهار بس (0.3 → 0.7 من اليوم)، طول اليوم نفسه
  if (state.time >= 0.7) { state.time = 0.3 + (state.time - 0.7); state.day++; }
  atm.houseLevel = world.houseLevel;
  atm.update(dt, state.time, state.day, player.position, inHouse);
  const night = hut.night;   // ديسكو الكوخ: يعتّم الإضاءة حتى تبين الألوان
  (atm as any).dome.visible = !night;
  if (night) {
    hemi.intensity *= 0.2; sun.intensity *= 0.08;
    (scene.background as THREE.Color).set(0x07101f); scene.fog?.color.set(0x07101f);
  }
  world.setShelter(atm.cur === 'snow'); world.setSnowCover(atm.snow);
  setFoliageLight(hemi.intensity / 2.0 - 0.18);
  if (atm.season.name !== lastSeason) {   // الموسم يتغير لوحده: صيف ↔ شتاء
    if (lastSeason) message(atm.season.isWinter ? 'دخل فصل الشتاء ❄️ — الأجواء أبرد والنهار أقصر شوية.' : 'دخل فصل الصيف ☀️ — حر ونهار طويل.');
    lastSeason = atm.season.name;
  }
  checkBuild();
  upgrade.update(dt, buildEndsAt ? 1 - (buildEndsAt - Date.now()) / (HOUSE_HOURS[houseMax] * 3600000) : 0, inHouse);

  updateMove();
  updatePlantMove();
  runPump(dt);
  runDrip(dt);
  farm.update(dt);
  worker.update(dt, player.position, state.time);
  shaghool.update(dt, player.position, state.time);

  hudTimer += dt;
  if (hudTimer > 0.25) { hudTimer = 0; updateHud(); }
  renderer.render(scene, camera);
}
updateHud();
message('مرحباً بك في أرضك الجديدة', 4000);   // ترحيب يختفي بعد ثواني
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// أول شراء لاستراحة العامل أو الكوخ: اللاعب يختار المكان
let hadRest = worker.owned, hadHut = !!hut.save.level;
setInterval(() => {
  if (visiting || mv || pm) return;
  const rest = worker.owned, h = !!hut.save.level;
  const newRest = rest && !hadRest, newHut = h && !hadHut; hadRest = rest; hadHut = h;
  if (!newRest && !newHut) return;
  $('#store').classList.add('hidden'); $('#side').classList.add('hidden');
  if (newRest) beginMove('rest'); else startHutMove();
}, 700);
