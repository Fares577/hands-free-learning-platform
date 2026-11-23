import { useMemo, useState, type ReactNode } from 'react'
import { DEMO_COURSES, DEMO_EXAMS, DEMO_SCHEDULE_WEEKS } from './data/educationProvider'
import type { AppPage } from './navigation'
import { adjacentLesson, findLesson, getEducationMetrics, gradeExam } from './education/progressStore'
import type { EducationRoute, ExamAttempt, LearningProgress } from './education/types'

type NavigationPageProps = {
  page: AppPage
  route: EducationRoute
  children?: ReactNode
  progress: LearningProgress
  examAnswers: Record<string, string>
  examQuestionIndex: number
  examSubmitPending: boolean
  lessonFinishPending: boolean
  activeExamAttempt: ExamAttempt | null
  voiceStatus?: string
  cameraStatus?: string
  faceStatus?: string
  calibrationStatus?: string
  lastCommand?: string
  lastAction?: string
  focusedItem?: string
  onHelp?: () => void
  onEmergencyStop?: () => void
  onOpenVoice?: () => void
  onOpenHeadTracking?: () => void
  onDemoAction?: (description: string) => void
  onOpenCourse: (courseId: string) => void
  onBackToCourseList: () => void
  onContinueCourse: (courseId: string) => void
  onOpenLesson: (courseId: string, lessonId: string) => void
  onOpenExams: () => void
  onOpenExam: (examId: string) => void
  onSetAnswer: (questionId: string, answer: string) => void
  onQuestionIndex: (index: number) => void
  onRequestExamSubmit: () => void
  onConfirmExamSubmit: () => void
  onCancelExamSubmit: () => void
  onRequestLessonFinish: () => void
  onConfirmLessonFinish: () => void
  onCancelLessonFinish: () => void
}

function DemoBadge() { return <p className="demo-data-note"><span aria-hidden="true">ⓘ</span> بيانات تجريبية للعرض · التقدم محفوظ على هذا الجهاز</p> }
function CompletionTrack({ percent, label }: { percent: number; label: string }) { return <div className="progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div> }
const answerLetters = ['a', 'b', 'c']
const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

export default function NavigationPage(props: NavigationPageProps) {
  const { page, route } = props
  if (route.kind === 'course-detail') return <CourseDetail {...props} courseId={route.courseId} />
  if (route.kind === 'lesson') return <LessonPage {...props} courseId={route.courseId} lessonId={route.lessonId} />
  if (route.kind === 'exam') return <ExamPage {...props} examId={route.examId} />
  if (page === 'home') return <div data-page="home"><DemoBadge />{props.children}</div>
  if (page === 'courses') return <CourseList {...props} />
  if (page === 'exams') return <ExamList {...props} />
  if (page === 'schedule') return <SchedulePage />
  if (page === 'progress') return <ProgressPage {...props} />
  if (page === 'control-center') return <ControlCenter {...props} />
  return <section className="destination-page" data-page="settings" aria-labelledby="destination-title"><p className="section-kicker">مساحة تعلّم</p><h1 id="destination-title">الإعدادات</h1><p className="destination-description">إعدادات الوصول وتجربة التعلّم.</p><DemoBadge /><div className="destination-list"><article className="destination-card">التغذية الراجعة الصوتية</article><article className="destination-card">تفضيلات العرض</article><article className="destination-card">خيارات الوصول</article></div></section>
}

function CourseList(props: NavigationPageProps) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const metrics = getEducationMetrics(props.progress)
  const displayed = useMemo(() => metrics.courses.filter(({ course, percent }) => {
    const matchesQuery = `${course.title} ${course.description} ${course.teacher}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
    const matchesFilter = filter === 'all' || (filter === 'active' ? percent > 0 && percent < 100 : filter === 'not-started' ? percent === 0 : percent === 100)
    return matchesQuery && matchesFilter
  }), [filter, metrics.courses, query])
  return <section className="destination-page education-page" data-page="courses" aria-labelledby="destination-title">
    <p className="section-kicker">رحلتك التعليمية</p><h1 id="destination-title">مقرراتي الدراسية</h1><p className="destination-description">ابحثي عن مقرر أو صفّيه، وافتحي تفاصيل الوحدات والدروس والاختبارات.</p><DemoBadge />
    <div className="education-toolbar"><label>البحث عن مقرر<input data-head-target="course-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="اسم المقرر أو المدرس" /></label><label>تصفية المقررات<select data-head-target="course-filter" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">كل المقررات</option><option value="active">قيد الدراسة</option><option value="not-started">لم تبدأ</option><option value="complete">مكتملة</option></select></label><button type="button" data-head-target="open-exams" className="destination-action" onClick={props.onOpenExams}>عرض الاختبارات</button></div>
    {displayed.length ? <div className="destination-course-grid">{displayed.map(({ course, completedLessons, totalLessons, percent }) => <article className="destination-course" key={course.id}><div className="destination-course-heading"><span className="course-subject-icon" aria-hidden="true">{course.icon}</span><div><h2>{course.title}</h2><p>{course.description}</p></div><span className="destination-course-status">{percent === 100 ? 'مكتمل' : percent ? 'قيد الدراسة' : course.status}</span></div><dl><div><dt>المدرس</dt><dd>{course.teacher}</dd></div><div><dt>الوحدات والدروس</dt><dd>{course.units.length} وحدات · {totalLessons} دروس</dd></div><div><dt>الاختبارات</dt><dd>{course.examIds.length}</dd></div></dl><div className="destination-progress"><span>{completedLessons} من {totalLessons} دروس · {percent}٪</span><CompletionTrack percent={percent} label={`التقدم في ${course.title}`} /></div><div className="course-card-actions"><button type="button" data-head-target={`course-details-${course.id}`} className="destination-action secondary" onClick={() => props.onOpenCourse(course.id)}>تفاصيل المقرر</button><button type="button" data-head-target={`course-continue-${course.id}`} className="destination-action" onClick={() => props.onContinueCourse(course.id)}>متابعة التعلّم</button></div></article>)}</div> : <p className="education-empty" role="status">لا توجد مقررات تطابق البحث أو التصفية.</p>}
  </section>
}

function CourseDetail(props: NavigationPageProps & { courseId: string }) {
  const course = DEMO_COURSES.find((item) => item.id === props.courseId)
  if (!course) return <section className="destination-page"><h1>لم يتم العثور على المقرر</h1><button className="destination-action" onClick={() => props.onDemoAction?.('تحققي من قائمة المقررات المتاحة.')}>ماذا أفعل؟</button></section>
  const metrics = getEducationMetrics(props.progress).courses.find((item) => item.course.id === course.id)!
  return <section className="destination-page education-page" data-page="courses" aria-labelledby="destination-title"><button className="education-back" data-head-target="back-course-list" onClick={props.onBackToCourseList}>العودة إلى المقررات</button><p className="section-kicker">{course.teacher}</p><h1 id="destination-title"><span className="course-subject-icon" aria-hidden="true">{course.icon}</span> {course.title}</h1><p className="destination-description">{course.description}</p><DemoBadge /><div className="course-summary-strip"><span>{course.units.length} وحدات</span><span>{metrics.totalLessons} دروس</span><span>{course.examIds.length} اختبارات</span><span>{metrics.percent}٪ مكتمل</span><CompletionTrack percent={metrics.percent} label={`التقدم في ${course.title}`} /></div><div className="education-toolbar"><button type="button" className="destination-action" data-head-target="continue-course-detail" onClick={() => props.onContinueCourse(course.id)}>تابعي الدرس التالي</button>{course.examIds.map((examId) => { const exam = DEMO_EXAMS.find((item) => item.id === examId); return exam && <button type="button" key={exam.id} data-head-target={`start-${exam.id}`} className="destination-action secondary" onClick={() => props.onOpenExam(exam.id)}>ابدئي {exam.title}</button> })}</div><div className="unit-list">{course.units.map((unit) => <section className="unit-card" key={unit.id}><h2>{unit.title}</h2><p>{unit.description}</p><ol>{unit.lessons.map((lesson) => { const completed = props.progress.completedLessonIds.includes(lesson.id); return <li key={lesson.id} className={completed ? 'lesson-row is-complete' : 'lesson-row'}><div><h3>{lesson.title}</h3><p>{lesson.description} · {lesson.durationMinutes} دقائق · {lesson.contentType === 'practice' ? 'تدريب' : lesson.contentType === 'video-summary' ? 'ملخص مرئي' : 'قراءة'}</p></div><span>{completed ? 'مكتمل' : 'لم يكتمل'}</span><button type="button" data-head-target={`lesson-${lesson.id}`} className="destination-action secondary" onClick={() => props.onOpenLesson(course.id, lesson.id)}>{completed ? 'مراجعة الدرس' : 'افتح الدرس'}</button></li> })}</ol></section>)}</div></section>
}

function LessonPage(props: NavigationPageProps & { courseId: string; lessonId: string }) {
  const found = findLesson(props.courseId, props.lessonId)
  if (!found) return <section className="destination-page"><h1>لم يتم العثور على الدرس</h1></section>
  const { course, unit, lesson } = found
  const allLessons = course.units.flatMap((item) => item.lessons)
  const index = allLessons.findIndex((item) => item.id === lesson.id)
  const previous = adjacentLesson(course.id, lesson.id, -1)
  const next = adjacentLesson(course.id, lesson.id, 1)
  const completed = props.progress.completedLessonIds.includes(lesson.id)
  const percent = getEducationMetrics(props.progress).courses.find((item) => item.course.id === course.id)?.percent ?? 0
  return <article className="destination-page lesson-page" data-page="courses" aria-labelledby="destination-title"><p className="section-kicker">{course.title} · {unit.title}</p><h1 id="destination-title">{lesson.title}</h1><p className="destination-description">{lesson.description}</p><DemoBadge /><div className="lesson-meta"><span>المدة التقديرية: {lesson.durationMinutes} دقائق</span><span>الدرس {index + 1} من {allLessons.length}</span><span>{completed ? 'مكتمل' : 'قيد التعلّم'}</span></div><div className="lesson-progress"><span>تقدم المقرر: {percent}٪</span><CompletionTrack percent={percent} label={`التقدم في ${course.title}`} /></div><div className="lesson-content">{lesson.content.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}</div>{lesson.contentType === 'practice' && <aside className="lesson-practice"><h2>جرّبي بنفسك</h2><p>اشرحي الفكرة بكلماتك، ثم قارني إجابتك بالمثال داخل الدرس.</p></aside>}{lesson.contentType === 'video-summary' && <aside className="lesson-practice"><h2>ملخص الدرس</h2><p>هذا نموذج نصي قصير بدل فيديو خارجي في النسخة التجريبية.</p></aside>}
    {props.lessonFinishPending && <div className="action-confirmation" role="alert"><p>هل أكملتِ قراءة الدرس وترغبين في تسجيله مكتملًا؟ لن يُحفظ قبل التأكيد.</p><button type="button" data-head-target="confirm-finish-lesson" onClick={props.onConfirmLessonFinish}>نعم، أنهيت الدرس</button><button type="button" data-head-target="cancel-finish-lesson" onClick={props.onCancelLessonFinish}>إلغاء</button></div>}
    <div className="lesson-actions"><button type="button" data-head-target="previous-lesson" disabled={!previous} className="destination-action secondary" onClick={() => previous && props.onOpenLesson(course.id, previous.id)}>الدرس السابق</button><button type="button" data-head-target="finish-lesson" disabled={completed} className="destination-action" onClick={props.onRequestLessonFinish}>{completed ? 'تم إكمال الدرس' : 'إنهاء الدرس'}</button><button type="button" data-head-target="next-lesson" disabled={!next} className="destination-action secondary" onClick={() => next && props.onOpenLesson(course.id, next.id)}>الدرس التالي</button><button type="button" data-head-target="return-course" className="education-back" onClick={() => props.onOpenCourse(course.id)}>العودة إلى المقرر</button></div></article>
}

function ExamList(props: NavigationPageProps) {
  const attempts = props.progress.attempts
  return <section className="destination-page education-page" data-page="exams" aria-labelledby="destination-title"><p className="section-kicker">تدريب آمن</p><h1 id="destination-title">الاختبارات التجريبية</h1><p className="destination-description">اختاري إجاباتك ثم سلّمي المحاولة بعد مراجعتها. لا تُحفظ النتيجة قبل التأكيد.</p><DemoBadge /><div className="destination-course-grid">{DEMO_EXAMS.map((exam) => { const course = DEMO_COURSES.find((item) => item.id === exam.courseId); const last = [...attempts].reverse().find((attempt) => attempt.examId === exam.id); return <article className="destination-course" key={exam.id}><div className="destination-course-heading"><div><h2>{exam.title}</h2><p>{exam.description}</p></div><span className="destination-course-status">{exam.questions.length} أسئلة</span></div><p>المقرر: {course?.title} · {exam.durationMinutes} دقائق</p><p>{last ? `آخر نتيجة: ${last.score} من ${last.total} (${last.percent}٪)` : 'لا توجد محاولة مسجلة بعد'}</p><button type="button" className="destination-action" data-head-target={`open-exam-${exam.id}`} onClick={() => props.onOpenExam(exam.id)}>{last ? 'محاولة جديدة' : 'ابدأ الاختبار'}</button></article> })}</div></section>
}

function ExamPage(props: NavigationPageProps & { examId: string }) {
  const exam = DEMO_EXAMS.find((item) => item.id === props.examId)
  if (!exam) return <section className="destination-page"><h1>لم يتم العثور على الاختبار</h1></section>
  const course = DEMO_COURSES.find((item) => item.id === exam.courseId)
  const question = exam.questions[Math.min(props.examQuestionIndex, exam.questions.length - 1)]
  const answer = props.examAnswers[question.id] ?? ''
  const grade = props.activeExamAttempt ? gradeExam(exam, props.activeExamAttempt.answers) : null
  return <section className="destination-page education-page exam-page" data-page="exams" aria-labelledby="destination-title"><p className="section-kicker">{course?.title} · {exam.durationMinutes} دقائق</p><h1 id="destination-title">{exam.title}</h1><p className="destination-description">{exam.description}</p><DemoBadge />
    {!props.activeExamAttempt ? <><p className="exam-instructions">أجيبي عن الأسئلة بالتتابع. الأسئلة القصيرة تُراجع بمطابقة الإجابة النموذجية. لا تُسجل نتيجة قبل تسليم المحاولة.</p><div className="exam-question-counter" aria-live="polite">السؤال {props.examQuestionIndex + 1} من {exam.questions.length} · المتبقي {exam.questions.length - props.examQuestionIndex - 1}</div><article className="exam-question" aria-labelledby="question-title"><span>{question.type === 'multiple-choice' ? 'اختيار من متعدد' : question.type === 'true-false' ? 'صح أو خطأ' : 'إجابة قصيرة'}</span><h2 id="question-title">{question.prompt}</h2>{question.options ? <fieldset><legend>اختاري إجابة واحدة</legend>{question.options.map((option, optionIndex) => { const value = question.type === 'true-false' ? (optionIndex === 0 ? 'true' : 'false') : answerLetters[optionIndex]; const id = `${question.id}-${optionIndex}`; return <label className="exam-answer-option" htmlFor={id} key={id}><input id={id} data-head-target={`answer-${optionIndex + 1}`} type="radio" name={question.id} value={value} checked={answer === value} onChange={() => props.onSetAnswer(question.id, value)} /><span>{option}</span></label> })}</fieldset> : <label className="short-answer-label" htmlFor={`short-${question.id}`}>الإجابة<input id={`short-${question.id}`} data-head-target="short-answer" type="text" value={answer} onChange={(event) => props.onSetAnswer(question.id, event.target.value)} /></label>}</article><div className="exam-navigation"><button type="button" data-head-target="previous-question" disabled={props.examQuestionIndex === 0} className="destination-action secondary" onClick={() => props.onQuestionIndex(Math.max(0, props.examQuestionIndex - 1))}>السؤال السابق</button><button type="button" data-head-target="next-question" disabled={props.examQuestionIndex >= exam.questions.length - 1} className="destination-action secondary" onClick={() => props.onQuestionIndex(Math.min(exam.questions.length - 1, props.examQuestionIndex + 1))}>السؤال التالي</button><button type="button" data-head-target="request-submit-exam" className="destination-action" onClick={props.onRequestExamSubmit}>مراجعة وتسليم الاختبار</button></div>{props.examSubmitPending && <div className="action-confirmation" role="alert"><p>هل أنتِ متأكدة من تسليم الاختبار؟ لن تتمكني من تعديل الإجابات بعد ذلك.</p><button type="button" data-head-target="confirm-submit-exam" onClick={props.onConfirmExamSubmit}>نعم، سلّم الاختبار</button><button type="button" data-head-target="cancel-submit-exam" onClick={props.onCancelExamSubmit}>العودة للمراجعة</button></div>}</> : <ExamResult exam={exam} attempt={props.activeExamAttempt} grade={grade!} />}
  </section>
}

function ExamResult({ exam, attempt, grade }: { exam: typeof DEMO_EXAMS[number]; attempt: ExamAttempt; grade: ReturnType<typeof gradeExam> }) {
  return <div className="exam-result" aria-labelledby="exam-result-title"><h2 id="exam-result-title">نتيجة المحاولة</h2><p className="exam-score">{attempt.score} من {attempt.total} · {attempt.percent}٪</p>{grade.questionResults.map((result, index) => { const question = exam.questions[index]; const chosen = question.type === 'short-answer' ? result.answer || 'لم تتم الإجابة' : question.options?.[question.type === 'true-false' ? (result.answer === 'true' ? 0 : 1) : answerLetters.indexOf(result.answer)] ?? 'لم تتم الإجابة'; const correct = question.type === 'short-answer' ? question.correctAnswer : question.options?.[question.type === 'true-false' ? (result.correctAnswer === 'true' ? 0 : 1) : answerLetters.indexOf(result.correctAnswer)]; return <article className={result.correct ? 'exam-review is-correct' : 'exam-review is-incorrect'} key={result.questionId}><h3>{index + 1}. {question.prompt}</h3><p>إجابتك: {chosen}</p>{!result.correct && <p>الإجابة الصحيحة: {correct}</p>}<p>{result.explanation}</p></article> })}</div>
}

function SchedulePage() {
  const [week, setWeek] = useState(1)
  const entries = DEMO_SCHEDULE_WEEKS[week] ?? []
  return <section className="destination-page education-page" data-page="schedule" aria-labelledby="destination-title"><p className="section-kicker">تنظيم أسبوعك</p><h1 id="destination-title">الجدول الدراسي</h1><p className="destination-description">مواعيد تجريبية للدروس والمراجعة والاختبارات؛ استخدمي الأسهم لتبديل الأسبوع.</p><DemoBadge /><div className="week-switcher"><button type="button" data-head-target="previous-week" className="destination-action secondary" disabled={week === 0} onClick={() => setWeek((value) => Math.max(0, value - 1))}>الأسبوع السابق</button><strong>الأسبوع {week === 1 ? 'الحالي' : week === 0 ? 'السابق' : 'التالي'} · {week}</strong><button type="button" data-head-target="next-week" className="destination-action secondary" disabled={week === 2} onClick={() => setWeek((value) => Math.min(2, value + 1))}>الأسبوع التالي</button></div><div className="schedule-week-grid">{weekdays.map((day) => { const dayEntries = entries.filter((entry) => entry.weekday === day); return <section className="schedule-day" key={day}><h2>{day}</h2>{dayEntries.length ? dayEntries.map((entry) => { const course = DEMO_COURSES.find((item) => item.id === entry.courseId); return <article className={`schedule-entry ${entry.status === 'الحصة القادمة' ? 'is-next' : ''}`} key={entry.id}><span>{entry.time} · {entry.durationMinutes} دقيقة</span><h3>{course?.title}</h3><p>{entry.title}</p><strong>{entry.status}</strong></article> }) : <p className="schedule-empty">لا توجد حصة في هذا اليوم.</p>}</section> })}</div></section>
}

function ProgressPage(props: NavigationPageProps) {
  const metrics = getEducationMetrics(props.progress)
  const allLessons = DEMO_COURSES.flatMap((course) => course.units.flatMap((unit) => unit.lessons.map((lesson) => ({ course, lesson }))))
  const lessonAttempts = allLessons.filter(({ lesson }) => props.progress.completedLessonIds.includes(lesson.id))
  return <section className="destination-page education-page" data-page="progress" aria-labelledby="destination-title"><p className="section-kicker">ملخص محسوب من نشاطك</p><h1 id="destination-title">تقدمي الدراسي</h1><p className="destination-description">تتغير هذه المؤشرات عند إكمال درس أو تسليم اختبار، وتُحفظ محليًا على هذا الجهاز.</p><DemoBadge /><div className="progress-overview"><div className="progress-total"><span>التقدم العام</span><strong>{metrics.overallPercent}٪</strong><CompletionTrack percent={metrics.overallPercent} label="التقدم العام" /></div><div className="progress-metrics"><article><strong>{metrics.partiallyCompletedCourses}</strong><span>مقررات قيد التقدم</span></article><article><strong>{metrics.completedLessons} / {metrics.totalLessons}</strong><span>دروس مكتملة</span></article><article><strong>{metrics.remainingLessons}</strong><span>دروس متبقية</span></article><article><strong>{metrics.examsCompleted}</strong><span>اختبارات تم تسليمها</span></article>{metrics.averageExamPercent !== null && <article><strong>{metrics.averageExamPercent}٪</strong><span>متوسط نتائج الاختبارات</span></article>}</div></div><h2 className="destination-subheading">التقدم حسب المقرر</h2><ul className="progress-course-list">{metrics.courses.map(({ course, percent, completedLessons, totalLessons }) => <li key={course.id}><span>{course.title} · {completedLessons}/{totalLessons}</span><strong>{percent}٪</strong><CompletionTrack percent={percent} label={`التقدم في ${course.title}`} /></li>)}</ul><h2 className="destination-subheading">آخر الأنشطة</h2>{props.progress.activities.length ? <ol className="activity-list">{props.progress.activities.map((activity) => <li key={activity.id}><span>{activity.description}</span><time dateTime={activity.occurredAt}>{new Date(activity.occurredAt).toLocaleString('ar-EG')}</time></li>)}</ol> : <p className="education-empty">ستظهر هنا الدروس المكتملة والاختبارات التي تم تسليمها.</p>}<h2 className="destination-subheading">الدروس المكتملة</h2><p>{lessonAttempts.length ? lessonAttempts.map(({ lesson }) => lesson.title).join('، ') : 'لم يكتمل أي درس حتى الآن.'}</p><h2 className="destination-subheading">نتائج الاختبارات</h2>{metrics.examAttempts.length ? <ul className="attempt-list">{metrics.examAttempts.map((attempt) => { const exam = DEMO_EXAMS.find((item) => item.id === attempt.examId); return <li key={attempt.id}>{exam?.title}: {attempt.score}/{attempt.total} ({attempt.percent}٪)</li> })}</ul> : <p className="education-empty">لا توجد نتائج؛ لن تُسجل محاولة قبل تسليم الاختبار.</p>}</section>
}

function ControlCenter(props: NavigationPageProps) {
  return <section className="destination-page" data-page="control-center" aria-labelledby="destination-title"><p className="section-kicker">إمكانية الوصول</p><h1 id="destination-title">مركز التحكم</h1><p className="destination-description">تابعي حالة أدوات التحكم. لا يعمل الميكروفون أو الكاميرا إلا بعد تفعيلهما يدويًا من واجهة الاختبار.</p><DemoBadge /><div className="control-status-grid"><article><h2>التحكم الصوتي</h2><p className="live-status">{props.voiceStatus ?? 'غير مفعّل'}</p><p>آخر أمر: <strong>{props.lastCommand ?? 'لا يوجد'}</strong></p><p>آخر إجراء: <strong>{props.lastAction ?? 'لا يوجد'}</strong></p><button type="button" data-head-target="open-voice-tester" className="destination-action" onClick={props.onOpenVoice}>فتح اختبار الصوت</button></article><article><h2>تتبّع الرأس</h2><p className="live-status">{props.cameraStatus ?? 'الكاميرا متوقفة'}</p><p>الوجه: <strong>{props.faceStatus ?? 'غير متصل'}</strong></p><p>المعايرة: <strong>{props.calibrationStatus ?? 'لم تتم'}</strong></p><p>العنصر المركّز: <strong>{props.focusedItem ?? 'الرئيسية'}</strong></p><button type="button" data-head-target="open-head-tracking" className="destination-action" onClick={props.onOpenHeadTracking}>فتح اختبار تتبّع الرأس</button></article></div><div className="control-center-actions"><button type="button" data-head-target="open-help" className="destination-action secondary" onClick={props.onHelp}>دليل التحكم بدون استخدام اليدين</button><button type="button" data-head-target="emergency-stop" className="emergency-stop-action" onClick={props.onEmergencyStop}>إيقاف الميكروفون والكاميرا الآن</button></div></section>
}
