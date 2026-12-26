// اختيار الشخصية والملابس (مثل شاشة بوبجي): التغيير يبين مباشرة على اللاعب وينحفظ بالجهاز
export type Head = 'red' | 'black' | 'white' | 'cap' | 'none';
export type Look = { skin: number; beard: boolean; head: Head; thobe: number; vest: number; pants: number };
const KEY = 'iraqi-farm-life-look-v1';

const CHARACTERS: [string, string, Look][] = [
  ['🧔🏽', 'أبو علي', { skin: 0xb07a52, beard: true, head: 'red', thobe: 0x4e6a86, vest: 0xcbb48a, pants: 0x39414b }],
  ['👳🏽', 'الشيخ', { skin: 0xa86f48, beard: true, head: 'white', thobe: 0xf1ede2, vest: 0x3a2a1e, pants: 0xe5e0d2 }],
  ['👨🏽', 'حيدر', { skin: 0xc08a62, beard: false, head: 'none', thobe: 0x2f3a46, vest: 0x2f3a46, pants: 0x2b4a72 }],
  ['🧢', 'سجاد', { skin: 0xbd8a66, beard: false, head: 'cap', thobe: 0x8a2f2f, vest: 0x2a2a2e, pants: 0x3f4a35 }],
];
const colors = (list: number[]) => list.map(v => [v, ''] as [number, string]);
const PARTS: [keyof Look, string, [number | string | boolean, string][]][] = [
  ['head', 'غطاء الراس', [['red', 'يشماغ أحمر'], ['black', 'يشماغ أسود'], ['white', 'غترة بيضة'], ['cap', 'كاسكيتة'], ['none', 'بدون']]],
  ['thobe', 'الدشداشة / القميص', colors([0x4e6a86, 0xf1ede2, 0x2f3a46, 0x6b4a32, 0x3f6b4a, 0x8a2f2f, 0x1d1d20])],
  ['vest', 'الصدرية', colors([0xcbb48a, 0x3a2a1e, 0x2a2a2e, 0x5a6b3a, 0x7a1f2b, 0x2f3a46])],
  ['pants', 'البنطلون', colors([0x39414b, 0x2b4a72, 0x3f4a35, 0x6b5638, 0x151518, 0xe5e0d2])],
  ['beard', 'اللحية', [[true, 'بلحية'], [false, 'بدون']]],
  ['skin', 'لون البشرة', colors([0xd7a57e, 0xc08a62, 0xb07a52, 0x8d5c3b])],
];
const CSS = `
.wd-open{position:fixed;left:14px;top:calc(env(safe-area-inset-top,0px) + 232px);z-index:5;border:0;border-radius:14px;padding:10px 14px;background:#17634c;color:#fff;font:700 14px inherit}
.wd{position:fixed;inset:auto 0 0;z-index:60;max-height:48%;overflow-y:auto;padding:12px 12px calc(env(safe-area-inset-bottom,0px) + 12px);background:#f7e6c0f2;color:#4a2c0f;border-radius:22px 22px 0 0;border-top:5px solid #8a5524}
.wd[hidden]{display:none}
.wd h4{margin:10px 0 6px;font-size:14px}
.wd div{display:flex;flex-wrap:wrap;gap:8px}
.wd button{min-width:40px;min-height:40px;border:3px solid #b9894e;border-radius:12px;background:#fff4da;color:#4a2c0f;font:700 13px inherit;padding:4px 10px}
.wd button.on{border-color:#17634c;box-shadow:0 0 0 3px #4caf50}
.wd .wd-bar{position:sticky;top:-12px;justify-content:space-between;background:#f7e6c0;padding:4px 0;z-index:1}
`;

type Player = { setLook(l: Look): void; spinLook(): void };

export function initWardrobe(player: Player) {
  let look: Look = { ...CHARACTERS[0][2] };
  try { look = { ...look, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* الافتراضي */ }
  player.setLook(look);

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const e = document.createElement(tag); e.className = cls; e.textContent = text; return e;
  };
  const button = (text: string, fn: () => void) => { const b = make('button', '', text); b.onclick = fn; return b; };
  document.head.appendChild(make('style', '', CSS));
  const panel = make('section', 'wd'); panel.dir = 'rtl'; panel.hidden = true;
  const marks: (() => void)[] = [];
  const apply = (change: Partial<Look>) => {
    look = { ...look, ...change };
    player.setLook(look); marks.forEach(m => m());
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ }
  };
  const bar = make('div', 'wd-bar'); bar.append(button('✔ تم', () => { panel.hidden = true; }), button('🔄 دوّر الشخصية', () => player.spinLook()));
  const chars = make('div');
  for (const [icon, name, l] of CHARACTERS) chars.append(button(`${icon} ${name}`, () => apply(l)));
  panel.append(bar, make('h4', '', 'الشخصية'), chars);
  for (const [key, title, options] of PARTS) {
    const row = make('div');
    for (const [value, label] of options) {
      const b = button(label, () => apply({ [key]: value } as Partial<Look>));
      if (!label) { b.style.background = `#${(value as number).toString(16).padStart(6, '0')}`; b.setAttribute('aria-label', title); }
      marks.push(() => b.classList.toggle('on', look[key] === value));
      row.append(b);
    }
    panel.append(make('h4', '', title), row);
  }
  marks.forEach(m => m());
  const open = button('👕 الشخصية', () => { panel.hidden = false; }); open.className = 'wd-open';
  document.body.append(open, panel);
}
