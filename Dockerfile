# Dream — صورة تشغيل الخادم الحالي (Node + SQLite للتطوير/التجربة).
# لا توجد تبعيات npm في package.json اليوم، فلا حاجة لخطوة npm install.
# node:sqlite المدمجة تتطلب Node حديثاً؛ نثبّت على سلسلة 24.
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=8000 \
    DREAM_DB_PATH=/data/dream.sqlite

WORKDIR /app

# ملفات التطبيق والخادم. .dockerignore يستبعد .env وقواعد البيانات و.git
# حتى لا تدخل أسرار أو بيانات محلية إلى الصورة.
COPY . .

# مجلد البيانات خارج جذر الويب /app، وملكيته لمستخدم node حتى يرثها
# الـ volume المسمى عند أول إنشاء.
RUN mkdir -p /data && chown -R node:node /app /data

USER node

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1 || exit 1

# مكافئ `npm start` (الذي يشغّل node server/app.js) لكن بلا طبقة npm
# كعملية رئيسية، حتى تصل إشارات الإيقاف إلى Node مباشرة.
CMD ["node", "server/app.js"]
