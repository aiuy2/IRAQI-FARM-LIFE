// ---------- المتجر: أصناف النخيل / الأشجار / الحمضيات / الفواكه / الخضروات / الورود والزهور ----------
// كل صنف: [الاسم, الإيموجي, لون الخلفية, فلتر لون اختياري, مسار صورة اختياري]
// إذا تريد صورة حقيقية بدل الإيموجي: حط الصورة بمجلد public/store/ وكتب مسارها
// مثال: ['نخيل البرحي', '🌴', '#c98b3a', '', '/store/barhi.png']
import { CROPS, CROP_BY_NAME } from './config';
type Item = [name: string, emoji: string, bg: string, filter?: string, img?: string];
interface Section { title?: string; items: Item[] }
interface Category { id: string; icon: string; name: string; sections: Section[] }

const palms: Item[] = [
  ['نخيل البرحي', '🌴', '#c98b3a'], ['نخيل الزهدي', '🌴', '#d9b24c'], ['نخيل الخستاوي', '🌴', '#a0522d'],
  ['نخيل الخضراوي', '🌴', '#7aa650'], ['نخيل الساير', '🌴', '#8a5a3a'], ['نخيل المكتوم', '🌴', '#4a3326'],
  ['نخيل الحلاوي', '🌴', '#e0a040'], ['نخيل الديري', '🌴', '#6b4226'], ['نخيل البريم', '🌴', '#b5651d'],
  ['نخيل الأشرسي', '🌴', '#9c6b3c'], ['نخيل الجبجاب', '🌴', '#8d6e3f'], ['نخيل الشويثي', '🌴', '#c27c2c'],
  ['نخيل اللوزي', '🌴', '#d2b48c'], ['نخيل الهلالي', '🌴', '#c9a227'], ['نخيل المكتومي', '🌴', '#52392b'],
  ['نخيل الجوزي', '🌴', '#7b5b3a'], ['نخيل الأسود', '🌴', '#2e2a28'], ['نخيل الأبيض', '🌴', '#d8cfae'],
  ['نخيل أم الدهن', '🌴', '#b8860b'], ['نخيل الفرضي', '🌴', '#8b4513'], ['نخيل السلطاني', '🌴', '#caa24a'],
  ['نخيل الخلالي', '🌴', '#e3c15c'], ['نخيل التبرزل', '🌴', '#a9672f'], ['نخيل البربن', '🌴', '#935a2b'],
  ['نخيل المجهول', '🌴', '#6d6d6d']
];

// الأشجار الكبيرة (للزينة): الجهنمية بألوانها + أشجار مزهرة + أشجار ظل
const bougainvillea: Item[] = [
  ['الجهنمية الوردية', '🌸', '#f06292'], ['الجهنمية البنفسجية', '🌸', '#b2158b'], ['الجهنمية الحمراء', '🌺', '#d32f2f'],
  ['الجهنمية البرتقالية', '🌺', '#ff7043'], ['الجهنمية البيضاء', '🌼', '#e8e8dc', 'grayscale(1) brightness(1.8)'],
  ['الجهنمية الذهبية', '🌼', '#ffb300'], ['الجهنمية الملكية', '🌸', '#e91e8c']
];
const bloomTrees: Item[] = [
  ['الجاكراندا', '🌸', '#9575cd', 'hue-rotate(-70deg)'], ['البونسيانا الملكية', '🌺', '#e53935'], ['الكاسيا الذهبية', '🌼', '#ffd600'],
  ['الدفلى الشجرية', '🌸', '#f06292'], ['الفرانجيباني الأبيض', '🌼', '#f1ede0', 'grayscale(1) brightness(1.7)'], ['الفرانجيباني الوردي', '🌸', '#f48fb1']
];
const shadeTrees: Item[] = [
  ['الصفصاف الباكي', '🌳', '#a3c75a'], ['السرو', '🌲', '#1f4d2b'], ['الكالبتوس', '🌳', '#86b0a0', 'hue-rotate(35deg) saturate(.6)'],
  ['الفيكس', '🌳', '#2e7d32'], ['السدر', '🌳', '#9ccc65'], ['الزيتون', '🌳', '#b2bc90', 'saturate(.5)'], ['الأثل', '🌳', '#b5cfb8', 'saturate(.6)']
];

const citrus: Item[] = [
  ['البرتقال', '🍊', '#f5a623'], ['النارنج', '🍊', '#e07b00', 'hue-rotate(-12deg) saturate(1.2)'],
  ['الليمون الحامض', '🍋', '#f4d03f'], ['الليمون الحلو', '🍋', '#f7e58a', 'saturate(.8)'],
  ['الليمون الأخضر', '🍋', '#8bc34a', 'hue-rotate(55deg)'], ['اليوسفي', '🍊', '#ff9d3a'],
  ['المندرين', '🍊', '#ffb347', 'hue-rotate(8deg)'], ['الكلمنتينا', '🍊', '#ff8c1a', 'saturate(1.3)'],
  ['أبو صرة', '🍊', '#f08a24', 'hue-rotate(-5deg)'], ['الكريب فروت', '🍊', '#ef7a7a', 'hue-rotate(-28deg)'],
  ['البوملي', '🍈', '#b5d96b'], ['الترنج', '🍋', '#d8c24a', 'hue-rotate(20deg)'],
  ['الكمكوات', '🍊', '#ffa94d', 'saturate(1.4)']
];



const veg: Item[] = [
  ['الطماطم', '🍅', '#e74c3c'], ['الخيار', '🥒', '#6fbf4a'], ['الباذنجان', '🍆', '#7d4a9e'],
  ['البطاطا', '🥔', '#c9a46a'], ['البطاطا الحلوة', '🍠', '#d9822b'], ['البصل', '🧅', '#e6c07b'],
  ['الثوم', '🧄', '#efe6d2'], ['الفلفل الأخضر', '🫑', '#4caf50'], ['الفلفل الأحمر', '🫑', '#d32f2f', 'hue-rotate(-125deg)'],
  ['الفلفل الحار', '🌶️', '#c62828'], ['الفلفل الحلو', '🫑', '#f0b429', 'hue-rotate(-65deg)'], ['الخس', '🥬', '#8bc34a'],
  ['الملفوف', '🥬', '#b5d99c', 'saturate(.7) brightness(1.1)'], ['القرنابيط', '🥦', '#e8e8d8', 'grayscale(1) brightness(1.7)'],
  ['البروكلي', '🥦', '#388e3c'], ['الجزر', '🥕', '#ff9800'], ['الفجل', '🥕', '#e91e63', 'hue-rotate(-40deg)'],
  ['الشلغم', '🧅', '#e1bee7', 'hue-rotate(250deg) saturate(.6)'], ['الشوندر', '🍠', '#8e1b3a', 'hue-rotate(45deg)'],
  ['السبانخ', '🥬', '#2e7d32', 'brightness(.8)'], ['السلق', '🥬', '#66a35a', 'hue-rotate(10deg)'],
  ['البامية', '🥒', '#7cb342', 'saturate(1.3) brightness(.9)'], ['الفاصوليا', '🌱', '#7cc576'],
  ['البازلاء', '🌱', '#a5d66b'], ['اللوبيا', '🌱', '#9ccc65', 'hue-rotate(15deg)'],
  ['الباقلاء', '🌱', '#689f38', 'brightness(.9)'], ['الذرة', '🌽', '#f9d648'], ['الملوخية', '🌿', '#33691e'],
  ['الكرفس', '🌿', '#aed581'], ['البقدونس', '🌿', '#43a047'], ['الكزبرة', '🌿', '#66bb6a', 'hue-rotate(-10deg)'],
  ['الشبت', '🌿', '#81c784', 'hue-rotate(15deg)'], ['النعناع', '🌿', '#26a69a', 'hue-rotate(25deg)'],
  ['الجرجير', '🥬', '#558b2f', 'brightness(.85)'], ['الكراث', '🧅', '#9ccc65', 'hue-rotate(70deg)'],
  ['اللفت', '🧅', '#d7b8e0', 'hue-rotate(280deg) saturate(.5)'], ['القرع', '🎃', '#b6c94a', 'hue-rotate(45deg)'],
  ['الكوسة', '🥒', '#9ccc65', 'brightness(1.1)'], ['اليقطين', '🎃', '#ef6c00'],
  ['الخيار المر', '🥒', '#33691e', 'brightness(.75) saturate(1.2)'], ['الفقوس', '🥒', '#c5e1a5', 'saturate(.6) brightness(1.15)'],
  ['الرقي الأصفر', '🍈', '#f2c94c', 'hue-rotate(35deg) saturate(1.3)'], ['الفطر', '🍄', '#d7ccc8', 'hue-rotate(320deg) saturate(.5)'],
  ['الهليون', '🌱', '#7cb342', 'brightness(.95)'], ['الخرشوف', '🌿', '#6d8b4a', 'brightness(.8)']
];

const roses: Item[] = [
  ['الورد الجوري الأحمر', '🌹', '#c62828'], ['الورد الجوري الأبيض', '🌹', '#eceff1', 'grayscale(1) brightness(1.8)'],
  ['الورد الجوري الأصفر', '🌹', '#f9d648', 'hue-rotate(55deg) saturate(1.3)'], ['الورد الجوري الوردي', '🌹', '#f48fb1', 'hue-rotate(-25deg) brightness(1.3)'],
  ['الورد الجوري البرتقالي', '🌹', '#ff9800', 'hue-rotate(28deg) saturate(1.3)'], ['الورد الدمشقي', '🌹', '#ad1457', 'hue-rotate(-20deg)'],
  ['الورد المتسلق', '🌹', '#e57373', 'hue-rotate(-8deg)'], ['الورد البلدي', '🌹', '#d81b60', 'hue-rotate(-15deg) saturate(1.2)'],
  ['الورد الجوري المجسم', '🌹', '#b71c1c', 'saturate(1.4)'], ['ورد الميني', '🌹', '#f06292', 'hue-rotate(-10deg) brightness(1.2)']
];
const flowers: Item[] = [
  ['الياسمين', '🌼', '#f5f5f0', 'grayscale(1) brightness(1.8)'], ['الفل', '🌼', '#fffde7', 'saturate(.3) brightness(1.5)'],
  ['النرجس', '🌼', '#fff59d'], ['التوليب', '🌷', '#e53935'], ['القرنفل', '🌺', '#ec407a', 'hue-rotate(-15deg)'],
  ['الجوري الصغير', '🌹', '#ef9a9a', 'brightness(1.3) saturate(.8)'], ['الأقحوان', '🌼', '#ffffff', 'grayscale(1) brightness(1.9)'],
  ['دوار الشمس', '🌻', '#fbc02d'], ['عباد الشمس', '🌻', '#f9a825', 'hue-rotate(-8deg)'],
  ['البنفسج', '🌷', '#7e57c2', 'hue-rotate(-75deg)'], ['الخزامى', '🌷', '#9575cd', 'hue-rotate(-70deg) brightness(1.15)'],
  ['الزنبق', '🌷', '#ce93d8', 'hue-rotate(-45deg) brightness(1.2)'], ['الأوركيد', '🌸', '#ba68c8', 'hue-rotate(-60deg)'],
  ['الجربيرا', '🌼', '#ff7043', 'hue-rotate(-25deg) saturate(1.5)'], ['الداليا', '🌺', '#d81b60', 'hue-rotate(-20deg)'],
  ['الكاميليا', '🌸', '#f48fb1'], ['الغاردينيا', '🌸', '#f5f5f5', 'grayscale(1) brightness(1.8)'],
  ['الفريزيا', '🌼', '#ffd54f', 'hue-rotate(-10deg)'], ['الليليوم', '🌺', '#fff3e0', 'saturate(.4) brightness(1.5)'],
  ['البيتونيا', '🌸', '#ab47bc', 'hue-rotate(-50deg)'], ['الزينيا', '🌼', '#ff8a65', 'hue-rotate(-30deg) saturate(1.5)'],
  ['القطيفة', '🌼', '#ff9800', 'hue-rotate(-18deg) saturate(1.6)'], ['زهرة الثالوث', '🌸', '#8e24aa', 'hue-rotate(-40deg)'],
  ['زهرة الكركديه', '🌺', '#b71c1c'], ['زهرة الدفلى', '🌸', '#f06292', 'saturate(1.3)'],
  ['زهرة الآذريون', '🌼', '#ffa000', 'hue-rotate(-20deg) saturate(1.5)'], ['زهرة القرنفل الهندي', '🌼', '#e65100', 'hue-rotate(-30deg) saturate(1.6)'],
  ['زهرة البتونيا المتدلية', '🌸', '#7b1fa2', 'hue-rotate(-55deg)'], ['زهرة المنثور', '🌸', '#f8bbd0', 'brightness(1.2)'],
  ['زهرة الجلاديولس', '🌺', '#ff5252', 'hue-rotate(-5deg)']
];
const aromatic: Item[] = [
  ['الريحان', '🌿', '#2e7d32'], ['اللافندر', '🌷', '#9575cd', 'hue-rotate(-70deg)'], ['إكليل الجبل', '🌿', '#5d8a4a', 'brightness(.85)'],
  ['المردقوش', '🌿', '#7cb342', 'hue-rotate(10deg)'], ['النعناع المزهر', '🌿', '#26a69a', 'hue-rotate(25deg)'],
  ['الميرمية', '🌿', '#8fa98a', 'saturate(.5)'], ['الزعتر المزهر', '🌿', '#6a994e', 'hue-rotate(-8deg)'],
  ['الفل العربي', '🌼', '#fffde7', 'saturate(.3) brightness(1.5)'], ['مسك الليل', '🌸', '#c5cae9', 'hue-rotate(-60deg) brightness(1.2)'],
  ['ورد الساعة', '🌺', '#f48fb1', 'hue-rotate(-20deg)']
];

const CATEGORIES: Category[] = [
  { id: 'palm', icon: '🌴', name: 'النخيل', sections: [{ items: palms }] },
  { id: 'trees', icon: '🌳', name: 'الأشجار', sections: [
    { title: '🌺 أولاً: الجهنمية', items: bougainvillea },
    { title: '🌸 ثانياً: أشجار مزهرة', items: bloomTrees },
    { title: '🌳 ثالثاً: أشجار ظل وزينة', items: shadeTrees }
  ] },
  { id: 'citrus', icon: '🍊', name: 'الحمضيات', sections: [{ items: citrus }] },
  { id: 'veg', icon: '🥬', name: 'الخضروات', sections: [{ items: veg }] },
  { id: 'flowers', icon: '🌹', name: 'الورود والزهور', sections: [
    { title: '🌹 أولاً: الورود', items: roses },
    { title: '🌼 ثانياً: الزهور', items: flowers },
    { title: '🌿 ثالثاً: النباتات العطرية والمزهرة', items: aromatic }
  ] }
];

const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');
const GEM = '<i class="gem"></i>';   // جواهر المزرعة 💎
const COIN = '<i class="coin"></i>';   // العملة الصفراء
let priceHook: ((name: string) => { coins: number; gems: number }) | null = null;
const defOf = (it: Item) => { const id = CROP_BY_NAME[it[0]]; return id ? CROPS[id] : undefined; };
// ترتيب من الأرخص للأغلى (الأصناف اللي ما إلها سعر تبقى بآخر القائمة بنفس ترتيبها)
const byPrice = (items: Item[]) => [...items].sort((a, b) => (defOf(a)?.seedCost ?? Infinity) - (defOf(b)?.seedCost ?? Infinity));

function card(it: Item, onPick: (name: string) => void, picked = false): HTMLElement {
  const [name, emoji, bg, filter, img] = it;
  const el = document.createElement('button');
  el.className = 'store-item' + (picked ? ' picked' : '');
  const thumb = document.createElement('span');
  thumb.className = 'store-thumb';
  thumb.style.background = `radial-gradient(circle at 35% 30%, #ffffff55, ${bg})`;
  if (img) {
    const im = document.createElement('img');
    im.src = img; im.alt = name; im.loading = 'lazy';
    thumb.appendChild(im);
  } else {
    const em = document.createElement('i');
    em.textContent = emoji;
    if (filter) em.style.filter = filter;
    thumb.appendChild(em);
  }
  const label = document.createElement('span');
  label.className = 'store-name';
  label.textContent = name;
  el.append(thumb, label);
  const d = defOf(it);
  if (d) {
    const pr = document.createElement('small'); pr.className = 'store-price';
    const pc = priceHook?.(name);
    pr.innerHTML = pc && pc.gems > 0 ? `${fmtN(pc.gems)}${GEM}` : `${fmtN(d.seedCost)}${COIN}`;
    el.appendChild(pr);
  }
  el.addEventListener('click', () => onPick(name));
  return el;
}

/** صف منتج بقسم المضخة والماي */
export interface ShopRow { oldPrice?: number; banner?: boolean; badge?: string;
  id: string; name: string; emoji: string; bg: string; desc: string; price: number;
  status: 'current' | 'owned' | 'available' | 'locked';
  label?: string;
  gem?: boolean;   // السعر بالجواهر 💎
  showPrice?: boolean;   // اعرض السعر حتى لو الصف فيه زر (منتج يتكرر شراؤه)
  dim?: boolean;   // صف رمادي (مستوى أقل ما يمكن الرجوع له)
  btn2?: { id: string; text: string };   // زر ثاني بنفس الصف
  btn?: string;   // زر فعّال حتى لو مملوك (مثل تشغيل/إيقاف التنقيط)
  thumb?: string;   // صورة مصغرة بدل الإيموجي (مثل صور مستويات برج القنص)
}
export interface TankStyle { color: number | null }
/** متجر الجواهر: تبويب «شحن» (باقات) + تبويب «المشتريات» */
export interface GemTopup { id: string; gems: number; bonus: number; icon: string }
export interface GemShop extends Pick<WaterShop, 'money' | 'rows' | 'buy'> { topups(): GemTopup[]; topup(id: string): number }
export interface WaterShop {
  money(): number; rows(): ShopRow[]; buy(id: string): void;
  getStyle(): TankStyle; setStyle(color: number | null): void;
}

/** متجر الأرصفة: كل صنف قطعة 1م×1م */
export interface PaverRow { id: string; name: string; price: number; thumb: string }
export interface PaverShop { money(): number; rows(): PaverRow[]; buy(id: string): void }

// ---------- ألوان الخزان ----------
const TANK_COLORS: [string, number][] = [
  ['أحمر', 0xc62828], ['قرمزي', 0xdc143c], ['عنابي', 0x7b1f2e], ['وردي', 0xec407a], ['برتقالي', 0xf57c00], ['نحاسي', 0xb87333],
  ['أصفر', 0xf9d648], ['ذهبي', 0xd4af37], ['ليموني', 0xcddc39], ['أخضر', 0x2e7d32], ['أخضر فاتح', 0x81c784], ['أخضر غامق', 0x1b5e20],
  ['زمردي', 0x00a86b], ['زيتي', 0x6b6b2f], ['تركوازي', 0x00acc1], ['سماوي', 0x29b6f6], ['أزرق فاتح', 0x64b5f6], ['نيلي', 0x3949ab],
  ['كحلي', 0x14284b], ['بنفسجي', 0x6a1b9a], ['لافندر', 0xb39ddb], ['بني', 0x6d4c41], ['بيج', 0xd7c4a3], ['خوخي', 0xffab91],
  ['أبيض', 0xf2f2f2], ['فضي', 0xb0b7bd], ['رمادي', 0x757575], ['أسود', 0x1c1c1c]
];
export function initStore(onPick: (name: string) => void = () => {}, shop?: WaterShop, getSelected: () => string = () => '', houses?: Pick<WaterShop, 'money' | 'rows' | 'buy'>, pavers?: PaverShop,
  estate?: Record<string, { icon: string; name: string; shop: Pick<WaterShop, 'money' | 'rows' | 'buy'>; rename?: { get(): string; set(n: string): void }; animals?: { get(a: string): string; set(a: string, n: string): void }; extra?: { label(): string; run(): void }; note?: () => string }>,
  gems?: GemShop, plantPrice?: (name: string) => { coins: number; gems: number },
  animalShop?: Pick<WaterShop, 'money' | 'rows' | 'buy'> & { names: { get(a: string): string; set(a: string, n: string): void } }) {
  priceHook = plantPrice ?? null;
  const panel = document.querySelector<HTMLElement>('#store')!;
  const $p = (s: string) => panel.querySelector<HTMLElement>(s)!;
  const home = $p('.store-home'), plantView = $p('.store-plant'), waterView = $p('.store-water'), paintView = $p('.store-paint'), paversView = $p('.store-pavers');
  type View = 'home' | 'plant' | 'water' | 'paint' | 'pavers';
  let view: View = 'home';
  // وضع التبديل: الضغط على صنف ينفّذ هذي الدالة مرة وحدة بدل اختيار الصنف للزراعة
  let override: ((name: string) => void) | null = null;
  const pick = (name: string) => { const o = override; override = null; (o ?? onPick)(name); };
  const tabs = $p('.store-tabs'), body = $p('.store-body'), title = $p('.store-title'), back = $p('.store-back');
  let current = CATEGORIES[0].id;

  let houseView = false;
  let gemMode = false;   // متجر جواهر المزرعة (عملة ثانية)
  let gemTab: 'topup' | 'buy' = 'topup';
  let gemConfirm = { id: '', t: 0 };   // ضغطة أولى على مشترى غالي = تأكيد، الثانية = شراء
  let heroAnim = 0;                    // عدّاد الرصيد يعدّ تصاعدياً بعد الشحن
  const gemTabs = document.createElement('div');
  gemTabs.className = 'store-gemtabs hidden';
  $p('.store-waterlist').before(gemTabs);
  let estateKind: string | null = null;
  let fromHouse = false;   // فُتح القسم من داخل «تطوير البيت والمزرعة» (زر الرجوع يرجع له)
  const show = (v: View) => {
    view = v;
    houseView = false; estateKind = null; gemMode = false; waterView.classList.remove('gems');
    gemTabs.classList.add('hidden'); $p('.store-waterlist').classList.remove('gem-topups', 'gem-shopgrid');
    panel.querySelectorAll('.store-estate-strip.in-water').forEach(e => e.classList.add('hidden'));
    panel.querySelector('.store-paintbtn')!.classList.remove('hidden');
    panel.querySelector('.store-rename')!.classList.add('hidden');
    panel.querySelector('.store-animalbtn')!.classList.add('hidden');
    panel.querySelector('.store-animals')!.classList.add('hidden');
    panel.querySelector('.store-flagbtn')!.classList.add('hidden');
    panel.querySelector('.store-note')!.classList.add('hidden');
    if (v !== 'plant') override = null;
    home.classList.toggle('hidden', v !== 'home');
    plantView.classList.toggle('hidden', v !== 'plant');
    waterView.classList.toggle('hidden', v !== 'water');
    paintView.classList.toggle('hidden', v !== 'paint');
    paversView.classList.toggle('hidden', v !== 'pavers');
    back.classList.toggle('hidden', v === 'home');
    title.textContent = v === 'plant' ? '🌱 الزراعة' : v === 'water' ? '🚰 المضخة والماي' : v === 'paint' ? '🎨 ألوان الخزان' : v === 'pavers' ? '🔲 الأرصفة' : '🛒 المتجر';
  };

  const renderPlant = () => {
    tabs.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.classList.toggle('on', b.dataset.cat === current));
    body.replaceChildren();
    const cat = CATEGORIES.find(c => c.id === current)!;
    for (const s of cat.sections) {
      if (s.title) { const h = document.createElement('h3'); h.textContent = s.title; body.appendChild(h); }
      const grid = document.createElement('div');
      grid.className = 'store-grid';
      byPrice(s.items).forEach(it => grid.appendChild(card(it, pick, CROP_BY_NAME[it[0]] === getSelected())));
      body.appendChild(grid);
    }
    body.scrollTop = 0;
  };

  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const renderWater = (src: Pick<WaterShop, 'money' | 'rows' | 'buy'> | undefined = shop) => {
    if (!src) return;
    if (gemMode) $p('.store-money').innerHTML = `<span class="gem-hero-ico"></span><span class="gem-hero-txt"><small>رصيدك من جواهر المزرعة</small><b>${fmt(src.money())}</b></span>`;
    else $p('.store-money').innerHTML = `${fmt(src.money())}${COIN}`;
    const CUR = gemMode ? GEM : COIN;
    const list = $p('.store-waterlist');
    const top = list.scrollTop;
    list.replaceChildren();
    src.rows().forEach(r => {
      const row = document.createElement('div');
      row.className = 'store-tool' + (r.status === 'current' ? ' current' : '') + (r.dim ? ' dim' : '') + (r.banner && r.thumb ? ' banner' : '');
      const th = document.createElement('span');
      th.className = 'store-thumb';
      th.style.background = `radial-gradient(circle at 35% 30%, #ffffff55, ${r.bg})`;
      if (r.thumb) { const im = document.createElement('img'); im.src = r.thumb; im.alt = r.name; th.classList.add('tower-thumb'); th.appendChild(im);
        if (r.banner) {   // ضغطة على الصورة = تكبير
          if (r.badge) { const bd = document.createElement('em'); bd.textContent = r.badge; th.appendChild(bd); }
          th.addEventListener('click', () => {
            const z = document.createElement('div'); z.className = 'pen-zoom';
            const big = document.createElement('img'); big.src = im.src; big.alt = r.name;
            const cap = document.createElement('b'); cap.textContent = `${r.name} — ${r.badge ?? ''}`;
            z.append(big, cap); z.addEventListener('click', () => z.remove());
            document.body.appendChild(z);
          });
        }
      }
      else { const em = document.createElement('i'); em.textContent = r.emoji; th.appendChild(em); }
      const tx = document.createElement('span');
      tx.className = 'store-tooltext';
      const n = document.createElement('b'); n.textContent = r.name;
      const d = document.createElement('small'); d.textContent = r.desc;
      const pr = document.createElement('small'); pr.className = 'store-price';
      pr.innerHTML = r.price ? `${fmt(r.price)}${r.gem ? GEM : CUR}` : 'مجاني';
      if (r.btn && !r.showPrice) tx.append(n, d); else tx.append(n, d, pr);   // صف التشغيل/الإيقاف ما يحتاج سعر
      const btn = document.createElement('button');
      btn.className = 'store-buy';
      if (r.status === 'available' || r.btn) {
        btn.textContent = r.btn ?? 'شراء';
        let asked = 0;
        btn.addEventListener('click', () => {
          if (r.gem && r.status === 'available' && Date.now() - asked > 3000) {   // شراء بالجواهر: ضغطة ثانية للتأكيد
            asked = Date.now(); btn.textContent = 'تأكيد الشراء؟';
            setTimeout(() => { if (Date.now() - asked >= 3000) btn.textContent = r.btn ?? 'شراء'; }, 3100);
            return;
          }
          src.buy(r.id); renderWater(src);
        });
      } else {
        btn.textContent = r.label ?? (r.status === 'current' ? '✅ الحالي' : r.status === 'locked' ? '🔒' : 'مملوك');
        btn.disabled = true;
      }
      row.append(th, tx, btn);
      if (r.btn2) {
        const x = r.btn2, b2 = document.createElement('button'), col = document.createElement('div');
        col.style.cssText = 'display:flex;flex-direction:column;gap:6px';
        b2.className = 'store-buy'; b2.textContent = x.text; b2.onclick = () => { src.buy(x.id); renderWater(src); };
        col.append(btn, b2); row.append(col);
      }
      list.appendChild(row);
    });
    list.scrollTop = top;
  };

  // ---------- متجر الجواهر: تبويبين (شحن / مشتريات) ----------
  const CONFIRM_FROM = 10;   // المشتريات من هذا السعر وفوق تحتاج ضغطة تأكيد
  const spawnFloat = (el: Element, n: number) => {
    const r = el.getBoundingClientRect();
    const f = document.createElement('div'); f.className = 'gem-float topup'; f.innerHTML = `+${fmt(n)}${GEM}`;
    f.style.left = `${r.left + r.width / 2 - 30}px`; f.style.top = `${r.top + r.height / 2 - 20}px`;
    document.body.appendChild(f); setTimeout(() => f.remove(), 1700);
  };
  const countUp = (src: GemShop, from: number, to: number) => {
    const hero = $p('.store-money'), t0 = performance.now(); heroAnim++;
    const id = heroAnim;
    hero.classList.remove('pulse'); void hero.offsetWidth; hero.classList.add('pulse');
    const step = (t: number) => {
      if (id !== heroAnim) return;
      const k = Math.min(1, (t - t0) / 900), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      const b = hero.querySelector('b'); if (b) b.textContent = fmt(v);
      if (k < 1) requestAnimationFrame(step); else { heroAnim = 0; const b2 = hero.querySelector('b'); if (b2) b2.textContent = fmt(src.money()); }
    };
    requestAnimationFrame(step);
  };
  const renderGems = (src: GemShop) => {
    const hero = $p('.store-money');
    if (!hero.querySelector('.gem-hero-txt')) hero.innerHTML = `<span class="gem-hero-ico"></span><span class="gem-hero-txt"><small>رصيدك من جواهر المزرعة</small><b></b></span>`;
    if (!heroAnim) hero.querySelector('b')!.textContent = fmt(src.money());
    gemTabs.classList.remove('hidden');
    gemTabs.replaceChildren();
    ([['topup', `${GEM} شحن الجواهر`], ['buy', '🛒 المشتريات']] as const).forEach(([id, label]) => {
      const b = document.createElement('button'); b.innerHTML = label; b.classList.toggle('on', gemTab === id);
      b.addEventListener('click', () => { gemTab = id; gemConfirm.id = ''; renderGems(src); });
      gemTabs.appendChild(b);
    });
    const list = $p('.store-waterlist');
    const top = list.scrollTop;
    list.classList.toggle('gem-topups', gemTab === 'topup');
    list.classList.toggle('gem-shopgrid', gemTab === 'buy');
    list.replaceChildren();
    if (gemTab === 'topup') {
      src.topups().forEach((p, i) => {
        const card = document.createElement('button'); card.className = 'gem-pack';
        const size = 26 + i * 5;   // الباقة الأكبر جوهرتها أكبر
        card.innerHTML = `<span class="gem-pack-ico" style="font-size:${size}px">${GEM}</span><b class="gem-n">${fmt(p.gems)}</b>`
          + (p.bonus ? `<span class="gem-bonus">+${fmt(p.bonus)} هدية أول شحن</span>` : `<span class="gem-bonus none">استلمت الهدية ✓</span>`)
          + `<small class="gem-cost">شراء بالواتساب</small>`;
        if (i === src.topups().length - 1) { const tag = document.createElement('span'); tag.className = 'gem-tag'; tag.textContent = 'الأوفر'; card.appendChild(tag); }
        card.addEventListener('click', () => {
          src.topup(p.id);
        });
        list.appendChild(card);
      });
      const note = document.createElement('div'); note.className = 'gem-note';
      note.textContent = 'اضغط الباقة وأرسل الرسالة بالواتساب. بعد الدفع تنشحن الجواهر على الـ ID مالتك تلقائياً. الهدية بس لأول شحن من كل باقة.';
      list.appendChild(note);
    } else {
      const bal = src.money();
      src.rows().forEach(r => {
        const card = document.createElement('div'); card.className = 'gem-card' + (r.status === 'locked' ? ' off' : '');
        const th = document.createElement('span'); th.className = 'store-thumb';
        th.style.background = `radial-gradient(circle at 35% 30%, #ffffff55, ${r.bg})`;
        const em = document.createElement('i'); em.textContent = r.emoji; th.appendChild(em);
        const n = document.createElement('b'); n.textContent = r.name;
        const d = document.createElement('small'); d.textContent = r.desc;
        const pr = document.createElement('span'); pr.className = 'gem-price'; pr.innerHTML = r.price ? `${fmt(r.price)}${GEM}` : '';
        if (r.oldPrice && r.oldPrice > r.price) {
          pr.insertAdjacentHTML('afterbegin', `<s class="gem-old">${fmt(r.oldPrice)}</s>`);
          const sale = document.createElement('span'); sale.className = 'gem-sale';
          sale.textContent = `تخفيض ${Math.round((1 - r.price / r.oldPrice) * 100)}%`;
          card.appendChild(sale);
        }
        const btn = document.createElement('button'); btn.className = 'store-buy';
        if (r.status !== 'available') {
          btn.textContent = r.label ?? '🔒'; btn.disabled = true;
        } else if (bal < r.price) {
          btn.classList.add('short'); btn.innerHTML = `ناقص ${fmt(r.price - bal)}${GEM}`;
          btn.addEventListener('click', () => { gemTab = 'topup'; renderGems(src); });   // ما يكفي؟ يودّيك للشحن
        } else {
          const asking = gemConfirm.id === r.id && Date.now() - gemConfirm.t < 3000;
          btn.textContent = asking ? 'تأكيد الشراء؟' : (r.btn ?? 'شراء');
          if (asking) btn.classList.add('ask');
          btn.addEventListener('click', () => {
            if (r.price >= CONFIRM_FROM && !(gemConfirm.id === r.id && Date.now() - gemConfirm.t < 3000)) {
              gemConfirm = { id: r.id, t: Date.now() }; renderGems(src); return;
            }
            gemConfirm.id = ''; src.buy(r.id); renderGems(src);
          });
        }
        card.append(th, n, d, pr, btn);
        list.appendChild(card);
      });
    }
    list.scrollTop = top;
  };

  const renderPaint = () => {
    if (!shop) return;
    const st = shop.getStyle();
    const pb = $p('.store-paintbody');
    const top = pb.scrollTop;
    pb.replaceChildren();
    const grid = document.createElement('div');
    grid.className = 'store-grid';
    const mk = (name: string, value: number | null, css: string) => {
      const el = document.createElement('button');
      el.className = 'store-item' + (st.color === value ? ' picked' : '');
      const sw = document.createElement('span'); sw.className = 'store-swatch'; sw.style.background = css;
      const lb = document.createElement('span'); lb.className = 'store-name'; lb.textContent = name;
      el.append(sw, lb);
      el.addEventListener('click', () => { shop.setStyle(value); renderPaint(); });
      grid.appendChild(el);
    };
    mk('الأصلي', null, '#254d72');
    TANK_COLORS.forEach(([n, c]) => mk(n, c, '#' + c.toString(16).padStart(6, '0')));
    pb.appendChild(grid);
    const lab = document.createElement('label'); lab.className = 'store-custom';
    lab.append('🎨 لون مخصص (أي لون تريده): ');
    const inp = document.createElement('input'); inp.type = 'color';
    inp.value = st.color == null ? '#254d72' : '#' + st.color.toString(16).padStart(6, '0');
    inp.addEventListener('change', () => { shop.setStyle(parseInt(inp.value.slice(1), 16)); renderPaint(); });
    lab.appendChild(inp); pb.appendChild(lab);
    pb.scrollTop = top;
  };

  // الأرصفة: شبكة عمودين، مرتبة من الأرخص للأغلى (صور مثل الكتالوج)
  const renderPavers = () => {
    if (!pavers) return;
    $p('.store-pmoney').innerHTML = `${fmt(pavers.money())}${COIN}`;
    const pb = $p('.store-paverbody');
    const top = pb.scrollTop;
    pb.replaceChildren();
    [...pavers.rows()].sort((a, b) => a.price - b.price).forEach((r, i) => {
      const el = document.createElement('button');
      el.className = 'store-paver' + (pavers.money() < r.price ? ' poor' : '');
      const im = document.createElement('img'); im.src = r.thumb; im.alt = r.name;
      const nm = document.createElement('b'); nm.textContent = `${i + 1}. ${r.name}`;
      const pr = document.createElement('small'); pr.innerHTML = `${fmt(r.price)}${COIN} / متر`;
      el.append(im, nm, pr);
      el.addEventListener('click', () => pavers.buy(r.id));
      pb.appendChild(el);
    });
    pb.scrollTop = top;
  };

  CATEGORIES.forEach(c => {
    const b = document.createElement('button');
    b.dataset.cat = c.id;
    b.textContent = `${c.icon} ${c.name}`;
    b.addEventListener('click', () => { current = c.id; renderPlant(); });
    tabs.appendChild(b);
  });

  $p('[data-store="plant"]').addEventListener('click', () => { show('plant'); renderPlant(); });
  // ---------- تطوير البيت والمزرعة: أيقونات (السوق · الباب · الحائط · الإضاءة · الأرصفة · المضخة والماي) ----------
  // ---------- شراء الحيوانات: زر واحد بدل أزرار الحظائر الثلاثة ----------
  const openAnimals = () => {
    if (!animalShop) return;
    const as = animalShop;
    const src = { money: as.money, rows: as.rows, buy: (id: string) => {
      if (id.startsWith('pen:')) { setTimeout(() => openEstate(id.slice(4)), 0); return; }   // فتح تطوير الحظيرة
      as.buy(id);
    } };
    show('water'); fromHouse = true;
    title.textContent = '🐄 شراء الحيوانات';
    $p('.store-paintbtn').classList.add('hidden'); renderWater(src);
    const nt = $p('.store-note'); nt.textContent = 'اشتر الحيوان وينزل مباشرة لحظيرته. أول مرة تبني الحظيرة، وبعدها تشتري الحيوانات. أول 2 من كل نوع بالعملات والباقي بالجواهر 💎.'; nt.classList.remove('hidden');
  };
  const openEstate = (kind: string) => {
    const e = estate?.[kind]; if (!e) return;
    show('water'); estateKind = kind; fromHouse = true;
    title.textContent = `${e.icon} ${e.name}`;
    $p('.store-paintbtn').classList.add('hidden'); renderWater(e.shop);
    if (e.note) { const nt = $p('.store-note'); nt.textContent = e.note(); nt.classList.remove('hidden'); }
    if (e.rename) {
      const box = $p('.store-rename'), inp = box.querySelector<HTMLInputElement>('input')!;
      inp.value = e.rename.get(); box.classList.remove('hidden');
      const doSave = () => { e.rename!.set(inp.value); inp.value = e.rename!.get(); };
      box.querySelector('button')!.onclick = doSave;
      inp.onkeydown = ev => { if (ev.key === 'Enter') doSave(); };
    }
  };
  const openHouseSub = (kind: 'pavers' | 'water') => {
    show(kind); fromHouse = true;
    if (kind === 'pavers') renderPavers(); else renderWater();
  };
  const makeStrip = () => {
    const strip = document.createElement('div');
    strip.className = 'store-estate-strip in-water hidden';
    const add = (icon: string, label: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.className = 'store-estate-btn';
      const ic = document.createElement('span'); ic.textContent = icon;
      const tx = document.createElement('small'); tx.textContent = label;
      b.append(ic, tx);
      b.addEventListener('click', onClick);
      strip.appendChild(b);
      return tx;
    };
    const PENS = ['coop', 'goatpen', 'cowpen'];   // الحظائر انلغت من الأزرار: صارت كلها داخل «شراء الحيوانات»
    for (const [kind, e] of Object.entries(estate ?? {})) if (!(animalShop && PENS.includes(kind))) add(e.icon, e.name.replace('تطوير ', ''), () => openEstate(kind));
    if (animalShop) add('🐔🐐🐄', 'شراء الحيوانات', openAnimals);
    const flag = estate?.gate?.extra;
    if (flag) { const tx = add('🚩', flag.label(), () => { flag.run(); tx.textContent = flag.label(); }); }
    add('', 'الأرصفة', () => openHouseSub('pavers')).previousElementSibling!.innerHTML =
      '<svg viewBox="0 0 48 48" width="1.25em" height="1.25em" aria-hidden="true"><path d="M3 24l21 14 21-14v4L24 42 3 28z" fill="#6d6258"/><path d="M24 10.0l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#d9d3c4" stroke="#4a4038" stroke-width="0.7"/><path d="M31 14.6l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#8f969c" stroke="#4a4038" stroke-width="0.7"/><path d="M38 19.2l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#c7a477" stroke="#4a4038" stroke-width="0.7"/><path d="M17 14.6l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#c7a477" stroke="#4a4038" stroke-width="0.7"/><path d="M24 19.2l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#d9d3c4" stroke="#4a4038" stroke-width="0.7"/><path d="M31 23.799999999999997l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#8f969c" stroke="#4a4038" stroke-width="0.7"/><path d="M10 19.2l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#8f969c" stroke="#4a4038" stroke-width="0.7"/><path d="M17 23.799999999999997l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#c7a477" stroke="#4a4038" stroke-width="0.7"/><path d="M24 28.4l6.6 4.3-6.6 4.3-6.6-4.3z" fill="#d9d3c4" stroke="#4a4038" stroke-width="0.7"/></svg>';
    add('🚰', 'المضخة والماي', () => openHouseSub('water'));
    return strip;
  };
  $p('.store-money').after(makeStrip());
  const openHouse = () => {
    show('water'); houseView = true; fromHouse = false; title.textContent = '🏠 تطوير البيت والمزرعة';
    $p('.store-paintbtn').classList.add('hidden'); renderWater(houses);
    panel.querySelectorAll('.store-estate-strip.in-water').forEach(e => e.classList.remove('hidden'));
  };
  $p('[data-store="house"]').addEventListener('click', openHouse);
  setInterval(() => { if (houseView && view === 'water' && !panel.classList.contains('hidden')) renderWater(houses); }, 1000);
  const openGems = (tab: 'topup' | 'buy' = 'topup') => {
    if (!gems) return;
    panel.classList.remove('hidden'); show('water'); gemMode = true; fromHouse = false;
    gemTab = tab; gemConfirm.id = ''; heroAnim = 0; $p('.store-money').replaceChildren();
    waterView.classList.add('gems'); title.textContent = '💎 جواهر المزرعة';
    $p('.store-paintbtn').classList.add('hidden'); renderGems(gems);
  };
  $p('[data-store="gems"]').addEventListener('click', () => openGems());
  setInterval(() => { if (gems && gemMode && gemTab === 'buy' && !heroAnim && view === 'water' && !panel.classList.contains('hidden')) renderGems(gems); }, 1000);
  $p('.store-paintbtn').addEventListener('click', () => { show('paint'); renderPaint(); });
  back.addEventListener('click', () => {
    if (view === 'paint') { show('water'); renderWater(); }
    else if (fromHouse) openHouse();
    else show('home');
  });
  document.querySelector('#storeBtn')!.addEventListener('click', () => { panel.classList.remove('hidden'); fromHouse = false; show('home'); });
  $p('.store-close').addEventListener('click', () => { override = null; panel.classList.add('hidden'); });
  /** فتح قائمة الزراعة مباشرة (زر البذور) على قسم الصنف المختار حالياً */
  const openPlant = (handler?: (name: string) => void, focusId?: string) => {
    const sel = focusId ?? getSelected();
    const cat = CATEGORIES.find(c => c.sections.some(sec => sec.items.some(it => CROP_BY_NAME[it[0]] === sel)));
    if (cat) current = cat.id;
    panel.classList.remove('hidden'); fromHouse = false; show('plant'); renderPlant();
    override = handler ?? null;
    if (handler) title.textContent = '🔄 اختر الصنف الجديد';
  };
  return { openPlant, openGems };
}
