/** Curated command catalog. Definitions stay separate from speech and app side effects. */
export const COMMAND_REGISTRY = [
    { intent: 'home', label: 'الرئيسية', action: 'navigate', phrases: ['افتح الرئيسية', 'روح للرئيسية', 'ارجع للرئيسية', 'عايز الرئيسية', 'افتح الصفحة الرئيسية', 'افتح الرئيسيه', 'روح للرئيسيه', 'ارجع للرئيسيه', 'افتح الصفحه الرئيسيه'] },
    { intent: 'courses', label: 'المقررات الدراسية', action: 'navigate', phrases: ['افتح مقرراتي', 'وريني المقررات', 'عايز أشوف موادي', 'ادخل على المقررات', 'افتح الكورسات', 'روح للمقررات', 'عاوز أشوف موادي'] },
    { intent: 'schedule', label: 'الجدول الدراسي', action: 'navigate', phrases: ['افتح الجدول الدراسي', 'وريني الجدول', 'عندي إيه في الجدول', 'عايز أشوف مواعيدي'] },
    { intent: 'progress', label: 'التقدّم الدراسي', action: 'navigate', phrases: ['افتح تقدمي', 'وريني مستوايا', 'وصلت لفين في الدراسة', 'عايز أشوف تقدمي الدراسي'] },
    { intent: 'control-center', label: 'مركز التحكم', action: 'navigate', phrases: ['افتح مركز التحكم', 'وريني إعدادات التحكم', 'افتح التحكم الصوتي', 'ادخل على إعدادات التحكم'] },
    { intent: 'stop-listening', label: 'إيقاف التحكم الصوتي', action: 'stop-listening', phrases: ['أوقف الاستماع', 'وقف الاستماع', 'اسكت', 'توقف', 'اقفل التحكم الصوتي'] },
    { intent: 'help', label: 'دليل التحكم بدون استخدام اليدين', action: 'help', phrases: ['ساعدني', 'افتح المساعدة', 'اعرض دليل التحكم'] },
    { intent: 'available-commands', label: 'الأوامر المتاحة', action: 'available-commands', phrases: ['إيه الأوامر المتاحة', 'ما هي الأوامر المتاحة', 'قول لي الأوامر'] },
    { intent: 'back', label: 'الصفحة السابقة', action: 'back', phrases: ['ارجع للخلف', 'الصفحة السابقة', 'ارجع صفحة', 'ارجع للصفحة السابقة'] },
    { intent: 'cancel', label: 'إلغاء الاختيار المعلّق', action: 'cancel', phrases: ['إلغاء', 'الغي', 'ألغي الاختيار', 'إلغاء الاختيار'] },
];
