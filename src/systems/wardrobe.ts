// صفحة الشخصية: معاينة ثلاثية الأبعاد فوك، والوجه والشعر والملابس جوّه. كل ضغطة تنلبس مباشرة وتنحفظ
import * as THREE from 'three';
import { createPlayer } from '../player';

export type Look = {
  gender: 'm' | 'f'; skin: number; face: 'normal' | 'round' | 'long'; eyes: number; nose: number; beard: 'full' | 'mustache' | 'none';
  hair: 'short' | 'long' | 'tail' | 'bald'; hairColor: number;
  head: 'red' | 'black' | 'white' | 'cap' | 'hijab' | 'none'; veil: number;
  style: 'thobe' | 'shirt' | 'abaya'; thobe: number; vest: number; vestOn: boolean; pants: number;
};
const KEY = 'iraqi-farm-life-look-v1';
const BOY: Look = { gender: 'm', skin: 0xb07a52, face: 'normal', eyes: 0x1c1512, nose: 1, beard: 'full', hair: 'short', hairColor: 0x1c1512,
  head: 'red', veil: 0x6b2f55, style: 'thobe', thobe: 0x4e6a86, vest: 0xcbb48a, vestOn: true, pants: 0x39414b };
const GIRL: Look = { ...BOY, gender: 'f', skin: 0xc08a62, beard: 'none', hair: 'long', head: 'hijab', style: 'abaya', thobe: 0x1d1d20, vestOn: false };

type Opt = [Partial<Look>, string, number?];   // [التغيير، الكتابة، لون المربع]
const colors = (key: keyof Look, list: number[]): Opt[] => list.map(c => [{ [key]: c }, '', c]);
const outfit = (label: string, style: Look['style'], thobe: number, vest: number, pants: number, vestOn: boolean): Opt =>
  [{ style, thobe, vest, pants, vestOn }, label];
const HAIR_COLORS = [0x1c1512, 0x4a2e1a, 0x8a5a2b, 0xc9a25a, 0x8a2f1f, 0xb9b9b9];

function sections(tab: string, girl: boolean): [string, Opt[]][] {
  if (tab === 'face') return [
    ['لون البشرة', colors('skin', [0xe8bd98, 0xd7a57e, 0xc08a62, 0xb07a52, 0x8d5c3b, 0x6b4128])],
    ['شكل الوجه', [[{ face: 'normal' }, 'عادي'], [{ face: 'round' }, 'مدوّر'], [{ face: 'long' }, 'طويل']]],
    ['لون العيون', colors('eyes', [0x1c1512, 0x5a3a1a, 0x3f7a4a, 0x2f6fb0])],
    ['الخشم', [[{ nose: 0.75 }, 'صغير'], [{ nose: 1 }, 'وسط'], [{ nose: 1.3 }, 'كبير']]],
    ...(girl ? [] : [['اللحية', [[{ beard: 'full' }, 'لحية وشارب'], [{ beard: 'mustache' }, 'شارب'], [{ beard: 'none' }, 'بدون']]] as [string, Opt[]]]),
  ];
  if (tab === 'hair') return [
    ['غطاء الراس', girl
      ? [[{ head: 'hijab' }, 'حجاب'], [{ head: 'cap' }, 'كاسكيتة'], [{ head: 'none' }, 'بدون']]
      : [[{ head: 'red' }, 'يشماغ أحمر'], [{ head: 'black' }, 'يشماغ أسود'], [{ head: 'white' }, 'غترة'], [{ head: 'cap' }, 'كاسكيتة'], [{ head: 'none' }, 'بدون']]],
    ...(girl ? [['لون الحجاب', colors('veil', [0x6b2f55, 0x1d1d20, 0xf1ede2, 0x2f5d8a, 0xa8443f, 0x3f6b4a])] as [string, Opt[]]] : []),
    ['تسريحة الشعر (تبين بدون غطاء)', [[{ hair: 'short', head: 'none' }, 'قصير'], [{ hair: 'long', head: 'none' }, 'طويل'], [{ hair: 'tail', head: 'none' }, 'مربوط'], [{ hair: 'bald', head: 'none' }, 'أقرع']]],
    ['لون الشعر', colors('hairColor', HAIR_COLORS)],
  ];
  return [
    ['اللبسات', girl ? [
      outfit('عباية سودة', 'abaya', 0x1d1d20, 0x2a2a2e, 0x151518, false),
      outfit('هاشمي', 'abaya', 0x7a1f2b, 0xd4af37, 0x151518, true),
      outfit('فستان وردي', 'thobe', 0xc65f86, 0xf1ede2, 0x6b4a62, false),
      outfit('فلاحة', 'thobe', 0x3f6b4a, 0x6b4a32, 0x39414b, true),
      outfit('قميص وبنطلون', 'shirt', 0xe7dccb, 0x2f3a46, 0x2b4a72, false),
    ] : [
      outfit('دشداشة فلاح', 'thobe', 0x4e6a86, 0xcbb48a, 0x39414b, true),
      outfit('دشداشة بيضة', 'thobe', 0xf1ede2, 0x3a2a1e, 0xe5e0d2, false),
      outfit('الشيخ', 'abaya', 0xf1ede2, 0x3a2a1e, 0xe5e0d2, true),
      outfit('قميص وجينز', 'shirt', 0x8a2f2f, 0x2a2a2e, 0x2b4a72, false),
      outfit('صياد', 'shirt', 0x5a6b3a, 0x3a3a24, 0x3f4a35, true),
      outfit('أسود كشخة', 'shirt', 0x1d1d20, 0x2a2a2e, 0x151518, true),
    ]],
    ['لون الدشداشة / القميص', colors('thobe', [0x4e6a86, 0xf1ede2, 0x2f3a46, 0x6b4a32, 0x3f6b4a, 0x8a2f2f, 0xc65f86, 0x1d1d20])],
    ['لون البنطلون', colors('pants', [0x39414b, 0x2b4a72, 0x3f4a35, 0x6b5638, 0x151518, 0xe5e0d2])],
    ['الصدرية', [[{ vestOn: true }, 'لابس'], [{ vestOn: false }, 'بدون'], ...colors('vest', [0xcbb48a, 0x3a2a1e, 0x2a2a2e, 0x5a6b3a, 0x7a1f2b])]],
  ];
}

const CSS = `
.wd-open{position:fixed;left:14px;top:calc(env(safe-area-inset-top,0px) + 232px);z-index:5;border:0;border-radius:14px;padding:10px 14px;background:#17634c;color:#fff;font:700 14px inherit}
.wd{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:#f7e6c0;color:#4a2c0f}
.wd[hidden]{display:none}
.wd-view{position:relative;height:46%;flex:none;touch-action:none;background:linear-gradient(#8fc3ee 0 62%,#6f9f3f 62%)}
.wd-view canvas{display:block;width:100%;height:100%}
.wd-done{position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);right:12px}
.wd-tabs{display:flex;gap:6px;padding:8px;background:#8a5524}
.wd-tabs button{flex:1}
.wd-body{flex:1;overflow-y:auto;padding:4px 12px calc(env(safe-area-inset-bottom,0px) + 16px)}
.wd h4{margin:12px 0 6px;font-size:14px}
.wd-row{display:flex;flex-wrap:wrap;gap:8px}
.wd button{min-width:42px;min-height:42px;border:3px solid #b9894e;border-radius:12px;background:#fff4da;color:#4a2c0f;font:700 14px inherit;padding:4px 12px}
.wd button.on{border-color:#17634c;box-shadow:0 0 0 3px #4caf50}
`;

export function initWardrobe(player: { setLook(l: Look): void }) {
  let look: Look = { ...BOY };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved.beard === 'boolean') saved.beard = saved.beard ? 'full' : 'none';
    look = { ...look, ...saved };
  } catch { /* الافتراضي */ }
  player.setLook(look);

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const e = document.createElement(tag); e.className = cls; e.textContent = text; return e;
  };
  const button = (text: string, fn: () => void, cls = '') => { const b = make('button', cls, text); b.onclick = fn; return b; };
  document.head.appendChild(make('style', '', CSS));
  const page = make('section', 'wd'), view = make('div', 'wd-view'), tabs = make('div', 'wd-tabs'), body = make('div', 'wd-body');
  page.dir = 'rtl'; page.hidden = true;
  view.append(button('✔ تم', () => { page.hidden = true; }, 'wd-done'));
  page.append(view, tabs, body);

  // ---- المعاينة: نسخة ثانية من اللاعب بمشهد خاص ----
  let preview: ReturnType<typeof createPlayer> | null = null;
  let tab = 'clothes', angle = 0;
  function start() {
    if (preview) return;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5a40, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 12); scene.add(sun);
    preview = createPlayer(scene);
    preview.setLook(look);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    view.prepend(renderer.domElement);
    const frame = () => {
      requestAnimationFrame(frame);
      if (page.hidden) return;
      const w = view.clientWidth, h = view.clientHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      const close = tab !== 'clothes';   // الوجه والشعر: تقريب على الراس
      camera.position.set(0, close ? 1.72 : 1.1, close ? 9.45 : 11.5);
      camera.lookAt(0, close ? 1.7 : 0.98, 8);
      preview!.group.rotation.y = angle;
      renderer.render(scene, camera);
    };
    frame();
    let last: number | null = null;   // سحب بالإصبع يدوّر الشخصية
    view.addEventListener('pointerdown', e => { last = e.clientX; });
    view.addEventListener('pointermove', e => { if (last !== null) { angle += (e.clientX - last) * 0.012; last = e.clientX; } });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) view.addEventListener(t, () => { last = null; });
  }

  function apply(change: Partial<Look>) {
    look = { ...look, ...change };
    player.setLook(look); preview?.setLook(look);
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ }
    draw();
  }
  function draw() {
    const scroll = body.scrollTop;
    tabs.textContent = body.textContent = '';
    for (const [id, name] of [['clothes', '👕 الملابس'], ['face', '🙂 الوجه'], ['hair', '💇 الشعر والراس']])
      tabs.append(button(name, () => { tab = id; draw(); body.scrollTop = 0; }, id === tab ? 'on' : ''));
    const who = make('div', 'wd-row');
    who.style.marginTop = '10px';
    for (const [g, name, base] of [['m', '👦 ولد', BOY], ['f', '👧 بنت', GIRL]] as const)
      who.append(button(name, () => { if (look.gender !== g) apply(base); }, look.gender === g ? 'on' : ''));
    body.append(who);
    for (const [title, options] of sections(tab, look.gender === 'f')) {
      const row = make('div', 'wd-row');
      for (const [change, label, color] of options) {
        const on = (Object.keys(change) as (keyof Look)[]).every(k => look[k] === change[k]);
        const b = button(label, () => apply(change), on ? 'on' : '');
        if (color !== undefined) { b.style.background = `#${color.toString(16).padStart(6, '0')}`; b.setAttribute('aria-label', title); }
        row.append(b);
      }
      body.append(make('h4', '', title), row);
    }
    body.scrollTop = scroll;
  }

  const open = button('👕 الشخصية', () => { page.hidden = false; start(); draw(); }, 'wd-open');
  document.body.append(open, page);
}
