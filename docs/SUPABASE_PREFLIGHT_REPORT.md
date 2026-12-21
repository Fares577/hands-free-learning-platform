> Historical snapshot: any root-directory database commands below are superseded. Use [SETUP_SUPABASE.md](./SETUP_SUPABASE.md), which runs database operations only in a marked disposable temporary project.

# تقرير الفحص التمهيدي لـ Supabase

**التاريخ:** 9 نوفمبر 2026  
**النطاق:** فحص فقط؛ لم أشغّل `supabase start` أو `db reset` أو migrations.

## الحالة

**الجاهزية: جزئية، ولا أوصي ببدء التشغيل أو reset من جلسة التنفيذ الحالية.**

راجعت وثائق الإعداد والتحقق والمخطط والأمن والتخزين، و`supabase/config.toml` وملف migration وseed واختبارات SQL. يوجد migration واحد مرتب زمنيًا: `20261109000000_initial_learning_schema.sql`. إعداد seed يشير إلى `./seed.sql`، وملفات الاختبارات الثلاثة موجودة.

## الإعداد المحلي ومخاطر البيانات

- `project_id = "hands-free-learning-platform"`، وواجهة API مفعلة محليًا على الإعداد الافتراضي، وقاعدة البيانات على المنفذ `54322`. مخطط API المكشوف هو `public` و`graphql_public`؛ مخطط `private` غير مكشوف.
- لم أجد في `supabase/` مرجع مشروع مستضاف أو database URL أو مفاتيح إنتاج. لا توجد `.supabase/` أو `supabase/.temp/project-ref` تشير إلى مشروع مرتبط. لا تضف `--linked` أو `--remote` أو `--db-url` في التحقق المحلي.
- أكد المستخدم أن Docker Engine وWSL2 يعملان، لكن جلسة PowerShell المتاحة لهذا الفحص لا تتعرف على `docker`، ولا تتوفر فيها معلومات الحاويات أو الأحجام. لذلك لا أستطيع استبعاد وجود قاعدة محلية قائمة أو بيانات مهمة داخل Docker.
- **`db reset` ليس آمنًا بعد في الوضع المرئي هنا.** الأمر يعيد إنشاء قاعدة المشروع المحلية ويمحو بياناتها. إعدادات المستودع لا تشير إلى الإنتاج، لكن لم يمكن التحقق من أن قاعدة Docker المحلية فارغة أو قابلة للإتلاف. لا تنفذه حتى ترى مكدس `hands-free-learning-platform` وتؤكد أن بياناته غير مهمة أو محفوظة بنسخة احتياطية.

## CLI وملفات الاعتماد

- مجلد `supabase/.temp/cli-latest` يحتوي `v3.1.0`، بما يتفق مع الإصدار الذي أبلغ عنه المستخدم. أمر `npx.cmd` الذي جربته لم يُرجع إصدارًا في جلسة التنفيذ الحالية، لذلك أسجل تحقق الإصدار هنا باعتباره **معلومة مقدمة من المستخدم** لا نتيجة ناجحة من جلستي.
- استخدام `npx.cmd --yes supabase@3.1.0 ...` لا يضيف اعتمادًا دائمًا إلى `package.json` أو `package-lock.json`. لم يتغير diff هذين الملفين من فحص CLI؛ التعديلات الظاهرة فيهما موجودة من مراحل سابقة. ظهر marker مؤقت `supabase/.temp/cli-latest` فقط، ولا يحتوي مرجع مشروع أو سرًا.

## ترتيب migration وseed وpgTAP

- ترتيب migration سليم لوجود ملف واحد بالبادئة الزمنية `20261109000000`.
- seed يطابق الجداول والمفاتيح المقصودة في المخطط، ويستخدم مفاتيح demo ثابتة و`ON CONFLICT` لتجنب تكرار سجلات المصدر عند تكراره. بياناته تعليمية تجريبية ولا تنشئ مستخدمي Auth أو مدراء.
- خطط pgTAP تطابق عدد assertions المحسوب نصيًا، وكل ملف ينهي بـ`finish()` و`rollback`:

| الملف | assertions المخططة | assertions الموجودة | الحالة |
| --- | ---: | ---: | --- |
| `schema_contract.test.sql` | 12 | 12 | متطابق نصيًا؛ لم يُشغّل |
| `seed_contract.test.sql` | 12 | 12 | متطابق نصيًا؛ لم يُشغّل |
| `rls_behavior.test.sql` | 60 | 60 | متطابق نصيًا؛ لم يُشغّل |
| **الإجمالي** | **84** | **84** | لم يُنفذ أي assertion على PostgreSQL |

هذه مراجعة بنيوية فقط، وليست إثباتًا لصحة SQL runtime أو RLS. اختبارات Storage الحالية تختبر صفوف `storage.objects` عبر SQL ولا تختبر رفع أو تنزيل bytes عبر HTTP.

## فحوص المشروع

- `npm.cmd run test`: نجح، **130/130**.
- `npm.cmd run build`: نجح.
- `npm.cmd run lint`: نجح.

لم أعدّل SQL أو سياسات أمنية. لم أرجع أو أحذف أي تعديلات موجودة في Git. حالة المستودع تحتوي تغييرات سابقة غير ملتزم بها وملفات جديدة؛ يجب الحفاظ عليها.

## أوامر المرحلة التالية

شغّلها في PowerShell الذي يرى Docker، من جذر المشروع. افحص حالة الحاويات والأحجام قبل reset، ولا تستخدم أوامر remote:

```powershell
docker info
docker compose version
docker ps -a --filter "name=supabase"
docker volume ls
npx.cmd --yes supabase@3.1.0 --version
npx.cmd --yes supabase@3.1.0 start
npx.cmd --yes supabase@3.1.0 status
```

بعد مراجعة `status` ومطابقة المكدس مع هذا المشروع، والتأكد أن بيانات قاعدته المحلية غير مهمة أو محفوظة:

```powershell
npx.cmd --yes supabase@3.1.0 db reset
npx.cmd --yes supabase@3.1.0 db lint
npx.cmd --yes supabase@3.1.0 db query --file supabase/seed.sql
npx.cmd --yes supabase@3.1.0 test db
npx.cmd --yes supabase@3.1.0 migration up
npx.cmd --yes supabase@3.1.0 migration up
npx.cmd --yes supabase@3.1.0 test db
```

لا تنفذ reset إذا أظهرت الحاويات أو الأحجام بيانات غير معروفة. بعد نجاح pgTAP، اختبر رفع/تنزيل ملف مؤقت عبر Storage HTTP باستخدام هوية اختبار محلية، ثم وثّق النتيجة قبل اعتماد الجاهزية.
