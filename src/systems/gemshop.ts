// شراء الجواهر عبر واتساب الأدمن + استلام الشحن من لوحة التحكم
import { api, ensureSession, socialConfigured, type Profile } from './social';

let me: Profile | null = null, phone = '', busy: Promise<void> | null = null;

function prepare() {
  busy ??= (async () => {
    const s = await ensureSession();
    me = (await api<Profile[]>(`social_profiles?id=eq.${s.uid}&select=id,friend_code,name`))[0]
      ?? await api<Profile>('rpc/create_social_profile', { method: 'POST', body: { p_name: 'مزارع' } });
    phone = await api<string>('rpc/gem_whatsapp', { method: 'POST', body: {} });
  })().catch(e => console.error('[gems]', e)).finally(() => { busy = null; });
  return busy;
}

/** يفتح واتساب ويسجّل الطلب بلوحة التحكم */
export function buyOnWhatsApp(pack: string, gems: number, say: (t: string) => void) {
  if (!me || !phone) { say('لحظة، دا نجهّز الطلب… تأكد من النت واضغط مرة ثانية'); void prepare(); return; }
  const text = `مرحبا، أريد أشتري ${gems} جوهرة\nID اللاعب: ${me.friend_code}\nالاسم: ${me.name}`;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  void api('rpc/gem_order', { method: 'POST', body: { p_pack: pack } }).catch(e => console.error('[gems]', e));
}

/** يفحص كل شوية إذا الأدمن شحن للاعب */
export function watchGems(give: (gems: number, pack: string | null) => void) {
  if (!socialConfigured) return;
  let claiming = false;
  const check = async () => {
    if (document.hidden || claiming) return;
    claiming = true;
    try {
      const rows = await api<{ gems: number; pack: string | null }[]>('rpc/gem_claim', { method: 'POST', body: {} });
      for (const r of rows) give(r.gems, r.pack);
    } catch { /* بدون نت أو gems.sql بعد ما مشغّل */ } finally { claiming = false; }
  };
  setTimeout(() => void prepare().then(check), 3000);
  setInterval(() => void check(), 20000);
  document.addEventListener('visibilitychange', () => void check());
}
