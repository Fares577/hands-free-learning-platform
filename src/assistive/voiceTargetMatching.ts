import { normalizeArabic } from '../voice/interpretCommand'

export type VoiceTitleMatch<T> =
  | { status: 'matched'; item: T }
  | { status: 'missing' }
  | { status: 'ambiguous' }

export function extractNamedVoiceTarget(command: string, target: 'course' | 'lesson') {
  const noun = target === 'course' ? 'مقرر' : 'درس'
  const normalized = normalizeArabic(command)
  return normalized.replace(new RegExp(`^افتح (?:ال)?${noun}\\s+`), '').trim()
}

export function matchUniqueTitle<T extends { title: string }>(items: readonly T[], query: string): VoiceTitleMatch<T> {
  const normalizedQuery = normalizeArabic(query).toLocaleLowerCase('ar-EG')
  if (!normalizedQuery) return { status: 'missing' }
  const matches = items.filter((item) => normalizeArabic(item.title).toLocaleLowerCase('ar-EG') === normalizedQuery)
  if (!matches.length) return { status: 'missing' }
  if (matches.length !== 1) return { status: 'ambiguous' }
  return { status: 'matched', item: matches[0] }
}
