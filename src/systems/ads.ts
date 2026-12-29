// إعلانات اختيارية: كل إعلان مكتمل = 3 جواهر (Google ← إعلان الأدمن ← تجريبي)
import { api, socialConfigured } from './social';
import { Capacitor } from '@capacitor/core';
import { AdMob, AdmobConsentStatus, RewardAdPluginEvents } from '@capacitor-community/admob';

// ====== AdMob (للتطبيق فقط) ======
// هذا رقم Google التجريبي. قبل النشر بدّله برقم وحدة «إعلان بمكافأة» مالتك (ca-app-pub-…/…)
const ADMOB_REWARDED = 'ca-app-pub-3940256099942544/5224354917';
const NATIVE = Capacitor.isNativePlatform();
let ready: Promise<void> | undefined;
const setupAdMob = () => ready ??= (async () => {
  await AdMob.initialize();
  try {   // نافذة الموافقة (تطلع بأوروبا بس)
    const c = await AdMob.requestConsentInfo();
    if (c.isConsentFormAvailable && c.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
  } catch { /* نكمل بدونها */ }
})().catch(e => { ready = undefined; throw e; });

/** يعرض إعلان بمكافأة، ويرجع true إذا اللاعب كمّله واستحق الجائزة */
async function admobReward(): Promise<boolean> {
  await setupAdMob();
  await AdMob.prepareRewardVideoAd({ adId: ADMOB_REWARDED });
  let earned = false, finish!: () => void;
  const closed = new Promise<void>(res => { finish = res; });
  const subs = [
    await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; }),
    await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => finish()),
    await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => finish()),
  ];
  try {
    void AdMob.showRewardVideoAd().then(() => { earned = true; }).catch(() => finish());
    await closed;
  } finally { for (const s of subs) void s.remove(); }
  return earned;
}
const REWARD = 3, DAILY = 20, SECONDS = 15, KEY = 'iraqi-farm-life-ads';

export function initAds(give: (n: number) => void, say: (t: string) => void) {
  let url = '', client = '', busy = false;
  const w = window as unknown as { adsbygoogle: any[] };
  if (NATIVE) void setupAdMob().catch(() => { /* نحاول مرة ثانية عند الضغط */ });
  else if (socialConfigured) void api<{ url: string; client: string }[]>('rpc/gem_ads', { method: 'POST', body: {} }).then(r => {
    url = r[0]?.url ?? ''; client = r[0]?.client ?? '';
    if (!client) return;
    w.adsbygoogle = w.adsbygoogle || [];
    w.adsbygoogle.push({ preloadAdBreaks: 'on', sound: 'on' });   // يجهّز الإعلان من قبل
    const s = document.createElement('script'); s.async = true; s.dataset.adClient = client;
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    document.head.appendChild(s);
  }).catch(() => { /* ماكو نت: يشتغل التجريبي */ });

  const today = () => new Date().toLocaleDateString('en-CA');
  const count = () => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v.d === today() ? Number(v.n) || 0 : 0; } catch { return 0; } };
  const reward = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ d: today(), n: count() + 1 })); } catch { /* ignore */ }
    give(REWARD);
  };

  function own() {
    const box = document.createElement('div'); box.id = 'adBox';
    const yt = url.match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/);
    const media = document.createElement(yt ? 'iframe' : /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url) ? 'img' : url ? 'video' : 'div') as any;
    if (yt) { media.src = `https://www.youtube.com/embed/${yt[1]}?autoplay=1&playsinline=1`; media.allow = 'autoplay'; }
    else if (url) { media.src = url; media.autoplay = media.playsInline = media.loop = true; }
    else media.textContent = '📺 إعلان تجريبي';
    const bar = document.createElement('b'), x = document.createElement('button');
    x.textContent = '✕ إغلاق';
    let left = SECONDS;
    const done = () => { clearInterval(t); box.remove(); busy = false; };
    const tick = () => { bar.textContent = `الجائزة بعد ${left} ثانية`; };
    const t = setInterval(() => {
      if (document.hidden) return;
      if (--left > 0) return tick();
      done(); reward();
    }, 1000);
    x.onclick = () => { done(); say('سديت الإعلان قبل ما يخلص، ماكو جواهر'); };
    tick(); box.append(bar, media, x); document.body.appendChild(box);
  }

  function watch() {
    if (busy) return;
    if (count() >= DAILY) return say(`خلصت إعلانات اليوم (${DAILY})، ارجع باچر`);
    busy = true;
    if (NATIVE) {
      void admobReward()
        .then(ok => { if (ok) reward(); else say('سديت الإعلان قبل ما يخلص، ماكو جواهر'); })
        .catch(() => say('ماكو إعلان هسه، جرّب بعد شوية'))
        .finally(() => { busy = false; });
      return;
    }
    if (!client) return own();
    let settled = false, shown = false;
    // إذا Google مربوط وماكو إعلان: إعلان الأدمن إن وجد، وإلا بدون جواهر (ماكو جائزة على إعلان تجريبي)
    const fallback = () => {
      if (settled || shown) return;
      settled = true;
      if (url) return own();
      busy = false; say('ماكو إعلان هسه، جرّب بعد شوية');
    };
    setTimeout(fallback, 4000);
    w.adsbygoogle.push({
      type: 'reward', name: 'gems',
      beforeReward: (show: () => void) => { if (!settled) { shown = true; show(); } },
      adViewed: () => { if (shown) reward(); },
      adDismissed: () => { /* بدون جائزة */ },
      adBreakDone: () => { if (shown) { settled = true; busy = false; } else fallback(); }
    });
  }

  const b = document.createElement('button'); b.id = 'adBtn'; b.type = 'button';
  b.innerHTML = `<b>🎬</b><span>إعلان +${REWARD}<i class="gem"></i></span>`;
  b.onclick = watch; document.body.appendChild(b);
}
