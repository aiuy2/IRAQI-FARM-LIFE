// نظام الأصدقاء والمراسلة: دردشة عامة + طلبات صداقة بالـ ID + رسائل خاصة (Supabase عبر REST بدون مكتبات)
import { SUPABASE_URL, SUPABASE_KEY } from './social-config';
import { visiting, beginVisit, endVisit } from './save';

export type Profile = { id: string; friend_code: string; name: string };
type Friendship = { id: number; from_id: string; to_id: string; status: 'pending' | 'accepted' };
type Msg = { id: number; sender_id: string; receiver_id: string | null; sender_name: string; body: string; created_at: string };
export type Session = { access_token: string; refresh_token: string; exp: number; uid: string };

const SESSION_KEY = 'iraqi-farm-life-social-v1';
const SEEN_KEY = 'iraqi-farm-life-chat-seen-v1';
const NAME_KEY = 'iraqi-farm-life-chat-name-v1';
export const socialConfigured = !!SUPABASE_URL && !!SUPABASE_KEY;

// ---------- الاتصال والحساب (حساب مجهول يُنشأ تلقائياً أول مرة) ----------
let session: Session | null = null;
function readSession(): Session | null {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null; return s && s.access_token && s.refresh_token && s.uid ? s : null; }
  catch { return null; }
}
function keepSession(r: { access_token: string; refresh_token: string; expires_in: number; user: { id: string } }) {
  session = { access_token: r.access_token, refresh_token: r.refresh_token, exp: Date.now() / 1000 + (r.expires_in || 3600), uid: r.user.id };
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* ignore */ }
}
export function adoptSession(r: Session | Parameters<typeof keepSession>[0]): Session {
  if ('uid' in r) { session = r; try { localStorage.setItem(SESSION_KEY, JSON.stringify(r)); } catch { /* ignore */ } }
  else keepSession(r);
  return session!;
}
async function authCall(path: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`auth ${res.status}: ${await res.text()}`);
  return res.json();
}
let sessionBusy: Promise<Session> | null = null;
export async function ensureSession(): Promise<Session> {
  if (!session) session = readSession();
  if (session && session.exp - 60 > Date.now() / 1000) return session;
  if (sessionBusy) return sessionBusy;
  sessionBusy = (async () => {
    if (session) {
      try { keepSession(await authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token })); return session!; }
      catch (e) { if (!(e instanceof TypeError)) session = null; else throw e; }   // خطأ شبكة: نحتفظ بالحساب ونعيد المحاولة لاحقاً
    }
    keepSession(await authCall('signup', {}));
    return session!;
  })();
  try { return await sessionBusy; } finally { sessionBusy = null; }
}
export async function api<T>(path: string, o: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
  const s = await ensureSession();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: o.method ?? 'GET',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', ...(o.prefer ? { Prefer: o.prefer } : {}) },
    body: o.body === undefined ? undefined : JSON.stringify(o.body)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || String(res.status));
  return (text ? JSON.parse(text) : null) as T;
}
const errText = (e: unknown) => {
  const m = String((e as Error)?.message ?? e);
  if (m.includes('slow down')) return 'مهلاً، انتظر ثانية بين الرسائل.';
  if (m.includes('23505') || m.includes('duplicate')) return 'الطلب موجود من قبل.';
  if (m.includes('Failed to fetch') || m.includes('NetworkError') || m.includes('Load failed')) return 'ماكو اتصال بالإنترنت.';
  if (m.includes('anonymous') || m.includes('auth 4')) return 'فعّل Anonymous sign-ins من إعدادات Supabase.';
  if (m.includes('42501') || m.includes('permission denied')) return 'خطأ صلاحيات بقاعدة البيانات: شغّل ملف supabase/social.sql مرة ثانية (قسم GRANT).';
  if (m.includes('PGRST202') || m.includes('PGRST205') || m.includes('42P01') || m.includes('schema cache')) return 'الجداول/الدوال ناقصة: شغّل ملف supabase/social.sql كامل بـ SQL Editor.';
  if (m.includes('PGRST301') || m.includes('JWT')) return 'جلسة الحساب خربانة، أعد تحميل اللعبة.';
  if (m.includes('get_farm_visit') || m.includes('farm_snapshots')) return 'ميزة زيارة المزارع تحتاج تشغيل ملف supabase/visit.sql بـ SQL Editor.';
  console.error('[social]', m);
  return 'صار خطأ، جرّب مرة ثانية. (' + m.replace(/\s+/g, ' ').slice(0, 90) + ')';
};

// ---------- صور وإطارات اللاعبين (تتخزن بسيرفر Supabase، وتنجلب بدالة get_social_looks) ----------
type Look = { url: string; frame: number | null; t: number };
type LookRow = { id: string; avatar: string | null; frame?: number | null };
const avCache = new Map<string, Look>();
let avPending = new Set<string>(), avTimer = 0, avBroken = 0, noFrames = 0;
/** يحط الصورة والإطار المختار على دائرة لاعب */
function paintEl(el: HTMLElement, c: Look) {
  if (c.url) { el.style.backgroundImage = `url(${c.url})`; el.textContent = ''; }
  else if (el.dataset.letter) { el.style.backgroundImage = ''; el.textContent = el.dataset.letter; }
  for (let i = 0; i < 5; i++) el.classList.toggle(`fx${i}`, c.frame === i);
  el.classList.toggle('has-frame', c.frame !== null);
}
function repaintAvatars() {
  document.querySelectorAll<HTMLElement>('.fr-av[data-uid], .lb-av[data-uid]').forEach(el => {
    const c = avCache.get(el.dataset.uid!);
    if (c) paintEl(el, c);
  });
}
async function fetchLooks(ids: string[]): Promise<LookRow[]> {
  const call = (fn: string) => api<LookRow[]>(`rpc/${fn}`, { method: 'POST', body: { p_ids: ids } });
  if (Date.now() >= noFrames) {
    try { return await call('get_social_looks'); }
    catch { noFrames = Date.now() + 60000; }   // ملف frames.sql بعد ما مشغّل: نعرض الصور بس
  }
  return call('get_social_avatars');
}
function wantAvatar(id: string) {
  const c = avCache.get(id);
  if (c && Date.now() - c.t < 120000) return;
  if (Date.now() < avBroken) return;   // الدالة ناقصة بالسيرفر: لا نكرر الطلب
  avPending.add(id);
  if (avTimer) return;
  avTimer = window.setTimeout(async () => {
    avTimer = 0; const ids = [...avPending].slice(0, 60); avPending = new Set([...avPending].slice(60));
    try {
      const rows = await fetchLooks(ids);
      for (const id of ids) avCache.set(id, { url: '', frame: null, t: Date.now() });
      for (const r of rows) avCache.set(r.id, { url: r.avatar ?? '', frame: r.frame ?? null, t: Date.now() });
      repaintAvatars();
    } catch { avBroken = Date.now() + 60000; }
    if (avPending.size) { const n = [...avPending]; avPending = new Set(); n.forEach(wantAvatar); }
  }, 60);
}
/** يربط دائرة صورة (دردشة، أصدقاء، ترتيب) بلاعب حتى تاخذ صورته وإطاره */
export function applyLook(el: HTMLElement, id: string) {
  el.dataset.uid = id;
  const c = avCache.get(id);
  if (c) paintEl(el, c);
  wantAvatar(id);
}
/** دائرة صورة اللاعب (حرف الاسم الأول إذا ماكو صورة) */
function avatarEl(id: string, name: string, size = 'sm'): HTMLElement {
  const el = mk('div', `fr-av ${size}`);
  el.dataset.letter = el.textContent = (name || '?').trim().slice(0, 1);
  applyLook(el, id);
  return el;
}

// ---------- نشر لقطة من مزرعتك حتى يكدر الباقين يزورونها (بدون فلوس أو مخزون: بس شكل المزرعة) ----------
let farmSource: (() => unknown) | null = null, lastPub = '', pubBusy = false;
async function publishFarm() {
  if (!farmSource || visiting || pubBusy || !socialConfigured || !(session || readSession())) return;
  const json = JSON.stringify(farmSource());
  if (json === lastPub || json.length > 390000) return;
  pubBusy = true;
  try {
    const s = await ensureSession();
    await api('farm_snapshots?on_conflict=user_id', { method: 'POST', body: { user_id: s.uid, data: JSON.parse(json), updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' });
    lastPub = json;
  } catch { /* بدون اتصال أو الجدول ناقص: نتجاهل */ } finally { pubBusy = false; }
}
setTimeout(() => void publishFarm(), 8000);
setInterval(() => { if (!document.hidden) void publishFarm(); }, 120000);
document.addEventListener('visibilitychange', () => { if (document.hidden) void publishFarm(); });

// ---------- الواجهة ----------
const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
};
const btn = (text: string, cls: string, fn: () => void) => { const b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
const timeOf = (iso: string) => { try { return new Date(iso).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

export function initSocial() {
  const panel = mk('div', 'fr-panel hidden'); panel.id = 'friends'; panel.dir = 'rtl';
  document.body.appendChild(panel);
  const badges: HTMLElement[] = [];
  for (const sel of ['#friendsBtn', '#friendsSide']) {
    const b = document.querySelector<HTMLElement>(sel); if (!b) continue;
    const s = mk('span', 'fr-badge hidden'); b.appendChild(s); badges.push(s);
  }

  let tab: 'global' | 'friends' | 'add' = 'global';
  let dm: Profile | null = null;
  let me: Profile | null = null;
  let meP: Promise<Profile> | null = null;
  let timer = 0, token = 0;
  let unreadBy: Record<string, number> = {}, pendingIn = 0;
  let seen: Record<string, number> = {};
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>; } catch { seen = {}; }
  const saveSeen = () => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* ignore */ } };

  const defaultName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
  function getMe(): Promise<Profile> {
    if (me) return Promise.resolve(me);
    if (!meP) meP = (async () => {
      const s = await ensureSession();
      const rows = await api<Profile[]>(`social_profiles?id=eq.${s.uid}&select=id,friend_code,name`);
      if (rows[0]) { me = rows[0]; return me; }
      me = await api<Profile>('rpc/create_social_profile', { method: 'POST', body: { p_name: defaultName() || 'مزارع' } });
      return me;
    })().catch(e => { meP = null; throw e; });
    return meP;
  }

  // ----- الشارات (رسائل غير مقروءة + طلبات صداقة) -----
  const showBadges = () => {
    const total = pendingIn + Object.values(unreadBy).reduce((a, b) => a + b, 0);
    for (const b of badges) { b.textContent = total > 99 ? '99+' : String(total); b.classList.toggle('hidden', total <= 0); }
  };
  let badgeBusy = false;
  async function refreshBadges() {
    if (badgeBusy || !socialConfigured || !(session || readSession())) return;
    badgeBusy = true;
    try {
      const u = (await ensureSession()).uid;
      const [fs, ms] = await Promise.all([
        api<Friendship[]>(`friendships?status=eq.pending&to_id=eq.${u}&select=id`),
        api<{ id: number; sender_id: string }[]>(`chat_messages?receiver_id=eq.${u}&order=id.desc&limit=100&select=id,sender_id`)
      ]);
      pendingIn = fs.length; unreadBy = {};
      for (const m of ms) if (m.id > (seen[m.sender_id] ?? 0)) unreadBy[m.sender_id] = (unreadBy[m.sender_id] ?? 0) + 1;
      showBadges();
      if (!panel.classList.contains('hidden') && !dm) paintTabs();
    } catch { /* بدون اتصال: نتجاهل */ } finally { badgeBusy = false; }
  }
  setTimeout(refreshBadges, 4000);
  setInterval(() => { if (!document.hidden) void refreshBadges(); }, 20000);

  // ----- الهيكل العام -----
  let head: HTMLElement, tabsBar: HTMLElement, body: HTMLElement, note: HTMLElement;
  const say = (t: string) => { note.textContent = t; if (t) setTimeout(() => { if (note.textContent === t) note.textContent = ''; }, 3500); };
  const stopTimer = () => { clearInterval(timer); timer = 0; };

  function paintTabs() {
    tabsBar.textContent = '';
    const defs: ['global' | 'friends' | 'add', string, number][] = [
      ['global', '🌍 العام', 0],
      ['friends', '👥 أصدقائي', Object.values(unreadBy).reduce((a, b) => a + b, 0) + pendingIn],
      ['add', '➕ إضافة', 0]
    ];
    for (const [id, label, n] of defs) {
      const b = btn(label, tab === id ? 'on' : '', () => { tab = id; dm = null; render(); });
      if (n > 0) b.appendChild(mk('i', 'fr-dot', String(n)));
      tabsBar.appendChild(b);
    }
  }

  function render() {
    stopTimer(); token++;
    panel.textContent = '';
    head = mk('div', 'fr-head');
    const back = btn('➜', 'fr-back' + (dm ? '' : ' invisible'), () => { dm = null; render(); });
    const title = mk('b', '', dm ? `💬 ${dm.name}` : tab === 'global' ? '🌍 الدردشة العامة' : tab === 'friends' ? '👥 أصدقائي' : '➕ إضافة صديق');
    const close = btn('✕', 'fr-close', () => { stopTimer(); token++; panel.classList.add('hidden'); void refreshBadges(); });
    head.append(back, title, close);
    tabsBar = mk('div', 'fr-tabs'); paintTabs();
    note = mk('div', 'fr-note');
    body = mk('div', 'fr-body');
    panel.append(head, ...(dm ? [] : [tabsBar]), note, body);
    if (tab === 'global') void renderChat(null);
    else if (tab === 'friends') { if (dm) void renderChat(dm); else void renderFriends(); }
    else void renderAdd();
  }

  // ----- الدردشة (عامة أو خاصة) -----
  async function renderChat(friend: Profile | null) {
    const my = token;
    body.className = 'fr-body fr-chat';
    const list = mk('div', 'fr-msgs');
    const row = mk('div', 'fr-input');
    const inp = mk('input'); inp.type = 'text'; inp.maxLength = 300; inp.autocomplete = 'off';
    inp.placeholder = friend ? `رسالة إلى ${friend.name}…` : 'اكتب رسالة للجميع…';
    const send = btn('إرسال', 'fr-send', () => void doSend());
    row.append(inp, send);
    body.append(list, row);
    list.appendChild(mk('div', 'fr-empty', 'جاري التحميل…'));
    let who: Profile;
    try { who = await getMe(); } catch (e) { list.textContent = ''; list.appendChild(mk('div', 'fr-empty', errText(e))); return; }
    if (my !== token) return;

    let lastId = 0, busy = false;
    const ids = new Set<number>();
    const append = (m: Msg) => {
      if (ids.has(m.id)) return; ids.add(m.id); lastId = Math.max(lastId, m.id);
      const mine = m.sender_id === who.id;
      const nearEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      const b = mk('div', 'fr-msg' + (mine ? ' mine' : ''));
      const fromEl = mk('div', 'fr-from', mine ? who.name : m.sender_name + ' 🌾');
      b.appendChild(fromEl);
      b.appendChild(mk('div', 'fr-text', m.body));
      b.appendChild(mk('div', 'fr-time', timeOf(m.created_at)));
      const rowEl = mk('div', 'fr-mrow' + (mine ? ' mine' : ''));
      const av = avatarEl(m.sender_id, mine ? who.name : m.sender_name);
      if (!mine) { const go = () => {
          document.querySelector('.pl-menu')?.remove();
          const veil = mk('div', 'pl-menu'), card = mk('div', 'pl-card'); card.dir = 'rtl';
          const close = () => veil.remove();
          card.append(mk('b', '', m.sender_name),
            btn('➕ طلب صداقة', 'pl-btn', () => { close(); void (async () => {
              try { await api('friendships', { method: 'POST', body: { from_id: who.id, to_id: m.sender_id }, prefer: 'return=minimal' }); say('انرسل طلب الصداقة ✅'); }
              catch (e) { const t = String((e as Error)?.message ?? e); say(t.includes('23505') || t.includes('duplicate') ? 'أنتم أصدقاء أو الطلب مرسول من قبل' : errText(e)); }
            })(); }),
            btn('🌾 زيارة المزرعة', 'pl-btn', () => { close(); void startVisit(m.sender_id); }),
            btn('إغلاق', 'pl-btn no', close));
          veil.addEventListener('click', e => { if (e.target === veil) close(); });
          veil.appendChild(card); document.body.appendChild(veil);
        }; for (const el of [av, fromEl]) { el.classList.add('vs-tap'); el.addEventListener('click', go); } }
      if (mine) rowEl.append(av, b); else rowEl.append(b, av);
      list.appendChild(rowEl);
      if (nearEnd || mine) list.scrollTop = list.scrollHeight;
    };
    const filter = friend
      ? `or=(and(sender_id.eq.${who.id},receiver_id.eq.${friend.id}),and(sender_id.eq.${friend.id},receiver_id.eq.${who.id}))`
      : 'receiver_id=is.null';
    const markRead = () => { if (friend && lastId > (seen[friend.id] ?? 0)) { seen[friend.id] = lastId; saveSeen(); delete unreadBy[friend.id]; showBadges(); } };
    const poll = async () => {
      if (busy || my !== token) return; busy = true;
      try {
        const rows = lastId === 0
          ? (await api<Msg[]>(`chat_messages?${filter}&order=id.desc&limit=50`)).reverse()
          : await api<Msg[]>(`chat_messages?${filter}&id=gt.${lastId}&order=id.asc&limit=100`);
        if (my !== token) return;
        if (lastId === 0) list.textContent = '';
        rows.forEach(append);
        if (!ids.size && !list.firstChild) list.appendChild(mk('div', 'fr-empty', friend ? 'ابدأ المحادثة 👋' : 'كن أول من يكتب 👋'));
        if (ids.size) list.querySelector('.fr-empty')?.remove();
        markRead();
      } catch (e) { if (lastId === 0) { list.textContent = ''; list.appendChild(mk('div', 'fr-empty', errText(e))); } }
      finally { busy = false; }
    };
    let lastSend = 0;
    async function doSend() {
      const t = inp.value.trim(); if (!t || Date.now() - lastSend < 1100) return;
      lastSend = Date.now(); inp.value = '';
      try {
        const rows = await api<Msg[]>('chat_messages', { method: 'POST', body: { sender_id: who.id, receiver_id: friend?.id ?? null, body: t }, prefer: 'return=representation' });
        if (my !== token) return;
        list.querySelector('.fr-empty')?.remove();
        rows.forEach(append); markRead();
      } catch (e) { inp.value = t; say(errText(e)); }
    }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void doSend(); } });
    await poll();
    list.scrollTop = list.scrollHeight;
    timer = window.setInterval(() => { if (!document.hidden) void poll(); }, 2500);
  }

  // ----- قائمة الأصدقاء -----
  async function loadRelations() {
    const u = (await getMe()).id;
    const fs = await api<Friendship[]>(`friendships?or=(from_id.eq.${u},to_id.eq.${u})&select=id,from_id,to_id,status&order=id.desc`);
    const otherIds = [...new Set(fs.map(f => (f.from_id === u ? f.to_id : f.from_id)))];
    const profs = otherIds.length ? await api<Profile[]>(`social_profiles?id=in.(${otherIds.join(',')})&select=id,friend_code,name`) : [];
    const byId = new Map(profs.map(p => [p.id, p]));
    const rel = (f: Friendship) => ({ f, p: byId.get(f.from_id === u ? f.to_id : f.from_id) });
    const all = fs.map(rel).filter((x): x is { f: Friendship; p: Profile } => !!x.p);
    return {
      friends: all.filter(x => x.f.status === 'accepted'),
      incoming: all.filter(x => x.f.status === 'pending' && x.f.to_id === u),
      outgoing: all.filter(x => x.f.status === 'pending' && x.f.from_id === u)
    };
  }
  async function renderFriends() {
    const my = token; body.className = 'fr-body';
    body.appendChild(mk('div', 'fr-empty', 'جاري التحميل…'));
    try {
      const r = await loadRelations(); if (my !== token) return;
      pendingIn = r.incoming.length; showBadges();
      const who = await getMe(); if (my !== token) return;
      body.textContent = '';
      if (r.incoming.length) body.appendChild(requestsBox(r));
      const list = section('fr-list', `🐓 أهل الديرة (${r.friends.length})`);
      body.appendChild(list);
      if (!r.friends.length) list.appendChild(mk('div', 'fr-empty', 'ماكو أصدقاء بعد. ابحث عن صديقك بالـ ID جوّه 👇'));
      for (const { f, p } of r.friends) {
        const card = mk('div', 'fr-card');
        const info = mk('div', 'fr-info'); info.append(mk('b', '', p.name), mk('small', '', `ID: ${p.friend_code}`));
        const open = btn('💬 مراسلة', 'fr-act', () => { dm = p; render(); });
        const visit = btn('🌾', 'fr-act', () => void startVisit(p.id));
        const n = unreadBy[p.id] ?? 0; if (n > 0) open.appendChild(mk('i', 'fr-dot', String(n)));
        const del = btn('🗑', 'fr-del', async () => {
          if (!confirm(`حذف ${p.name} من الأصدقاء؟`)) return;
          try { await api(`friendships?id=eq.${f.id}`, { method: 'DELETE' }); void renderFriendsAgain(); } catch (e) { say(errText(e)); }
        });
        card.append(avatarEl(p.id, p.name), info, visit, open, del); list.appendChild(card);
      }
      body.appendChild(searchBox(who, r));
    } catch (e) { if (my === token) { body.textContent = ''; body.appendChild(mk('div', 'fr-empty', errText(e))); } }
  }
  const renderFriendsAgain = () => { if (tab === 'friends' && !dm) { token++; body.textContent = ''; return renderFriends(); } };

  // ----- أجزاء مشتركة: طلبات الصداقة + البحث -----
  type Relations = Awaited<ReturnType<typeof loadRelations>>;
  const section = (cls: string, title: string) => { const box = mk('div', 'fr-box ' + cls); box.appendChild(mk('div', 'fr-lbl', title)); return box; };
  const reload = (msg = '') => { render(); if (msg) say(msg); };
  const accept = async (id: number) => {
    try { await api(`friendships?id=eq.${id}`, { method: 'PATCH', body: { status: 'accepted' }, prefer: 'return=minimal' }); reload('صرتوا أصدقاء 🎉'); }
    catch (e) { say(errText(e)); }
  };
  const dropRel = async (id: number) => { try { await api(`friendships?id=eq.${id}`, { method: 'DELETE' }); reload(); } catch (e) { say(errText(e)); } };
  function requestsBox(rel: Relations) {
    const box = section('fr-reqs', `📮 طلبات الصداقة (${rel.incoming.length})`);
    for (const { f, p } of rel.incoming) {
      const card = mk('div', 'fr-card'); const info = mk('div', 'fr-info'); info.append(mk('b', '', p.name), mk('small', '', `ID: ${p.friend_code}`));
      card.append(avatarEl(p.id, p.name), info, btn('✅', 'fr-act', () => void accept(f.id)), btn('❌', 'fr-del', () => void dropRel(f.id))); box.appendChild(card);
    }
    return box;
  }
  function searchBox(who: Profile, rel: Relations) {
    const box = section('fr-search', '🔎 دوّر على صديق بالـ ID');
    const row = mk('div', 'fr-row');
    const inp = mk('input'); inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 8; inp.placeholder = 'مثال: 12345678';
    const result = mk('div', 'fr-result');
    const doSearch = async () => {
      const code = inp.value.replace(/\D/g, ''); result.textContent = '';
      if (code.length !== 8) return say('الـ ID مكوّن من 8 أرقام.');
      if (code === who.friend_code) return say('هذا الـ ID مالتك 😄');
      try {
        const p = (await api<Profile[]>('rpc/find_social_profile', { method: 'POST', body: { p_code: code } }))[0];
        if (!p) return say('ماكو لاعب بهذا الـ ID.');
        const card = mk('div', 'fr-card');
        const info = mk('div', 'fr-info'); info.append(mk('b', '', p.name), mk('small', '', `ID: ${p.friend_code}`));
        const old = [...rel.friends, ...rel.incoming, ...rel.outgoing].find(x => x.p.id === p.id);
        const end = old?.f.status === 'accepted' ? mk('span', 'fr-tag', 'صديقك ✅')
          : old && old.f.to_id === who.id ? btn('✅ قبول', 'fr-act', () => void accept(old.f.id))
          : old ? mk('span', 'fr-tag', 'طلبك مرسل ⏳')
          : btn('➕ إرسال طلب', 'fr-act', async () => {
            try { await api('friendships', { method: 'POST', body: { from_id: who.id, to_id: p.id }, prefer: 'return=minimal' }); reload('انرسل طلب الصداقة ✅'); }
            catch (e) { say(errText(e)); }
          });
        card.append(avatarEl(p.id, p.name), info, end); result.appendChild(card);
      } catch (e) { say(errText(e)); }
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void doSearch(); } });
    row.append(inp, btn('بحث', 'fr-act', () => void doSearch()));
    box.append(row, result);
    return box;
  }

  // ----- إضافة صديق (ID + طلبات) -----
  async function renderAdd() {
    const my = token; body.className = 'fr-body';
    body.appendChild(mk('div', 'fr-empty', 'جاري التحميل…'));
    let who: Profile, rel: Awaited<ReturnType<typeof loadRelations>>;
    try { who = await getMe(); rel = await loadRelations(); } catch (e) { if (my === token) { body.textContent = ''; body.appendChild(mk('div', 'fr-empty', errText(e))); } return; }
    if (my !== token) return;
    pendingIn = rel.incoming.length; showBadges(); paintTabs();
    body.textContent = '';

    // رقمك واسمك
    const mine = mk('div', 'fr-box');
    mine.appendChild(mk('div', 'fr-lbl', 'رقمك (ID) — أعطيه لأصدقائك'));
    const codeRow = mk('div', 'fr-row');
    codeRow.append(mk('b', 'fr-code', who.friend_code), btn('📋 نسخ', 'fr-act', () => {
      try { void navigator.clipboard.writeText(who.friend_code); say('تم نسخ الـ ID ✅'); } catch { say('انسخه يدوياً'); }
    }));
    mine.appendChild(codeRow);
    mine.appendChild(mk('div', 'fr-lbl', `اسمك: ${who.name} — اسمك وصورتك من ⚙️ الإعدادات`));
    body.appendChild(mine);

    body.appendChild(searchBox(who, rel));
    if (rel.incoming.length) body.appendChild(requestsBox(rel));
    const drop = dropRel;
    if (rel.outgoing.length) {
      const box = mk('div', 'fr-box'); box.appendChild(mk('div', 'fr-lbl', '⏳ طلبات أرسلتها'));
      for (const { f, p } of rel.outgoing) {
        const card = mk('div', 'fr-card'); const info = mk('div', 'fr-info'); info.append(mk('b', '', p.name), mk('small', '', `ID: ${p.friend_code}`));
        card.append(avatarEl(p.id, p.name), info, btn('إلغاء', 'fr-del', () => void drop(f.id))); box.appendChild(card);
      }
      body.appendChild(box);
    }
  }

  // ----- زيارة مزرعة لاعب (كاميرا فقط) -----
  let visitBusy = false;
  async function startVisit(id: string) {
    if (visitBusy) return; visitBusy = true; say('جاري فتح المزرعة… 🌾');
    try {
      const rows = await api<{ id: string; name: string; avatar: string | null; data: unknown; updated_at: string | null }[]>('rpc/get_farm_visit', { method: 'POST', body: { p_id: id } });
      const r = rows[0];
      if (!r) { say('ماكو لاعب بهذا الحساب.'); return; }
      if (!r.data || typeof r.data !== 'object') { say(`مزرعة ${r.name} مو جاهزة للزيارة بعد (لازم يفتح اللعبة بآخر نسخة).`); return; }
      if (!beginVisit({ id: r.id, name: r.name, avatar: r.avatar, at: r.updated_at ?? undefined, data: r.data as object })) { say('تعذر فتح وضع الزيارة على هذا الجهاز.'); return; }
      location.reload();
    } catch (e) { say(errText(e)); } finally { visitBusy = false; }
  }
  /** شريط الزيارة (يطلع فقط إذا اللعبة مفتوحة بوضع الزيارة) */
  function mountVisitBar() {
    if (!visiting) return;
    const v = visiting;
    const bar = mk('div', 'vs-bar'); bar.dir = 'rtl';
    const top = mk('div', 'vs-top');
    const av = mk('div', 'fr-av'); if (v.avatar) av.style.backgroundImage = `url(${v.avatar})`; else av.textContent = (v.name || '?').trim().slice(0, 1);
    applyLook(av, v.id);
    const title = mk('b', 'vs-title', `🌾 ${v.name}`);
    const fr = mk('span', 'vs-fr');
    top.append(av, title, fr, btn('✕', 'fr-del', () => endVisit()));
    const sub = mk('div', 'vs-sub');
    bar.append(top, sub); document.body.appendChild(bar);
    type Rel = { id: number; from_id: string; to_id: string; status: 'pending' | 'accepted' };
    const paint = async () => {
      fr.textContent = '';
      try {
        const me = (await getMe()).id; if (me === v.id) return;
        const rows = await api<Rel[]>(`friendships?or=(and(from_id.eq.${me},to_id.eq.${v.id}),and(from_id.eq.${v.id},to_id.eq.${me}))&select=id,from_id,to_id,status&limit=1`);
        const f = rows[0];
        if (!f) fr.appendChild(btn('➕ طلب صداقة', 'fr-act', async () => {
          try { await api('friendships', { method: 'POST', body: { from_id: me, to_id: v.id }, prefer: 'return=minimal' }); sub.textContent = 'انرسل طلب الصداقة ✅'; void paint(); }
          catch (e) { sub.textContent = errText(e); }
        }));
        else if (f.status === 'accepted') fr.appendChild(mk('span', 'fr-tag', 'صديقك ✅'));
        else if (f.to_id === me) fr.appendChild(btn('✅ قبول الصداقة', 'fr-act', async () => {
          try { await api(`friendships?id=eq.${f.id}`, { method: 'PATCH', body: { status: 'accepted' }, prefer: 'return=minimal' }); sub.textContent = 'صرتوا أصدقاء 🎉'; void paint(); }
          catch (e) { sub.textContent = errText(e); }
        }));
        else fr.appendChild(mk('span', 'fr-tag', 'طلبك مرسل ⏳'));
      } catch (e) { sub.textContent = errText(e); }
    };
    void paint();
  }

  function open(startTab: 'global' | 'friends' | 'add' = 'global') {
    panel.classList.remove('hidden');
    if (!socialConfigured) {
      panel.textContent = '';
      const h = mk('div', 'fr-head'); h.append(mk('span', 'fr-back invisible'), mk('b', '', '👥 الأصدقاء'), btn('✕', 'fr-close', () => panel.classList.add('hidden')));
      const b = mk('div', 'fr-body');
      b.appendChild(mk('div', 'fr-empty', 'ميزة الأصدقاء تحتاج ربط قاعدة بيانات Supabase.\nافتح ملف README (قسم «الأصدقاء والمراسلة») وخلّص الخطوات، وبعدها تشتغل.'));
      panel.append(h, b); return;
    }
    tab = startTab; dm = null; render(); void refreshBadges();
  }
  async function setName(n: string) {
    const who = await getMe();
    await api(`social_profiles?id=eq.${who.id}`, { method: 'PATCH', body: { name: n }, prefer: 'return=minimal' });
    who.name = n; try { localStorage.setItem(NAME_KEY, n); } catch { /* ignore */ }
  }
  async function setAvatar(url: string | null) {
    const who = await getMe();
    await api(`social_profiles?id=eq.${who.id}`, { method: 'PATCH', body: { avatar: url }, prefer: 'return=minimal' });
    avCache.set(who.id, { url: url ?? '', frame: avCache.get(who.id)?.frame ?? null, t: Date.now() }); avBroken = 0; repaintAvatars();
  }
  async function setFrame(frame: number) {
    const who = await getMe();
    await api(`social_profiles?id=eq.${who.id}`, { method: 'PATCH', body: { frame }, prefer: 'return=minimal' });
    noFrames = 0; avBroken = 0;
    const old = avCache.get(who.id);
    avCache.set(who.id, { url: old?.url ?? '', frame, t: old?.t ?? 0 }); repaintAvatars();   // t قديم = نعيد جلب الصورة
  }
  return { open, getMe, setName, setAvatar, setFrame, configured: socialConfigured, mountVisitBar, setFarmSource: (fn: () => unknown) => { farmSource = fn; } };
}
