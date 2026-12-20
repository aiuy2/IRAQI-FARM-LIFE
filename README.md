# IRAQI FARM LIFE

لعبة مزرعة عراقية ثلاثية الأبعاد (TypeScript + Three.js) بدون أي محرك ألعاب.

## ما تم إنجازه (المرحلة 1 و 2)
- عالم زراعي: سياج لبن، نهر/جدول، ممر ترابي، بستان نخيل (Instanced)، دورة نهار وليل
- لاعب بحركة حرة + أنيميشن مشي + تصادم مع العوائق + كاميرا تدور باللمس (أفقي وعمودي)
- بئر + مضخة كهربائية (تشغيل/إيقاف، تكلفة كهرباء) + خزان 10,000 لتر مع مقياس مستوى
- زراعة: طماطم، خيار، باذنجان، نخلة — نمو، عطش، ري من الخزان، حصاد وإعادة نمو
- بيت ريفي بثلاثة مستويات تطوير
- سوق لبيع المحاصيل بالدينار العراقي
- حفظ تلقائي كل 15 ثانية وعند الخروج + زر حفظ يدوي (متوافق مع الحفظ القديم)

## المواسم والطقس (تلقائي بالكامل)
- صيف وشتاء يتبدلون لوحدهم كل 10 أيام (`SEASON_DAYS` بـ `config.ts`) بانتقال تدريجي، واللاعب ما يختار الطقس.
- النهار أطول من الليل بكل المواسم: صيف 18 ساعة نهار، شتاء 15.6 ساعة (`DAY_FRAC_SUMMER` / `DAY_FRAC_WINTER`).
- الصيف: صافي/غائم وحر. الشتاء: صافي/غائم/ضباب/ثلج خفيف فقط (انحذف الثلج المتوسط والقوي).

## برج القنص 🎯 (جديد)
- برج عالي عند الجدار الغربي للمزرعة (`TOWER` بـ `src/systems/hunting.ts`) بغرفة فوق بأربع شبابيك.
- القناصة ما تطلع إلا لمن اللاعب يصعد السلم (زر «🪜 اصعد البرج» يطلع قرب السلم).
- من فوق: علبة 20 طلقة بالفلوس (`CFG.boxPrice`)، سكوب بثلاث مستويات تكبير، حبس نفس، تعمير، ترباس بين الطلقات، ارتداد واهتزاز يد.
- حيوانات برية برّه السور: خنزير · ذيب · واوي. الإصابات: راس = قتل فوري · صدر/رقبة = إصابة بالغة (يركض ويطيح بعد ثواني) · بطن/كفل = متوسطة (لازم طلقة ثانية) · رجل = يعرج.
- كل أرقام اللعبة (الأسعار، الصحة، المكافآت، السرعات) بأول الملف `src/systems/hunting.ts` تحت `CFG` و `SPEC`.

## المراحل القادمة
3. جرار ومركبات + شراء معدات من السوق  
4. مهام يومية واقتصاد متقدم + تحسينات أداء (مستويات جودة للهواتف الضعيفة)

## التشغيل
```bash
npm install
npm run dev
npm run build
```
النشر على GitHub Pages تلقائي عبر `.github/workflows/deploy.yml` عند الدفع إلى فرع `main`
(فعّل: Settings → Pages → Source: GitHub Actions).

---
# ملاحظات المشروع الأصلية

A phone-first, code-based 3D Android farming game prototype. No Unity, Unreal, GDevelop, or other game engine is used. Three.js is a 3D rendering library; the game systems are written in TypeScript.

## Current prototype
- 3D scene and third-person follow camera
- Touch movement buttons and drag-to-rotate camera
- Procedural starter farm: ground, boundary, well, 10,000L tank placeholder, palm placeholders
- Starter farmer avatar
- Basic planting interaction and growth placeholder
- Build-house placeholder
- Local save using browser storage
- Optional Supabase schema for future cloud saves

This is a starter scaffold, **not a finished realistic game**. Models, animations, real farming rules, water/pump simulation, collision, sound, Arabic localization, optimized assets, and full Android testing remain to be implemented.

## Work from an Android phone
1. Create a GitHub repository named `iraqi-farm-life`.
2. Upload this project ZIP and extract it into the repository, or upload the files.
3. Open a cloud coding workspace that supports Node.js and terminal (for example GitHub Codespaces, if enabled for your account) or use a cloud coding agent.
4. In the terminal:
   ```bash
   npm install
   npm run dev -- --host 0.0.0.0
   ```
5. Build:
   ```bash
   npm run build
   ```
6. Add Android platform in a cloud environment with Android SDK:
   ```bash
   npx cap add android
   npx cap sync android
   ```
7. Build a signed Android App Bundle (AAB) using Android Gradle tooling in a cloud build environment. Do not commit signing passwords or keystore files.

## Architecture
- `src/main.ts`: application bootstrap, input, camera, HUD, actions
- `src/world.ts`: farm scene and environment
- `src/player.ts`: farmer character placeholder
- `src/systems/farm.ts`: planting and growth prototype
- `src/systems/save.ts`: offline save
- `supabase/schema.sql`: optional cloud save tables and row-level security

## Important next development milestones
1. Proper player controller, collision, slopes, animation, and camera obstruction.
2. Realistic modular house construction stages and interior.
3. Well depth, pump, pipes, valves, tank capacity, water consumption and irrigation network.
4. Date palm varieties, citrus and fruit tree lifecycle, seasons, pollination, pests, fertilizer and harvest.
5. Land purchase and placement grid.
6. Inventory, shop, Iraqi dinar economy, crop selling and vehicle tools.
7. Weather/day-night cycle and performance tiers for low/mid Android phones.
8. Offline-first account sync with conflict handling.
9. Accessibility, save migration, QA, Android packaging and Play Store compliance.

## Device performance
Start with low polygon counts, capped pixel ratio, instanced repeated trees, baked lighting, compressed textures (KTX2), and chunk-based loading. Avoid loading a whole large open world at once.

## تحديث الواقعية (الأشجار / الحمضيات / الفواكه / الخضار / الورد)
- تنعيم إضاءة الأوراق (normals شعاعية من مركز التاج) فتظهر الشجرة كتلة مجسّمة ناعمة بدل أوجه حادة.
- أوراق مطوية بانحناء عند الطرف + تظليل سفلي أغمق (AO) + أوراق مصفرّة قليلة.
- لحاء بأخاديد طولية وتفاوت لون وجذوع أكثر كثافة.
- شفافية الأوراق والبتلات (ضوء ينفذ منها) تخفت تلقائياً بالليل.
- ثمار وخضروات لامعة بطبقة شمعية (clearcoat).
- (ظل التلامس أُلغي لتخفيف الحمل على المتصفح)
- أوراق الأشجار والحمضيات والفواكه صارت كروت بنسيج حقيقي (شكل بيضوي + عرق وسطي + عروق جانبية + حافة ناعمة) بدل المثلثات.

## بناء APK للهاتف
ارفع المشروع على GitHub، ثم: Actions ← Build Android APK ← Run workflow. بعد ما ينتهي (5–10 دقائق) نزّل الملف من Artifacts (IRAQI-FARM-LIFE-apk) وثبّته على الهاتف.


## الأصدقاء والمراسلة (دردشة عامة + أصدقاء + رسائل خاصة)
زر 👥 بجنب المتجر (وبالقائمة ☰). فيه: 🌍 دردشة عامة لكل اللاعبين · 👥 أصدقائي ومراسلة خاصة · ➕ بحث بالـ ID وطلبات الصداقة.
اللاعب ما يحتاج تسجيل: ينفتح له حساب تلقائي وياخذ ID من 8 أرقام.

**خطوات التفعيل (مرة وحدة):**
1. سوّ مشروع مجاني على supabase.com.
2. Authentication ← Sign In / Providers ← فعّل **Allow anonymous sign-ins**.
3. SQL Editor ← الصق محتوى `supabase/social.sql` ← Run.
4. Project Settings ← API ← انسخ **Project URL** و **anon/publishable key** والصقهم بملف `src/systems/social-config.ts` (`MY_URL` و `MY_KEY`).
5. ارفع التعديلات لـ GitHub وانتظر النشر.

ملاحظة: الحساب محفوظ بمتصفح اللاعب؛ إذا مسح بيانات الموقع يضيع الـ ID ويحصل على ID جديد.

## زيارة مزارع اللاعبين 🌾
- من الدردشة العامة: اضغط على **اسم** أو **صورة** أي لاعب ← تنفتح مزرعته بوضع المشاهدة (كاميرا فقط، بدون ما تلمس شي).
- حرّك العصا للتجول فوق المزرعة، اسحب بالإصبع للدوران، وزر 🔍 للتقريب والتبعيد.
- من الشريط الفوقاني تكدر ترسل **طلب صداقة** أو تقبل طلبه، و«✕ خروج» يرجعك لمزرعتك (تقدمك ما يتأثر).
- **خطوة لازمة مرة وحدة:** شغّل ملف `supabase/visit.sql` بـ Supabase → SQL Editor.
- المزرعة تنرفع تلقائياً (شكلها فقط، بدون فلوس أو جواهر أو مخزون) كل دقيقتين وعند الخروج من اللعبة، وفقط للاعب اللي فتح الدردشة مرة.
