# Dream Server API

تشغيل محلي:

```bash
npm start
# http://localhost:8000
npm run test:server
```

الخادم يخدم الواجهة الحالية وAPI من نفس الأصل. قاعدة التطوير SQLite في `server/data/dream.sqlite` افتراضياً، ويمكن تغييرها بـ`DREAM_DB_PATH`. للإنتاج يجب نقل طبقة البيانات إلى PostgreSQL واستضافة HTTPS؛ SQLite هنا بداية محلية حقيقية، لا ادعاء توسع إنتاجي.

المصادقة: `Authorization: Bearer <token>` أو Cookie HttpOnly تصدر عند التسجيل/الدخول. كلمات سر المستخدمين والغرف مجزأة بـscrypt، وتوكنات الجلسة محفوظة مجزأة.

## المسارات

- `GET /api/health`
- `POST /api/auth/register` `{email,password,displayName,avatarUrl?,bio?}`
- `POST /api/auth/login` `{email,password}`
- `POST /api/auth/logout`
- `GET|PATCH /api/me`
- `GET /api/users/:id`
- `GET|POST /api/users/:id/messages` — خاص حقيقي مع قراءة وإشعار SSE.
- `GET /api/voice-config` — وضع mesh/LiveKit وICE servers من البيئة.
- `POST|DELETE /api/users/:id/follow`
- `GET /api/wallet`
- `GET /api/gifts`
- `GET /api/notifications`, `POST /api/notifications/read`
- `GET /api/events` — SSE للأحداث والإشعارات وإشارات WebRTC.
- `GET|POST /api/rooms`
- `GET|PATCH|DELETE /api/rooms/:id`
- `POST /api/rooms/:id/join|leave|heartbeat|close|reopen|transfer-owner|supervisors|move-user`
- `POST /api/rooms/:id/seats/:seatNo/sit|move|leave|lock|unlock`
- `POST /api/rooms/:id/mic-state` `{state:"off|on|muted"}`
- `POST /api/rooms/:id/mic-requests`
- `POST /api/rooms/:id/mic-requests/:requestId/accept|reject|cancel`
- `POST /api/rooms/:id/remove-seat|seat-ban|seat-unban|admin-mute|kick|ban|unban` `{userId,reason?}`
- `GET|POST /api/rooms/:id/messages`
- `POST /api/rooms/:id/messages/:messageId/delete`
- `POST /api/rooms/:id/gifts` `{giftId,recipientId|all:true,idempotencyKey}`
- `POST /api/rooms/:id/signal` `{toUserId,type:"offer|answer|ice|hangup",payload}`
- `POST /api/rooms/:id/voice-token`
- `GET /api/rooms/:id/audit` للمالك/المشرف.
- `GET|POST /api/rooms/:id/reports`, `POST /api/rooms/:id/reports/:reportId/review`

## الصوت

عميل الواجهة ينفذ WebRTC mesh عبر `signal` للتجربة والغرف الصغيرة: نشر فقط عند الجلوس وعدم الكتم، استقبال ومؤشر تحدث وكتم محلي/عام وإعادة اتصال. إعداد ICE:
`DREAM_STUN_URLS` و`DREAM_TURN_URLS` و`DREAM_TURN_USERNAME` و`DREAM_TURN_CREDENTIAL`.
للغرف الكبيرة/الإنتاج استخدم SFU مثل LiveKit وTURN واستضافة ومفاتيح حقيقية:

```bash
LIVEKIT_URL=wss://...
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
npm start
```

عندها يتصل العميل بـLiveKit ويصدر `voice-token` JWT بصلاحية نشر فقط لمن يجلس في مقعد وغير مكتوم إدارياً. بدونها يعمل mesh، ويعيد `voice-token` وحده `501 sfu_not_configured` بصراحة.

## حدود المرحلة

- الواجهة مرتبطة بالسيرفر في وضع السيرفر؛ الوضع المحلي منفصل عند فتح الملف منفرداً. عملات الألعاب محلية منفصلة عن محفظة الهدايا.
- لا Push خارجي ولا تخزين صور ولا مدفوعات حقيقية بعد.
- منحة الترحيب 10,000 عملة افتراضية مسجلة في ledger. `dev-grant` معطل إلا عند `DREAM_ALLOW_DEV_GRANTS=1` للتطوير فقط.
