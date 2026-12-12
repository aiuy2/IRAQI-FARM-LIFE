import { TOOL_DEFS } from '../config';
import { isToolId, TOOL_SLOT, type ToolId } from './toolModels';
import type { Tools } from './tools';

/** قائمة الأدوات: زر عائم يفتح شريط بالأدوات المشتراة (بصورها الحقيقية). اضغط أداة لتجهّزها بيدك، وضغطة ثانية تنزلها. */
export function initToolbar(tools: Tools) {
  const hud = document.querySelector<HTMLElement>('#hud')!;
  const btn = document.createElement('button');
  btn.id = 'toolBtn'; btn.setAttribute('aria-label', 'قائمة الأدوات');
  const tray = document.createElement('div');
  tray.id = 'toolTray'; tray.className = 'hidden'; tray.dir = 'rtl';
  hud.append(btn, tray);
  let open = false, icons: Record<string, string> | null = null;
  const getIcons = () => (icons ??= tools.icons());

  const img = (id: string, emoji: string) => {
    const src = getIcons()[id];
    if (!src) { const i = document.createElement('i'); i.textContent = emoji; return i; }
    const im = document.createElement('img'); im.src = src; im.alt = ''; return im;
  };
  const stateText = (id: ToolId) => {
    if (!tools.isEquipped(id)) return '';
    const s = TOOL_SLOT[id];
    return s === 'worn' ? 'لابسهم ✅' : s === 'cart' ? 'تدفعها ✅' : 'بيدك ✅';
  };

  const render = () => {
    const mine = TOOL_DEFS.filter(d => isToolId(d.id) && tools.has(d.id));
    btn.classList.toggle('hidden', mine.length === 0);
    if (!mine.length) { tray.classList.add('hidden'); open = false; return; }
    const cur = mine.find(d => isToolId(d.id) && tools.isEquipped(d.id) && TOOL_SLOT[d.id] !== 'worn');
    btn.replaceChildren();
    if (open || cur) { btn.appendChild(img(cur ? cur.id : mine[0].id, cur ? cur.emoji : '🧰')); }
    else { const i = document.createElement('i'); i.textContent = '🧰'; btn.appendChild(i); }
    const lb = document.createElement('small'); lb.textContent = 'الأدوات'; btn.appendChild(lb);
    btn.classList.toggle('on', open);
    tray.classList.toggle('hidden', !open);
    if (!open) return;
    tray.replaceChildren();
    const head = document.createElement('div'); head.className = 'tt-head';
    const title = document.createElement('b'); title.textContent = '🧰 أدواتي — اضغط على الأداة لتمسكها بيدك';
    const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'إغلاق'); x.addEventListener('click', () => { open = false; render(); });
    head.append(title, x);
    const row = document.createElement('div'); row.className = 'tt-row';
    const empty = document.createElement('button'); empty.className = 'tt-tile';
    const e1 = document.createElement('i'); e1.textContent = '✋';
    const e2 = document.createElement('span'); e2.textContent = 'يد فاضية';
    empty.append(e1, e2); empty.addEventListener('click', () => tools.clearHands());
    row.appendChild(empty);
    for (const d of mine) {
      const id = d.id as ToolId;
      const tile = document.createElement('button'); tile.className = 'tt-tile' + (tools.isEquipped(id) ? ' on' : '');
      const nm = document.createElement('span'); nm.textContent = d.name;
      const st = document.createElement('small'); st.textContent = stateText(id);
      tile.append(img(d.id, d.emoji), nm, st);
      tile.addEventListener('click', () => tools.toggle(id));
      row.appendChild(tile);
    }
    tray.append(head, row);
  };
  btn.addEventListener('click', () => { open = !open; render(); });
  tools.onChange = render;
  render();
}
