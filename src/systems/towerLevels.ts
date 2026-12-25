// مستويات برج القنص (1..7): ألوان وشكل وارتفاع كل مستوى + صورة مصغرة SVG للمتجر.
// المستوى 1 = البرج الأصلي (مجاني) · 2..4 بالعملات · 5..7 بالجواهر (الأسعار بـ config.ts → ESTATE.tower)
export interface TowerLook {
  name: string;
  body: number; belt: number; base: number; trim: number; roof: number;   // لبن/جدار · أحزمة · أساس · خشب الدرابزين والأعمدة · السقف
  accent: number;                // لون اللافتات والعلم
  roofKind: 'pyr' | 'dome' | 'onion';
  spire: number;                 // طول السارية فوق السقف (م) = ارتفاع إضافي
  cupola: boolean;               // قبة صغيرة ثانية فوق السقف
  buttress: boolean;             // دعامات الزوايا
  corbels: boolean;              // كوابيل تحت السطح
  lanterns: boolean;             // فوانيس مضيئة على زوايا الدرابزين
  gold: boolean;                 // تفاصيل ذهبية
  medals: boolean;               // ميداليات على الجدران
  banners: boolean;              // رايات معلّقة
  plinth: boolean;               // قاعدة أعرض
  torches?: boolean;             // مشاعل نار على أعمدة بكل ركن
  marble?: number;               // مرمر معرّق مثل الحائط لفل 10: الرقم = لون أعمدة الزوايا
}
export const TOWER_LOOKS: TowerLook[] = [
  { name: 'لبن أصلي',      body: 0xb28b5c, belt: 0x8c6a42, base: 0x8d8a82, trim: 0x6b4a2b, roof: 0x8b4a2f, accent: 0xc0392b, roofKind: 'pyr',   spire: 0.0, cupola: false, buttress: false, corbels: false, lanterns: false, gold: false, medals: false, banners: false, plinth: false },
  { name: 'جص أبيض',       body: 0xe3d6b4, belt: 0xb59a6a, base: 0x9a968c, trim: 0x7a5230, roof: 0xb5532f, accent: 0xd9822b, roofKind: 'pyr',   spire: 1.0, cupola: false, buttress: true,  corbels: false, lanterns: false, gold: false, medals: false, banners: false, plinth: false },
  { name: 'طابوق بغدادي', body: 0xd9b45a, belt: 0x7a4a24, base: 0x7d786c, trim: 0x4a2f1b, roof: 0x7d2f22, accent: 0x2f7fa8, roofKind: 'pyr',   spire: 1.8, cupola: true,  buttress: true,  corbels: true,  lanterns: true,  gold: false, medals: false, banners: false, plinth: true  },
  { name: 'حجر فيروزي',   body: 0xeee9dc, belt: 0x2f86a6, base: 0xb9b4a6, trim: 0x2c5d73, roof: 0x1f9fb3, accent: 0xe0b341, roofKind: 'pyr',   spire: 2.4, cupola: true,  buttress: true,  corbels: true,  lanterns: true,  gold: false, medals: false, banners: false, plinth: true  },
  { name: 'قاشاني أزرق',  body: 0x2a5fa0, belt: 0xe0b341, base: 0xcfc8b6, trim: 0xe0b341, roof: 0x1d8fa8, accent: 0xe0b341, roofKind: 'pyr',   spire: 3.0, cupola: true,  buttress: true,  corbels: true,  lanterns: true,  gold: true,  medals: true,  banners: false, plinth: true  },
  { name: 'أسود وذهب',    body: 0x34363d, belt: 0xd9a93a, base: 0x55575e, trim: 0xd9a93a, roof: 0xc99a2a, accent: 0xb3202a, roofKind: 'pyr',   spire: 3.4, cupola: true,  buttress: true,  corbels: true,  lanterns: true,  gold: true,  medals: true,  banners: true,  plinth: true  },
  { name: 'مرمر أسود وذهب', body: 0x1d1c22, belt: 0xffc21c, base: 0x17161c, trim: 0xf5b81c, roof: 0xd9a21c, accent: 0x141318, roofKind: 'pyr',   spire: 3.8, cupola: true,  buttress: true,  corbels: true,  lanterns: false, gold: true,  medals: true,  banners: true,  plinth: true, torches: true, marble: 0xeed9a4 }
];
export const TOWER_MAX_LV = TOWER_LOOKS.length;   // 7

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const shade = (c: number, k: number) => hex((((c >> 16) & 255) * k << 16) | (((c >> 8) & 255) * k << 8) | ((c & 255) * k));

/** صورة مصغرة (SVG data-URI) لبرج المستوى lv (0..6) — كل مستوى أطول وأفخم من اللي قبله */
export function towerThumb(lv: number): string {
  const L = TOWER_LOOKS[Math.max(0, Math.min(TOWER_LOOKS.length - 1, lv))];
  const gold = hex(0xe0b341), sp = L.spire * 4.2;   // طول السارية بالرسم
  const top = 46 - sp;                                // y قمة السارية
  const bodyC = hex(L.body), beltC = hex(L.belt), roofC = hex(L.roof), trimC = hex(L.trim), baseC = hex(L.base), accC = hex(L.accent);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 130"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="${shade(L.body, 1.12)}"/><stop offset="1" stop-color="${shade(L.body, 0.78)}"/></linearGradient></defs>`;
  s += `<ellipse cx="50" cy="122" rx="36" ry="5" fill="#0006"/>`;
  s += `<rect x="${L.plinth ? 24 : 28}" y="112" width="${L.plinth ? 52 : 44}" height="9" rx="2" fill="${baseC}"/>`;
  s += `<path d="M34 112 L38 56 H62 L66 112 Z" fill="url(#g)"/>`;
  for (const y of [72, 88, 102]) s += `<rect x="${y > 90 ? 34.5 : y > 80 ? 35.5 : 36.5}" y="${y}" width="${y > 90 ? 31 : y > 80 ? 29 : 27}" height="3" fill="${beltC}"/>`;
  for (const y of [66, 82, 98]) s += `<rect x="48" y="${y}" width="4" height="7" rx="1.5" fill="#2a1d12"/>`;
  if (L.buttress) s += `<rect x="31" y="62" width="4" height="50" fill="${L.marble ? hex(L.marble) : shade(L.body, 0.85)}"/><rect x="65" y="62" width="4" height="50" fill="${L.marble ? hex(L.marble) : shade(L.body, 0.85)}"/>`;
  if (L.medals) s += `<path d="M50 74 l4 4 -4 4 -4 -4z" fill="${gold}"/>`;
  if (L.banners) s += `<rect x="38" y="60" width="6" height="22" fill="${accC}"/><rect x="56" y="60" width="6" height="22" fill="${accC}"/>`;
  // سطح + أعمدة + درابزين
  s += `<rect x="25" y="52" width="50" height="6" rx="1.5" fill="${trimC}"/>`;
  if (L.corbels) for (let x = 28; x < 74; x += 6) s += `<rect x="${x}" y="58" width="3.5" height="4" fill="${shade(L.trim, 0.8)}"/>`;
  s += `<rect x="30" y="36" width="4" height="17" fill="${trimC}"/><rect x="66" y="36" width="4" height="17" fill="${trimC}"/>`;
  s += `<rect x="32" y="40" width="36" height="12" fill="#1c2a33" opacity=".55"/>`;
  if (L.lanterns) s += `<circle cx="28" cy="50" r="2.6" fill="#ffd77a"/><circle cx="72" cy="50" r="2.6" fill="#ffd77a"/>`;
  if (L.torches) for (const x of [24, 76]) s += `<rect x="${x - 1}" y="36" width="2" height="15" fill="${gold}"/><path d="M${x} 24 Q${x - 5} 31 ${x} 36 Q${x + 5} 31 ${x} 24Z" fill="#ff7a1a"/><path d="M${x} 29 Q${x - 2.5} 33 ${x} 36 Q${x + 2.5} 33 ${x} 29Z" fill="#ffe27a"/>`;
  // السقف
  if (L.roofKind === 'pyr') s += `<path d="M24 38 L50 ${L.cupola ? 20 : 22} L76 38 Z" fill="${roofC}"/>`;
  else if (L.roofKind === 'dome') s += `<path d="M26 38 Q50 ${6} 74 38 Z" fill="${roofC}"/>`;
  else s += `<path d="M28 38 Q22 24 50 8 Q78 24 72 38 Z" fill="${roofC}"/><path d="M50 8 Q44 22 36 36" stroke="#fff5" stroke-width="2" fill="none"/>`;
  if (L.cupola) s += `<rect x="44" y="${L.roofKind === 'pyr' ? 14 : 6}" width="12" height="7" fill="${trimC}"/>`;
  // السارية والعلم
  const sy = L.roofKind === 'pyr' ? (L.cupola ? 14 : 21) : 6;
  s += `<rect x="49.2" y="${Math.max(2, sy - sp * 0.7)}" width="1.6" height="${Math.min(sy - 2, sp * 0.7 + 4)}" fill="${L.gold ? gold : '#4b3a28'}"/>`;
  s += `<path d="M50.8 ${Math.max(2, sy - sp * 0.7)} l11 3 -11 3 z" fill="${accC}"/>`;
  void top;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(s + '</svg>');
}
