export type CropKind = 'veg' | 'palm' | 'citrus' | 'fruit' | 'rose' | 'flower' | 'herb' | 'tree';
export type CropType = string;   // معرّف الصنف (tomato / palm_barhi / citrus_orange / rose_red ...)

export interface CropDef {
  id: CropType;
  kind: CropKind;        // نوع النبات (يحدد الشكل والمسافات)
  name: string;
  icon: string;
  product: string;
  seedCost: number;      // دينار — سعر الشتلة
  growSeconds: number;   // ثواني حتى النضج
  thirst: number;        // نسبة الماء التي تنقص كل ثانية
  litres: number;        // لترات لري كامل
  yieldAmount: number;   // كمية الحصاد
  unitPrice: number;     // سعر الوحدة بالدينار
  fruitSeconds: number;  // ثواني حتى يرجع الثمر بعد الحصاد (النبات يبقى بنفس حجمه)
  maxHarvests: number;   // عدد الحصادات قبل أن يموت النبات
  color?: number;        // لون الثمرة / الوردة (للأصناف)
  fruitScale?: number;   // حجم الثمرة (البوملي أكبر والكمكوات أصغر)
  spread?: number;       // نصف قطر تاج الشجرة (متر) — للأشجار الكبيرة فقط، يحدد المسافة بينها
  decor?: boolean;       // للزينة فقط: تظهر كاملة فوراً، بدون سقي ولا نمو ولا حصاد ولا دخل
}

export const CROPS: Record<CropType, CropDef> = {
  tomato:   { id: 'tomato',   kind: 'veg',  name: 'طماطم',  icon: '🍅', product: 'طماطم', seedCost: 1500,  growSeconds: 90,  thirst: 1 / 150, litres: 20, yieldAmount: 6,  unitPrice: 800,  fruitSeconds: 45, maxHarvests: 3 },
  cucumber: { id: 'cucumber', kind: 'veg',  name: 'خيار',   icon: '🥒', product: 'خيار',  seedCost: 1200,  growSeconds: 80,  thirst: 1 / 130, litres: 20, yieldAmount: 6,  unitPrice: 700,  fruitSeconds: 40, maxHarvests: 3 },
  eggplant: { id: 'eggplant', kind: 'veg',  name: 'باذنجان', icon: '🍆', product: 'باذنجان', seedCost: 1500, growSeconds: 100, thirst: 1 / 150, litres: 20, yieldAmount: 5,  unitPrice: 900,  fruitSeconds: 50, maxHarvests: 3 },
  // نخلة عامة: تبقى حتى تشتغل الألعاب المحفوظة قديماً (مو بالمتجر)
  palm:     { id: 'palm',     kind: 'palm', name: 'نخلة',   icon: '🌴', product: 'تمر',   seedCost: 15000, growSeconds: 300, thirst: 1 / 400, litres: 80, yieldAmount: 12, unitPrice: 2000, fruitSeconds: 3600, maxHarvests: 9999 }
};

/** اسم الصنف بالمتجر ← معرّف الصنف (حتى يعرف المتجر شنو يزرع) */
export const CROP_BY_NAME: Record<string, CropType> = { 'الطماطم': 'tomato', 'الخيار': 'cucumber', 'الباذنجان': 'eggplant' };

/** شجرة مثمرة (حمضيات أو فواكه): تُبنى بنفس المجسم الواقعي وتثمر وتُحصد بنفس الطريقة */
export const isFruitTreeKind = (k: CropKind) => k === 'citrus' || k === 'fruit';

// ---------- الأصناف: مرتبة من الأرخص إلى الأغلى (السعر يطلع تلقائياً من السلم) ----------
// سلم أسعار: n صنف من lo إلى hi، مقرّب لأقرب step (كل صنف يطلع بسعر مختلف)
const ladder = (n: number, lo: number, hi: number, step: number) =>
  Array.from({ length: n }, (_, i) => Math.round((lo + ((hi - lo) * i) / (n - 1)) / step) * step);
const round10 = (v: number) => Math.max(10, Math.round(v / 10) * 10);

// [المعرّف, اسم الصنف بالمتجر, لون التمر]
const PALMS: [string, string, number][] = [
  ['majhool', 'نخيل المجهول', 0x6d6d6d], ['zahdi', 'نخيل الزهدي', 0xd9b24c], ['sayer', 'نخيل الساير', 0x8a5a3a],
  ['khastawi', 'نخيل الخستاوي', 0xa0522d], ['deiri', 'نخيل الديري', 0x6b4226], ['jabjab', 'نخيل الجبجاب', 0x8d6e3f],
  ['hilali', 'نخيل الهلالي', 0xc9a227], ['shuwaithi', 'نخيل الشويثي', 0xc27c2c], ['ashrasi', 'نخيل الأشرسي', 0x9c6b3c],
  ['bream', 'نخيل البريم', 0xb5651d], ['fardhi', 'نخيل الفرضي', 0x8b4513], ['barban', 'نخيل البربن', 0x935a2b],
  ['tabarzal', 'نخيل التبرزل', 0xa9672f], ['khadrawi', 'نخيل الخضراوي', 0x7aa650], ['halawi', 'نخيل الحلاوي', 0xe0a040],
  ['khalali', 'نخيل الخلالي', 0xe3c15c], ['lawzi', 'نخيل اللوزي', 0xd2b48c], ['jawzi', 'نخيل الجوزي', 0x7b5b3a],
  ['maktoumi', 'نخيل المكتومي', 0x52392b], ['umdihn', 'نخيل أم الدهن', 0xb8860b], ['aswad', 'نخيل الأسود', 0x2e2a28],
  ['abyad', 'نخيل الأبيض', 0xd8cfae], ['sultani', 'نخيل السلطاني', 0xcaa24a], ['maktoum', 'نخيل المكتوم', 0x4a3326],
  ['barhi', 'نخيل البرحي', 0xc98b3a]
];
// [المعرّف, اسم الصنف بالمتجر, الإيموجي, لون الثمرة, حجم الثمرة]
const CITRUS: [string, string, string, number, number][] = [
  ['narenj', 'النارنج', '🍊', 0xe07b00, 1], ['turunj', 'الترنج', '🍋', 0xd8c24a, 1.15], ['lemon', 'الليمون الحامض', '🍋', 0xf4d03f, 0.95],
  ['lime', 'الليمون الأخضر', '🍋', 0x8bc34a, 0.85], ['orange', 'البرتقال', '🍊', 0xf5a623, 1.1], ['yousfi', 'اليوسفي', '🍊', 0xff9d3a, 0.95],
  ['sweetlemon', 'الليمون الحلو', '🍋', 0xf7e58a, 1], ['abusurra', 'أبو صرة', '🍊', 0xf08a24, 1.1], ['mandarin', 'المندرين', '🍊', 0xffb347, 0.95],
  ['clementine', 'الكلمنتينا', '🍊', 0xff8c1a, 0.85], ['grapefruit', 'الكريب فروت', '🍊', 0xef7a7a, 1.35], ['kumquat', 'الكمكوات', '🍊', 0xffa94d, 0.55],
  ['pomelo', 'البوملي', '🍈', 0xb5d96b, 1.7]
];
// [المعرّف, اسم الصنف بالمتجر, الإيموجي, لون الثمرة, حجم الثمرة] — الفواكه (مرتبة من الأرخص للأغلى)
const FRUITS: [string, string, string, number, number][] = [];   // الفواكه محذوفة من اللعبة (بقيت الحمضيات)
// [المعرّف, اسم الصنف بالمتجر, لون الوردة]
const ROSES: [string, string, number][] = [
  ['mini', 'ورد الميني', 0xf06292], ['baladi', 'الورد البلدي', 0xd81b60], ['climbing', 'الورد المتسلق', 0xe57373],
  ['red', 'الورد الجوري الأحمر', 0xc62828], ['pink', 'الورد الجوري الوردي', 0xf48fb1], ['yellow', 'الورد الجوري الأصفر', 0xf9d648],
  ['orange', 'الورد الجوري البرتقالي', 0xff9800], ['damask', 'الورد الدمشقي', 0xad1457], ['white', 'الورد الجوري الأبيض', 0xeceff1],
  ['3d', 'الورد الجوري المجسم', 0xb71c1c]
];

// [المعرّف, اسم الصنف بالمتجر, الإيموجي, لون الزهر, نصف قطر التاج بالمتر] — مرتبة من الأرخص للأغلى
const TREES: [string, string, string, number, number][] = [
  ['sidr', 'السدر', '🌳', 0x9ccc65, 2.0], ['tamarisk', 'الأثل', '🌳', 0xf8bbd0, 1.7], ['ficus', 'الفيكس', '🌳', 0x2e7d32, 2.1],
  ['cypress', 'السرو', '🌲', 0x1f4d2b, 0.9], ['eucalyptus', 'الكالبتوس', '🌳', 0x86b0a0, 1.5], ['olive', 'الزيتون', '🌳', 0xb2bc90, 1.7],
  ['oleander', 'الدفلى الشجرية', '🌸', 0xf06292, 1.4],
  ['bg_pink', 'الجهنمية الوردية', '🌸', 0xf06292, 2.0], ['bg_purple', 'الجهنمية البنفسجية', '🌸', 0xb2158b, 2.0],
  ['bg_red', 'الجهنمية الحمراء', '🌺', 0xd32f2f, 2.0], ['bg_orange', 'الجهنمية البرتقالية', '🌺', 0xff7043, 2.0],
  ['bg_white', 'الجهنمية البيضاء', '🌼', 0xf5f5f0, 2.0], ['willow', 'الصفصاف الباكي', '🌳', 0xa3c75a, 2.0],
  ['frangi_white', 'الفرانجيباني الأبيض', '🌼', 0xfffdf0, 1.6], ['frangi_pink', 'الفرانجيباني الوردي', '🌸', 0xf48fb1, 1.6],
  ['cassia', 'الكاسيا الذهبية', '🌼', 0xffd600, 1.9], ['bg_gold', 'الجهنمية الذهبية', '🌼', 0xffb300, 2.0],
  ['bg_royal', 'الجهنمية الملكية', '🌸', 0xe91e8c, 2.0], ['jacaranda', 'الجاكراندا', '🌸', 0x9575cd, 2.1], ['flame', 'البونسيانا الملكية', '🌺', 0xe53935, 2.4]
];

const palmPrices = ladder(PALMS.length, 10000, 80000, 500);   // أرخص نخلة 10,000 ← أغلى نخلة 80,000
PALMS.forEach(([k, name, color], i) => {
  const id = `palm_${k}`, cost = palmPrices[i];
  CROPS[id] = { id, kind: 'palm', name, icon: '🌴', product: 'تمر', seedCost: cost, growSeconds: 300, thirst: 1 / 400, litres: 80,
    yieldAmount: 12, unitPrice: round10(cost * 2000 / 15000), fruitSeconds: 3600, maxHarvests: 9999, color };
  CROP_BY_NAME[name] = id;
});
const citrusPrices = ladder(CITRUS.length, 3000, 12000, 250);  // أرخص شجرة 3,000 ← أغلى شجرة 12,000
CITRUS.forEach(([k, name, icon, color, fruitScale], i) => {
  const id = `citrus_${k}`, cost = citrusPrices[i];
  CROPS[id] = { id, kind: 'citrus', name, icon, product: name.replace(/^ال/, ''), seedCost: cost, growSeconds: 150, thirst: 1 / 300, litres: 50,
    yieldAmount: 10, unitPrice: round10(cost * 0.1), fruitSeconds: 1200, maxHarvests: 9999, color, fruitScale };
  CROP_BY_NAME[name] = id;
});
const fruitPrices = ladder(FRUITS.length, 6000, 15000, 250);   // أرخص شجرة فواكه 6,000 ← أغلى شجرة 15,000
FRUITS.forEach(([k, name, icon, color, fruitScale], i) => {
  const id = `fruit_${k}`, cost = fruitPrices[i];
  CROPS[id] = { id, kind: 'fruit', name, icon, product: name.replace(/^ال/, ''), seedCost: cost, growSeconds: 160, thirst: 1 / 300, litres: 50,
    yieldAmount: 10, unitPrice: round10(cost * 0.1), fruitSeconds: 1300, maxHarvests: 9999, color, fruitScale };
  CROP_BY_NAME[name] = id;
});
const rosePrices = ladder(ROSES.length, 1000, 6000, 50);       // أرخص وردة 1,000 ← أغلى وردة 6,000
ROSES.forEach(([k, name, color], i) => {
  const id = `rose_${k}`, cost = rosePrices[i];
  CROPS[id] = { id, kind: 'rose', name, icon: '🌹', product: 'وردة', seedCost: cost, growSeconds: 100, thirst: 1 / 200, litres: 25,
    yieldAmount: 8, unitPrice: round10(cost * 0.15), fruitSeconds: 120, maxHarvests: 6, color, decor: true };
  CROP_BY_NAME[name] = id;
});

const treePrices = ladder(TREES.length, 6000, 60000, 500);    // أرخص شجرة 6,000 ← أغلى شجرة 60,000
TREES.forEach(([k, name, icon, color, spread], i) => {
  const id = `tree_${k}`, cost = treePrices[i];
  // أشجار كبيرة للزينة: تظهر كاملة فوراً، ما تحتاج سگي ولا حصاد (مثل الورد)
  CROPS[id] = { id, kind: 'tree', name, icon, product: 'شجرة', seedCost: cost, growSeconds: 1, thirst: 0, litres: 1,
    yieldAmount: 0, unitPrice: 0, fruitSeconds: 1, maxHarvests: 1, color, spread, decor: true };
  CROP_BY_NAME[name] = id;
});

// ---------- الخضروات والزهور والنباتات العطرية (كل قسم مرتب من الأرخص للأغلى) ----------
// [اسم الصنف بالمتجر, الإيموجي, لون الثمرة/الزهرة]
const VEGS: [string, string, number][] = [
  ['الفجل', '🥕', 0xe91e63],
  ['البقدونس', '🌿', 0x43a047],
  ['الكزبرة', '🌿', 0x66bb6a],
  ['الشبت', '🌿', 0x81c784],
  ['الجرجير', '🥬', 0x558b2f],
  ['النعناع', '🌿', 0x26a69a],
  ['السلق', '🥬', 0x66a35a],
  ['السبانخ', '🥬', 0x2e7d32],
  ['الكراث', '🧅', 0x9ccc65],
  ['الشلغم', '🧅', 0xe1bee7],
  ['اللفت', '🧅', 0xd7b8e0],
  ['الخس', '🥬', 0x8bc34a],
  ['الملفوف', '🥬', 0xb5d99c],
  ['البصل', '🧅', 0xe6c07b],
  ['الخيار', '🥒', 0x6fbf4a],
  ['الفقوس', '🥒', 0xc5e1a5],
  ['الكوسة', '🥒', 0x9ccc65],
  ['القرع', '🎃', 0xb6c94a],
  ['اليقطين', '🎃', 0xef6c00],
  ['الجزر', '🥕', 0xff9800],
  ['البطاطا', '🥔', 0xc9a46a],
  ['الطماطم', '🍅', 0xe74c3c],
  ['الباذنجان', '🍆', 0x7d4a9e],
  ['الذرة', '🌽', 0xf9d648],
  ['الملوخية', '🌿', 0x33691e],
  ['الباقلاء', '🌱', 0x689f38],
  ['اللوبيا', '🌱', 0x9ccc65],
  ['الفاصوليا', '🌱', 0x7cc576],
  ['البازلاء', '🌱', 0xa5d66b],
  ['البامية', '🥒', 0x7cb342],
  ['الخيار المر', '🥒', 0x33691e],
  ['الرقي الأصفر', '🍈', 0xf2c94c],
  ['الشوندر', '🍠', 0x8e1b3a],
  ['الفلفل الأخضر', '🫑', 0x4caf50],
  ['الفلفل الحلو', '🫑', 0xf0b429],
  ['الفلفل الأحمر', '🫑', 0xd32f2f],
  ['الفلفل الحار', '🌶️', 0xc62828],
  ['البطاطا الحلوة', '🍠', 0xd9822b],
  ['الكرفس', '🌿', 0xaed581],
  ['الثوم', '🧄', 0xefe6d2],
  ['القرنابيط', '🥦', 0xe8e8d8],
  ['البروكلي', '🥦', 0x388e3c],
  ['الفطر', '🍄', 0xd7ccc8],
  ['الخرشوف', '🌿', 0x6d8b4a],
  ['الهليون', '🌱', 0x7cb342]
];
const FLOWERS: [string, string, number][] = [
  ['القطيفة', '🌼', 0xff9800],
  ['الأقحوان', '🌼', 0xffffff],
  ['زهرة الآذريون', '🌼', 0xffa000],
  ['الزينيا', '🌼', 0xff8a65],
  ['زهرة القرنفل الهندي', '🌼', 0xe65100],
  ['عباد الشمس', '🌻', 0xf9a825],
  ['دوار الشمس', '🌻', 0xfbc02d],
  ['البيتونيا', '🌸', 0xab47bc],
  ['زهرة البتونيا المتدلية', '🌸', 0x7b1fa2],
  ['زهرة الثالوث', '🌸', 0x8e24aa],
  ['زهرة الدفلى', '🌸', 0xf06292],
  ['زهرة الكركديه', '🌺', 0xb71c1c],
  ['النرجس', '🌼', 0xfff59d],
  ['الفل', '🌼', 0xfffde7],
  ['الياسمين', '🌼', 0xf5f5f0],
  ['القرنفل', '🌺', 0xec407a],
  ['زهرة المنثور', '🌸', 0xf8bbd0],
  ['الجربيرا', '🌼', 0xff7043],
  ['الفريزيا', '🌼', 0xffd54f],
  ['البنفسج', '🌷', 0x7e57c2],
  ['الجوري الصغير', '🌹', 0xef9a9a],
  ['الداليا', '🌺', 0xd81b60],
  ['الخزامى', '🌷', 0x9575cd],
  ['التوليب', '🌷', 0xe53935],
  ['الكاميليا', '🌸', 0xf48fb1],
  ['زهرة الجلاديولس', '🌺', 0xff5252],
  ['الزنبق', '🌷', 0xce93d8],
  ['الليليوم', '🌺', 0xfff3e0],
  ['الغاردينيا', '🌸', 0xf5f5f5],
  ['الأوركيد', '🌸', 0xba68c8]
];
const HERBS: [string, string, number][] = [
  ['النعناع المزهر', '🌿', 0x26a69a],
  ['الريحان', '🌿', 0x2e7d32],
  ['المردقوش', '🌿', 0x7cb342],
  ['الزعتر المزهر', '🌿', 0x6a994e],
  ['ورد الساعة', '🌺', 0xf48fb1],
  ['الميرمية', '🌿', 0x8fa98a],
  ['إكليل الجبل', '🌿', 0x5d8a4a],
  ['الفل العربي', '🌼', 0xfffde7],
  ['مسك الليل', '🌸', 0xc5cae9],
  ['اللافندر', '🌷', 0x9575cd]
];
const LEGACY_VEG: Record<string, CropType> = { 'الطماطم': 'tomato', 'الخيار': 'cucumber', 'الباذنجان': 'eggplant' };
const vegPrices = ladder(VEGS.length, 500, 4000, 50);          // أرخص خضرة 500 ← أغلى خضرة 4,000
VEGS.forEach(([name, icon, color], i) => {
  const cost = vegPrices[i], legacy = LEGACY_VEG[name], id = legacy ?? `veg_${name}`;
  const base = legacy ? CROPS[legacy] : { id, kind: 'veg' as CropKind, name, icon, product: name.replace(/^ال/, ''), seedCost: 0, growSeconds: 90, thirst: 1 / 150, litres: 20,
    yieldAmount: 6, unitPrice: 0, fruitSeconds: 45, maxHarvests: 3, color };
  CROPS[id] = { ...base, seedCost: cost, unitPrice: round10(cost * 0.53) };
  CROP_BY_NAME[name] = id;
});
const addBlooms = (list: [string, string, number][], prefix: string, kind: CropKind, product: string, lo: number, hi: number) => {
  const prices = ladder(list.length, lo, hi, 50);
  list.forEach(([name, icon, color], i) => {
    const id = `${prefix}_${name}`, cost = prices[i];
    CROPS[id] = { id, kind, name, icon, product, seedCost: cost, growSeconds: 100, thirst: 1 / 200, litres: 25,
      yieldAmount: 8, unitPrice: round10(cost * 0.15), fruitSeconds: 120, maxHarvests: 6, color, decor: true };
    CROP_BY_NAME[name] = id;
  });
};
addBlooms(FLOWERS, 'flower', 'flower', 'زهرة', 800, 5000);    // أرخص زهرة 800 ← أغلى زهرة 5,000
addBlooms(HERBS, 'herb', 'herb', 'أعشاب', 600, 3000);        // أرخص نبتة عطرية 600 ← أغلى 3,000
export const CROP_ORDER: CropType[] = Object.keys(CROPS);

export const REFUND_RATE = 0.5;       // نسبة المبلغ اللي يرجع لك لمن تحذف نبتة أو تبدّلها (50%)
export const START_MONEY = 250000;
// خزانات الماء: كل مستوى أعلى وأعرض من اللي قبله (الارتفاع والشكل بملف world.ts)
export const TANK_TIERS: { name: string; cap: number; cost: number; gems?: number }[] = [
  { name: 'خزان 10,000 لتر', cap: 10000,  cost: 0 },
  { name: 'خزان 50,000 لتر', cap: 50000,  cost: 500000 },
  { name: 'خزان 100,000 لتر', cap: 100000, cost: 1000000 },
  { name: 'خزان 250,000 لتر', cap: 250000, cost: 0, gems: 5000 }
];
// المضخات: لتر بالثانية (كلما قويت المضخة ملّت الخزانات الكبيرة أسرع)
export const PUMP_TIERS: { name: string; lps: number; cost: number; gems?: number }[] = [
  { name: 'مضخة عادية', lps: 150,  cost: 0 },
  { name: 'مضخة قوية', lps: 500,  cost: 120000 },
  { name: 'مضخة صناعية', lps: 1500, cost: 0, gems: 1800 }
];
export const TANK_CAPACITY = TANK_TIERS[0].cap;   // السعة الأساسية (للتوافق)
export const PUMP_COST_PER_LITRE = 1;    // كهرباء: 1000 د.ع لكل 1000 لتر
export const WATER_USE_MULT = 3;         // صرف الماء من الخزان (ري يدوي · عامل · تنقيط). 1 = الأصلي
export const DRIP_COST = 40000;          // سعر منظومة التنقيط (د.ع) — تشتريها مرة وحدة
export const DRIP_TANK_FACTOR = 0.4;     // التنقيط يوفّر ماء: يسحب 40% بس من الخزان مقارنة بالري اليدوي (حط 1 إذا تريده مثل الري)
export const DAY_SECONDS = 240;          // مدة اليوم داخل اللعبة بالثواني الحقيقية
// ---------- المواسم (تلقائية: صيف ← شتاء ← صيف ...) ----------
export const SEASON_DAYS = 10;           // كم يوم بكل موسم
export const DAY_FRAC_SUMMER = 0.75;     // نسبة النهار من اليوم بالصيف (18 ساعة نهار، الشروق 03:00 والغروب 21:00)
export const DAY_FRAC_WINTER = 0.65;     // نسبة النهار بالشتاء (15.6 ساعة نهار) — النهار أطول من الليل بكل المواسم
export const HOUSE_COSTS = [50000, 80000, 150000, 300000, 500000, 800000, 1200000, 1800000, 2500000, 4000000];
/** مدة البناء بالساعات الحقيقية لكل مستوى 1..10 */
export const HOUSE_HOURS = [1, 5, 12, 24, 48, 72, 120, 168, 240, 336];
export const HOUSE_NAMES = ['أرض فارغة', 'بيت ريفي', 'بيت ريفي + غرفة', 'بيت ريفي + حوش وكرجة', 'بيت بطابق ثاني', 'بيت طابقين + بلكونة',
  'بيت حجر أبيض', 'دار بأعمدة وحديقة', 'قصر ثلاث طوابق', 'قصر بنافورة', 'الفيلا الملكية 👑'];

// ---------- تطوير المزرعة: السوق · بوابة المزرعة · الحائط  ----------
// المستوى 0 = الوضع الأصلي (مجاني)، وكل مستوى يشتريه اللاعب بالترتيب
export type EstateKind = 'market' | 'gate' | 'wall' | 'tankfence' | 'tower' | 'coop' | 'goatpen' | 'cowpen';
export const ESTATE_KINDS: EstateKind[] = ['market', 'gate', 'wall', 'tankfence', 'tower', 'coop', 'goatpen', 'cowpen'];
/** الحظائر: المستوى 0 = غير مبنية، 1..7 = مبنية ومطوّرة (تنوضع وتنتقل بحرية) */
export const PEN_KINDS: EstateKind[] = ['coop', 'goatpen', 'cowpen'];
export interface EstateTier { name: string; cost: number; desc: string; gems?: number }   // gems > 0 = السعر بالجواهر 💎 (والـcost يكون 0)
/** الحظائر: 7 مستويات (1 = شراء + اختيار المكان).
 *  المستوى 1 و 2 = بالعملات (د.ع) ، من المستوى 3 وفوق = بالجواهر 💎.
 *  المستوى 1: اللاعب يختار المكان وينقلها بحرية. التطوير: الحظيرة تكبر مكانها والحظائر القريبة تتزحزح تلقائياً. */
export const PEN_MAX_LEVEL = 7;
export const PEN_COIN_LEVELS = 2;                         // أول كم مستوى بالعملات
export const PEN_COIN_MULT = [1, 1.5];                    // × سعر المستوى الأول (للمستويين 1 و 2)
/** سعر المستويات 3..10 بالجواهر 💎 لكل حظيرة (تصعد مع كل مستوى) — عدّلها من هنا */
export const PEN_GEM_PRICES: Record<'coop' | 'goatpen' | 'cowpen', number[]> = {
  coop:    [100, 150, 220, 320, 450, 650, 900, 1300],
  goatpen: [200, 300, 440, 640, 900, 1300, 1800, 2600],
  cowpen:  [350, 525, 770, 1120, 1575, 2250, 3200, 4500]
};
/** حذف الحظيرة: نسبة ترجع من أسعار العملات اللي دفعها (0 = ما يرجع شي، 0.5 = النص). الجواهر ما ترجع */
export const PEN_DELETE_REFUND = 0;
const PEN_LV_NAMES = ['أساسية', 'موسّعة', 'بمشرب ماي', 'بسقيفة عريضة', 'بسقف صفيح', 'بمخزن علف', 'ملكية كبرى', 'ذهبية', 'السلطان', 'الأسطورية'];
const PEN_LV_DESC = [
  'سياج وسقيفة صغيرة وعلف — بعد الشراء تختار مكانها وتقدر تنقلها من ☰ نقل',
  'سياج وسقيفة أكبر وعلف إضافي (تكبر مكانها والحظائر القريبة تتزحزح تلقائياً)',
  'مشرب ماي على الجدار الجانبي ومعالف أكثر بصف مرتب',
  'سقيفة أعرض بعمود وسط، وسياج خشب غامق أعلى',
  'سقف صفيح معدني وأرضية مفروشة بالحصى',
  'سقيفة ثانية لخزن العلف وتقسيم الحظيرة لمناطق',
  'أكبر حجم: سياج أبيض وبوابة عريضة بفوانيس ولوحة، وترتيب كامل',
  'سقف أزرق ملكي وكرات ذهبية على الزوايا وسعة أكبر',
  'سقف أخضر فخم ورايات حمراء على الزوايا وسعة أكبر',
  'أعلى مستوى: سقف ذهبي ورايات بنفسجية وأكبر سعة 👑'
];
function penTiers(kind: 'coop' | 'goatpen' | 'cowpen', animal: string, base: number): EstateTier[] {
  return [{ name: 'غير مبنية', cost: 0, desc: '' },
    ...PEN_LV_NAMES.map((n, i) => {
      const name = `حظيرة ${animal} ${n}`, desc = PEN_LV_DESC[i];
      return i < PEN_COIN_LEVELS
        ? { name, cost: Math.round(base * PEN_COIN_MULT[i] / 1000) * 1000, desc }
        : { name, cost: 0, gems: PEN_GEM_PRICES[kind][i - PEN_COIN_LEVELS], desc };
    })];
}
export const ESTATE: Record<EstateKind, { icon: string; name: string; bg: string; tiers: EstateTier[] }> = {
  market: { icon: '🏪', name: 'تطوير السوق', bg: '#b5651d', tiers: [
    { name: 'سوق عادي', cost: 0, desc: 'الخيمة المخططة الأصلية + عامل بيع واحد' },
    { name: 'سوق بلوحة', cost: 150000, desc: 'لوحة «سوق المزارع» + عاملان + بيع أغلى 10%' },
    { name: 'سوق كبير', cost: 400000, desc: 'براميل ورف إضافي + 3 عمال + بيع أغلى 20%' },
    { name: 'سوق ملكي', cost: 900000, desc: 'سجادة وفوانيس وحواف ذهبية + 4 عمال + بيع أغلى 35%' },
    { name: 'سوق السلطان الكبير', cost: 2500000, desc: 'قصر سوق ضخم وعالي بأعمدة ولوحة كبيرة + 5 عمال يبيعون وينادون + بيع أغلى 50%' }
  ] },
  gate: { icon: '🚪', name: 'تطوير باب المزرعة', bg: '#6b4a2b', tiers: [
    { name: 'بوابة عادية', cost: 0, desc: 'بوابة خشب ببرجين ورايات حمر ومشاعل' },
    { name: 'بوابة بفوانيس', cost: 120000, desc: 'بوابة حجر رمادي بقباب ورايات حمر' },
    { name: 'بوابة حديد مزخرف', cost: 350000, desc: 'بوابة حجر رملي بقباب' },
    { name: 'بوابة ملكية', cost: 800000, desc: 'تاج ذهبي ورايات كحلية وباب مزخرف' },
    { name: 'بوابة القصر الحديدية', cost: 1500000, desc: 'ذهب وجواهر زرقاء ورايات أكثر' },
    { name: 'البوابة الملكية المذهّبة', cost: 3500000, desc: 'أسود ذهبية ونافورتين' },
    { name: 'بوابة الياقوت', cost: 6000000, desc: 'حجر داكن وجواهر ورايات حمر' },
    { name: 'بوابة الزمرد', cost: 10000000, desc: 'تماثيل مجنحة وبلورات بنفسجية' },
    { name: 'بوابة قصر السلطان', cost: 16000000, desc: 'مرمر أبيض وشلالين' },
    { name: 'بوابة الذهب العباسي', cost: 0, gems: 2500, desc: 'نسور ذهبية وأجنحة وباب متوهج 👑' }
  ] },
  wall: { icon: '🧱', name: 'تطوير الحائط', bg: '#a88c5e', tiers: [
    { name: 'سياج طين', cost: 0, desc: 'سياج اللبن الأصلي' },
    { name: 'سياج بتاج حجري', cost: 100000, desc: 'أعلى قليلاً مع تاج حجري' },
    { name: 'جدار طابوق بأعمدة', cost: 300000, desc: 'جدار طابوق أعلى مع أعمدة كل 15 متر' },
    { name: 'جدار حجر أبيض', cost: 700000, desc: 'حجر أبيض وأعمدة بكرات ذهبية' }
  ] },
  tankfence: { icon: '🪵', name: 'سياج الخزان', bg: '#7a5a34', tiers: [
    { name: 'بدون سياج', cost: 0, desc: 'الخزان مكشوف' },
    { name: 'سياج خشب حول الخزان', cost: 40000, desc: 'سياج خشبي قريب يلف الخزان كله' }
  ] },
  // برج القنص: 7 مستويات. 1 = البرج الأصلي (مجاني) · 2..4 بالعملات · 5..7 بالجواهر 💎 (100 → 1000). الشكل بـ systems/towerLevels.ts
  tower: { icon: '🎯', name: 'برج القنص', bg: '#8a6a3a', tiers: [
    { name: 'برج لبن أصلي', cost: 0, desc: 'البرج الأول: جدار لبن وسقف هرمي وسلم حديد' },
    { name: 'برج جص أبيض', cost: 150000, desc: 'جص أبيض بدعامات زوايا وسقف قرميد وسارية بعلم' },
    { name: 'برج طابوق بغدادي', cost: 400000, desc: 'طابوق أصفر وكوابيل خشب وفوانيس مضيئة وقبة صغيرة فوق السقف، وأعلى بكثير' },
    { name: 'برج حجر فيروزي', cost: 900000, desc: 'حجر أبيض بأحزمة فيروزي وقبة فيروزية وسارية عالية' },
    { name: 'برج قاشاني أزرق', cost: 0, gems: 100, desc: 'قاشاني أزرق بميداليات وأحزمة ذهبية وقبة بصلية فيروزية ومنارة صغيرة' },
    { name: 'برج أسود وذهب', cost: 0, gems: 200, desc: 'حجر فحمي وذهب لامع، رايات حمراء طويلة وقبة ذهبية وفوانيس' },
    { name: 'برج ملكي مرمر وذهب', cost: 0, gems: 1000, desc: 'مرمر أسود معرّق وذهب لامع وأعمدة كريمي ومشاعل ورايات سودة، مثل حائط لفل 10 👑' }
  ] },
  coop: { icon: '🐔', name: 'حظيرة الدجاج', bg: '#b8862b', tiers: penTiers('coop', 'دجاج', 60000) },
  goatpen: { icon: '🐐', name: 'حظيرة الماعز', bg: '#8a6d4a', tiers: penTiers('goatpen', 'ماعز', 120000) },
  cowpen: { icon: '🐄', name: 'حظيرة البقر', bg: '#6f5a3e', tiers: penTiers('cowpen', 'بقر', 250000) },
};
// ---------- شراء الحيوانات: كل حيوان يروح مباشرة لحظيرته ----------
export type AnimalType = 'chicken' | 'goat' | 'cow';
export const ANIMAL_TYPES: { id: AnimalType; pen: 'coop' | 'goatpen' | 'cowpen'; emoji: string; name: string; price: number; gemPrice: number; oldPrice: number; caps: number[] }[] = [
  { id: 'chicken', pen: 'coop', emoji: '🐔', name: 'دجاجة', price: 25000, gemPrice: 250, oldPrice: 5000, caps: [6, 9, 12, 15, 18, 21, 24, 26, 28, 30] },
  { id: 'goat', pen: 'goatpen', emoji: '🐐', name: 'عنزة (ماعز)', price: 100000, gemPrice: 850, oldPrice: 15000, caps: [4, 5, 7, 8, 10, 11, 13, 15, 16, 18] },
  { id: 'cow', pen: 'cowpen', emoji: '🐄', name: 'بقرة', price: 25000, gemPrice: 1500, oldPrice: 40000, caps: [3, 4, 5, 7, 8, 9, 11, 12, 13, 15] }
];
export const COIN_ANIMALS = 2;   // أول كم حيوان من كل نوع ينشرى بالعملات، والباقي بالجواهر
export const MARKET_BONUS = [0, 0.1, 0.2, 0.35, 0.5];   // زيادة سعر البيع حسب مستوى السوق


// ألبومات التلفزيون (قائمة التلفزيون داخل البيت). لإضافة ألبوم: ارفع الفيديو بمجلد public وأضف سطر هنا
export const TV_ALBUMS: { name: string; file: string }[] = [
  { name: 'فيديو 1', file: 'video1.mp4' }
];


// ---------- جواهر المزرعة 💎 (العملة الثانية) ----------
export const START_GEMS = 25;            // هدية البداية
export const NAME_FREE_DAYS = 30;         // تغيير الاسم مجاناً مرة كل كم يوم
export const NAME_CHANGE_GEMS = 30;       // تغيير الاسم بأي وقت (قبل انتهاء المدة) بالجواهر
export const DAILY_GEMS = 5;             // مكافأة الدخول اليومية (يوم حقيقي)
export const BOOST_BONUS = 0.25;         // زيادة أسعار البيع
export const BOOST_MINUTES = 30;         // مدة البونص
export const BOOST_COST = 10;
export const SPEED_COST_PER_LEVEL = 10;   // تسريع البناء: 10 جواهر × لفل البيت اللي ينبني
export const FILL_TANK_COSTS = [10, 45, 80, 200];   // حسب الخزان: 10 / 50 / 100 / 250 ألف لتر
export const GEM_PACKS: { id: string; name: string; gems: number; money: number; icon: string; oldGems: number }[] = [
  { id: 'pack1', name: 'كيس عملات', gems: 100, oldGems: 150, money: 300000, icon: '💰' },
  { id: 'pack2', name: 'صندوق عملات', gems: 350, oldGems: 500, money: 1200000, icon: '🧰' },
  { id: 'pack3', name: 'خزينة ملكية', gems: 1000, oldGems: 1500, money: 4000000, icon: '👑' }
];

// باقات شحن الجواهر (تجريبية هسه: تنضاف مباشرة. نربطها بالدفع الحقيقي بعدين)
// gems = الأساسي، bonus = هدية أول شحن فقط (مرة وحدة لكل باقة)
export const GEM_TOPUPS: { id: string; gems: number; bonus: number; icon: string }[] = [
  { id: 'gt100', gems: 100, bonus: 5, icon: '💎' },
  { id: 'gt300', gems: 300, bonus: 25, icon: '💎' },
  { id: 'gt500', gems: 500, bonus: 35, icon: '💎' },
  { id: 'gt1000', gems: 1000, bonus: 75, icon: '💎' },
  { id: 'gt1400', gems: 1400, bonus: 100, icon: '💎' },
  { id: 'gt2000', gems: 2000, bonus: 160, icon: '💎' }
];

// ---------- حدود الزراعة: فوق الحد تنزرع بالجواهر 💎 (مو بالعملات) ----------
export type LimitGroup = 'palm' | 'citrus' | 'tree' | 'veg' | 'bloom';
export const PLANT_FREE_LIMIT = { palm: 20, citrus: 20, tree: 20, bloom: 20, vegPerType: 1 };   // الحد المجاني (يُشترى بالعملات)
export const PLANT_GEM_COST = { palm: 70, citrus: 50, tree: 10, veg: 20, bloom: 10 };           // سعر كل نبتة زيادة بالجواهر
export const limitGroupOf = (kind: CropKind): LimitGroup | null =>
  kind === 'palm' ? 'palm' : kind === 'citrus' ? 'citrus' : kind === 'tree' ? 'tree' : kind === 'veg' ? 'veg'
  : (kind === 'rose' || kind === 'flower' || kind === 'herb') ? 'bloom' : null;

// سعر النبتة الزايدة (فوق 20) بالجواهر يختلف حسب الصنف (النخيل والحمضيات): أرخص صنف = الحد الأدنى ويطلع تدريجياً لأغلى صنف
export const PALM_GEM_MIN = 70, PALM_GEM_MAX = 190;
export const CITRUS_GEM_MIN = 50, CITRUS_GEM_MAX = 150;
export const TREE_GEM_MIN = 10, TREE_GEM_MAX = 100;   // الأشجار (جهنمية / مزهرة / ظل وزينة): من 10 جوهرة للأرخص ويطلع للأغلى
const gemLadder = (kind: CropKind, min: number, max: number): Record<CropType, number> => {
  const ids = Object.values(CROPS).filter(d => d.kind === kind).sort((a, b) => a.seedCost - b.seedCost).map(d => d.id);
  const out: Record<CropType, number> = {};
  ids.forEach((id, i) => { out[id] = ids.length < 2 ? min : Math.round((min + ((max - min) * i) / (ids.length - 1)) / 5) * 5; });
  return out;
};
export const PALM_GEM_COST: Record<CropType, number> = gemLadder('palm', PALM_GEM_MIN, PALM_GEM_MAX);
export const CITRUS_GEM_COST: Record<CropType, number> = gemLadder('citrus', CITRUS_GEM_MIN, CITRUS_GEM_MAX);
export const TREE_GEM_COST: Record<CropType, number> = gemLadder('tree', TREE_GEM_MIN, TREE_GEM_MAX);

// ---------- رعاية الحيوانات: علف يومي بالعملات ← إنتاج بعد 24 ساعة (بيض / حليب) ----------
export const FEED_DRAIN_HOURS = 24;   // الماعز والبقر: العلف الممتلي يخلص بعد كم ساعة (الدجاج بدون عداد)
export const PRODUCE_HOURS = 24;   // مدة الإنتاج بالساعات الحقيقية (غيّرها لـ 0.01 إذا تريد تجرّب بسرعة)
export type ProduceKind = 'egg' | 'goatMilk' | 'cowMilk';
export const ANIMAL_CARE: Record<AnimalType, {
  feedCost: number;        // سعر العلف لكل حيوان بكل مرة (عملات)
  produce: ProduceKind;
  unit: string;            // وحدة المنتج بالرسالة
  emoji: string;
  price: number;           // سعر بيع الوحدة عبر الشاحنة
  feedBtn: string; collectBtn: string; productName: string;
}> = {
  chicken: { feedCost: 100, produce: 'egg', unit: 'بيضة', emoji: '🥚', price: 400, feedBtn: 'اعلف الدجاج', collectBtn: 'استلام البيض', productName: 'بيض' },
  goat: { feedCost: 400, produce: 'goatMilk', unit: 'قلاص حليب ماعز', emoji: '🥛', price: 1800, feedBtn: 'اعلف الماعز', collectBtn: 'استلام الحليب', productName: 'حليب ماعز' },
  cow: { feedCost: 800, produce: 'cowMilk', unit: 'قلاص حليب بقر', emoji: '🥛', price: 3500, feedBtn: 'اعلف البقر', collectBtn: 'استلام الحليب', productName: 'حليب بقر' }
};
