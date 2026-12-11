export type CropType = 'tomato' | 'cucumber' | 'eggplant' | 'palm';

export interface CropDef {
  id: CropType;
  name: string;
  icon: string;
  product: string;
  seedCost: number;      // دينار
  growSeconds: number;   // ثواني حتى النضج
  thirst: number;        // نسبة الماء التي تنقص كل ثانية
  litres: number;        // لترات لري كامل
  yieldAmount: number;   // كمية الحصاد
  unitPrice: number;     // سعر الوحدة بالدينار
  fruitSeconds: number;  // ثواني حتى يرجع الثمر بعد الحصاد (النبات يبقى بنفس حجمه)
  maxHarvests: number;   // عدد الحصادات قبل أن يموت النبات
}

export const CROPS: Record<CropType, CropDef> = {
  tomato:   { id: 'tomato',   name: 'طماطم',  icon: '🍅', product: 'طماطم', seedCost: 1500,  growSeconds: 90,  thirst: 1 / 150, litres: 20, yieldAmount: 6,  unitPrice: 800,  fruitSeconds: 45, maxHarvests: 3 },
  cucumber: { id: 'cucumber', name: 'خيار',   icon: '🥒', product: 'خيار',  seedCost: 1200,  growSeconds: 80,  thirst: 1 / 130, litres: 20, yieldAmount: 6,  unitPrice: 700,  fruitSeconds: 40, maxHarvests: 3 },
  eggplant: { id: 'eggplant', name: 'باذنجان', icon: '🍆', product: 'باذنجان', seedCost: 1500, growSeconds: 100, thirst: 1 / 150, litres: 20, yieldAmount: 5,  unitPrice: 900,  fruitSeconds: 50, maxHarvests: 3 },
  palm:     { id: 'palm',     name: 'نخلة',   icon: '🌴', product: 'تمر',   seedCost: 15000, growSeconds: 300, thirst: 1 / 400, litres: 80, yieldAmount: 12, unitPrice: 2000, fruitSeconds: 3600, maxHarvests: 9999 }
};
export const CROP_ORDER: CropType[] = ['tomato', 'cucumber', 'eggplant', 'palm'];

export const START_MONEY = 250000;
export const TANK_CAPACITY = 10000;      // لتر
export const PUMP_LITRES_PER_SEC = 150;  // سعة المضخة الكهربائية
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
