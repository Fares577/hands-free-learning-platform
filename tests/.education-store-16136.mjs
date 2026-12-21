import { DEMO_COURSES, DEMO_EXAMS } from './.education-provider-16136.mjs';
export const LEARNING_PROGRESS_KEY = 'hands-free-learning-platform.learning-progress.v1';
export const EMPTY_LEARNING_PROGRESS = { version: 1, completedLessonIds: [], attempts: [], activities: [] };
export function loadLearningProgress(storage) {
    try {
        const browserStorage = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
        const raw = browserStorage?.getItem(LEARNING_PROGRESS_KEY);
        if (!raw)
            return EMPTY_LEARNING_PROGRESS;
        const parsed = JSON.parse(raw);
        if (parsed.version !== 1 || !Array.isArray(parsed.completedLessonIds) || !Array.isArray(parsed.attempts) || !Array.isArray(parsed.activities))
            return EMPTY_LEARNING_PROGRESS;
        const courseLessonIds = new Set(DEMO_COURSES.flatMap((course) => course.units.flatMap((unit) => unit.lessons.map((lesson) => lesson.id))));
        const validExamIds = new Set(DEMO_EXAMS.map((exam) => exam.id));
        return {
            version: 1,
            completedLessonIds: [...new Set(parsed.completedLessonIds.filter((item) => typeof item === 'string' && courseLessonIds.has(item)))],
            attempts: parsed.attempts.filter((attempt) => Boolean(attempt && typeof attempt === 'object' && validExamIds.has(attempt.examId) && typeof attempt.id === 'string' && typeof attempt.percent === 'number')),
            activities: parsed.activities.filter((activity) => Boolean(activity && typeof activity === 'object' && typeof activity.id === 'string' && typeof activity.description === 'string')).slice(0, 20),
        };
    }
    catch {
        return EMPTY_LEARNING_PROGRESS;
    }
}
export function saveLearningProgress(progress, storage) {
    try {
        const browserStorage = storage ?? (typeof window === 'undefined' ? undefined : window.localStorage);
        browserStorage?.setItem(LEARNING_PROGRESS_KEY, JSON.stringify(progress));
        return true;
    }
    catch {
        return false;
    }
}
function prependActivity(activities, activity) { return [activity, ...activities].slice(0, 20); }
export function completeLesson(progress, courseId, lessonId, occurredAt = new Date().toISOString()) {
    if (progress.completedLessonIds.includes(lessonId))
        return progress;
    const course = DEMO_COURSES.find((item) => item.id === courseId);
    const lesson = course?.units.flatMap((unit) => unit.lessons).find((item) => item.id === lessonId);
    if (!course || !lesson)
        return progress;
    return {
        ...progress,
        completedLessonIds: [...progress.completedLessonIds, lessonId],
        activities: prependActivity(progress.activities, { id: `lesson-${lessonId}-${occurredAt}`, kind: 'lesson-completed', description: `أكملت درس «${lesson.title}» في مقرر «${course.title}»`, occurredAt }),
    };
}
export function normalizeShortAnswer(value) {
    return value.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').toLocaleLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/[\s\u00A0]+/g, ' ').trim();
}
export function gradeExam(exam, answers) {
    const questionResults = exam.questions.map((question) => {
        const answer = answers[question.id] ?? '';
        const correct = question.type === 'short-answer'
            ? normalizeShortAnswer(answer) === normalizeShortAnswer(question.correctAnswer)
            : answer === question.correctAnswer;
        return { questionId: question.id, answer, correct, correctAnswer: question.correctAnswer, explanation: question.explanation };
    });
    const score = questionResults.filter((result) => result.correct).length;
    return { score, total: exam.questions.length, percent: Math.round(score / exam.questions.length * 100), questionResults };
}
export function recordExamAttempt(progress, examId, answers, occurredAt = new Date().toISOString()) {
    const exam = DEMO_EXAMS.find((item) => item.id === examId);
    if (!exam)
        return { progress, attempt: null };
    const grade = gradeExam(exam, answers);
    const attempt = { id: `${examId}-${occurredAt}`, examId, answers: { ...answers }, score: grade.score, total: grade.total, percent: grade.percent, submittedAt: occurredAt };
    const activity = { id: `exam-${attempt.id}`, kind: 'exam-submitted', description: `أنهيت «${exam.title}» بنتيجة ${attempt.percent}٪`, occurredAt };
    return { progress: { ...progress, attempts: [...progress.attempts, attempt], activities: prependActivity(progress.activities, activity) }, attempt };
}
export function getEducationMetrics(progress) {
    const courses = DEMO_COURSES.map((course) => {
        const lessons = course.units.flatMap((unit) => unit.lessons);
        const completed = lessons.filter((lesson) => progress.completedLessonIds.includes(lesson.id)).length;
        return { course, totalLessons: lessons.length, completedLessons: completed, remainingLessons: lessons.length - completed, percent: lessons.length ? Math.round(completed / lessons.length * 100) : 0 };
    });
    const totalLessons = courses.reduce((sum, item) => sum + item.totalLessons, 0);
    const completedLessons = courses.reduce((sum, item) => sum + item.completedLessons, 0);
    const examAttempts = progress.attempts;
    return {
        courses,
        totalLessons,
        completedLessons,
        remainingLessons: totalLessons - completedLessons,
        overallPercent: totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0,
        partiallyCompletedCourses: courses.filter((item) => item.completedLessons > 0 && item.remainingLessons > 0).length,
        completedCourses: courses.filter((item) => item.completedLessons === item.totalLessons).length,
        examsCompleted: examAttempts.length,
        examAttempts,
        averageExamPercent: examAttempts.length ? Math.round(examAttempts.reduce((sum, attempt) => sum + attempt.percent, 0) / examAttempts.length) : null,
        activities: progress.activities,
    };
}
export function findLesson(courseId, lessonId) {
    const course = DEMO_COURSES.find((item) => item.id === courseId);
    if (!course)
        return null;
    for (const unit of course.units) {
        const lessonIndex = unit.lessons.findIndex((lesson) => lesson.id === lessonId);
        if (lessonIndex !== -1)
            return { course, unit, lesson: unit.lessons[lessonIndex], flatIndex: course.units.flatMap((item) => item.lessons).findIndex((lesson) => lesson.id === lessonId) };
    }
    return null;
}
export function adjacentLesson(courseId, lessonId, offset) {
    const found = findLesson(courseId, lessonId);
    if (!found)
        return null;
    const lessons = found.course.units.flatMap((unit) => unit.lessons);
    return lessons[found.flatIndex + offset] ?? null;
}
