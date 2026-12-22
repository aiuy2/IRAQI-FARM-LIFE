// الحائط بلوكة بلوكة (مثل كلاش): 177 بلوكة × 10 لفلات
export const WALL_BLOCKS = 177, WALL_MAX = 10;
// price: سعر البلوكة (اللفل 10 بالجواهر) · top: زخرفة رأس البلوكة
export const WALL_LV = [
  { name: 'طين مرصوص', price: 0, h: 1.2, body: 0xb59a6b, cap: 0x8a7250, band: 0xa3885c, top: 0 },   // الأصلي
  { name: 'خشب العراق', price: 3000, h: 1.35, body: 0x8a5a2e, cap: 0x5b3d22, band: 0x3f2a17, top: 1 },
  { name: 'حجر رمادي', price: 5000, h: 1.45, body: 0x8d9094, cap: 0xb9bcc0, band: 0x6b6e73, top: 1 },
  { name: 'طابوق بغدادي', price: 8000, h: 1.6, body: 0xc08a4a, cap: 0x8c4a2f, band: 0x8c4a2f, top: 1 },
  { name: 'رخام أبيض وذهب', price: 12000, h: 1.7, body: 0xf1ece0, cap: 0xd4af37, band: 0xd4af37, top: 2 },
  { name: 'قاشاني فيروزي', price: 18000, h: 1.8, body: 0x17a2a8, cap: 0xf4ecd8, band: 0x1f4e9c, top: 3 },
  { name: 'ياقوت ملكي', price: 25000, h: 1.9, body: 0x9b1638, cap: 0xd4af37, band: 0xd4af37, top: 4 },
  { name: 'أسود وذهب', price: 35000, h: 2.0, body: 0x202024, cap: 0xf2c94c, band: 0xf2c94c, top: 3 },
  { name: 'بنفسج السلطان', price: 50000, h: 2.15, body: 0x4b1d78, cap: 0xf2c94c, band: 0xc77dff, top: 4 },
  { name: 'ذهب خالص', price: 75000, h: 2.3, body: 0xe0b52f, cap: 0xfff1b0, band: 0xf8f4e8, top: 2 },
  { name: 'ألماس أسطوري', price: 100, h: 2.5, body: 0xdff6ff, cap: 0x39d0ff, band: 0xf2c94c, top: 5 },
];
/** القيمة المخزونة بـ estate.wall: ‏1000+عدد الترقيات. القيم القديمة 0..3 تتحول للفل نفسه كامل */
export const wallCount = (v: number) => Math.min(WALL_BLOCKS * WALL_MAX, v >= 1000 ? Math.floor(v) - 1000 : Math.max(0, Math.min(3, Math.floor(v) || 0)) * WALL_BLOCKS);
export const wallFlagLv = (v: number) => Math.min(3, Math.floor(wallCount(v) / WALL_BLOCKS));
export function wallThumb(lv: number) {
  const s = WALL_LV[lv], c = (n: number) => '#' + n.toString(16).padStart(6, '0');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect x="12" y="18" width="36" height="36" fill="${c(s.body)}"/><rect x="12" y="34" width="36" height="6" fill="${c(s.band)}"/><rect x="9" y="12" width="42" height="8" fill="${c(s.cap)}"/>${s.top > 1 ? `<path d="M30 1l8 11H22z" fill="${c(s.top === 5 ? s.cap : s.band)}"/>` : ''}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
