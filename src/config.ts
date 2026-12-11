export type CropKind = 'veg' | 'palm' | 'citrus' | 'rose';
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
// [المعرّف, اسم الصنف بالمتجر, لون الوردة]
const ROSES: [string, string, number][] = [
  ['mini', 'ورد الميني', 0xf06292], ['baladi', 'الورد البلدي', 0xd81b60], ['climbing', 'الورد المتسلق', 0xe57373],
  ['red', 'الورد الجوري الأحمر', 0xc62828], ['pink', 'الورد الجوري الوردي', 0xf48fb1], ['yellow', 'الورد الجوري الأصفر', 0xf9d648],
  ['orange', 'الورد الجوري البرتقالي', 0xff9800], ['damask', 'الورد الدمشقي', 0xad1457], ['white', 'الورد الجوري الأبيض', 0xeceff1],
  ['3d', 'الورد الجوري المجسم', 0xb71c1c]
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
const rosePrices = ladder(ROSES.length, 1000, 6000, 50);       // أرخص وردة 1,000 ← أغلى وردة 6,000
ROSES.forEach(([k, name, color], i) => {
  const id = `rose_${k}`, cost = rosePrices[i];
  CROPS[id] = { id, kind: 'rose', name, icon: '🌹', product: 'وردة', seedCost: cost, growSeconds: 100, thirst: 1 / 200, litres: 25,
    yieldAmount: 8, unitPrice: round10(cost * 0.15), fruitSeconds: 120, maxHarvests: 6, color };
  CROP_BY_NAME[name] = id;
});
export const CROP_ORDER: CropType[] = Object.keys(CROPS);

export const START_MONEY = 250000;
// خزانات الماء: كل مستوى أعلى وأعرض من اللي قبله (الارتفاع والشكل بملف world.ts)
export const TANK_TIERS = [
  { name: 'خزان 10,000 لتر', cap: 10000,  cost: 0 },
  { name: 'خزان 50,000 لتر', cap: 50000,  cost: 150000 },
  { name: 'خزان 100,000 لتر', cap: 100000, cost: 300000 },
  { name: 'خزان 250,000 لتر', cap: 250000, cost: 700000 }
];
// المضخات: لتر بالثانية (كلما قويت المضخة ملّت الخزانات الكبيرة أسرع)
export const PUMP_TIERS = [
  { name: 'مضخة عادية', lps: 150,  cost: 0 },
  { name: 'مضخة قوية', lps: 500,  cost: 120000 },
  { name: 'مضخة صناعية', lps: 1500, cost: 350000 }
];
export const TANK_CAPACITY = TANK_TIERS[0].cap;   // السعة الأساسية (للتوافق)
export const PUMP_COST_PER_LITRE = 0.25; // كهرباء: 250 د.ع لكل 1000 لتر
export const DRIP_COST = 40000;          // سعر منظومة التنقيط (د.ع) — تشتريها مرة وحدة
export const DRIP_TANK_FACTOR = 0.4;     // التنقيط يوفّر ماء: يسحب 40% بس من الخزان مقارنة بالري اليدوي (حط 1 إذا تريده مثل الري)
export const DAY_SECONDS = 240;          // مدة اليوم داخل اللعبة بالثواني الحقيقية
// ---------- المواسم (تلقائية: صيف ← شتاء ← صيف ...) ----------
export const SEASON_DAYS = 10;           // كم يوم بكل موسم
export const DAY_FRAC_SUMMER = 0.75;     // نسبة النهار من اليوم بالصيف (18 ساعة نهار، الشروق 03:00 والغروب 21:00)
export const DAY_FRAC_WINTER = 0.65;     // نسبة النهار بالشتاء (15.6 ساعة نهار) — النهار أطول من الليل بكل المواسم
export const HOUSE_COSTS = [50000, 80000, 150000];
export const HOUSE_NAMES = ['أرض فارغة', 'بيت ريفي', 'بيت ريفي + غرفة', 'بيت ريفي + حوش وكرجة'];
