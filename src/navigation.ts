import type { NavigationIntent } from './voice/interpretCommand'
import type { EducationRoute } from './education/types'

export type AppPage = 'home' | 'courses' | 'schedule' | 'progress' | 'control-center' | 'settings' | 'exams'
export type NavigationState = { route: EducationRoute; history: EducationRoute[] }
export type NavigationAction =
  | { type: 'navigate'; page: AppPage }
  | { type: 'open-course'; courseId: string }
  | { type: 'open-lesson'; courseId: string; lessonId: string }
  | { type: 'open-exam'; examId: string }
  | { type: 'back' }

export function pageForRoute(route: EducationRoute): AppPage {
  if (route.kind === 'course-detail' || route.kind === 'lesson') return 'courses'
  if (route.kind === 'exam') return 'exams'
  return route.page
}

function pushRoute(state: NavigationState, route: EducationRoute): NavigationState {
  if (JSON.stringify(state.route) === JSON.stringify(route)) return state
  return { route, history: [...state.history, state.route] }
}

export function navigationReducer(state: NavigationState, action: NavigationAction): NavigationState {
  if (action.type === 'navigate') {
    return pushRoute(state, { kind: 'page', page: action.page })
  }
  if (action.type === 'open-course') return pushRoute(state, { kind: 'course-detail', courseId: action.courseId })
  if (action.type === 'open-lesson') return pushRoute(state, { kind: 'lesson', courseId: action.courseId, lessonId: action.lessonId })
  if (action.type === 'open-exam') return pushRoute(state, { kind: 'exam', examId: action.examId })
  const previousPage = state.history.at(-1)
  return previousPage ? { route: previousPage, history: state.history.slice(0, -1) } : state
}

export const PAGE_LABELS: Record<AppPage, string> = {
  home: 'الرئيسية',
  courses: 'مقرراتي',
  schedule: 'الجدول الدراسي',
  progress: 'تقدمي',
  'control-center': 'التحكم بدون استخدام اليدين',
  settings: 'الإعدادات',
  exams: 'الاختبارات',
}

export const VOICE_INTENT_PAGES: Record<NavigationIntent, AppPage> = {
  home: 'home',
  courses: 'courses',
  schedule: 'schedule',
  progress: 'progress',
  'control-center': 'control-center',
}

