# Dream — النشر والتشغيل

هذه الوثيقة تصف كيف يُشغَّل ما هو موجود فعلاً اليوم، وما الذي ينقص قبل
إنتاج حقيقي. لا شيء هنا يحوّل المكونات غير المنفذة إلى منفذة بمجرد
ضبط متغير بيئة.

## الحالة الحالية بصدق

| المكوّن | الحالة اليوم |
|---|---|
| خادم Node (`server/app.js`) يخدم الواجهة وAPI وSSE من نفس الأصل | يعمل محلياً |
| قاعدة البيانات | **SQLite** (`node:sqlite` المدمجة) للتطوير — ليست PostgreSQL |
| حسابات/جلسات/غرف/مقاعد/صلاحيات/دردشة/هدايا/محفظة ledger | على الخادم، باختبارات `npm run test:server` |
| الصوت الجماعي | إشارات WebRTC فقط + إصدار توكن LiveKit عند تهيئته؛ الوسائط نفسها تحتاج SFU ‏(LiveKit) وTURN واستضافة |
| PostgreSQL | **غير موصول** — خدمة Compose اختيارية للتحضير فقط |
| Push خارجي، تخزين صور، مدفوعات | **غير منفذة** — خطوات خارجية أدناه |
| التوسع الأفقي (أكثر من نسخة app) | غير ممكن اليوم: SQLite وحالة SSE/rate-limit في ذاكرة العملية |

## التشغيل المباشر (تطوير/تجربة)

المتطلبات: Node حديث يدعم `node:sqlite` (طُوّر واختُبر على Node 24؛
لا توجد تبعيات npm اليوم فلا حاجة لـ `npm install`).

```bash
npm start
# Dream server: http://localhost:8000
curl http://localhost:8000/api/health
npm run test:server
```

`npm start` يشغّل `node server/app.js` كما في `package.json`.
الخادم يستمع على كل الواجهات بالمنفذ المطلوب.

### متغيرات البيئة التي يقرأها الخادم فعلاً

القائمة الكاملة المُعلَّقة في `.env.example`. الخلاصة:

- `PORT` — منفذ HTTP، الافتراضي `8000`.
- `DREAM_DB_PATH` — مسار ملف SQLite، الافتراضي `server/data/dream.sqlite`.
  **أبقِه داخل `server/data/` أو خارج جذر المشروع تماماً**. الخادم يخدم
  قائمة ملفات عامة محددة فقط ويحجب `.env` وكود السيرفر، لكن الأسرار
  وقاعدة البيانات لا مكان لها في الجذر؛ صدِّر المتغيرات في الجلسة أو
  استخدم `EnvironmentFile` خارج الجذر (systemd) أو Docker.
- `DREAM_ALLOW_DEV_GRANTS` — `1` للتطوير المحلي فقط، و`0`/غيابه في أي نشر.
- `DREAM_COOKIE_SECURE=1` — يضيف `Secure` لCookie الجلسة (تُضاف أيضاً
  عند `X-Forwarded-Proto: https`).
- `DREAM_STUN_URLS` و`DREAM_TURN_URLS/USERNAME/CREDENTIAL` — ICE لعميل
  WebRTC mesh؛ TURN يحتاج الثلاثة معاً.
- `LIVEKIT_URL` + `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` — الثلاثة معاً
  لتفعيل LiveKit SFU؛ غيابها يبقي mesh للتجربة/الغرف الصغيرة.

مثال:

```bash
PORT=8080 DREAM_DB_PATH=/var/lib/dream/dream.sqlite npm start
```

## Docker

```bash
docker build -t dream-app:local .
docker run --rm -p 127.0.0.1:8000:8000 -v dream-data:/data dream-app:local
```

الصورة تضبط `PORT=8000` و`DREAM_DB_PATH=/data/dream.sqlite` وتعمل
بمستخدم `node` غير الجذر، وفيها `HEALTHCHECK` على `/api/health`.
`.dockerignore` يستبعد `.env` وقواعد SQLite المحلية و`.git` من الصورة.

### Docker Compose

```bash
cp .env.example .env   # ثم املأ ما تحتاجه فقط؛ لا ترفع .env إلى Git
docker compose up -d --build        # app فقط (الافتراضي)
docker compose logs -f app
curl http://127.0.0.1:8000/api/health
docker compose down                 # إيقاف؛ البيانات تبقى في volume
```

- يتطلب Docker Compose حديثاً (صيغة `env_file` الاختيارية
  `required: false` تحتاج Compose v2.24 فأحدث).
- منفذ app مربوط بـ `127.0.0.1:8000` عمداً: النشر العام عبر Reverse
  Proxy بـ HTTPS على نفس الخادم (أدناه)، لا بتعريض HTTP مباشرة.
- بيانات SQLite في volume باسم `dream-data` على `/data`. حذف الـ volume
  (`docker compose down -v`) يحذف القاعدة — خذ نسخة احتياطية أولاً.
- خدمات اختيارية بـ profiles، لا تعمل افتراضياً:
  - `--profile postgres`: PostgreSQL 16 على `127.0.0.1:5432` للتحضير
    للترحيل فقط؛ **التطبيق لا يتصل بها اليوم**. غيّر
    `POSTGRES_PASSWORD` في `.env` قبل تشغيلها.
  - `--profile livekit`: خادم LiveKit مستضاف ذاتياً (انظر قسم الصوت).
  - `--profile turn`: coturn مستضاف ذاتياً (انظر قسم الصوت).

## HTTPS وReverse Proxy

الميكروفون وWebRTC في المتصفح يتطلبان سياقاً آمناً (HTTPS أو
localhost)، وكلمات السر والجلسات لا تسافر على HTTP عام. الخادم نفسه
يتكلم HTTP فقط؛ إنهاء TLS يكون في Reverse Proxy أمامه على نفس الخادم
أو خدمة استضافة توفر HTTPS. نقاط يجب مراعاتها أياً كان الـ proxy:

- مرّر الطلبات إلى `127.0.0.1:8000` مع ترويسات `Host` و`X-Forwarded-*`.
- مسار الأحداث `/api/events` هو SSE طويل العمر: عطّل التخزين المؤقت
  للاستجابة وارفع مهلة القراءة، وإلا تأخرت الأحداث أو انقطعت.
- حدّد حجم جسم الطلب ومهلات معقولة، وفعّل ضغطاً للملفات الثابتة إن أردت.
- Cookie الجلسة `HttpOnly; SameSite=Lax`، ويُضاف `Secure` عند
  `DREAM_COOKIE_SECURE=1` أو وصول `X-Forwarded-Proto: https` من proxy موثوق.

مثال Caddy (شهادات تلقائية):

```caddyfile
dream.example.com {
    reverse_proxy 127.0.0.1:8000 {
        flush_interval -1
    }
}
```

مثال nginx (مختصر؛ الشهادة عبر certbot أو ما يعادله):

```nginx
server {
    listen 443 ssl;
    server_name dream.example.com;
    # ssl_certificate ...; ssl_certificate_key ...;

    location /api/events {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_read_timeout 1h;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## الصوت: LiveKit وTURN/STUN

ما يفعله الخادم اليوم: نقل إشارات WebRTC بين الأعضاء (`signal`) وإصدار
JWT لLiveKit من `POST /api/rooms/:id/voice-token` لمن يجلس في مقعد وغير
مكتوم إدارياً، عند ضبط `LIVEKIT_URL/API_KEY/API_SECRET`. نقل الصوت
الفعلي بين مستخدمين يحتاج بنية وسائط خارج هذا الخادم:

### الخيار الأسهل: LiveKit Cloud

1. أنشئ مشروعاً في LiveKit Cloud واحصل على URL ‏(`wss://...`) والمفتاح والسر.
2. ضع الثلاثة في بيئة التشغيل (`.env` لـ Compose، أو لوحة الاستضافة).
3. أعد تشغيل app وتحقق: `curl .../api/health` يعرض
   `"voice":"livekit-token-ready"`.
4. يبقى ربط عميل LiveKit في الواجهة خطوة كود واجهة؛ التوكن وحده لا
   ينقل صوتاً.

### الاستضافة الذاتية: LiveKit + coturn

خدمتا `livekit` و`coturn` في Compose بداية تشغيل، لا إعداد إنتاج
مكتمل. قبل الاعتماد عليهما:

- املأ `LIVEKIT_API_KEY/SECRET` في `.env` (نفس القيم تصل app وLiveKit)،
  واجعل `LIVEKIT_URL` عنوان `wss://` عاماً (نطاق فرعي عبر Reverse Proxy
  إلى منفذ LiveKit ‏7880). ثبّت وسم صورة محدداً بدل `latest`.
- افتح في الجدار الناري: LiveKit ‏7880/TCP، ‏7881/TCP، ‏7882/UDP.
  خلف NAT قد يحتاج LiveKit خيار `--node-ip` بعنوان الخادم العام.
- ‏STUN وحده لا يكفي لمستخدمين خلف NAT مقيّد؛ يلزم TURN. إما TURN
  المدمج في LiveKit (يحتاج ملف إعداد LiveKit ونطاقاً وشهادة TLS —
  غير مهيأ في Compose الحالي)، أو coturn منفصل:
  - املأ `TURN_REALM` (نطاقك) و`TURN_USERNAME/CREDENTIAL` في `.env`،
    واملأ `DREAM_TURN_URLS/USERNAME/CREDENTIAL` بنفس البيانات ليمررها
    السيرفر لعميل mesh عبر `/api/voice-config`.
  - افتح 3478/UDP+TCP ومدى relay ‏49152–65535/UDP. خدمة coturn تعمل
    بـ `network_mode: host` (Linux) لأنها تفتح منافذ relay كثيرة.
  - خلف NAT أضف `--external-ip=<العنوان العام>` لأمر coturn في Compose.
  - ‏TURN عبر TLS ‏(5349) يحتاج شهادة ونطاقاً وإعداداً إضافياً.
- عميل mesh يقرأ ICE من `/api/voice-config`. مع LiveKit يبقى TURN
  المدمج/الخارجي جزءاً من إعداد LiveKit والشبكة؛ ضبط المتغيرات وحده
  لا يغني عن فتح المنافذ واختبار جهازين حقيقيين.

## PostgreSQL: ترحيل مطلوب قبل الإنتاج

الحالي SQLite بملف واحد واتصال متزامن (`DatabaseSync`) داخل عملية
واحدة. هذا مناسب للتطوير وتجربة صغيرة على خادم واحد، ولا يدّعي أحد
أنه PostgreSQL أو أنه يتوسع. قبل إنتاج حقيقي (مستخدمون فعليون، أكثر
من نسخة app، نسخ احتياطي مُدار) يلزم ترحيل كود، لا مجرد تشغيل خدمة
PostgreSQL:

1. استبدال طبقة البيانات: عميل PostgreSQL غير متزامن (pool) بدل
   `DatabaseSync`، وتحويل الاستعلامات المتزامنة في `server/app.js`
   إلى `async/await`، وعلامات `?` إلى `$1, $2...`.
2. ترجمة المخطط: أنواع PostgreSQL، وبديل `COLLATE NOCASE` لفرادة
   البريد (مثل فهرس على `lower(email)` أو `citext`)، وقيم boolean
   بدل 0/1، وقيود فرادة تفرض idempotency الهدايا/المحفظة على مستوى
   القاعدة، ومعاملات `BEGIN/COMMIT` صريحة للعمليات الذرية.
3. أداة ترحيل مخطط مرقّمة (migrations) تُشغَّل عند النشر، وسكربت نقل
   بيانات من ملف SQLite الحالي مع تحقق من العدد والـ ledger.
4. عندها فقط يصبح `DATABASE_URL` متغيراً حقيقياً (موثق كقادم في
   `.env.example`)، وتُدار القاعدة كخدمة مُدارة أو خادم مخصص مع
   نسخ احتياطي وPITR.
5. التوسع الأفقي يحتاج إضافة إلى ذلك وسيط أحداث مشتركاً (مثل Redis
   pub/sub) لاتصالات SSE وrate-limit، لأن حالتهما اليوم في ذاكرة
   العملية الواحدة.

حتى يتم ذلك: **نسخة app واحدة فقط**، وقاعدة على قرص دائم واحد.

## النسخ الاحتياطي والاستعادة

### اليوم (SQLite)

- القاعدة تعمل بوضع WAL؛ نسخ ملف `.sqlite` وحده أثناء التشغيل قد
  يفوّت بيانات في `-wal`. استخدم نسخاً متسقاً: إيقاف app ثم نسخ
  الملفات الثلاثة (`.sqlite` و`-wal` و`-shm`)، أو أداة SQLite:
  `sqlite3 /data/dream.sqlite ".backup /backup/dream-$(date +%F).sqlite"`
  (داخل الحاوية/الخادم حيث تتوفر الأداة)، أو `VACUUM INTO`.
- مع Compose: انسخ من volume ‏`dream-data` أو شغّل أمر النسخ داخل
  حاوية مؤقتة تصل الـ volume نفسه. احتفظ بنسخ خارج الخادم نفسه
  (تخزين كائنات/خادم آخر) وبجدول احتفاظ (يومي/أسبوعي).
- اختبر الاستعادة دورياً على بيئة منفصلة: نسخة لم تُجرَّب استعادتها
  ليست نسخة احتياطية موثوقة. الاستعادة = إيقاف app، وضع الملف
  المستعاد مكان `DREAM_DB_PATH`، تشغيل، وفحص `/api/health` وتسجيل دخول.

### بعد PostgreSQL

`pg_dump` مجدول و/أو نسخ مُدارة مع PITR من مزود القاعدة، مع اختبار
استعادة بنفس المبدأ.

## المراقبة والسجلات

- `GET /api/health` يعيد حالة الخدمة ونوع القاعدة وحالة تهيئة الصوت؛
  اربطه بفحص uptime خارجي وتنبيه عند الفشل. هو فحص حياة بسيط، لا
  يقيس زمن الاستجابة ولا صحة كل مسار.
- السجلات: الخادم يطبع أخطاء 500 على stderr؛ مع Docker اجمعها بـ
  `docker compose logs` أو نظام تجميع سجلات، وراقب نمو القرص
  (القاعدة + WAL + السجلات) وذاكرة العملية.
- قبل إنتاج أوسع: مقاييس (طلبات/أخطاء/زمن، اتصالات SSE، غرف نشطة)،
  تنبيهات على معدل 5xx وامتلاء القرص وانتهاء شهادة TLS، وتتبع أخطاء
  الواجهة. كلها إضافات خارجية/كود لاحقة، غير موجودة اليوم.

## خطوات خارجية غير منفذة

هذه تحتاج حسابات/مفاتيح من مزودين وخطوات كود؛ متغيراتها في
`.env.example` موثقة كقادمة فقط ولا يقرأها شيء اليوم:

- **Push:** إشعارات داخل التطبيق وSSE موجودة، لكن Push خارج التطبيق
  يحتاج Service Worker واشتراكات Web Push بمفاتيح VAPID للمتصفح،
  و/أو FCM ‏(Android) وAPNs ‏(iOS) لتطبيقات جوال، مع تخزين رموز
  الأجهزة وتنظيف الرموز الميتة.
- **تخزين الصور/الملفات:** `avatarUrl`/صور الغرف اليوم مجرد روابط
  نصية. الرفع الحقيقي يحتاج تخزين كائنات S3-compatible (أو ما يعادله)
  مع روابط موقعة للرفع، تحقق نوع/حجم الصورة، إعادة ترميز/تصغير،
  وCDN للتقديم. لا تخزن ملفات مستخدمين على قرص حاوية app.
- **المدفوعات:** العملات اليوم افتراضية بمنحة ترحيب وledger داخلي،
  بلا شراء حقيقي. أي شراء يحتاج مزود دفع وحساب تاجر، وWebhooks
  موقعة تُسوّى مع الـ ledger (لا ثقة برصيد يرسله العميل)، وسياسات
  استرداد، ومراجعة قانونية لطبيعة الألعاب والعملات في بلدان
  المستخدمين قبل أي مال حقيقي.
- **البريد:** لا إرسال بريد اليوم (لا تأكيد حساب ولا استعادة كلمة سر)؛
  يحتاج مزود بريد ونطاقاً موثقاً (SPF/DKIM) وخطوات كود.

## حدود هذا الإعداد

- خادم واحد ونسخة app واحدة؛ لا توفر عالٍ ولا توسع أفقي.
- SQLite على volume محلي: فقدان الخادم/القرص بلا نسخ خارجية يعني
  فقدان البيانات.
- صور LiveKit/coturn بوسم `latest` في Compose للتجربة؛ ثبّت إصدارات
  محددة وراجع إعداداتهما الأمنية قبل أي اعتماد إنتاجي.
- راجع `docs/production-checklist.md` كبوابة قبل أي نشر عام.
