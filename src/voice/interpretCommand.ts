import { COMMAND_REGISTRY, type CommandIntent } from './commandRegistry'

export type VoiceIntent = CommandIntent
export type NavigationIntent = Extract<VoiceIntent, 'home' | 'courses' | 'schedule' | 'progress' | 'control-center'>

export type CommandInterpretation =
  | { status: 'recognized'; intent: VoiceIntent; intentLabel: string; matchedPhrase: string; argument?: string }
  | { status: 'ambiguous'; candidates: NavigationIntent[]; message: string }
  | { status: 'unknown'; message: string }

export const INTENT_LABELS = Object.fromEntries(COMMAND_REGISTRY.map(({ intent, label }) => [intent, label])) as Record<VoiceIntent, string>
export const COMMAND_PHRASES = Object.fromEntries(COMMAND_REGISTRY.map(({ intent, phrases }) => [intent, phrases])) as Record<VoiceIntent, readonly string[]>

const exactPhraseIndex = new Map<string, VoiceIntent>()
for (const [intent, phrases] of Object.entries(COMMAND_PHRASES) as [VoiceIntent, readonly string[]][]) {
  for (const phrase of phrases) exactPhraseIndex.set(normalizeArabic(phrase), intent)
}
const prefixedCommandPhrases = COMMAND_REGISTRY
  .filter((command) => command.prefix)
  .flatMap(({ intent, phrases }) => phrases.map((phrase) => ({ prefix: normalizeArabic(phrase), intent })))
  .sort((left, right) => right.prefix.length - left.prefix.length)

const NEGATION_TOKENS = new Set([
  'مش', 'ما', 'لا', 'لن', 'ليس', 'ليست', 'متفتحش', 'ماتفتحش', 'تفتحش',
  'متروحش', 'ماتروحش', 'تروحش', 'متدخلش', 'ماتدخلش', 'تدخلش', 'متوقفش', 'ماتوقفش', 'توقفش',
  'متشوفش', 'ماتشوفش', 'تشوفش', 'مشعايز', 'مشعاوز',
])

const ACTION_TOKENS = new Set([
  'افتح', 'افتحي', 'روح', 'روحي', 'ارجع', 'ارجعي', 'ادخل', 'ادخلي', 'وريني',
  'عايز', 'عاوزه', 'عاوز', 'عايزة', 'عاوزة', 'اشوف', 'شوف', 'اريد', 'عندي', 'وصلت', 'اقفل', 'اوقف', 'وقف', 'اسكت', 'توقف',
])

const EXTRA_CONTROLLED_TOKENS = [
  'عاوز', 'عاوزه', 'عايزة', 'عاوزة', 'افتحي', 'روحي', 'ارجعي', 'ادخلي', 'الصفحه',
  'المقرر', 'المواد', 'الكورس', 'كورساتي', 'جدولي', 'المواعيد', 'مستواي', 'مستوايا',
  'اعدادات', 'التحكم', 'الصوتي', 'فضلك', 'لو', 'سمحت', 'ممكن', 'من', 'على', 'الى',
  'في', 'ايه', 'لفين', 'فين', 'اشوف', 'شوف', 'وصلت', 'عندي', 'ادخل', 'روح', 'ارجع',
  'عايز', 'وريني', 'افتح', 'الرئيسيه', 'الرئيسية', 'كمان', 'ثم',
]
const CONTROLLED_VOCABULARY = new Set([
  ...Object.values(COMMAND_PHRASES).flatMap((phrases) => phrases.flatMap((phrase) => normalizeArabic(phrase).split(' '))),
  ...EXTRA_CONTROLLED_TOKENS,
])

const AMBIGUOUS_MESSAGE = 'قد تقصد أكثر من قسم. قل أمرًا واحدًا بوضوح، مثل «افتح مقرراتي».'
const UNKNOWN_MESSAGE = 'لم أفهم الأمر. جرّب عبارة مثل «افتح الرئيسية» أو «وريني المقررات».'
const INTENT_CONTENT_TOKENS: Record<NavigationIntent, Set<string>> = {
  home: new Set(['الرئيسية', 'الصفحة']),
  courses: new Set(['مقرراتي', 'المقررات', 'مقررات', 'المقرر', 'موادي', 'المواد', 'الكورسات', 'كورساتي', 'الكورس']),
  schedule: new Set(['الجدول', 'جدولي', 'مواعيدي', 'المواعيد', 'الدراسي']),
  progress: new Set(['تقدمي', 'مستوايا', 'مستواي', 'الدراسة', 'لفين', 'فين']),
  'control-center': new Set(['مركز', 'التحكم', 'اعدادات', 'الصوتي']),
}
const ALL_INTENT_CONTENT_TOKENS = new Set([
  ...Object.values(INTENT_CONTENT_TOKENS).flatMap((tokens) => [...tokens]),
  'درس', 'الدرس', 'دروس', 'اختبار', 'الاختبار', 'الاختبارات', 'تقييم', 'تقييمات', 'التقييم', 'التقييمات',
  'دعوة', 'دعوات', 'الدعوات', 'نتيجة', 'نتائج', 'النتيجة', 'النتائج', 'سؤال', 'السؤال', 'إجابة', 'الاجابة',
])

/** Normalize only common Arabic orthographic variants and separators; words and negation stay intact. */
export function normalizeArabic(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[\u200E\u200F\u202A-\u202E]/g, '')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/[\s\u00A0]+/g, ' ')
    .trim()
}

function hasAny(tokens: Set<string>, values: string[]) {
  return values.some((value) => tokens.has(value))
}

function hasAll(tokens: Set<string>, values: string[]) {
  return values.every((value) => tokens.has(value))
}

function isNegated(tokens: Set<string>) {
  return [...tokens].some((token) => NEGATION_TOKENS.has(token) || /^(?:ما|مات|مت|ت)[ء-ي]+ش$/.test(token))
}

function tokenize(normalized: string) {
  const tokens = new Set<string>()
  for (const token of normalized.split(' ')) {
    // Arabic conjunction waw is commonly attached to the next word (e.g. والجدول).
    const withoutConjunction = token.startsWith('و') ? token.slice(1) : ''
    if (withoutConjunction && CONTROLLED_VOCABULARY.has(withoutConjunction)) tokens.add(withoutConjunction)
    else tokens.add(token)
  }
  return tokens
}

function isStopCommand(normalized: string, tokens: Set<string>) {
  if (exactPhraseIndex.get(normalized) === 'stop-listening') return true
  if (/^(?:توقف|اسكت)(?: |$)/.test(normalized) || / (?:و ?|ثم )(?:توقف|اسكت)(?: |$)/.test(normalized)) return true
  const hasStopPhrase = (phrase: string) => normalized === phrase || normalized.includes(phrase)
  if (hasStopPhrase('اوقف الاستماع') || hasStopPhrase('وقف الاستماع')) return true
  return hasStopPhrase('اقفل التحكم الصوتي') && hasAll(tokens, ['التحكم', 'الصوتي'])
}

function candidateIntents(tokens: Set<string>): NavigationIntent[] {
  if ([...tokens].some((token) => !CONTROLLED_VOCABULARY.has(token))) return []
  const hasAction = hasAny(tokens, [...ACTION_TOKENS])
  const candidates: NavigationIntent[] = []

  if (hasAction && tokens.has('الرئيسية')) candidates.push('home')
  if (hasAction && hasAny(tokens, ['مقرراتي', 'المقررات', 'مقررات', 'المقرر', 'موادي', 'المواد', 'الكورسات', 'كورساتي', 'الكورس'])) candidates.push('courses')
  if (hasAction && hasAny(tokens, ['الجدول', 'جدولي', 'مواعيدي', 'المواعيد'])) candidates.push('schedule')
  if (hasAction && hasAny(tokens, ['تقدمي', 'مستوايا', 'مستواي'])) candidates.push('progress')
  if (hasAction && ((tokens.has('مركز') && tokens.has('التحكم')) || (tokens.has('اعدادات') && tokens.has('التحكم')) || (tokens.has('التحكم') && tokens.has('الصوتي')))) candidates.push('control-center')

  // “وصلت لفين في الدراسة” is a bounded progress template, not a keyword-only trigger.
  if (tokens.has('وصلت') && hasAny(tokens, ['لفين', 'فين']) && tokens.has('الدراسة')) candidates.push('progress')
  // “عندي إيه في الجدول” is a bounded schedule question.
  if (tokens.has('عندي') && tokens.has('ايه') && tokens.has('الجدول')) candidates.push('schedule')

  return [...new Set(candidates)]
}

export function interpretCommand(transcript: string): CommandInterpretation {
  const normalized = normalizeArabic(transcript)
  if (!normalized) return { status: 'unknown', message: UNKNOWN_MESSAGE }
  const tokens = tokenize(normalized)
  const exactIntent = exactPhraseIndex.get(normalized)
  if (exactIntent === 'stop-scroll') {
    return { status: 'recognized', intent: exactIntent, intentLabel: INTENT_LABELS[exactIntent], matchedPhrase: normalized }
  }
  const informationalQuestion = (exactIntent === 'available-commands' && normalized.startsWith('ما هي '))
    || normalized === normalizeArabic('ما وصف') || normalized.startsWith(`${normalizeArabic('ما وصف')} `)

  // A negated utterance is never treated as an instruction. This also prevents a negated stop
  // phrase from stopping the session or allowing a second clause to trigger navigation.
  if (isNegated(tokens) && !informationalQuestion) return { status: 'unknown', message: 'الأمر منفي أو غير واضح، لذلك لم أنفّذ أي إجراء. أعد صياغته من فضلك.' }

  // Stop is checked first so a combined stop + navigation utterance can never navigate instead.
  if (isStopCommand(normalized, tokens) && exactIntent !== 'stop-dictation') {
    return { status: 'recognized', intent: 'stop-listening', intentLabel: INTENT_LABELS['stop-listening'], matchedPhrase: normalized }
  }

  if (exactIntent) {
    return { status: 'recognized', intent: exactIntent, intentLabel: INTENT_LABELS[exactIntent], matchedPhrase: normalized }
  }

  const prefixedCommand = prefixedCommandPhrases.find(({ prefix }) => normalized.startsWith(`${prefix} `))
  if (prefixedCommand) {
    const prefixWordCount = prefixedCommand.prefix.split(' ').length
    const argument = normalized.split(' ').slice(prefixWordCount).join(' ')
    return { status: 'recognized', intent: prefixedCommand.intent, intentLabel: INTENT_LABELS[prefixedCommand.intent], matchedPhrase: normalized, argument }
  }

  const candidates = candidateIntents(tokens)
  if (candidates.length > 1) return { status: 'ambiguous', candidates, message: AMBIGUOUS_MESSAGE }
  if (candidates.length === 1) {
    const intent = candidates[0]
    const otherIntentContent = [...tokens].some((token) => ALL_INTENT_CONTENT_TOKENS.has(token) && !INTENT_CONTENT_TOKENS[intent].has(token))
    if (otherIntentContent) return { status: 'unknown', message: UNKNOWN_MESSAGE }
    return { status: 'recognized', intent, intentLabel: INTENT_LABELS[intent], matchedPhrase: normalized }
  }
  return { status: 'unknown', message: UNKNOWN_MESSAGE }
}
