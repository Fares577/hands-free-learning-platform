export type LessonContentType = 'reading' | 'practice' | 'video-summary'
export type DemoLesson = {
  id: string
  title: string
  description: string
  content: string[]
  durationMinutes: number
  contentType: LessonContentType
}
export type DemoUnit = { id: string; title: string; description: string; lessons: DemoLesson[] }
export type DemoCourse = {
  id: string
  title: string
  description: string
  teacher: string
  icon: string
  units: DemoUnit[]
  examIds: string[]
  status: 'متاح' | 'قيد الدراسة'
}
export type QuizQuestion = {
  id: string
  type: 'multiple-choice' | 'true-false' | 'short-answer'
  prompt: string
  options?: string[]
  correctAnswer: string
  explanation: string
}
export type DemoExam = { id: string; courseId: string; title: string; description: string; durationMinutes: number; questions: QuizQuestion[] }
export type ExamAttempt = { id: string; examId: string; answers: Record<string, string>; score: number; total: number; percent: number; submittedAt: string }
export type LearningActivity = { id: string; kind: 'lesson-completed' | 'exam-submitted'; description: string; occurredAt: string }
export type LearningProgress = { version: 1; completedLessonIds: string[]; attempts: ExamAttempt[]; activities: LearningActivity[] }
export type EducationRoute =
  | { kind: 'page'; page: 'home' | 'courses' | 'schedule' | 'progress' | 'control-center' | 'settings' | 'exams' }
  | { kind: 'course-detail'; courseId: string }
  | { kind: 'lesson'; courseId: string; lessonId: string }
  | { kind: 'exam'; examId: string }
