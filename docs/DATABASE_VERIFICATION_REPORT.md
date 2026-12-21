> Historical snapshot: any root-directory `db reset` instructions below are superseded. Use [SETUP_SUPABASE.md](./SETUP_SUPABASE.md), which resets only a marked disposable temporary project.

# تقرير التحقق التشغيلي من قاعدة البيانات

**تاريخ الفحص:** 9 نوفمبر 2026  
**الحالة:** تعذّر تشغيل Supabase المحلي من بيئة تنفيذ المستودع؛ لم تُنفذ migrations أو pgTAP أو Storage HTTP.  
**قرار الجاهزية:** قاعدة البيانات وRLS غير معتمدتين بعد للانتقال إلى Authentication.

## نطاق الفحص

راجعت تعليمات الإعداد، هذا التقرير السابق، توثيق المخطط والأمن والتخزين، ملف migration، seed، وملفات اختبارات `supabase/tests`. فحصت أيضًا حالة Git قبل التشغيل. توجد تعديلات سابقة في المستودع؛ لم أحذفها أو أرجعها. تغييرات `package.json` و`package-lock.json` الموجودة قبل هذا الفحص هي اعتمادات MediaPipe واختبارات Node من مراحل سابقة، ولم أضف اعتماد Supabase CLI إليهما.

## البيئة وسبب التوقف

| الأداة/الفحص | النتيجة الفعلية |
| --- | --- |
| Docker CLI | غير متاح في جلسة PowerShell (`docker` غير معروف، و`where.exe docker` لم يجد مسارًا). لم توجد الملفات التنفيذية في مسارات Docker Desktop المعتادة التي فُحصت. |
| Docker Engine / Compose | لم يمكن التحقق منهما من هذه الجلسة؛ لم يُنفذ `docker info` أو `docker compose version` بنجاح. |
| WSL | `wsl.exe --status` أعاد خطأ `Wsl/EnumerateDistros/Service/E_ACCESSDENIED`. لم أحاول تجاوز صلاحيات Windows أو تغيير إعدادات النظام. |
| Supabase CLI عبر `npx` | لم يمكن التحقق من الإصدار. استدعاء `npx.cmd --yes supabase@latest --version` بقي بلا خرج قابل للتحقق، وأوقفته. محاولة ثانية خارج العزل لم تُرجع إصدارًا أو نتيجة صالحة. |
| PostgreSQL / `psql` / pgTAP | لم يمكن فحصها أو تشغيلها؛ لا توجد جلسة قاعدة بيانات محلية متاحة من هذه البيئة. |
| حالة محلية للمشروع | لا توجد عناصر `.supabase` أو `supabase/.temp` ظاهرة في مسار المشروع، ولم يظهر Docker CLI لقراءة الحاويات أو الأحجام. لذلك لم أستطع إثبات عزل مكدس Docker أو خلوه من بيانات مهمة. |

هذا عائق في بيئة التنفيذ خارج ملفات المشروع. وبناءً عليه **لم أشغّل** `supabase start` أو `db reset` أو أي أمر قاعدة بيانات. لم أستخدم مشروعًا مستضافًا أو بيانات اعتماد حقيقية. راجعت migration وseed قبل هذا القرار؛ الـseed ثابت المفاتيح ويستخدم `ON CONFLICT` لتجنب تكرار سجلات المصدر، لكنه لا يجعل ملف migration نفسه قابلًا لإعادة التنفيذ يدويًا؛ CLI يسجل تطبيق migration. لم تُختبر هذه الخصائص على PostgreSQL فعلي.

## SQL وpgTAP

لا توجد migrations مطبقة، ولا seed مطبق، ولا فحص schema lint، ولا replay migration، ولا اختبارات PostgreSQL نُفذت في هذه الجولة.

| الملف | المخطط | المنفذ | الناجح |
| --- | ---: | ---: | ---: |
| `schema_contract.test.sql` | 12 | 0 | 0 |
| `seed_contract.test.sql` | 12 | 0 | 0 |
| `rls_behavior.test.sql` | 60 | 0 | 0 |
| **الإجمالي** | **84** | **0** | **0** |

الأرقام المخططة هي عدد assertions في `plan(...)`، وليست نتائج نجاح. لم تُختبر سلوكيات الأدوار أو JWT أو RPC أو السياسات فعليًا. لم يظهر خطأ SQL تشغيلي يمكن إصلاحه؛ لا أدّعي سلامة SQL أو RLS بناءً على الفحص النصي.

## Storage

لم يُنفذ اختبار رفع أو تنزيل HTTP. اختبارات `rls_behavior.test.sql` تتضمن حالات SQL لسياسات `storage.objects` وmetadata، لكن لم تُشغّل، كما أنها لا تنقل bytes عبر Storage HTTP. النتيجة التشغيلية لـStorage: **غير مختبرة**.

## فحوص المشروع التي نُفذت

- `npm.cmd run test`: **نجح، 130/130**.
- `npm.cmd run build`: **نجح**، وأنشأ حزمة Vite للإنتاج.
- `npm.cmd run lint`: **نجح**.

هذه اختبارات المشروع الأمامية وعقود نصية للمخطط؛ لا تقوم مقام PostgreSQL أو pgTAP أو Storage API.

## أخطاء وإصلاحات

- لم يُصلح أي SQL أو RLS في هذه الجولة؛ لم تتوفر قاعدة فعلية لتحديد عيب تشغيلي مؤكد.
- لا توجد أخطاء اختبار قاعدة بيانات مسجلة، لأن الاختبارات لم تبدأ.
- تعذر الوصول إلى Docker وWSL ونتيجة npx موثوقة من جلسة التنفيذ الحالية.

## الخطوة اللازمة لاستكمال التحقق

على جلسة PowerShell في Windows التي ترى Docker Desktop فعلًا، شغّل من جذر المستودع بعد التأكد من أن مكدس المشروع محلي ومخصص للاختبار فقط ولا يحتوي بيانات مهمة:

```powershell
docker info
docker compose version
npx --yes supabase@latest --version
npx --yes supabase@latest start
npx --yes supabase@latest db reset
npx --yes supabase@latest db lint
npx --yes supabase@latest db query --file supabase/seed.sql
npx --yes supabase@latest test db
npx --yes supabase@latest migration up
npx --yes supabase@latest migration up
npx --yes supabase@latest test db
```

لا تضف `--remote` أو `--db-url`، ولا تربط المستودع بمشروع مستضاف. افحص مخرجات CLI للتأكد من أن الهدف هو المكدس المحلي قبل أوامر قاعدة البيانات. إذا لم يظهر `docker` في تلك الجلسة أيضًا، يلزم إصلاح إتاحة Docker Desktop/WSL لتلك الجلسة بواسطة مالك الجهاز؛ لم أغيّر PATH أو إعدادات Windows. بعد نجاح pgTAP يمكن تنفيذ Storage upload/download عبر HTTP بهويات اختبار محلية مؤقتة، ثم حذف البيئة المحلية الاختبارية عند الانتهاء.

## المخاطر المتبقية والقرار

ما زالت صحة تنفيذ migration، إنشاء القيود والعلاقات والـfunctions والـtriggers، RLS لكل دور، سلوك seed وإعادة تطبيقه، وفحص Storage HTTP غير محسومة. اختبارات الواجهة الناجحة لا تخفف هذه المخاطر.

**القرار: غير جاهزة للانتقال إلى Authentication حتى تُنفذ الاختبارات المحلية الـ84، ويُشغّل schema lint وseed/replay، ويكتمل اختبار Storage HTTP أو يوثق تعذره بسبب فني محدد.**
