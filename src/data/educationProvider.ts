import { DEMO_COURSES as fixtureCourses, DEMO_EXAMS as fixtureAssessments, DEMO_SCHEDULE_WEEKS as fixtureSchedule } from './demoData'
import type { DemoCourse, DemoExam } from '../education/types'
import type { DemoScheduleEntry } from './demoData'

/** Catalog boundary shared by the current local fixture and a future fetched provider. */
export interface EducationCatalogProvider {
  readonly courses: readonly DemoCourse[]
  readonly assessments: readonly DemoExam[]
  readonly scheduleWeeks: Readonly<Record<number, readonly DemoScheduleEntry[]>>
}

/** The active provider remains local-only until a later phase wires Supabase into the UI. */
export const localDemoEducationProvider: EducationCatalogProvider = Object.freeze({
  courses: fixtureCourses,
  assessments: fixtureAssessments,
  scheduleWeeks: fixtureSchedule,
})

// Consumers use this boundary rather than importing fixture literals directly.
export const DEMO_COURSES = localDemoEducationProvider.courses
export const DEMO_EXAMS = localDemoEducationProvider.assessments
export const DEMO_SCHEDULE_WEEKS = localDemoEducationProvider.scheduleWeeks
