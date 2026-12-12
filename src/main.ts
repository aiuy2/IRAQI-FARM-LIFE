import * as THREE from 'three';
import './style.css';
import { createWorld, PUMP_POS, MARKET_POS, HOUSE_POS, type PlaceKind } from './world';
import { createPlayer } from './player';
import { loadGame, saveGame, type SaveData } from './systems/save';
import { FarmSystems, type Crop } from './systems/farm';
import { HouseUpgrade } from './systems/houseUpgrade';
import { Lamps } from './systems/lamps';
import { Tractor, TRACTOR_SEAT_Y, IMPL_OFFSET, type Implement } from './systems/tractor';
import { Soil } from './systems/soil';
import { Tools } from './systems/tools';
import { initToolbar } from './systems/toolbar';
import { initStore, type ShopRow, type PaverShop, type ToolShop } from './store';
import { Pavers, PAVERS, PAVER_BY_ID, PAVER_REFUND, paverThumb, PAVER_LIMIT, type PaverItem, type PaverResult } from './systems/pavers';
import { Atmosphere, QUALITY_NAMES, QUALITY_ORDER, getQuality, setQuality } from './systems/weather';
import {
  CROPS, CROP_ORDER, CROP_BY_NAME, REFUND_RATE, TOOL_DEFS, TOOL_BY_ID, type CropType, START_MONEY, TANK_TIERS, PUMP_TIERS,
  PUMP_COST_PER_LITRE, DAY_SECONDS, HOUSE_NAMES, HOUSE_COSTS, HOUSE_HOURS, DRIP_COST, DRIP_TANK_FACTOR, ESTATE, ESTATE_KINDS, MARKET_BONUS, type EstateKind
} from './config';

// ---------- المشهد ----------
const host = document.querySelector<HTMLDivElement>('#game')!;
const scene = new THREE.Scene();
const quality = getQuality();   // خفيف / متوسط / عالي (من القائمة)
scene.background = new THREE.Color(0x9cc9df);
scene.fog = new THREE.Fog(0x9cc9df, 55, 150);
let outside = false;
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 340);
const renderer = new THREE.WebGLRenderer({ antialias: quality === 'high', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality !== 'low';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if (quality !== 'low') { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xddeeff, 0x786044, 2.0);
const sun = new THREE.DirectionalLight(0xffedc7, 2.0);
sun.position.set(-25, 45, 20);
scene.add(hemi, sun);

const world = createWorld(scene);
const player = createPlayer(scene);
const farm = new FarmSystems(scene, world);
const pavers = new Pavers(scene, world);
farm.paved = (x, z) => pavers.covers(x, z) || world.onTrack(x, z);   // ممنوع الزراعة على الأرصفة
// وضع التحكم الحر بالأرصفة (وضع جديدة أو نقل قطعة موجودة)
type PaverEdit = { kind: 'new' | 'move'; t: string; item: PaverItem | null; x: number; z: number; r: number;
  ox: number; oz: number; or: number; ok: boolean; dx: number; dz: number; armDel: boolean };
let pe: PaverEdit | null = null;

// ---------- الحالة والتحميل ----------
const saved = loadGame();
const clampLv = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
const tankLv0 = clampLv(saved.tankLevel, TANK_TIERS.length - 1);
const state = {
  money: saved.money ?? START_MONEY,
  tankLevel: tankLv0,
  tankColor: (typeof saved.tankColor === 'number' ? saved.tankColor : null) as number | null,
  pumpLevel: clampLv(saved.pumpLevel, PUMP_TIERS.length - 1),
  tank: Math.min(TANK_TIERS[tankLv0].cap, saved.waterLitres ?? 0),
  pumpOn: false,
  dripOwned: saved.dripOwned ?? false,
  dripOn: (saved.dripOwned ?? false) && (saved.dripOn ?? true),
  tools: new Set<string>((saved.tools ?? []).filter(id => TOOL_BY_ID[id])),   // أدوات الزراعة المشتراة
  time: saved.time ?? 0.3,
  day: saved.day ?? 1,
  selected: 'tomato' as CropType,
  estate: Object.fromEntries(ESTATE_KINDS.map(k => [k, clampLv(saved.estate?.[k], 3)])) as Record<EstateKind, number>,   // تطوير السوق/البوابة/الحائط/الإضاءة
  paverSel: null as string | null,   // آخر رصيف اشتراه اللاعب (زر «قطعة ثانية»)
  inventory: { ...Object.fromEntries(CROP_ORDER.map(t => [t, 0])), ...Object.fromEntries(Object.entries(saved.inventory ?? {}).filter(([k, v]) => CROPS[k] && Number.isFinite(v))) } as Record<CropType, number>
};
let buildEndsAt = Number(saved.buildEndsAt) || 0;
const tankCap = () => TANK_TIERS[state.tankLevel].cap;
world.setHouseLevel(saved.houseLevel ?? (saved.houseBuilt ? 1 : 0));
world.setPlaces(saved.places);
if (saved.marketName) world.setMarketName(saved.marketName);
const upgrade = new HouseUpgrade(scene);
upgrade.setLevel(world.houseLevel, world.houseGroup);
farm.restore(saved.crops);
pavers.restore(saved.pavers);
if (saved.player) player.position.set(saved.player[0], 0, saved.player[2]);
if (saved.player && saved.tractor && Math.hypot(saved.tractor[0] - saved.player[0], saved.tractor[1] - saved.player[2]) < 1.5) {
  // كان راكب الجرار وقت الحفظ: ينزل جنبه بدل ما يطلع داخله
  const sd = saved.tractor[2] + Math.PI / 2;
  player.position.set(saved.tractor[0] + Math.sin(sd) * 1.9, 0, saved.tractor[1] + Math.cos(sd) * 1.9);
}
world.setTankStyle(state.tankColor);
world.setTankLevel(state.tankLevel);
world.setTankFraction(state.tank / tankCap());
world.setPumpOn(false);
farm.setDrip(state.dripOn);
// ---------- تأثير أدوات الزراعة (كل أداة تشتغل بمجرد شرائها) ----------
const hasTool = (id: string) => state.tools.has(id);
const tool = {
  irrigateRadius: () => 5 + (hasTool('bucket') ? 2 : 0) + (hasTool('hose') ? 3 : 0),
  waterFactor: () => hasTool('sprinkler') ? 0.75 : 1,
  harvestRadius: () => 4 + (hasTool('sickle') ? 2 : 0),
  yieldMult: () => 1 + (hasTool('fertilizer') ? 0.15 : 0) + (hasTool('gloves') ? 0.1 : 0),
  sellRange: () => hasTool('cart') ? 20 : 9,
  sellBonus: () => hasTool('basket') ? 0.1 : 0,
  refundRate: () => hasTool('axe') ? 0.75 : REFUND_RATE
};
function applyTools() {
  farm.mods.growth = 1 + (hasTool('hoe') ? 0.1 : 0) + (hasTool('tractor') ? 0.2 : 0);
  farm.mods.treeRegrow = hasTool('shears') ? 1.3 : 1;
}
applyTools();
// ---------- مجسمات الأدوات بيد الشخصية + قائمة الأدوات ----------
const tools3d = new Tools(scene, player);
tools3d.loadFraction = () => Math.min(1, CROP_ORDER.reduce((a, t) => a + (state.inventory[t] ?? 0), 0) / 40);
tools3d.setOwned(state.tools);
tools3d.restore(saved.toolEquip);
initToolbar(tools3d);
// ---------- الجرار: يظهر بعد الشراء، تركبه وتسوق بسرعة أكبر ----------
const tractor = new Tractor(scene);
let riding = false;
const TRACTOR_SPEED = 1.8;
// حالة قيادة الجرار: الاتجاه الفعلي للجرار، زاوية الدواليب، والسرعة (موجب أمام / سالب ورا)
let tHeading = 0, tSteer = 0, tSpeed = 0;
let rideCmd: { top: number; mx: number; mz: number } | null = null;
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const gripL = new THREE.Vector3(), gripR = new THREE.Vector3();
function syncTractor(spawn = false) {
  if (!hasTool('tractor')) { tractor.setVisible(false); return; }
  tractor.setVisible(true);
  if (saved.tractor && !spawn) { tractor.place(saved.tractor[0], saved.tractor[1], saved.tractor[2]); return; }
  // أول مرة: يوقف قدام اللاعب
  const px = player.position.x, pz = player.position.z, yaw = player.group.rotation.y;
  tractor.place(THREE.MathUtils.clamp(px + Math.sin(yaw) * 3.5, -40, 40), THREE.MathUtils.clamp(pz + Math.cos(yaw) * 3.5, -40, 40), yaw);
}
syncTractor();
// الفدان والخرماشة: الأداة المركّبة تنحفظ، وآثارها على الأرض تنحفظ هم
const soil = new Soil(scene);
soil.restore(saved.soil);
let implement: Implement = (['plow', 'harrow'] as string[]).includes(saved.implement ?? '') ? saved.implement as Implement : 'none';
tractor.setImplement(implement);
let manualLift = false, autoLift = false, autoLiftMsgAt = 0;
const implPos = new THREE.Vector3();
const atm = new Atmosphere(scene, camera, renderer, hemi, sun, quality);
atm.restore(saved.weather);
const lamps = new Lamps(scene, quality);
const applyEstate = (k: EstateKind) => { if (k === 'lights') lamps.setLevel(state.estate.lights); else world.setEstate(k, state.estate[k]); };
ESTATE_KINDS.forEach(applyEstate);
atm.scan();

// ---------- واجهة ----------
const $ = (id: string) => document.querySelector<HTMLElement>(id)!;
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
function message(text: string) { $('#message').textContent = text; }
/** مدى ظهور اسم النبتة وزر التعديل: ما يطلع وانت ماشي على الرصيف، فقط لمن تنزل منه وتقرّب من النبتة */
const PLANT_REACH = 2.0;
function plantReach() { return world.onPaver(player.position.x, player.position.z) ? 0 : PLANT_REACH; }

function updateHud() {
  $('#money').textContent = `الرصيد: ${fmt(state.money)} د.ع`;
  $('#water').textContent = `الماء: ${fmt(state.tank)} / ${fmt(tankCap())} لتر${state.pumpOn ? ' 🔌' : ''}`;
  const h = Math.floor(state.time * 24), m = Math.floor((state.time * 24 - h) * 60);
  $('#clock').textContent = `اليوم ${state.day} — ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${atm.icon} ${atm.tempC}°`;
  $('#season').textContent = `${atm.season.icon} ${atm.season.name}`;
  document.querySelector<HTMLButtonElement>('[data-action="quality"]')!.textContent = `🎨 الرسوميات: ${QUALITY_NAMES[quality]}`;
  const sumKind = (...ks: string[]) => CROP_ORDER.reduce((n, t) => n + (ks.includes(CROPS[t].kind) ? state.inventory[t] : 0), 0);
  const otherVeg = CROP_ORDER.reduce((n, t) => n + (CROPS[t].kind === 'veg' && !['tomato', 'cucumber', 'eggplant'].includes(t) ? state.inventory[t] : 0), 0);
  $('#inv').textContent = `🍅${state.inventory.tomato}  🥒${state.inventory.cucumber}  🍆${state.inventory.eggplant}  🥬${otherVeg}  🌴${sumKind('palm')}  🍊${sumKind('citrus')}  🌹${sumKind('rose')}  🌼${sumKind('flower', 'herb')}`.replace(/\s+🌹0/, '').replace(/\s+🌼0/, '');
  $('#house').textContent = buildEndsAt ? `🔨 مستوى ${world.houseLevel + 1} · باقي ${timeLeft()}` : `🏠 ${HOUSE_NAMES[world.houseLevel]}`;
  const buildBtn = document.querySelector<HTMLButtonElement>('[data-action="build"]')!;
  const cost = world.nextHouseCost();
  buildBtn.textContent = buildEndsAt ? `🔨 باقي ${timeLeft()}` : cost ? `🏠 ${world.houseLevel ? 'تطوير' : 'بناء'} (${fmt(cost)})` : '🏠 البيت مكتمل';
  const pumpBtn = document.querySelector<HTMLButtonElement>('[data-action="water"]')!;
  pumpBtn.textContent = state.pumpOn ? '⏹ إيقاف المضخة' : '💧 تشغيل المضخة';
  document.querySelector<HTMLButtonElement>('[data-action="drip"]')!.textContent = !state.dripOwned ? `💦 شراء منظومة التنقيط (${fmt(DRIP_COST)})` : state.dripOn ? '💦 التنقيط التلقائي: شغّال ✅' : '💦 التنقيط التلقائي: متوقف ⏸';
  document.querySelectorAll<HTMLButtonElement>('[data-crop]').forEach(b =>
    b.classList.toggle('selected', b.dataset.crop === state.selected));
  $('#seedBtn').textContent = CROPS[state.selected].icon;
  const free = $('#plantMenu').classList.contains('hidden') && $('#moveBar').classList.contains('hidden') && $('#store').classList.contains('hidden') && !player.sleeping && !pe;
  $('#editBtn').classList.toggle('hidden', !(free && farm.nearestCrop(player.position, plantReach())));
  const nearTractor = hasTool('tractor') && tractor.visible && Math.hypot(tractor.x - player.position.x, tractor.z - player.position.z) < 4;
  $('#tractorBtn').classList.toggle('hidden', !((riding || nearTractor) && !player.sleeping && $('#store').classList.contains('hidden')));
  $('#tractorBtn').textContent = riding ? '⬇ انزل من الجرار' : '🚜 اركب الجرار';
  $('#implBar').classList.toggle('hidden', !(riding && !player.sleeping && $('#store').classList.contains('hidden')));
  document.querySelectorAll<HTMLElement>('[data-impl]').forEach(b => b.classList.toggle('on', b.dataset.impl === implement));
  $('#implLift').classList.toggle('hidden', implement === 'none');
  $('#implLift').textContent = (manualLift || autoLift) ? '⬇ إنزال' : '⬆ رفع';
  const pd = state.paverSel ? PAVER_BY_ID[state.paverSel] : null;
  $('#paverBar').classList.toggle('hidden', !(pd && free));
  if (pd) $('#paverMore').textContent = `🧱 قطعة ثانية: ${pd.name} (${fmt(pd.price)})`;
  const doorBtn = $('#doorBtn');
  doorBtn.classList.add('hidden'); // الباب أوتوماتيكي
  const n = farm.nearest(player.position, plantReach());
  $('#hint').textContent = n
    ? CROPS[n.type].decor ? `${CROPS[n.type].icon} ${CROPS[n.type].name} · للزينة 🌸` : `${CROPS[n.type].icon} ${n.fruit >= 1 ? 'ناضج — اضغط حصاد' : n.growth < 1 ? `نمو ${Math.round(n.growth * 100)}%` : `الثمر ${Math.round(n.fruit * 100)}%`} · ماء ${Math.round(n.water * 100)}%${n.water < 0.12 ? ' ⚠ عطشان' : ''}`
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
      price: t.cost, status: i === state.tankLevel ? 'current' : i < state.tankLevel ? 'owned' : 'available'
    }));
    PUMP_TIERS.forEach((p, i) => rows.push({
      id: `pump:${i}`, name: p.name, emoji: '🔌', bg: ['#5d6d7e', '#7a6a3a', '#a0522d'][i],
      desc: `${fmt(p.lps)} لتر بالثانية`,
      price: p.cost, status: i === state.pumpLevel ? 'current' : i < state.pumpLevel ? 'owned' : 'available'
    }));
    rows.push(state.dripOwned
      ? { id: 'drip', name: 'منظومة التنقيط', emoji: '💦', bg: '#2f7fa8', price: 0, status: 'owned',
          desc: state.dripOn ? 'شغّالة ✅ تسقي النخيل والورد تلقائياً' : 'متوقفة ⏸ اضغط لتشغيلها', btn: state.dripOn ? '⏸ إيقاف' : '▶ تشغيل' }
      : { id: 'drip', name: 'منظومة التنقيط', emoji: '💦', bg: '#2f7fa8', price: DRIP_COST, status: 'available',
          desc: `ري موفّر للماء: تسقي النخيل والورد تلقائياً وتصرف ${Math.round(DRIP_TANK_FACTOR * 100)}% بس من الماء` });
    return rows;
  },
  buy(id: string) {
    if (id === 'drip') { actions.drip(); return; }
    const [kind, idx] = id.split(':'); const lv = Number(idx);
    if (kind === 'tank') {
      const t = TANK_TIERS[lv]; if (!t || lv <= state.tankLevel) return message('عندك خزان بهذا الحجم أو أكبر.');
      if (state.money < t.cost) return message(`${t.name} سعره ${fmt(t.cost)} د.ع، رصيدك ما يكفي.`);
      state.money -= t.cost; state.tankLevel = lv;
      world.setTankLevel(lv); world.setTankFraction(state.tank / tankCap());
      save(false); return message(`تم شراء ${t.name} ✅ وانتصب مكان الخزان القديم.`);
    }
    const p = PUMP_TIERS[lv]; if (!p || lv <= state.pumpLevel) return message('عندك مضخة بهذه القوة أو أقوى.');
    if (state.money < p.cost) return message(`${p.name} سعرها ${fmt(p.cost)} د.ع، رصيدك ما يكفي.`);
    state.money -= p.cost; state.pumpLevel = lv; save(false);
    message(`تم شراء ${p.name} ✅ (${fmt(p.lps)} لتر بالثانية).`);
  }
};
// ---------- متجر أدوات الزراعة ----------
const toolShop: ToolShop = {
  money: () => state.money,
  rows: (): ShopRow[] => TOOL_DEFS.map(t => ({ id: t.id, name: t.name, emoji: t.emoji, bg: t.bg, desc: t.desc, price: t.price, status: hasTool(t.id) ? 'owned' : 'available', img: tools3d.icons()[t.id] })),
  buy(id: string) {
    const t = TOOL_BY_ID[id]; if (!t || hasTool(id)) return;
    if (state.money < t.price) return message(`${t.name} سعرها ${fmt(t.price)} د.ع، رصيدك ما يكفي.`);
    state.money -= t.price; state.tools.add(id); applyTools(); tools3d.setOwned(state.tools, true); if (id === 'tractor') syncTractor(true); save(false);
    message(id === 'tractor' ? 'تم شراء الجرار ✅ واگف قدامك بالمزرعة، قرّب منه واضغط «اركب الجرار» 🚜 (سرعة أكبر + النمو أسرع 20%).' : `تم شراء ${t.name} ✅ ${t.desc}.`);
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
  const cost = world.nextHouseCost();
  if (!cost) return message('بيتك واصل آخر مستوى 👑');
  if (state.money < cost) return message(`تحتاج ${fmt(cost)} د.ع للتطوير.`);
  state.money -= cost; buildEndsAt = Date.now() + HOUSE_HOURS[world.houseLevel] * 3600000;
  upgrade.setBuilding(world.houseLevel + 1); save(false);
  message(`بدأ العمال بالبناء 👷 المدة ${duration(HOUSE_HOURS[world.houseLevel])}.`);
}
function checkBuild() {
  if (!buildEndsAt || Date.now() < buildEndsAt) return;
  buildEndsAt = 0; world.buildHouse(); upgrade.setBuilding(0);
  upgrade.setLevel(world.houseLevel, world.houseGroup); atm.scan(); save(false);
  message(`مبروك 🎉 اكتمل البناء: ${HOUSE_NAMES[world.houseLevel]}`);
}
const houseShop = {
  money: () => state.money,
  rows: (): ShopRow[] => HOUSE_COSTS.map((price, i) => {
    const lv = i + 1, cur = world.houseLevel;
    const status = lv === cur ? 'current' : lv < cur ? 'owned' : lv === cur + 1 && !buildEndsAt ? 'available' : 'locked';
    return {
      id: String(lv), name: `${lv}. ${HOUSE_NAMES[lv]}`, emoji: lv >= 9 ? '🏰' : lv >= 4 ? '🏘️' : '🏠',
      bg: lv >= 9 ? '#b8962e' : '#7a6a3a', price, status,
      desc: `مدة البناء: ${duration(HOUSE_HOURS[i])}`,
      label: buildEndsAt && lv === cur + 1 ? `👷 ${timeLeft()}` : undefined
    };
  }),
  buy: () => startUpgrade()
};
if (buildEndsAt) upgrade.setBuilding(world.houseLevel + 1);

// ---------- تطوير المزرعة: السوق · باب المزرعة · الحائط · إضاءة الكهرباء ----------
const estateShop = (kind: EstateKind) => ({
  money: () => state.money,
  rows: (): ShopRow[] => ESTATE[kind].tiers.map((t, lv) => {
    const cur = state.estate[kind];
    return {
      id: `${kind}:${lv}`, name: `${lv}. ${t.name}`, emoji: ESTATE[kind].icon, bg: ESTATE[kind].bg, price: t.cost, desc: t.desc,
      status: lv === cur ? 'current' : lv < cur ? 'owned' : lv === cur + 1 ? 'available' : 'locked'
    } as ShopRow;
  }),
  buy(id: string) {
    const lv = Number(id.split(':')[1]), t = ESTATE[kind].tiers[lv];
    if (!t || lv !== state.estate[kind] + 1) return message('اشترِ المستويات بالترتيب.');
    if (state.money < t.cost) return message(`${t.name} سعره ${fmt(t.cost)} د.ع، رصيدك ما يكفي.`);
    state.money -= t.cost; state.estate[kind] = lv; applyEstate(kind); save(false); updateHud();
    message(`تم شراء ${t.name} ✅`);
  }
});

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
function endPaverEdit(restore: boolean) {
  if (!pe) return;
  if (pe.kind === 'new') pavers.endGhost();
  else { if (restore && pe.item) pavers.moveItem(pe.item, pe.ox, pe.oz, pe.or); pavers.hideMarker(); }
  pe = null; $('#paverPad').classList.add('hidden'); updateHud();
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

const plantStore = initStore(name => {
  const id = CROP_BY_NAME[name];
  if (!id) return message(`المتجر: ${name}`);
  state.selected = id; $('#store').classList.add('hidden');
  if (CROPS[id].decor) { plantCrop(id); return updateHud(); }   // الورد والزهور: تشتريها وتظهر قدامك مباشرة
  message(`اخترت ${CROPS[id].name} — سعر الشتلة ${fmt(CROPS[id].seedCost)} د.ع. وقف بالمكان اللي تريده واضغط «زراعة».`);
  updateHud();
}, waterShop, () => state.selected, houseShop, paverShop, toolShop,
  Object.fromEntries(ESTATE_KINDS.map(k => [k, {
    icon: ESTATE[k].icon, name: ESTATE[k].name, shop: estateShop(k),
    rename: k === 'market' ? { get: () => world.marketName, set: (n: string) => { world.setMarketName(n); save(false); message(`تم تغيير اسم السوق إلى «${world.marketName}» ✅`); } } : undefined
  }])) as Record<EstateKind, { icon: string; name: string; shop: ReturnType<typeof estateShop>; rename?: { get(): string; set(n: string): void } }>);
$('#menuToggle').addEventListener('click', () => $('#side').classList.toggle('hidden'));

// ---------- الحفظ ----------
function collect(): SaveData {
  return {
    money: state.money, waterLitres: Math.round(state.tank),
    player: [player.position.x, player.position.y, player.position.z],
    houseBuilt: world.houseBuilt, houseLevel: world.houseLevel, buildEndsAt, places: world.getPlaces(),
    crops: farm.serialize(), pavers: pavers.serialize(), inventory: state.inventory, pumpOn: state.pumpOn,
    tankLevel: state.tankLevel, pumpLevel: state.pumpLevel, tankColor: state.tankColor,
    implement, soil: soil.serialize(),
    dripOwned: state.dripOwned, dripOn: state.dripOn, tools: [...state.tools], toolEquip: tools3d.serialize(), tractor: hasTool('tractor') ? [tractor.x, tractor.z, tractor.yaw] : undefined, weather: atm.serialize(),
    time: state.time, day: state.day, estate: state.estate, marketName: world.marketName
  };
}
function save(manual: boolean) {
  const ok = saveGame(collect());
  $('#saveInfo').textContent = ok ? '💾 تم الحفظ' : '⚠ فشل الحفظ';
  setTimeout(() => { $('#saveInfo').textContent = ''; }, 1800);
  if (manual) message(ok ? 'تم حفظ تقدمك على هذا الجهاز.' : 'تعذر الحفظ: مساحة التخزين غير متاحة.');
}
setInterval(() => save(false), 15000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(false); });
addEventListener('pagehide', () => save(false));

// ---------- الإدخال ----------
const keys = new Set<string>();
let cameraAngle = 0, cameraPitch = 0.55;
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
  if (e.pointerId !== dragId) return;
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

const dist = (v: THREE.Vector3) => Math.hypot(v.x - player.position.x, v.z - player.position.z);

// ---------- الإجراءات ----------
function togglePump() {
  if (state.pumpOn) { state.pumpOn = false; world.setPumpOn(false); return message('تم إيقاف المضخة.'); }
  if (dist(PUMP_POS) > 7) return message('اقترب من المضخة الكهربائية قرب البئر.');
  if (state.tank >= tankCap()) return message('الخزان ممتلئ.');
  if (state.money < 1) return message('لا يوجد رصيد لفاتورة الكهرباء.');
  state.pumpOn = true; world.setPumpOn(true);
  message('تشغيل المضخة: تسحب الماء من البئر إلى الخزان (كهرباء 250 د.ع لكل 1000 لتر).');
}
let dripWarnAt = 0;
function runDrip(dt: number) {
  // تنقيط تلقائي: يبقى شغّال دائماً ويعوّض أي ماء تصرفه النخلة، ما يوقف إذا كملت
  if (!state.dripOwned || !state.dripOn) return;
  if (state.tank < 1) {
    if (farm.palmCount && performance.now() - dripWarnAt > 30000) { dripWarnAt = performance.now(); message('الخزان فارغ: التنقيط واگف. شغّل المضخة.'); }
    return;
  }
  const used = farm.drip(dt, state.tank / DRIP_TANK_FACTOR);   // لترات وصلت للنخيل
  if (used > 0) { state.tank = Math.max(0, state.tank - used * DRIP_TANK_FACTOR); world.setTankFraction(state.tank / tankCap()); }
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

function plantCrop(id: CropType) {
  if (world.inside(player.position.x + player.facing.x * 1.5, player.position.z + player.facing.z * 1.5)) return message('ما تگدر تزرع داخل البيت.');
  const def = CROPS[id];
  if (state.money < def.seedCost) return message(`الرصيد لا يكفي لشراء ${def.name} (${fmt(def.seedCost)} د.ع).`);
  const r = farm.plant(id, player.position, player.facing);
  if (r === 'ok') {
    atm.scan(); state.money -= def.seedCost; tools3d.play('plant');
    if (def.decor) { save(false); message(`تم وضع ${def.name} قدامك 🌸 (للزينة فقط، ما تحتاج سگي ولا حصاد).`); }
    else message(`تمت زراعة ${def.name}. اسقها بالري وانتظر النضج.`);
  }
  else if (r === 'occupied') message('هذا المكان مزروع بالفعل، ابتعد خطوة وجرب مرة ثانية (النخلة تحتاج 4 أمتار من النخلة اللي گبلها).');
  else if (r === 'paved') message('ما تگدر تزرع على الممر أو الرصيف، ابتعد عنه شوي وازرع بالتراب.');
  else if (r === 'blocked') message('لا يمكن الزراعة هنا (عائق).');
  else message('هذا خارج حدود الأرض الزراعية.');
}
const actions: Record<string, () => void> = {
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
    const wf = tool.waterFactor();   // الرشاش يوفّر ماء: النبات ياخذ الكمية كاملة والخزان ينقص أقل
    const r = farm.irrigate(player.position, tool.irrigateRadius(), state.tank / wf);
    if (!r.count) return message('لا توجد نباتات عطشانة قريبة منك.');
    const spent = Math.round(r.litres * wf);
    state.tank = Math.max(0, state.tank - spent); world.setTankFraction(state.tank / tankCap());
    const wc = farm.nearestCrop(player.position, tool.irrigateRadius()); tools3d.play('irrigate', wc ? new THREE.Vector3(wc.x, 0, wc.z) : null);
    message(`تم ري ${r.count} نبات باستخدام ${fmt(spent)} لتر.`);
  },
  harvest() {
    const got = farm.harvest(player.position, tool.harvestRadius());
    const parts: string[] = [];
    const ym = tool.yieldMult();
    for (const t of CROP_ORDER) { const raw = got[t]; if (raw) { const n = Math.max(raw, Math.round(raw * ym)); state.inventory[t] += n; parts.push(`${n} ${CROPS[t].product}`); } }
    if (parts.length) { const hc = farm.nearestCrop(player.position, tool.harvestRadius()); tools3d.play('harvest', hc ? new THREE.Vector3(hc.x, 0, hc.z) : null); }
    message(parts.length ? `تم الحصاد: ${parts.join('، ')}.` : 'لا يوجد محصول ناضج قريب منك.');
  },
  sell() {
    if (dist(MARKET_POS) > tool.sellRange()) return message('اذهب إلى السوق (الخيمة المخططة) لبيع المحاصيل.');
    let total = 0;
    for (const t of CROP_ORDER) { total += state.inventory[t] * CROPS[t].unitPrice; state.inventory[t] = 0; }
    if (!total) return message('لا توجد محاصيل للبيع. احصد أولاً.');
    const bonus = (MARKET_BONUS[state.estate.market] ?? 0) + tool.sellBonus(); total = Math.round(total * (1 + bonus));
    state.money += total; message(`تم بيع المحاصيل بمبلغ ${fmt(total)} د.ع.${bonus ? ` (زيادة +${Math.round(bonus * 100)}%)` : ''}`);
  },
  build: startUpgrade,
  move() {
    if (mv || pm) return message('أنت تنقل شيئاً الآن: ثبّته أو ألغِ.');
    if (player.sleeping) return message('قم من النوم أولاً.');
    $('#side').classList.add('hidden'); $('#seedBar').classList.add('hidden');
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
function openPlantMenu(c: Crop) {
  editing = c;
  const def = CROPS[c.type];
  $('#pmTitle').textContent = `${def.icon} ${def.name}`;
  const st = c.growth < 1 ? `نمو ${Math.round(c.growth * 100)}%` : c.fruit >= 1 ? 'ناضج ✅' : `الثمر ${Math.round(c.fruit * 100)}%`;
  $('#pmInfo').textContent = def.decor ? 'للزينة فقط 🌸' : `${st} · ماء ${Math.round(c.water * 100)}%`;
  pmDelete.classList.remove('armed'); pmDelete.textContent = '🗑️ حذف';
  $('#plantMenu').classList.remove('hidden'); $('#editBtn').classList.add('hidden');
}
function closePlantMenu() { editing = null; $('#plantMenu').classList.add('hidden'); pmDelete.classList.remove('armed'); }
function onCanvasTap(cx: number, cy: number) {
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
      pmDelete.classList.add('armed'); pmDelete.textContent = `⚠️ تأكيد الحذف (+${fmt(refundOf(c.type))})`;
      return;
    }
    const back = refundOf(c.type);
    tools3d.play('delete', new THREE.Vector3(c.x, 0, c.z));
    farm.removeCrop(c); atm.scan(); state.money += back; save(false); closePlantMenu(); updateHud();
    return message(`تم حذف ${def.name} ورجع لك ${fmt(back)} د.ع.`);
  }
  if (act === 'swap') {
    closePlantMenu();
    message(`اختر الصنف الجديد بدل ${def.name} (يرجع لك ${fmt(refundOf(c.type))} د.ع من القديم).`);
    plantStore.openPlant(name => {
      const id = CROP_BY_NAME[name];
      if (!id) return message(`المتجر: ${name}`);
      if (id === c.type) return message('هذا نفس الصنف، اختر صنف ثاني.');
      const cost = CROPS[id].seedCost - refundOf(c.type);
      if (state.money < cost) return message(`الرصيد لا يكفي: التبديل يكلّف ${fmt(cost)} د.ع.`);
      if (!farm.canReplace(c, id)) return message('ما يكفي مكان للصنف الجديد: يحتاج مسافة أكبر عن النباتات القريبة.');
      farm.replaceCrop(c, id); atm.scan(); state.money -= cost; save(false);
      $('#store').classList.add('hidden'); updateHud();
      message(`تم تبديل ${def.name} بـ ${CROPS[id].name} ${cost >= 0 ? `(دفعت ${fmt(cost)} د.ع)` : `(رجع لك ${fmt(-cost)} د.ع)`}.`);
    }, c.type);
  }
}));

// ---------- نقل البيت / البئر / السوق ----------
const MOVE_NAMES: Record<PlaceKind, string> = { house: 'البيت', well: 'البئر والخزان', market: 'السوق' };
const MOVE_DIST: Record<PlaceKind, number> = { house: 10, well: 7, market: 6 };
let mv: { kind: PlaceKind; orig: [number, number]; x: number; z: number; ok: boolean } | null = null;
// ---------- نقل نبتة (نخلة أو أي شتلة) ----------
let pm: { crop: Crop; ox: number; oz: number; ok: boolean } | null = null;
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
document.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.move === 'plant') return startPlantMove();
  const kind = b.dataset.move as PlaceKind;
  const p = world.getPlaces()[kind];
  mv = { kind, orig: [p[0], p[1]], x: NaN, z: NaN, ok: true };
  world.startMove(kind);
  if (state.pumpOn && kind === 'well') { state.pumpOn = false; world.setPumpOn(false); }
  $('#moveMenu').classList.add('hidden'); $('#moveBar').classList.remove('hidden');
  message(`انقل ${MOVE_NAMES[kind]}: امشِ ودوّر الكاميرا، المربع الأخضر = مكان صالح، الأحمر = غير صالح.`);
}));
function endMove() { world.endMove(); mv = null; $('#moveBar').classList.add('hidden'); }
$('#moveOk').addEventListener('click', () => {
  if (pm) {
    if (!pm.ok) return message('المكان غير صالح (أحمر): قريب من نبتة ثانية أو من عائق.');
    endPlantMove(false); save(false); return message('تم نقل النبتة وتثبيتها.');
  }
  if (!mv) return;
  if (!mv.ok) return message('المكان غير صالح (أحمر): يتداخل مع مبنى آخر أو مع محاصيل.');
  const name = MOVE_NAMES[mv.kind];
  endMove(); save(false); message(`تم نقل ${name} وتثبيته.`);
});
$('#moveCancel').addEventListener('click', () => {
  if (pm) { endPlantMove(true); return message('تم إلغاء نقل النبتة.'); }
  if (!mv) return;
  world.setPosition(mv.kind, mv.orig[0], mv.orig[1]);
  endMove(); message('تم إلغاء النقل.');
});
// المبنى يتبع نظر الكاميرا أمام اللاعب (مع تقريب للشبكة)
function updateMove() {
  if (!mv) return;
  const D = MOVE_DIST[mv.kind];
  const tx = Math.round(player.position.x - Math.sin(cameraAngle) * D);
  const tz = Math.round(player.position.z - Math.cos(cameraAngle) * D);
  const c = world.clampTarget(mv.kind, tx, tz);
  if (c.x === mv.x && c.z === mv.z) return;
  mv.x = c.x; mv.z = c.z;
  world.setPosition(mv.kind, c.x, c.z);
  mv.ok = world.canPlace(mv.kind, c.x, c.z, (a, b2, c2, d) => farm.anyIn(a, b2, c2, d));
  world.showFootprint(mv.kind, c.x, c.z, mv.ok);
}
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => { actions[btn.dataset.action!]?.(); updateHud(); });
});

$('#tractorBtn').addEventListener('click', () => {
  if (player.sleeping) return;
  if (!riding) {
    if (!tractor.visible || Math.hypot(tractor.x - player.position.x, tractor.z - player.position.z) > 4.5) return message('قرّب من الجرار أولاً.');
    riding = true; autoOn = false;
    // يركب ويكعد مباشرة على الكرسي ويمسك المقود
    tHeading = tractor.yaw; tSteer = 0; tSpeed = 0;
    player.position.x = tractor.x; player.position.z = tractor.z; player.position.y = TRACTOR_SEAT_Y;
    player.group.rotation.y = tHeading;
    player.setSeated(true);
    message('ركبت الجرار 🚜 كعدت على الكرسي ومسكت المقود. حرّك العصا: الجرار يسير بالاتجاه اللي يواجهه وينعطف بالتدريج.');
  } else {
    riding = false; tSpeed = 0;
    player.setSeated(false);
    // ينزل من جنب الجرار (إذا الجهة الأولى مسدودة ينزل من الثانية)
    let side = tractor.yaw + Math.PI / 2;
    if (world.isBlocked(tractor.x + Math.sin(side) * 1.9, tractor.z + Math.cos(side) * 1.9, 0.45)) side += Math.PI;
    player.position.x = tractor.x + Math.sin(side) * 1.9; player.position.z = tractor.z + Math.cos(side) * 1.9;
    player.position.y = 0;
    message('نزلت من الجرار، ظل واگف مكانه.');
  }
  updateHud();
});

document.querySelectorAll<HTMLElement>('[data-impl]').forEach(b => b.addEventListener('click', () => {
  implement = b.dataset.impl as Implement; manualLift = false;
  tractor.setImplement(implement);
  message(implement === 'plow' ? 'ركّبت الفدان 🌾 امشي للأمام والسكك تقلب التربة وتفتح الأخاديد. للتنقل بدون حراثة اضغط «رفع».'
    : implement === 'harrow' ? 'ركّبت الخرماشة 🪵 جرّها فوق الأرض المحروثة حتى تتعدل وتصير ناعمة وجاهزة للزراعة.'
    : 'فصلت الأداة الخلفية.');
  save(false); updateHud();
}));
$('#implLift').addEventListener('click', () => {
  if (autoLift) { message('الأداة مرفوعة تلقائياً هنا (مزروعات أو بناء قريب) — ابتعد عنها حتى تنزل.'); return; }
  manualLift = !manualLift; message(manualLift ? 'رفعت الأداة ⬆' : 'نزّلت الأداة ⬇'); updateHud();
});

// ---------- الحلقة الرئيسية ----------
function tryMove(dx: number, dz: number) {
  const nx = player.position.x + dx, nz = player.position.z + dz;
  if (riding && world.inside(nx, nz)) return;   // الجرار ما يدخل البيت
  if (world.isBlocked(nx, nz, riding ? 0.9 : 0.45) && !world.isBlocked(player.position.x, player.position.z, riding ? 0.9 : 0.45)) return;
  player.position.x = nx; player.position.z = nz;
}
/** سواقة واقعية: الجرار يمشي باتجاهه الفعلي وينعطف بالتدريج (ما يلف على نفسه)، يتسارع ويبطّئ، ويرجع للخلف إذا سحبت العصا للخلف */
function updateRide(dt: number) {
  let target = 0, diff = 0, rev = false;
  if (rideCmd) {
    diff = wrapPi(Math.atan2(rideCmd.mx, rideCmd.mz) - tHeading);
    if (Math.abs(diff) > 2.3) { rev = true; diff = wrapPi(diff + Math.PI); }   // العصا للخلف = ريفرس
    const align = Math.max(0.35, Math.cos(diff));                               // ينقص السرعة بالانعطاف الحاد
    target = rev ? -Math.min(3.5, rideCmd.top * 0.4) : rideCmd.top * align;
  }
  tSpeed += (target - tSpeed) * Math.min(1, dt * (target === 0 ? 3 : 2.2));      // تسارع وفرملة تدريجية
  if (Math.abs(tSpeed) < 0.02 && target === 0) tSpeed = 0;
  if (rideCmd) {
    const turnRate = 1.7 * THREE.MathUtils.clamp(Math.abs(tSpeed) / 2.5, 0.25, 1);   // الانعطاف أسهل بالحركة
    tHeading = wrapPi(tHeading + THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt) );
  }
  tSteer += (THREE.MathUtils.clamp(rideCmd ? diff : 0, -0.6, 0.6) * (rev ? -1 : 1) - tSteer) * Math.min(1, dt * 6);
  const px = player.position.x, pz = player.position.z, st = tSpeed * dt;
  tryMove(Math.sin(tHeading) * st, 0); tryMove(0, Math.cos(tHeading) * st);
  if (Math.hypot(player.position.x - px, player.position.z - pz) < Math.abs(st) * 0.3) tSpeed *= 0.5;   // اصطدام
  player.facing.set(Math.sin(tHeading), 0, Math.cos(tHeading));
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
  const running = power > 0.9;
  base.classList.toggle('run', running && stick.id !== -1);
  if (moving || player.sleeping || mv || pm) autoOn = false;   // أي تحكم يدوي يلغي المشي التلقائي
  const auto = autoOn;
  base.classList.toggle('auto', auto);
  autoBtn.classList.toggle('on', auto);
  if ((moving || auto) && !player.sleeping) {
    if (auto) move.set(-Math.sin(cameraAngle), 0, -Math.cos(cameraAngle)); else move.normalize().applyAxisAngle(up, cameraAngle);
    const step = dt * ((running || auto) ? 6.5 : 1.5 + 3.5 * power) * (riding ? TRACTOR_SPEED : 1);
    const px = player.position.x, pz = player.position.z;
    if (auto) {
      const nx = px + move.x * step * 2, nz = pz + move.z * step * 2;   // نشوف قدامه شوية
      if ((world.isBlocked(nx, nz, 0.5) && !world.isBlocked(px, pz, 0.5)) || farm.blockedAt(nx, nz, px, pz) || Math.abs(nx) > 60 || Math.abs(nz) > 60) {
        autoOn = false;
      }
    }
    if (riding) rideCmd = { top: step / Math.max(dt, 1e-4), mx: move.x, mz: move.z };
    else if (!(auto && !autoOn)) { tryMove(move.x * step, 0); tryMove(0, move.z * step); }
    if (auto && autoOn && Math.hypot(player.position.x - px, player.position.z - pz) < step * 0.3) { autoOn = false; }
    // مساعدة الدخول والخروج: سحب خفيف لوسط الباب لمن يمشي باتجاهه
    if (world.houseBuilt && !mv && Math.abs(move.z) > 0.5 && Math.abs(player.position.x - HOUSE_POS.x) < 2.4 &&
        player.position.z > HOUSE_POS.z + 1.5 && player.position.z < HOUSE_POS.z + 4.6) {
      tryMove((HOUSE_POS.x - player.position.x) * Math.min(1, dt * 4), 0);
    }
    if (!riding) { player.turn(move, dt); player.facing.copy(move); }
  }
  if (riding) updateRide(dt);
  rideCmd = null;
  // النوم على الجربايه: يتمدد أوتوماتيكياً، ويقوم بتحريك العصا
  if (player.sleeping) {
    if (!moving) sleepReady = true;          // لازم يترك العصا أولاً
    if (moving && sleepReady) {
      const bp = world.bedPos;
      player.setSleeping(false);
      player.position.set(bp.x, 0, bp.z + 1.5);
      message('صحيت من النوم.');
    }
  } else if (!riding && world.nearBed(player.position.x, player.position.z)) {
    const bp = world.bedPos;
    player.setSleeping(true, bp.x, bp.z); sleepReady = false;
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
  player.position.y = riding ? TRACTOR_SEAT_Y : 0;   // جالس على مقعد الجرار
  if (riding) { tractor.drive(player.position.x, player.position.z, tHeading, tSteer, dt); player.group.rotation.y = tHeading; }
  // الفدان والخرماشة: ترتفع تلقائياً بالريفرس أو قرب المزروعات/البناء، وتحرث أو تعدّل من تنزل وتمشي للأمام
  {
    let lifted = !riding || manualLift || tSpeed < -0.3;
    const wasAuto = autoLift; autoLift = false;
    if (riding && implement !== 'none') {
      const L = IMPL_OFFSET[implement];
      implPos.set(tractor.x + Math.sin(tHeading) * L, 0, tractor.z + Math.cos(tHeading) * L);
      autoLift = Math.abs(implPos.x) > 44 || Math.abs(implPos.z) > 44 || world.inside(implPos.x, implPos.z) ||
        world.onPaver(implPos.x, implPos.z) || world.isBlocked(implPos.x, implPos.z, 0.6) || !!farm.nearestCrop(implPos, 1.6);
      if (autoLift && !wasAuto && Date.now() - autoLiftMsgAt > 4000) { autoLiftMsgAt = Date.now(); message('رفعت الأداة تلقائياً 🌱 حتى ما تخرب المزروعات أو البناء.'); }
    }
    tractor.tickImpl(dt, lifted || autoLift);
    if (riding && implement !== 'none' && !autoLift && tractor.implDown && tSpeed > 0.4) soil.paint(implement === 'plow' ? 1 : 2, implPos.x, implPos.z, tHeading);
    else soil.end();
    soil.update(dt);
  }
  player.group.position.copy(player.position);
  player.animate(dt, riding ? 0 : auto ? 1 : moving ? (running ? 1 : power * 0.7) : 0);
  if (riding) {   // الأيدي على المقود وهو يدور
    tractor.group.updateMatrixWorld(true);
    player.holdWheel(tractor.grip(-1, gripL), tractor.grip(1, gripR));
  }
  tools3d.update(dt);   // الأدوات بيد الشخصية: حركة الاستعمال والجسيمات والخرطوم

  world.update(dt, player.position.x, player.position.z, player.sleeping);
  const inHouse = world.inside(player.position.x, player.position.z);
  const basePitch = inHouse ? Math.max(cameraPitch, 1.05) : cameraPitch;
  const Rwant = inHouse ? 7 : 8.5;
  // الكاميرا ما تلطش بالحيطان: نفحص خط النظر من اللاعب للكاميرا. إذا الجدار/السقف
  // بالطريق نرفع الكاميرا للأعلى (تطلع فوق الجدار) أو نقرّبها من اللاعب،
  // وبكل الأحوال اللاعب يبقى ظاهر.
  const tgtY = player.position.y + 1.2;
  const clearDist = (pt: number) => {
    const hxv = Math.sin(cameraAngle) * Math.cos(pt), hzv = Math.cos(cameraAngle) * Math.cos(pt), vy = Math.sin(pt);
    for (let t = 0.5; t <= Rwant; t += 0.2)
      if (world.camBlocked(player.position.x + hxv * t, tgtY + vy * t, player.position.z + hzv * t, 0.25) ||
          upgrade.camBlocked(player.position.x + hxv * t, tgtY + vy * t, player.position.z + hzv * t, 0.25))
        return Math.max(t - 0.45, 1.0);
    return Rwant;
  };
  let wantPitch = basePitch, bestR = clearDist(basePitch);
  if (bestR < Rwant * 0.85) {
    let bestP = basePitch;
    for (let pt = basePitch + 0.15; pt <= 1.45; pt += 0.15) {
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
  camera.lookAt(player.position.x, 1.2, player.position.z);
  camera.updateMatrixWorld(); world.tvPlace(camera);   // قائمة التلفزيون فوق التلفزيون

  // الوقت والإضاءة
  state.time += dt / DAY_SECONDS;
  if (state.time >= 1) { state.time -= 1; state.day++; }
  atm.houseLevel = world.houseLevel;
  atm.update(dt, state.time, state.day, player.position, inHouse);
  if (atm.season.name !== lastSeason) {   // الموسم يتغير لوحده: صيف ↔ شتاء
    if (lastSeason) message(atm.season.isWinter ? 'دخل فصل الشتاء ❄️ — الأجواء أبرد والنهار أقصر شوية.' : 'دخل فصل الصيف ☀️ — حر ونهار طويل.');
    lastSeason = atm.season.name;
  }
  checkBuild();
  upgrade.update(dt, buildEndsAt ? 1 - (buildEndsAt - Date.now()) / (HOUSE_HOURS[world.houseLevel] * 3600000) : 0, inHouse);
  lamps.update(dt, player.position, atm.lampK);

  updateMove();
  updatePlantMove();
  runPump(dt);
  runDrip(dt);
  farm.update(dt);

  hudTimer += dt;
  if (hudTimer > 0.25) { hudTimer = 0; updateHud(); }
  renderer.render(scene, camera);
}
updateHud();
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
