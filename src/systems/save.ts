import type { CropType } from '../config';

export type CropSave = { type: CropType; x: number; z: number; growth: number; water: number; harvests: number; fruit?: number };

export type SaveData = {
  version?: number;
  money: number;
  waterLitres: number;
  player: [number, number, number];
  houseBuilt: boolean;     // للتوافق مع الحفظ القديم
  houseLevel?: number;
  buildEndsAt?: number;    // وقت انتهاء بناء البيت (ms)، 0 = ماكو
  crops?: CropSave[];
  pavers?: { t: string; x: number; z: number; r: number }[];   // الأرصفة
  inventory?: Partial<Record<CropType, number>>;
  pumpOn?: boolean;
  tankLevel?: number;      // مستوى خزان الماء (0..3)
  tankColor?: number | null;   // لون الخزان (null = الأصلي)
  pumpLevel?: number;      // مستوى المضخة (0..2)
  dripOwned?: boolean;     // اشترى منظومة التنقيط
  dripOn?: boolean;        // التنقيط التلقائي شغّال
  weather?: { mode: string; cur: string; snow: number };   // الطقس وتراكم الثلج
  time?: number;           // 0..1 من اليوم
  day?: number;
  estate?: { market?: number; gate?: number; wall?: number; lights?: number };   // مستويات تطوير المزرعة
  estateMax?: { market?: number; gate?: number; wall?: number; lights?: number };   // أعلى مستوى مشتراه (للرجوع لمستوى أقل)
  poles?: { x: number; z: number; r: number; c: number }[];   // أعمدة الإنارة المشتراة (الموقع · الاتجاه · اللون)
  poleColor?: number;      // آخر لون اختاره اللاعب لعمود جديد
  flag?: string;           // العلم المختار: c:IQ دولة · a:اسم علم خاص · u:custom صورة اللاعب
  flagPlace?: string;      // مكان العلم: gate فوق باب المزرعة · house فوق البيت
  marketV?: number;        // نسخة مكان السوق (لإعادته للحائط مرة وحدة)
  marketName?: string;     // اسم السوق على اللوحة
  places?: Partial<Record<'house' | 'well' | 'market', [number, number]>>; // أماكن البيت والبئر والسوق
};

const KEY = 'iraqi-farm-life-save-v1'; // نفس المفتاح القديم حتى لا يضيع تقدم اللاعب
export function saveGame(data: SaveData): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...data, version: 2 })); return true; }
  catch { return false; /* device storage unavailable */ }
}
export function loadGame(): Partial<SaveData> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>; }
  catch { return {}; }
}
