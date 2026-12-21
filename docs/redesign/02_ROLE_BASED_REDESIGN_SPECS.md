# 02. Role-Based Redesign Specifications (Areas A–L)

> **Preservation Constraint:** All role routing (`resolveAccountRoute`), Supabase RLS/RPC calls, AAL2 checks, and `AssistiveControlProvider` action IDs must remain functionally intact.

---

## A. Authentication & Account Entry (`AuthApp.tsx`)
- **Targets:** `login`, `register`, `email-pending`, `forgot-password`, `reset-password`, `terms`, `privacy`, `/teacher/pending`, `/account/disabled`, `/access-denied`, and Admin `mfaGate`.
- **Redesign Layout:**
  - **Asymmetric Split SaaS Canvas (RTL):** Form panel (`52%`) with crisp elevated card (`--ds-radius-xl`), paired with a refined Aubergine showcase aside (`48%`, hidden below `880px` with compact header brand).
  - **Progressive 3D Hero:** Replace `.account-aside-orbit` with a subtle floating 2.5D/SVG layered learning card cluster (or lazy-loaded WebGL centerpiece gated by `prefers-reduced-motion` + static SVG fallback).
  - **UX & Accessibility Fixes:**
    - Resolve `autoFocus` vs `h1.focus()` conflict: focus `h1` only on panel *transitions*, and keep `autoFocus` off on panel switch so screen readers announce the new `<h1>` first.
    - Raise all auth secondary links/buttons (`نسيت كلمة المرور؟`, `إنشاء حساب طالب`) to `min-height: 48px` and hints/errors to `>= 14px`.
    - Admin MFA Gate (`enroll` & `challenge`): Clear 2-step stepper indicator (`١. ربط التطبيق` -> `٢. تأكيد الرمز`), monospace segmented OTP styling on single accessible `<input>` (`autoComplete="one-time-code"`), and surface recovery code verification (`authService.verifyRecoveryCode`) once backend/UI support is prioritized.

---

## B. Student Dashboard (New Unified Overview inside `/student`)
- **Current Gap:** Production `/student` opens directly into the raw courses grid with no greeting, no overall progress summary, and no next-action hero.
- **Redesign Layout (Bento Grid — using existing `loadStudentCourses`, `loadStudentCourseProgress`, `loadStudentAssessments`, `loadStudentInvitations`):**
  - **Header:** Greeting (`مرحبًا {display_name}`) + quick status pill for active assistive inputs (`الصوت متوقف` / `نشط`).
  - **Hero Card ("متابعة التعلّم"):** Automatically surfaces the first course with `nextLessonId`, showing course title, next lesson title, percentage bar, and one `56px` primary CTA (`متابعة الدرس الآن`).
  - **KPI Bento Strip (3 cards):** `المقررات المتاحة`، `متوسط التقدم`، `اختبارات بانتظارك / دعوات معلّقة`.
  - **Sidebar/Bottom Quick Cards:** Recent pending assessments + pending class invitations (without inventing unbacked schedule tables!).

---

## C. Student Courses (`StudentCoursesScreen.tsx`)
- **Layout:** Clean filter/search toolbar (`width: 100%; min-width: 0;` to fix 320px overflow) + responsive 2–3 column card grid (`minmax(min(100%, 340px), 1fr)`).
- **Card Anatomy:**
  - Category/source badge (`عام` vs `مقرر صفي`), crisp Lucide icon (`course.iconKey` mapped safely), title (`h2`, `21px`), 2-line clamped description, accessible `<progress>` + explicit text (`٣ من ٥ دروس · ٦٠٪`), next incomplete lesson callout, and **two clear actions** (`فهرس المقرر` secondary `48px` + `متابعة الدرس` primary `56px`) so students are not forced straight into a lesson when they want the syllabus.
- **Classes & Invitations (`صفوفي`):** Separate clean two-column panel: Join-by-code card on start, Pending invitations list on end, with inline Accept/Reject `48px+` actions and `role="status"` feedback.

---

## D. Learning & Lecture Pages (`StudentCourseLessonsScreen.tsx`)
- **Reading-First Distraction-Free Layout:**
  - **Course Syllabus View:** Sticky course progress summary header + collapsible/clean Unit Accordion cards (`unit-card`) with numbered lesson rows (`مكتمل` green pill vs `متاح`).
  - **Active Lesson Reader View:**
    - Top sticky minimal bar: `العودة إلى دروس المقرر` (`48px`), lesson counter (`الدرس ٢ من ٦`), estimated duration pill.
    - Reading column capped at `72ch` (`19px–20px`, `line-height: 1.9`) on `--ds-bg-surface` with generous padding.
    - **Attachments Gallery:** Distinct visual cards for PDF/PPTX, styled `<audio>`/`<video>` players with clear captions, and zoomed lightbox-free image preview links (`target="_blank"`).
    - **Bottom Sticky/Anchored Action Bar:** `الدرس السابق` | `إنهاء الدرس` (triggers inline `.action-confirmation` with `تأكيد إكمال الدرس` / `إلغاء`) | `الدرس التالي`.

---

## E. Exams & Assessments (`StudentAssessmentsScreen.tsx`)
- **Focused Exam Mode:**
  - **List View:** Status-coded cards (`لم تبدأ`، `قيد التنفيذ`، `تم التسليم` with score badge) + `عرض التعليمات` / `استكمال` / `مراجعة النتيجة`.
  - **Attempt View:**
    - Clean top progress stepper (`السؤال ٢ من ٥`, saved-answer badge `تم حفظ الإجابة` / `مسودة غير محفوظة`, visual `<progress>`).
    - **Choice Cards (`multiple_choice` / `true_false`):** Full-width `60px` clickable radio cards with prominent checked border (`2px solid var(--ds-brand-primary)`), option index badge (`١`، `٢`، `٣`) matching voice commands (`اختر الإجابة الأولى`!).
    - **Short Answer + Dictation (`AssessmentDictation.tsx`):** High-contrast textarea (`min-height: 160px`) paired with a unified Voice Dictation pill (`إملاء الإجابة صوتيًا` / `إيقاف الإملاء`) with live pulse indicator and clear draft-save reminder.
    - **Inline Submit Confirmation:** High-contrast warning-tinted card listing answered vs total count before final `تأكيد التسليم`.
  - **Result & Review View:** Score hero badge (`النتيجة: ٢ من ٢`) + per-question review cards (`border-inline-start: 4px` green/red) showing your answer, correct answer, and explanation.

---

## F. Voice Assistant (`WorkspaceVoiceControl` + `VoiceControl.tsx`)
- **Non-Occluding Redesign (Fixing the 68svh Dock Problem):**
  - Replace the massive fixed bottom drawer (`612px` tall) with a **Compact Floating Glass Command Pill** at bottom-center/end (`~56px` height, showing Mic icon + state `الميكروفون متوقف / يستمع...` + last recognized snippet + `فتح السجل والأوامر` toggle + `إيقاف طارئ`).
  - Expanding the details opens a **Side Drawer (on desktop, `380px` wide) or Compact Sheet (on mobile, `<= 45svh`)** that **pushes or floats cleanly without blocking main action buttons**.
  - **Single Unambiguous Control Semantics:**
    - Button 1: `تفعيل الميكروفون` / `إيقاف الميكروفون` (controls mic power).
    - Button 2: `طيّ اللوحة` (collapses UI ONLY—never stops mic, eliminating the duplicate `إخفاء التحكم الصوتي` bug).
  - **Role-Scoped Command Cheat Sheet:** Dynamically displays ONLY commands actually registered and executable in the current role + current view (synchronized with `roleActions.ts` + `COMMAND_REGISTRY`).

---

## G. Camera Assistant (`WorkspaceHeadTracking` + `HeadTrackingTester.tsx`)
- **Honest "Experimental" Positioning + Non-Blocking Ergonomics:**
  - Badge clearly: `أداة تجريبية · تتبّع الرأس`.
  - **Local `<Suspense>` Boundary:** Wrap in `<Suspense fallback={<SkeletonCard />}>` inside `WorkspaceHeadTracking` so first click opens smoothly without flashing `AuthApp`.
  - **Keep-Alive Mini HUD Mode:** Once camera is active and calibrated, collapsing the setup card transitions into a **compact `180px` corner HUD pill** (showing live direction arrow, dwell ring, and `إيقاف الكاميرا` emergency button) instead of unmounting and killing the camera!
  - **Fix `visibleTargets()` Occlusion:** Exclude the corner HUD from blocking workspace targets, and correct horizontal mirror vector (`(pose.x - neutral.x)` vs video `scaleX(-1)`).
  - **Contrast & Typography Fix:** Replace `#71837e` with `--ds-ink-muted` (`5.2:1`) and enforce `>= 14px` text everywhere.

---

## H. Teacher Dashboard (`TeacherDashboard.tsx`)
- **Workspace Shell:** Switch from flat stacked boxes to a structured **Teacher Studio Layout**:
  - Top Studio Header + 4-tab role nav (`الكورسات`، `المحتوى`، `الاختبارات`، `الفصول`) with fixed `[aria-current="page"]` active state.
  - Summary Strip: Owned courses count, Drafts count, Published count, Active classes count.
  - Clear Course Cards showing slug (`dir="ltr"`), latest version pill (`مسودة` / `قيد المراجعة` / `منشور` / `مرفوض`), version switcher `<select>`, and clear primary CTA.

---

## I. Teacher Course & Assessment Management (`TeacherDashboard.tsx` & `ClassManagementPanel.tsx`)
- **Guided 3-Step Course Authoring Flow:**
  1. **Curriculum Tree (Left/Start Pane, `320px`):** Modules & nested lessons list with drag-free reorder/selection clarity + `إضافة وحدة` / `إضافة درس`.
  2. **Lesson Editor & Attachments (Main Pane):** Clean rich-looking editor card for title/description/body + readable multi-block warning + file dropzone styling for attachment upload with clear MIME/size hints.
  3. **Review Readiness Bar:** Sticky footer bar to `إرسال إصدار المقرر للمراجعة` (only enabled for `public` drafts).
- **Assessment Authoring Studio (`#teacher-assessments`):**
  - **Critical Redesign Addition:** Add a list of existing assessments on the selected version, allow selecting an existing draft assessment to add questions, and expose a clear **`نشر الاختبار` (`publish_assessment_version`)** button with inline confirmation!
- **Class Management (`ClassManagementPanel.tsx`):** Clean 2-pane master-detail (Class selector + Overview KPIs, Members/Requests tabs, Invitations, Assigned courses, One-time Join Code generator card with copy helper).

---

## J. Administrator Dashboard (`AdminReviewDashboard.tsx`)
- **High-Trust AAL2 Security Workspace:**
  - Persistent subtle `AAL2 Verified` security pill in header.
  - **KPI Metrics Row:** `إصدارات بانتظار المراجعة`، `موافقات بانتظار النشر`، `طلبات معلمين معلّقة`، `إجمالي الحسابات`.
  - **Course Review Master-Detail:** Queue cards on start + slide-over/split detail inspector showing Curriculum, Lesson contents, Attachments metadata, Assessments (strictly no answer keys!), Class assignments, and sticky Decision Panel (`الموافقة` / `الرفض مع سبب إلزامي` / `نشر الإصدار العام`) with inline confirmation.
- **Teacher Applications (`TeacherApplicationsPanel.tsx`):** Clean applicant cards with expandable qualifications (`<details>`) and inline Approve/Reject confirmation.

---

## K. User Management (`AdminUserManagementPanel.tsx`)
- **Desktop Data Table + Mobile Card View:**
  - On desktop (`>= 768px`), present a crisp high-readability table (`الاسم`، `المعرّف`، `تاريخ الإنشاء`، `الدور النشط`، `تغيير الدور`، `إلغاء الدور`) instead of tall stacked cards, collapsing to accessible cards below `768px`.
  - Retain self-admin guard notice (`لا يمكن تغيير صلاحية المسؤول الحالي`) and mandatory audit-log reason confirmation panel (`سبب التغيير مطلوب`).
  - Clean accessible pagination (`السابق` / `التالي` with page range indicator).

---

## L. Settings & Accessibility Controls (New Dedicated Drawer / Route)
- **Unified Accessibility & Account Preferences Panel** (accessible from `AccountBar` across Student, Teacher, and Admin):
  - **Account Profile:** Edit display name (`authService.updateDisplayName`, already implemented in service!).
  - **Visual Comfort Controls (persisted locally in `localStorage`):**
    - Font scale (`قياسي 18px` / `كبير 20px` / `كبير جدًا 22px`).
    - High Contrast mode (`تباين عالٍ` toggle applying `[data-contrast="high"]`).
    - Reduce Motion override (`تقليل الحركة` toggle complementing OS `prefers-reduced-motion`).
  - **Assistive Input Hub:** Quick links/toggles for Voice Control, Head Tracking (Experimental), and Keyboard Shortcuts Cheat Sheet (including "تخطي إلى المحتوى الرئيسي" guide).
  - **Admin Security Section (AAL2 only):** Manage TOTP factors & Recovery Codes (`authService.generateRecoveryCodes` / `removeMfaFactor` when prioritized).
