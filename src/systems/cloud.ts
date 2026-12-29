// ربط الحساب بـ Google + حفظ سحابي + حذف الحساب (Supabase)
import { registerPlugin } from '@capacitor/core';
import { SUPABASE_URL, SUPABASE_KEY } from './social-config';
import { api, ensureSession, adoptSession, type Session } from './social';
import { freezeSave, visiting } from './save';

type Provider = 'google';
type Link = { uid: string; provider: Provider; stamp: string; email?: string };
type Pending = { provider: Provider; mode: 'link' | 'signin'; verifier: string };

const PREFIX = 'iraqi-farm-life';
const LINK = 'iraqi-farm-life-cloud-v1';
const PENDING = 'iraqi-farm-life-cloud-pending-v1';
const WELCOME = 'iraqi-farm-life-welcome-v1';
const SKIP = [LINK, PENDING, WELCOME, 'iraqi-farm-life-social-v1', 'iraqi-farm-life-visit-v1'];

const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
const native = !!cap?.isNativePlatform?.();
const Browser = registerPlugin<{ open(o: { url: string }): Promise<void>; close(): Promise<void> }>('Browser');
const App = registerPlugin<{
  addListener(e: 'appUrlOpen', f: (d: { url: string }) => void): Promise<unknown>;
  getLaunchUrl(): Promise<{ url?: string } | undefined>;
}>('App');
const redirect = () => native ? 'com.alikhattar.farm://auth' : location.origin + location.pathname;

const read = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
const gameKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX) && !SKIP.includes(k));

let saveNow: () => void = () => {};
let ready = false;   // ما نرفع قبل ما نفحص نسخة السيرفر
let status = '';
let paint: () => void = () => {};
const say = (t: string) => { status = t; paint(); };

async function fetchCloud(uid: string) {
  const r = await api<{ data: Record<string, string>; updated_at: string }[]>(`cloud_backup?user_id=eq.${uid}&select=data,updated_at`);
  return r[0] ?? null;
}

// إيميل Google المربوط (للعرض بصفحة الحساب)
async function fetchEmail(): Promise<string> {
  const s = await ensureSession();
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` } });
  if (!res.ok) return '';
  const u = await res.json() as { email?: string; identities?: { provider: string; identity_data?: { email?: string } }[] };
  return u.identities?.find(i => i.provider === 'google')?.identity_data?.email ?? u.email ?? '';
}

async function push() {
  if (!ready) await checkNewer();
  const link = read<Link>(LINK);
  if (!link) return;
  if ((await ensureSession()).uid !== link.uid) { say('انتهت الجلسة، اربط حسابك مرة ثانية.'); return; }
  saveNow();
  const data = Object.fromEntries(gameKeys().map(k => [k, localStorage.getItem(k) ?? '']));
  const stamp = new Date().toISOString();
  await api('cloud_backup?on_conflict=user_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { user_id: link.uid, data, updated_at: stamp } });
  write(LINK, { ...link, stamp });
  say('تقدمك محفوظ ✅');
}

function restore(data: Record<string, string>, link: Link) {
  freezeSave();   // حتى pagehide ما يكتب اللعبة الحالية فوق المسترجعة
  gameKeys().forEach(k => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(data)) if (k.startsWith(PREFIX) && !SKIP.includes(k)) localStorage.setItem(k, v);
  write(LINK, link);
  location.reload();
}

const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function start(provider: Provider, mode: Pending['mode']) {
  const s = await ensureSession();
  saveNow();
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  write(PENDING, { provider, mode, verifier });
  const q = new URLSearchParams({ provider, redirect_to: redirect(), code_challenge: challenge, code_challenge_method: 's256', prompt: 'select_account' });
  let url = `${SUPABASE_URL}/auth/v1/authorize?${q}`;
  if (mode === 'link') {
    // نربط الحساب المجهول الحالي حتى يبقى نفس الـ ID والأصدقاء والترتيب
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user/identities/authorize?${q}&skip_http_redirect=true`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` } });
    if (!res.ok) throw new Error(await res.text());
    url = (await res.json()).url;
  }
  if (native) await Browser.open({ url }); else location.href = url;
}

async function finish(href: string) {
  const p = read<Pending>(PENDING);
  if (!p) return;
  const u = new URL(href);
  const q = new URLSearchParams(u.search);
  new URLSearchParams(u.hash.slice(1)).forEach((v, k) => q.set(k, v));
  const code = q.get('code');
  if (!code && !q.get('error')) return;
  localStorage.removeItem(PENDING);
  if (!native) history.replaceState(null, '', location.pathname);
  else void Browser.close().catch(() => {});
  if (!code) {
    // هذا الإيميل مربوط من قبل (جهاز ثاني أو بعد مسح اللعبة): ندخل على حسابه القديم
    if (q.get('error_code') === 'identity_already_exists') return start(p.provider, 'signin');
    say('ما تم الربط: ' + (q.get('error_description') ?? q.get('error')));
    return;
  }
  const previous = await ensureSession();
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: code, code_verifier: p.verifier }) });
  if (!res.ok) throw new Error(await res.text());
  const next: Session = adoptSession(await res.json());
  const cloud = await fetchCloud(next.uid);
  const link: Link = { uid: next.uid, provider: p.provider, stamp: cloud?.updated_at ?? '', email: await fetchEmail().catch(() => '') };
  if (cloud && next.uid !== previous.uid) {
    if (confirm(`لقينا تقدم محفوظ بهذا الحساب (${new Date(cloud.updated_at).toLocaleString('ar-IQ')}).\nتسترجعه؟ راح يتبدل التقدم الموجود على هذا الجهاز.`)) return restore(cloud.data, link);
    adoptSession(previous);
    say('بقيت على تقدمك الحالي، وما انلمس الحساب القديم.');
    return;
  }
  write(LINK, link);
  closeWelcome();
  ready = true;
  await push();
}

async function deleteAccount() {
  if (!confirm('حذف الحساب يمسح تقدمك وجواهرك وأصدقاءك ورسائلك وترتيبك. تريد تكمل؟')) return;
  if (!confirm('متأكد؟ ما تگدر ترجعه أبداً.')) return;
  const link = read<Link>(LINK);
  if (link && (await ensureSession()).uid !== link.uid) { say('اربط حسابك مرة ثانية حتى تگدر تحذفه.'); return; }
  await api('rpc/delete_my_account', { method: 'POST', body: {} });
  freezeSave();
  Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k));
  location.reload();
}

const run = (f: () => Promise<unknown>) => () => {
  f().catch(e => { console.error('[cloud]', e); say('ما تمت العملية، تأكد من النت وجرّب مرة ثانية.'); });
};

/** زر Google: الأيقونة الرسمية من public/google-g.png (إذا ماكو الملف يبقى النص بس) */
function googleButton(click: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'cl-gbtn';
  const icon = document.createElement('img');
  icon.src = './google-g.png'; icon.alt = '';
  icon.onerror = () => icon.remove();
  const text = document.createElement('span');
  text.textContent = 'المتابعة باستخدام Google';
  b.append(icon, text);
  b.addEventListener('click', click);
  return b;
}

/** تبويب «الربط» بالإعدادات */
export function accountCloudBox(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'cl-box';
  paint = () => {
    box.textContent = '';
    const add = (tag: string, cls: string, text: string, click?: () => void) => {
      const el = document.createElement(tag);
      el.className = cls; el.textContent = text;
      if (click) el.addEventListener('click', click);
      box.appendChild(el);
    };
    const link = read<Link>(LINK);
    add('b', '', 'حفظ التقدم');
    if (link) {
      add('p', 'cl-ok', 'تم الربط بـ Google ✅');
      if (link.email) add('p', 'cl-mail', link.email);
      add('button', 'cl-btn', '☁️ احفظ هسه', run(push));
    } else {
      add('p', '', 'اربط حسابك حتى ما يضيع تقدمك إذا بدلت الموبايل.');
      box.appendChild(googleButton(run(() => start('google', 'link'))));
    }
    if (status) add('p', '', status);
    add('button', 'cl-del', '🗑️ حذف الحساب', run(deleteAccount));
  };
  paint();
  return box;
}

let closeWelcome: () => void = () => {};

/** شاشة أول فتحة: التسجيل بـ Google */
function showWelcome() {
  const wrap = document.createElement('div');
  wrap.className = 'cl-welcome';
  const card = document.createElement('div');
  card.className = 'cl-sheet';
  wrap.appendChild(card);
  const add = (tag: string, cls: string, text: string, click?: () => void) => {
    const el = document.createElement(tag);
    el.className = cls; el.textContent = text;
    if (click) el.addEventListener('click', click);
    card.appendChild(el);
    return el;
  };
  // صورة خلفية اختيارية: public/welcome.jpg (بدونها تبين المزرعة نفسها)
  const bg = document.createElement('img');
  bg.className = 'cl-bg'; bg.src = './welcome.jpg'; bg.alt = '';
  bg.onerror = () => bg.remove();
  wrap.prepend(bg);
  const title = document.createElement('h1');
  title.textContent = 'مزرعة بغداد';
  wrap.insertBefore(title, card);
  add('p', '', 'سجّل دخولك حتى تبقى مزرعتك محفوظة');
  card.appendChild(googleButton(run(() => start('google', 'link'))));
  const note = add('p', '', '');
  add('button', 'cl-later', 'اللعب كضيف', () => { write(WELCOME, 1); closeWelcome(); });
  const privacy = add('a', '', 'سياسة الخصوصية') as HTMLAnchorElement;
  privacy.href = 'https://aiuy2.github.io/IRAQI-FARM-LIFE/delete-account.html'; privacy.target = '_blank';
  paint = () => { note.textContent = status; };
  closeWelcome = () => { wrap.remove(); closeWelcome = () => {}; };
  document.body.appendChild(wrap);
}

async function checkNewer() {
  const link = read<Link>(LINK);
  if (link && (await ensureSession()).uid === link.uid) {
    if (!link.email) { link.email = await fetchEmail(); write(LINK, link); }
    const cloud = await fetchCloud(link.uid);
    if (cloud && Date.parse(cloud.updated_at) !== Date.parse(link.stamp)) {
      if (confirm('اكو تقدم محفوظ من جهاز ثاني. تسترجعه؟')) return restore(cloud.data, { ...link, stamp: cloud.updated_at });
    }
  }
  ready = true;
}

export function initCloud(save: () => void) {
  if (visiting) return;
  saveNow = save;
  const back = (url: string) => run(() => finish(url))();
  const returning = !native && !!read(PENDING) && /[?&#](code|error)=/.test(location.href);
  if (!read(LINK) && !read(WELCOME)) showWelcome();
  if (returning) say('جاري إكمال التسجيل…');
  if (native) {
    void App.addListener('appUrlOpen', d => back(d.url));
    void App.getLaunchUrl().then(d => { if (d?.url) back(d.url); });
  } else back(location.href);
  run(checkNewer)();
  setInterval(run(push), 30000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) run(push)(); });
}
