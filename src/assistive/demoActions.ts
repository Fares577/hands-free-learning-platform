import { COMMAND_REGISTRY, type CommandIntent } from '../voice/commandRegistry'
import { AssistiveActionRegistry } from './assistiveControl'

const DEMO_PAGES = ['demo.home', 'demo.courses', 'demo.schedule', 'demo.progress', 'demo.control-center', 'demo.settings', 'demo.exams', 'demo.course-detail', 'demo.lesson', 'demo.exam']
const NAVIGATION_PAGES = ['home', 'courses', 'schedule', 'progress', 'control-center', 'settings', 'exams']
const ALL_INPUTS = ['voice', 'head', 'keyboard', 'pointer'] as const
const DEMO_COMMAND_INTENTS: readonly CommandIntent[] = [
  'home', 'courses', 'schedule', 'progress', 'control-center', 'stop-listening', 'help', 'available-commands', 'back', 'cancel',
  'open-first-course', 'open-second-course', 'open-third-course', 'back-to-courses', 'open-first-lesson', 'next-lesson', 'previous-lesson',
  'request-finish-lesson', 'confirm-finish-lesson', 'open-exams', 'next-question', 'previous-question', 'answer-first', 'answer-second', 'answer-third',
  'request-submit-exam', 'confirm-submit-exam',
]
export const DEMO_VOICE_INTENTS = DEMO_COMMAND_INTENTS

function commandPages(intent: CommandIntent): string[] {
  if (['help', 'available-commands', 'back', 'cancel'].includes(intent)) return DEMO_PAGES
  if (['open-first-course', 'open-second-course', 'open-third-course'].includes(intent)) return ['demo.courses']
  if (intent === 'back-to-courses') return ['demo.course-detail', 'demo.lesson']
  if (intent === 'open-first-lesson') return ['demo.course-detail']
  if (['next-lesson', 'previous-lesson', 'request-finish-lesson', 'confirm-finish-lesson'].includes(intent)) return ['demo.lesson']
  if (intent === 'open-exams') return ['demo.courses', 'demo.course-detail']
  return ['demo.exam']
}

export const DEMO_ASSISTIVE_ACTIONS = new AssistiveActionRegistry([
  {
    id: 'demo.navigate', label: 'التنقل داخل العرض التجريبي', description: 'فتح أحد أقسام Demo المتاحة.',
    roles: ['demo'], pages: DEMO_PAGES, sources: ALL_INPUTS, requiresConfirmation: false,
    isAvailable: (_context, payload) => typeof payload?.page === 'string' && NAVIGATION_PAGES.includes(payload.page),
  },
  {
    id: 'demo.activate-visible-target', label: 'تفعيل عنصر تنقل ظاهر', description: 'تفعيل عنصر معلّم ومتاح في Demo.',
    roles: ['demo'], pages: DEMO_PAGES, sources: ['head'], requiresConfirmation: false,
    isAvailable: (_context, payload) => {
      const target = payload?.target
      return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement
        && Boolean(target.dataset.headTarget)
        && target.isConnected && !target.matches(':disabled, [aria-disabled="true"], [type="submit"]')
        && !target.closest('form, [data-assistive-sensitive="true"]')
        && !/تسليم|إنهاء|حذف|نشر|اعتماد|رفض|موافقة|تأكيد/iu.test(target.innerText ?? target.getAttribute('aria-label') ?? '')
    },
  },
  ...COMMAND_REGISTRY.filter(({ action, intent }) => DEMO_COMMAND_INTENTS.includes(intent) && action !== 'navigate' && action !== 'stop-listening').map(({ intent, label }) => ({
    id: `demo.command.${intent}`,
    commandIntent: intent,
    label,
    description: `تنفيذ المقصد الحالي «${label}» عبر معالجه القائم في Demo.`,
    roles: ['demo'] as const,
    pages: commandPages(intent),
    sources: ['voice'] as const,
    requiresConfirmation: intent === 'confirm-finish-lesson' || intent === 'confirm-submit-exam',
  })),
])
