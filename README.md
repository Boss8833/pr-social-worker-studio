# PR.social Worker Studio

لوحة تحكم وتشغيل متكاملة لواجهة **PR.social Worker API** (`https://api.pr.social/api/v1`) مبنية بـ React + TypeScript + Tailwind CSS و Express.

## المزايا

- **تشغيل البوت بالوضع الدفعي (Batch Mode)**: جلب حتى 200 طلب عبر `POST /getOrders`، تتبع مهلة الـ 10 دقائق لكل مهمة، احترام فترات الانتظار `retry_after` عند `empty` و `flood` و `HTTP 429`، وإرسال تقارير التسوية عبر `POST /report` (حتى 500 نتيجة في الاستدعاء الواحد).
- **دعم Webhook خارجي اختياري**: إرسال الدفعات المستلمة إلى منفّذ HTTPS خاص بك وتسوية الطلبات المكتملة تلقائيًا.
- **إدارة أسطول الحسابات**: استعراض الحسابات (`GET /accounts`)، ربط حتى 1,000 حساب في الاستدعاء الواحد (`POST /accounts/add`)، وفك الارتباط (`POST /accounts/unlink`).
- **استكشاف الخدمات**: عرض الخدمات المفتوحة والأسعار والفاصل الزمني (`delay`) وحجم العمل عبر `GET /services`.
- **الوضع الفردي**: اختبار `GET /getOrder` و `GET /check` و `GET /ignore` و `GET /cancel` مع عارض استجابة JSON فوري.
- **تصدير كود البوت**: توليد وتنزيل سكربتات Python و Node.js جاهزة للتشغيل، مع مرجع رموز الأخطاء وقواعد تجنب الحظر.

## التشغيل المحلي

```bash
npm install
cp .env.example .env
# ضع مفتاح PR_SOCIAL_API_TOKEN اختياريًا في .env أو أدخله من واجهة التطبيق
npm run dev
```

للإنتاج:

```bash
npm run build
npm start
```
