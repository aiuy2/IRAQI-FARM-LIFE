// لفل اللاعب (حتى 500) + ترتيب اللاعبين
import hyenaImg from '../assets/hyena.svg';
import { ANIMAL_TYPES, CROPS, ESTATE, ESTATE_KINDS, HOUSE_NAMES, TANK_TIERS, PUMP_TIERS } from '../config';
import { WALL_BLOCKS, WALL_MAX, wallCount } from '../wall';
import { visiting, beginVisit, type SaveData } from './save';
import { api, applyLook, ensureSession, socialConfigured } from './social';

export const MAX_LEVEL = 500;
// نسب النقاط: غيّرها من هنا
const XP = { house: 300, estate: 150, wallBlock: 10, tank: 100, pump: 100, drip: 150, animal: 30, gemPalm: 40, secondsPerPoint: 10 };
// مكافآت الإكمال: لكل لفل حائط كامل، ولكل قسم يخلص
const WALL_BONUS = 5000;
const BONUS: Record<string, number> = { house: 15000, farm: 20000, animal: 10000, water: 5000 };
const KILL_XP: Record<string, number> = { pig: 3, wolf: 4, jackal: 5, fox: 5 };

type Daily = { day: string; c: Record<string, number>; got: string[] };
// a: أعلى نقاط تطوير/شراء · t: ثواني اللعب · x: نقاط الشغل والمهام · d: مهام اليوم
export type Progress = { a: number; t: number; h?: number; x?: number; d?: Daily };

// نقاط كل شغلة تسويها بإيدك
const ACTION_XP: Record<string, number> = { harvest: 2, water: 1, plant: 2, feed: 5, collect: 5, sell: 30 };
// مهام يومية: [المفتاح، الأيقونة، الاسم، الهدف، الجائزة]
const DAILY: [string, string, string, number, number][] = [['harvest', '🧺', 'احصد 10 مرات', 10, 400], ['water', '🚿', 'اسقِ 10 مرات', 10, 300],
  ['plant', '🌱', 'ازرع 5 مرات', 5, 300], ['feed', '🌾', 'طعّم حظيرة', 1, 300], ['collect', '🥚', 'استلم منتجات حظيرة', 1, 300], ['sell', '🚚', 'بيع بالشاحنة مرة', 1, 300],
  ['hunt', '🎯', 'اصطاد 10 حيوانات', 10, 600], ['play', '⏱️', 'العب 30 دقيقة', 1800, 500]];
const ALL_DAILY_BONUS = 1500;
let tracker: ((k: string, byWorker?: boolean) => void) | undefined;
// byWorker: شغل العامل يحسب للمهمة بس بدون نقاط الشغل
export const track = (k: string, byWorker = false) => tracker?.(k, byWorker);
const needFor = (lv: number) => lv < 14 ? 40 : Math.min(3000, 200 + (lv - 14) * 40);   // سريع حتى 14 وبعدها يثقل مثل الألعاب المعروفة
export function levelOf(xp: number) {
  let level = 1;
  while (level < MAX_LEVEL && xp >= needFor(level)) xp -= needFor(level++);
  return { level, into: xp, need: needFor(level) };
}

/** يحسب من حالة المزرعة نفسها، فاللاعب القديم ياخذ نقاطه، والبيع وإعادة الشراء ما يزيدها */
function evaluate(s: SaveData) {
  const est = (s.estateMax ?? {}) as Record<string, number>, house = s.houseMax ?? s.houseLevel ?? 0;
  const wall = wallCount(Number(s.estate?.wall)), tank = s.tankLevel ?? 0, pump = s.pumpLevel ?? 0;
  const parts: [number, number][] = [[house, HOUSE_NAMES.length - 1], [wall, WALL_BLOCKS * WALL_MAX], [tank, TANK_TIERS.length - 1], [pump, PUMP_TIERS.length - 1], [s.dripOwned ? 1 : 0, 1]];
  let xp = house * XP.house + wall * XP.wallBlock + tank * XP.tank + pump * XP.pump + (s.dripOwned ? XP.drip : 0);
  for (const k of ESTATE_KINDS) if (k !== 'wall') { const v = est[k] ?? 0; xp += v * XP.estate; parts.push([v, ESTATE[k].tiers.length - 1]); }
  for (const n of Object.values(s.animals ?? {})) xp += n * XP.animal;
  xp += (s.crops ?? []).filter(c => c.gem && CROPS[c.type]?.kind === 'palm').length * XP.gemPalm;
  const pct = Math.floor(100 * parts.reduce((n, [v, m]) => n + Math.min(1, v / Math.max(1, m)), 0) / parts.length);
  const farm = ESTATE_KINDS.filter(k => k !== 'wall');
  const stock = ANIMAL_TYPES.reduce((n, t) => n + t.caps[t.caps.length - 1], 0);
  // [المنجز، الكل] لكل شي إله نهاية
  const done: Record<string, [number, number]> = {
    house: parts[0], wall: parts[1], drip: parts[4],
    water: [tank + pump, TANK_TIERS.length - 1 + PUMP_TIERS.length - 1],
    farm: [farm.reduce((n, k) => n + (est[k] ?? 0), 0), farm.reduce((n, k) => n + ESTATE[k].tiers.length - 1, 0)],
    animal: [Object.values(s.animals ?? {}).reduce((n, v) => n + v, 0), stock]
  };
  xp += Math.floor(wall / WALL_BLOCKS) * WALL_BONUS;
  for (const [k, v] of Object.entries(BONUS)) if (done[k][0] >= done[k][1]) xp += v;
  return { xp, pct, done };
}

const TITLES: [number, string, string][] = [[1, '🌱', 'مزارع مبتدئ'], [14, '🌾', 'فلاح شاطر'], [50, '🌴', 'صاحب بستان'], [100, '🚜', 'مزارع محترف'],
  [200, '🏡', 'مختار المزارعين'], [350, '🦅', 'شيخ المزارعين'], [500, '👑', 'أسطورة الرافدين']];
const tierOf = (lv: number) => TITLES.filter(t => lv >= t[0]).length - 1;   // درجة الإطار
type Row = { user_id: string; name: string; avatar: string | null; level: number; progress: number; play_seconds: number; pos: number; title?: string | null };
const titleOf = (r: Row) => r.title || `${TITLES[tierOf(r.level)][1]} ${TITLES[tierOf(r.level)][2]}`;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const button = (text: string, cls: string, fn: () => void) => { const b = el('button', cls, text) as HTMLButtonElement; b.type = 'button'; b.onclick = fn; return b; };

export function initLevels(saved: Progress | undefined, snapshot: () => SaveData, message: (t: string, ms?: number) => void, myTitle: () => string) {
  const pr = { h: Number(saved?.h) || 0, a: Number(saved?.a) || 0, t: Number(saved?.t) || 0, x: Number(saved?.x) || 0, d: saved?.d ?? { day: '', c: {}, got: [] } as Daily };
  let lastKills = -1;
  // اللي عنده تنقيط ما يكدر يسقي، فتجيه مهمة الزراعة بدال الري
  const todayQuests = () => { const drip = !!snapshot().dripOwned; return DAILY.filter(q => q[0] !== (drip ? 'water' : 'plant')); };
  function count(k: string, n: number) {
    if (visiting) return;
    const today = new Date().toDateString();
    if (pr.d.day !== today) pr.d = { day: today, c: {}, got: [] };
    pr.d.c[k] = (pr.d.c[k] ?? 0) + n;
    const todo = todayQuests();
    for (const [key, , name, goal, reward] of todo) if ((pr.d.c[key] ?? 0) >= goal && !pr.d.got.includes(key)) {
      pr.d.got.push(key); pr.x += reward; message(`✅ مهمة اليوم: ${name} +${reward} XP`, 3500);
      if (todo.every(q => pr.d.got.includes(q[0]))) { pr.x += ALL_DAILY_BONUS; message(`🎁 خلصت كل مهام اليوم +${ALL_DAILY_BONUS} XP`, 4500); }
    }
  }
  tracker = (k, byWorker) => { if (visiting) return; if (k === 'harvest') pr.h++; if (!byWorker) pr.x += ACTION_XP[k] ?? 0; count(k, 1); refresh(); };
  let level = 0, xp = 0, pct = 0, last = Date.now();
  const badge = button('', 'lv-badge', () => showHelp()), num = el('b');
  badge.setAttribute('aria-label', 'لفل اللاعب');
  badge.append(num, el('small', '', 'لفل'));
  if (!visiting) document.body.appendChild(badge);

  function refresh() {
    const s = snapshot(), r = evaluate(s);
    pr.a = Math.max(pr.a, r.xp); pct = r.pct;
    const kills = Object.entries(s.hunt?.kills ?? {}).reduce((n, [k, v]) => n + v * (KILL_XP[k] ?? 0), 0);
    const total = Object.values(s.hunt?.kills ?? {}).reduce((n, v) => n + v, 0);
    if (lastKills >= 0 && total > lastKills) count('hunt', total - lastKills);
    lastKills = total;
    xp = pr.a + pr.x + kills + Math.floor(pr.t / XP.secondsPerPoint);
    const now = levelOf(xp);
    if (level && now.level > level) message(`مبروك 🎖️ وصلت لفل ${now.level}`, 3000);
    level = now.level; num.textContent = String(level); badge.className = `lv-badge t${tierOf(level)}`;
    badge.style.setProperty('--p', `${level >= MAX_LEVEL ? 100 : Math.floor(100 * now.into / now.need)}%`);
  }

  async function upload() {
    if (visiting || !socialConfigured) return;
    const s = await ensureSession();
    const mine = await api<unknown[]>(`social_profiles?id=eq.${s.uid}&select=id`);
    if (!mine.length) await api('rpc/create_social_profile', { method: 'POST', body: { p_name: localStorage.getItem('iraqi-farm-life-chat-name-v1') || 'مزارع' } });
    const body = { user_id: s.uid, level, xp, progress: pct, play_seconds: Math.floor(pr.t) };
    const send = (b: object) => api('leaderboard?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: b });
    // إذا ملف leaderboard_title.sql بعد ما مشغّل، ندز بدون اللقب حتى ما يتعطل الترتيب
    await send({ ...body, title: myTitle() }).catch(() => send(body));
  }

  const help = el('div', 'lb hidden'); help.dir = 'rtl'; document.body.appendChild(help);
  function showHelp() {
    refresh();
    const n = levelOf(xp), max = level >= MAX_LEVEL, done = evaluate(snapshot()).done, page = el('div', 'lv-page');
    const bar = (part: number, all: number) => { const b = el('div', 'lv-bar'), i = el('i'); i.style.width = `${Math.min(100, 100 * part / all)}%`; b.append(i); return b; };
    const hero = el('div', 'lv-hero'), emblem = el('div', `lv-emblem t${tierOf(level)}`), shield = el('div', 'lv-shield');
    shield.append(el('b', '', String(level))); emblem.append(el('i', 'lv-rays'), shield, el('span', 'lv-ribbon', 'لفل'));
    const track = el('div', 'lv-track');
    track.append(el('span', 'lv-next', max ? '👑' : String(level + 1)), max ? bar(1, 1) : bar(n.into, n.need));
    const cur = TITLES.filter(t => level >= t[0]).length - 1;
    hero.append(emblem, el('div', 'lv-title', `${TITLES[cur][1]} ${TITLES[cur][2]}`), track, el('small', '', max ? 'وصلت أعلى لفل' : `باقي ${n.need - n.into} XP للفل ${level + 1}`));

    const goals: [string, string, number, string, string][] = [['🏠', 'طوّر البيت', XP.house, 'house', '#e8734a'], ['🏗️', 'طوّر المزرعة', XP.estate, 'farm', '#f0a92e'],
      ['🧱', 'ابنِ الحائط', XP.wallBlock, 'wall', '#c95b45'], ['💧', 'قوّي الماء', XP.tank, 'water', '#2f9ae0'], ['🚿', 'ركّب التنقيط', XP.drip, 'drip', '#23b5a8'], ['🐄', 'ربّي حيوانات', XP.animal, 'animal', '#7bb342']];
    const quests = el('div'), medals = el('div', 'lv-medals');
    for (const [icon, name, v, k, color] of goals) {
      const [part, all] = done[k], medal = el('i', 'lv-icon', icon); medal.style.background = color;
      if (part >= all) { const m = el('div', 'lv-medal'); m.append(medal, el('span', '', name)); medals.append(m); continue; }
      const q = el('div', 'lv-quest'), mid = el('div', 'lv-mid');
      mid.append(el('b', '', name), bar(part, all), el('small', '', `${part} من ${all}`), el('small', 'lv-bonus', k === 'wall' ? `🎁 كل لفل حائط كامل +${WALL_BONUS} XP` : BONUS[k] ? `🎁 من تكمله +${BONUS[k]} XP` : ''));
      q.append(medal, mid, el('strong', 'lv-xp', `+${v} XP`)); quests.append(q);
    }
    const tiles = el('div', 'lv-tiles');
    for (const [icon, name, v] of [['🌴', 'نخلة', XP.gemPalm], ['🐗', 'خنزير', KILL_XP.pig], ['🐺', 'ذيب', KILL_XP.wolf], [`<img src="${hyenaImg}" alt="ضبع">`, 'ضبع', KILL_XP.jackal], ['⏱️', `${XP.secondsPerPoint} ثواني`, 1]] as [string, string, number][]) {
      const t = el('div', 'lv-tile'); const pic = el('i', '', icon); if (icon.startsWith('<img')) pic.innerHTML = icon;
      t.append(pic, el('span', '', name), el('strong', 'lv-xp', `+${v}`)); tiles.append(t);
    }
    const road = el('div', 'lv-road'), next = TITLES[cur + 1];
    TITLES.forEach(([lv, icon, name], i) => {
      const step = el('div', `lv-step t${i}${i < cur ? ' got' : i === cur ? ' got now' : ''}`);
      // جزء الخط الذهبي من هذا اللقب إلى اللي بعده
      const part = i < cur ? 100 : i === cur && TITLES[i + 1] ? Math.round(100 * (level - lv) / (TITLES[i + 1][0] - lv)) : 0;
      step.style.setProperty('--f', `${part}%`);
      step.append(el('span', 'lv-tag', i === cur ? 'أنت هنا' : ''), el('i', '', icon), el('span', 'lv-num', String(lv)), el('b', '', name));
      road.append(step);
    });
    const goal = el('div', 'lv-goal', next ? `${next[1]} اللقب الجاي: ${next[2]} · باقي ${next[0] - level} لفل` : '👑 وصلت أعلى لقب');
    page.append(hero, el('h3', '', 'طريق الألقاب'), road, goal);
    if (quests.childElementCount) page.append(el('h3', '', 'مهامك'), quests);
    count('play', 0);   // يصفّر المهام إذا بدا يوم جديد
    const daily = el('div');
    for (const [key, icon, name, goal, reward] of todayQuests()) {
      const have = Math.min(goal, pr.d.c[key] ?? 0), got = pr.d.got.includes(key);
      const q = el('div', 'lv-quest'), mid = el('div', 'lv-mid'), medal = el('i', 'lv-icon', icon);
      medal.style.background = got ? '#2e9e5b' : '#4a5ac0';
      mid.append(el('b', '', name), bar(have, goal), el('small', '', key === 'play' ? `${Math.floor(have / 60)} من 30 دقيقة` : `${have} من ${goal}`));
      q.append(medal, mid, el('strong', 'lv-xp', got ? '✅' : `+${reward} XP`)); daily.append(q);
    }
    page.append(el('h3', '', `مهام اليوم · الكل +${ALL_DAILY_BONUS} XP`), daily, el('h3', '', 'اجمع XP كل وقت'), tiles);
    if (medals.childElementCount) page.append(el('h3', '', 'أوسمتك المكتملة'), medals);
    help.textContent = '';
    help.append(page, button('✖', 'lv-close', () => help.classList.add('hidden')));
    requestAnimationFrame(() => road.querySelector('.now')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
    help.classList.remove('hidden');
  }

  const panel = el('div', 'lb hidden'); panel.dir = 'rtl'; document.body.appendChild(panel);
  const podium = el('div', 'lb-podium'), list = el('div', 'lb-list'), foot = el('div');
  const head = el('div', 'lb-top'); head.append(button('✖', 'lb-x', () => panel.classList.add('hidden')), podium);
  panel.append(head, list, foot);

  function avatar(r: Row) {
    const av = el('i', `lb-av t${tierOf(r.level)}`, r.avatar ? '' : r.name.slice(0, 1)); if (r.avatar) av.style.backgroundImage = `url(${r.avatar})`;
    applyLook(av, r.user_id);   // الإطار اللي اختاره اللاعب
    return av;
  }

  function row(r: Row, mine: boolean) {
    const box = el('div', 'lb-item'), line = el('div', `lb-row${mine ? ' me' : ''}`);
    const av = avatar(r);
    const name = el('div', 'lb-name'); name.append(el('b', '', r.name), el('em', 'lb-title', titleOf(r)), el('small', '', `المزرعة ${r.progress}%`));
    line.append(el('span', 'lb-pos', ['🥇', '🥈', '🥉'][r.pos - 1] ?? String(r.pos)), av, name, el('strong', '', String(r.level)));
    box.append(line);
    line.onclick = () => showCard(r, mine);
    return box;
  }

  function actions(r: Row) {
      const ask = button('➕ إرسال طلب', '', async () => {
        ask.disabled = true;
        try {
          const s = await ensureSession();
          const old = await api<unknown[]>(`friendships?or=(and(from_id.eq.${s.uid},to_id.eq.${r.user_id}),and(from_id.eq.${r.user_id},to_id.eq.${s.uid}))&select=id`);
          if (!old.length) await api('friendships', { method: 'POST', body: { from_id: s.uid, to_id: r.user_id }, prefer: 'return=minimal' });
          ask.textContent = old.length ? 'اكو طلب أو صداقة من قبل' : 'انرسل الطلب ✅';
        } catch { ask.disabled = false; message('ما انرسل الطلب، تأكد من النت.'); }
      });
      return [ask, button('🚜 زيارة المزرعة', '', async () => {
        try {
          const v = (await api<{ id: string; name: string; avatar: string | null; data: Partial<SaveData> | null; updated_at: string }[]>('rpc/get_farm_visit', { method: 'POST', body: { p_id: r.user_id } }))[0];
          if (!v?.data) return message('هذا اللاعب بعد ما ناشر مزرعته.');
          if (beginVisit({ id: v.id, name: v.name, avatar: v.avatar, at: v.updated_at, data: v.data })) location.reload();
        } catch { message('ما كدرت أفتح المزرعة.'); }
      })];
  }

  const card = el('div', 'pc hidden'); panel.append(card);
  card.onclick = e => { if (e.target === card) card.classList.add('hidden'); };
  function showCard(r: Row, mine: boolean) {
    const box = el('div', 'pc-box'), stats = el('div', 'pc-stats');
    for (const [v, t] of [[String(r.level), 'اللفل'], [`#${r.pos}`, 'الترتيب'], [`${r.progress}%`, 'المزرعة']]) {
      const c = el('div'); c.append(el('b', '', v), el('small', '', t)); stats.append(c);
    }
    box.append(button('✖', 'lv-close', () => card.classList.add('hidden')), avatar(r), el('h3', '', r.name), el('div', 'lv-title', titleOf(r)), stats);
    if (!mine) { const act = el('div', 'lb-more'); act.append(...actions(r)); box.append(act); }
    card.textContent = ''; card.append(box); card.classList.remove('hidden');
  }

  function stand(r: Row, mine: boolean) {
    const b = button('', `lb-stand p${r.pos}${mine ? ' me' : ''}`, () => showCard(r, mine));
    b.append(el('span', 'lb-pos', ['🥇', '🥈', '🥉'][r.pos - 1]), avatar(r), el('b', '', r.name), el('em', 'lb-title', titleOf(r)), el('small', '', `المزرعة ${r.progress}%`), el('strong', '', `لفل ${r.level}`));
    return b;
  }

  async function open() {
    refresh(); panel.classList.remove('hidden');
    list.textContent = 'جاري التحميل…'; podium.textContent = foot.textContent = ''; card.classList.add('hidden');
    try {
      await upload();
      const uid = (await ensureSession()).uid;
      const rows = await api<Row[]>('rpc/get_leaderboard', { method: 'POST', body: {} });
      list.textContent = rows.length ? '' : 'بعد ماكو لاعبين، أنت أول واحد.';
      for (const r of rows) if (r.pos <= 100) {
        if (r.pos <= 3) podium.append(stand(r, r.user_id === uid));
        else list.append(row(r, r.user_id === uid));
      }
      const me = rows.find(r => r.user_id === uid); if (me && me.pos > 3) foot.append(row(me, true));
    } catch { showOffline(); }
  }

  // رسالة انقطاع النت مثل الألعاب: بدون أي كلام برمجي للاعب
  function showOffline() {
    const off = !navigator.onLine;
    const box = el('div', 'lb-offline');
    box.append(el('i', '', '📡'), el('h3', '', off ? 'أنت غير متصل بالإنترنت' : 'تعذّر الاتصال بالسيرفر'),
      el('p', '', off ? 'شغّل النت وحاول مرة ثانية' : 'تأكد من النت وحاول بعد شوي'),
      button('🔄 إعادة المحاولة', 'retry', () => void open()), button('رجوع للعبة', 'back', () => panel.classList.add('hidden')));
    list.textContent = ''; list.append(box);
  }
  // من يرجع النت والرسالة طالعة، يحمّل الترتيب وحده
  window.addEventListener('online', () => { if (!panel.classList.contains('hidden') && list.querySelector('.lb-offline')) void open(); });

  const top = button('🎖️ ترتيب اللاعبين', 'lb-open', () => void open()); top.id = 'rankBtn'; top.innerHTML = '<b>🏆</b><span>الترتيب</span>';
  if (!visiting) document.querySelector('#storeBtn')?.before(top);

  refresh();
  setInterval(() => {
    const now = Date.now();
    if (!document.hidden && !visiting) { const d = Math.min(5, (now - last) / 1000); pr.t += d; count('play', d); }
    last = now; refresh();
  }, 3000);
  setInterval(() => { if (!document.hidden) void upload().catch(() => {}); }, 120000);
  return { serialize: (): Progress => ({ ...pr }), info: () => { refresh(); const n = levelOf(xp); return { level: n.level, pct: Math.min(100, Math.floor(100 * n.into / n.need)), farm: pct, harvests: pr.h, complete: Object.values(evaluate(snapshot()).done).every(([v, m]) => v >= m) ? 1 : 0 }; } };
}
