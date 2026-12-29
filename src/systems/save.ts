import type { CropType } from '../config';

export type CropSave = { type: CropType; x: number; z: number; growth: number; water: number; harvests: number; fruit?: number; gem?: number };

export type SaveData = {
  version?: number;
  money: number;
  waterLitres: number;
  player: [number, number, number];
  houseBuilt: boolean;     // للتوافق مع الحفظ القديم
  houseLevel?: number;
  hut?: import('./hut').HutSave;
  houseMax?: number;      // أعلى بيت مملوك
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
  estate?: Record<string, number>;   // مستويات تطوير المزرعة
  towerOwned?: boolean;   // اشترى برج القنص
  estateMax?: Record<string, number>;   // أعلى مستوى مشتراه (للرجوع لمستوى أقل)
  poles?: { x: number; z: number; r: number; c: number }[];   // أعمدة الإنارة المشتراة (الموقع · الاتجاه · اللون)
  flag?: string;           // العلم المختار: c:IQ دولة · a:اسم علم خاص · u:custom صورة اللاعب
  marketV?: number;        // نسخة مكان السوق (لإعادته للحائط مرة وحدة)
  marketName?: string;     // اسم السوق على اللوحة
  animalNames?: Record<string, string>;   // أسماء الحيوانات: chicken · goat · cow
  animals?: Record<string, number>;   // عدد الحيوانات بالحظائر: chicken · goat · cow
  flagOwned?: boolean;   // اشترى ميزة العلم
  animalGems?: Record<string, number>;   // كم حيوان من الموجودين مشترى بالجواهر
  progress?: import('./levels').Progress;   // نقاط اللفل ووقت اللعب
  gems?: number;           // جواهر المزرعة
  usedTopupGifts?: string[];   // باقات الشحن اللي انأخذت هدية أول شحن مالتها
  lastDaily?: string;      // آخر يوم (حقيقي) استلم فيه مكافأة الدخول
  boostEnds?: number;      // وقت انتهاء بونص البيع (ms)
  houseRot?: number;   // اتجاه واجهة البيت (أرباع دورة)
  penRot?: Record<string, number>; // اتجاه أبواب الحظائر (أرباع دورة)
  places?: Record<string, [number, number]>; // أماكن البيت والبئر والسوق
  produce?: Record<string, number>;   // منتجات الحيوانات بالمخزن: egg · goatMilk · cowMilk
  hunt?: { ammo: number; mag: number; kills: Record<string, number> };   // برج القنص: الطلقات والمخزن وعدد الحيوانات المصطادة
  worker?: { owned: boolean; helper?: boolean };   // العامل (مشتراه أو لا)
  care?: Record<string, { readyAt: number; pending: number; feed?: number; feedAt?: number }>;   // علف الحظائر: وقت جاهزية الإنتاج وعدد المنتجات
};

const KEY = 'iraqi-farm-life-save-v1'; // نفس المفتاح القديم حتى لا يضيع تقدم اللاعب

// ---------- وضع زيارة مزرعة لاعب ثاني (مشاهدة فقط، ما يلمس حفظك أبداً) ----------
export type VisitInfo = { id: string; name: string; avatar?: string | null; at?: string; data: Partial<SaveData> };
const VISIT_KEY = 'iraqi-farm-life-visit-v1';
function readVisit(): VisitInfo | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? 'null') as VisitInfo | null;
    return v && typeof v.id === 'string' && v.data && typeof v.data === 'object' ? v : null;
  } catch { return null; }
}
/** إذا مو null: اللعبة مفتوحة بوضع الزيارة (كاميرا فقط) */
export const visiting: VisitInfo | null = readVisit();
export function beginVisit(v: VisitInfo): boolean {
  try { sessionStorage.setItem(VISIT_KEY, JSON.stringify(v)); return true; } catch { return false; }
}
export function endVisit() {
  try { sessionStorage.removeItem(VISIT_KEY); } catch { /* ignore */ }
  location.reload();
}

let frozen = false;
/** يوقف الحفظ قبل الاسترجاع أو الحذف */
export function freezeSave() { frozen = true; }
export function saveGame(data: SaveData): boolean {
  if (frozen) return true;
  if (visiting) return true;   // أثناء الزيارة ممنوع الكتابة فوق مزرعتك
  try { localStorage.setItem(KEY, JSON.stringify({ ...data, version: 2 })); return true; }
  catch { return false; /* device storage unavailable */ }
}
export function loadGame(): Partial<SaveData> {
  if (visiting) return { ...visiting.data, money: 0, gems: 0, boostEnds: 0, buildEndsAt: 0, inventory: {}, player: [0, 0, 26] };
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>; }
  catch { return {}; }
}
