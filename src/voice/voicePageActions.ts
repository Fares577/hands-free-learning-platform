import { normalizeArabic } from './interpretCommand'

export type VoiceTargetKind = 'button' | 'link' | 'input' | 'textarea' | 'select' | 'checkable' | 'heading' | 'landmark' | 'option'
export type VoicePageTarget = {
  readonly native: unknown
  readonly name: string
  readonly description: string
  readonly kind: VoiceTargetKind
  readonly disabled: boolean
  readonly visible: boolean
  readonly destructive: boolean
  readonly readOnly?: boolean
  readonly value?: string
  readonly maxLength?: number
}
export type VoiceScrollTarget = { readonly native: unknown; readonly id: string }
export type VoicePageScope = { readonly native: unknown; readonly id: string; readonly isModal: boolean }

/** Browser operations are injected so the command behavior can be exercised with node:test fakes. */
export type VoicePageEnvironment = {
  getScope: () => VoicePageScope | null
  getTargets: (scope: VoicePageScope, includeSections?: boolean) => VoicePageTarget[]
  getFocusedField: (scope: VoicePageScope) => VoicePageTarget | null
  getFocusableControls: (scope: VoicePageScope) => VoicePageTarget[]
  isUsable: (scope: VoicePageScope, target: VoicePageTarget) => boolean
  getAccessibleName: (target: VoicePageTarget) => string
  focus: (target: VoicePageTarget) => void
  activate: (target: VoicePageTarget) => void
  describe: (target: VoicePageTarget) => string
  setValue: (target: VoicePageTarget, value: string) => boolean
  clearValue: (target: VoicePageTarget) => boolean
  select: (target: VoicePageTarget) => boolean
  getFocusedSelectOptions: (scope: VoicePageScope) => VoicePageTarget[]
  closeTopDialog: (scope: VoicePageScope) => boolean
  getScroller: (scope: VoicePageScope) => VoiceScrollTarget | null
  scrollBy: (target: VoiceScrollTarget, amount: number) => void
  scrollTo: (target: VoiceScrollTarget, edge: 'top' | 'bottom') => void
  canScroll: (target: VoiceScrollTarget, direction: -1 | 1) => boolean
  requestFrame: (callback: (time: number) => void) => number
  cancelFrame: (frame: number) => void
  isPageVisible: () => boolean
  isScopeCurrent: (scopeId: string) => boolean
}

export type VoicePageIntent =
  | 'scroll-top' | 'scroll-bottom' | 'scroll-up' | 'scroll-down' | 'scroll-page-up' | 'scroll-page-down'
  | 'start-scroll-up' | 'start-scroll-down' | 'stop-scroll'
  | 'activate-named-target' | 'open-named-target' | 'focus-named-field' | 'select-named-option'
  | 'type-text' | 'clear-focused-field' | 'next-control' | 'previous-control' | 'close-dialog'
  | 'explain-named-target' | 'choose-first-target' | 'choose-second-target' | 'confirm-voice-action'
  | 'cancel' | 'start-dictation' | 'stop-dictation'

type PendingTarget = { intent: 'activate-named-target' | 'open-named-target' | 'focus-named-field' | 'select-named-option' | 'explain-named-target'; candidates: VoicePageTarget[]; argument: string; scopeId: string; expiresAt: number }
type PendingConfirmation = { target: VoicePageTarget; name: string; scopeId: string; expiresAt: number }

const ALLOWED_NAMED_INTENTS = new Set<PendingTarget['intent']>([
  'activate-named-target', 'open-named-target', 'focus-named-field', 'select-named-option', 'explain-named-target',
])
const DESTRUCTIVE_WORDS = /(?:حذف|احذف|امسح|إرسال|ارسل|إرسال|تسليم|اعتماد|اعتمد|رفض|انشر|نشر|publish|delete|submit|approve|reject|send|purchase|buy)/iu

function normalizedWords(value: string) { return normalizeArabic(value).toLocaleLowerCase('ar-EG') }

function targetMatches(name: string, query: string) {
  const normalizedName = normalizedWords(name)
  const normalizedQuery = normalizedWords(query)
  return Boolean(normalizedQuery) && normalizedName === normalizedQuery
}

export class VoicePageActionController {
  private readonly environment: VoicePageEnvironment
  private pendingTarget: PendingTarget | null = null
  private pendingConfirmation: PendingConfirmation | null = null
  private scrollFrame: number | null = null
  private scrollTarget: VoiceScrollTarget | null = null
  private scrollScopeId = ''
  private scrollDirection: -1 | 1 = 1
  private lastScrollTime = 0

  constructor(environment: VoicePageEnvironment) { this.environment = environment }

  execute(intent: VoicePageIntent, argument = ''): string {
    if (intent === 'stop-scroll') return this.stopScroll()
    const scope = this.environment.getScope()
    if (!scope) return 'لا توجد مساحة عمل متاحة للتفاعل الصوتي الآن.'

    if (intent === 'cancel') {
      this.pendingTarget = null
      this.pendingConfirmation = null
      this.stopScroll()
      return 'تم إلغاء الإجراء الصوتي المعلّق.'
    }
    if (intent === 'confirm-voice-action') return this.confirmPendingAction(scope)
    if (intent === 'choose-first-target') return this.choosePendingTarget(scope, 0)
    if (intent === 'choose-second-target') return this.choosePendingTarget(scope, 1)
    if (intent === 'close-dialog') {
      this.stopScroll()
      return this.environment.closeTopDialog(scope) ? 'تم إغلاق النافذة الحالية.' : 'لا توجد نافذة حوار مفتوحة يمكن إغلاقها.'
    }
    if (intent === 'start-dictation' || intent === 'stop-dictation') return this.toggleDictation(scope, intent)
    if (intent.startsWith('scroll-') || intent.startsWith('start-scroll-')) return this.scroll(intent, scope)
    if (intent === 'type-text') return this.typeText(scope, argument)
    if (intent === 'clear-focused-field') return this.clearFocusedField(scope)
    if (intent === 'next-control' || intent === 'previous-control') return this.moveFormFocus(scope, intent === 'next-control' ? 1 : -1)

    if (ALLOWED_NAMED_INTENTS.has(intent as PendingTarget['intent'])) {
      if (!argument.trim()) return 'اذكر الاسم الظاهر للعنصر بعد الأمر.'
      return this.performNamedAction(scope, intent as PendingTarget['intent'], argument.trim())
    }
    return 'هذا الأمر غير متاح في هذه الصفحة.'
  }

  stopScroll(): string {
    if (this.scrollFrame !== null) this.environment.cancelFrame(this.scrollFrame)
    this.scrollFrame = null
    this.scrollTarget = null
    this.scrollScopeId = ''
    this.lastScrollTime = 0
    return 'تم إيقاف التمرير المستمر.'
  }

  stopForNavigation(): void {
    this.stopScroll()
    this.pendingTarget = null
    this.pendingConfirmation = null
  }

  dispose(): void { this.stopForNavigation() }

  private performNamedAction(scope: VoicePageScope, intent: PendingTarget['intent'], argument: string): string {
    const includeSections = intent === 'open-named-target' || intent === 'explain-named-target'
    const targets = this.environment.getTargets(scope, includeSections)
      .filter((target) => this.environment.isUsable(scope, target))
    const exact = targets.filter((target) => targetMatches(target.name, argument))
    const matches = exact.length ? exact : targets.filter((target) => {
      const name = normalizedWords(target.name)
      const query = normalizedWords(argument)
      return name.startsWith(query) || name.includes(` ${query}`)
    })
    if (!matches.length) return `لم أجد عنصرًا متاحًا باسم «${argument}» داخل الصفحة الحالية.`
    if (matches.length > 1) {
      this.pendingTarget = { intent, candidates: matches, argument, scopeId: scope.id, expiresAt: Date.now() + 15_000 }
      return `وجدت أكثر من عنصر باسم «${argument}». قل «اختر الأول» أو «اختر الثاني»؛ ولم أنفذ أي إجراء.`
    }
    return this.performTarget(scope, intent, matches[0])
  }

  private choosePendingTarget(scope: VoicePageScope, index: number): string {
    const pending = this.pendingTarget
    this.pendingTarget = null
    if (!pending || pending.scopeId !== scope.id || !this.environment.isScopeCurrent(pending.scopeId) || pending.expiresAt < Date.now()) return 'لا يوجد اختيار صوتي معلّق. اذكر اسم العنصر مرة أخرى.'
    const target = pending.candidates[index]
    if (!target || !this.environment.isUsable(scope, target)) return 'لم يعد العنصر المحدد متاحًا. اذكر اسمه مرة أخرى.'
    return this.performTarget(scope, pending.intent, target)
  }

  private performTarget(scope: VoicePageScope, intent: PendingTarget['intent'], target: VoicePageTarget): string {
    if (!this.environment.isUsable(scope, target)) return 'لم يعد العنصر متاحًا؛ لم أنفذ الإجراء.'
    if (intent === 'explain-named-target') {
      const description = this.environment.describe(target)
      return description ? `${target.name}: ${description}` : `${target.name}، لا يتوفر وصف إضافي لهذا العنصر.`
    }
    if (intent === 'focus-named-field') {
      if (!['input', 'textarea', 'select'].includes(target.kind)) return 'هذا الاسم لا يشير إلى خانة إدخال متاحة.'
      this.environment.focus(target)
      return `تم الانتقال إلى خانة «${target.name}».`
    }
    if (intent === 'select-named-option') {
      if (target.kind === 'select' || target.kind === 'checkable' || target.kind === 'option') {
        return this.environment.select(target) ? `تم تحديد «${target.name}».` : `تعذر تحديد «${target.name}».`
      }
      return 'هذا العنصر ليس خيارًا قابلًا للتحديد.'
    }
    if (intent === 'open-named-target' && ['heading', 'landmark'].includes(target.kind)) {
      this.environment.focus(target)
      return `تم الانتقال إلى قسم «${target.name}».`
    }
    if (!['button', 'link', 'checkable'].includes(target.kind)) return 'هذا العنصر غير قابل للتفعيل الصوتي.'
    if (target.kind === 'link' && !this.environment.isUsable(scope, target)) return 'الرابط غير متاح في الصفحة الحالية.'
    if (target.destructive || DESTRUCTIVE_WORDS.test(target.name)) {
      this.pendingConfirmation = { target, name: target.name, scopeId: scope.id, expiresAt: Date.now() + 15_000 }
      return `هذا الإجراء قد يرسل أو يغيّر بيانات حساسة. قل «أكد الإجراء» للتنفيذ أو «إلغاء» للتراجع.`
    }
    this.environment.activate(target)
    return `تم تفعيل «${target.name}».`
  }

  private confirmPendingAction(scope: VoicePageScope): string {
    const pending = this.pendingConfirmation
    this.pendingConfirmation = null
    if (!pending || pending.scopeId !== scope.id || !this.environment.isScopeCurrent(pending.scopeId) || pending.expiresAt < Date.now()) return 'لا يوجد إجراء حساس ينتظر التأكيد.'
    if (!this.environment.isUsable(scope, pending.target) || this.environment.getAccessibleName(pending.target) !== pending.name) {
      return 'تغير العنصر أو لم يعد متاحًا؛ لم أنفذ الإجراء.'
    }
    this.environment.activate(pending.target)
    return `تم تنفيذ الإجراء المؤكد على «${pending.name}».`
  }

  private typeText(scope: VoicePageScope, value: string): string {
    const field = this.environment.getFocusedField(scope)
    if (!field || !this.environment.isUsable(scope, field) || field.readOnly) return 'انتقل أولًا إلى خانة نصية قابلة للتحرير.'
    if (!value.trim()) return 'لم ألتقط نصًا لإدخاله.'
    const bounded = field.maxLength && field.maxLength > 0 ? value.slice(0, field.maxLength) : value.slice(0, 2000)
    return this.environment.setValue(field, bounded) ? 'تم إدخال النص في الخانة الحالية.' : 'تعذر إدخال النص في هذه الخانة.'
  }

  private clearFocusedField(scope: VoicePageScope): string {
    const field = this.environment.getFocusedField(scope)
    if (!field || !this.environment.isUsable(scope, field) || field.readOnly) return 'لا توجد خانة نصية قابلة للمسح مركّز عليها.'
    return this.environment.clearValue(field) ? `تم مسح محتوى «${field.name}».` : 'تعذر مسح الخانة الحالية.'
  }

  private moveFormFocus(scope: VoicePageScope, direction: -1 | 1): string {
    const controls = this.environment.getFocusableControls(scope).filter((target) => this.environment.isUsable(scope, target))
    if (!controls.length) return 'لا توجد عناصر نموذج متاحة للانتقال إليها.'
    const active = this.environment.getFocusedField(scope)
    const index = active ? controls.indexOf(active) : -1
    const next = controls[index < 0 ? (direction > 0 ? 0 : controls.length - 1) : index + direction]
    if (!next) return direction > 0 ? 'وصلت إلى آخر عنصر نموذج.' : 'وصلت إلى أول عنصر نموذج.'
    this.environment.focus(next)
    return `تم الانتقال إلى «${next.name}».`
  }

  private toggleDictation(scope: VoicePageScope, intent: 'start-dictation' | 'stop-dictation'): string {
    const label = intent === 'start-dictation' ? 'إملاء الإجابة صوتيًا' : 'إيقاف الإملاء'
    const matches = this.environment.getTargets(scope).filter((target) => target.kind === 'button' && targetMatches(target.name, label) && this.environment.isUsable(scope, target))
    if (matches.length !== 1) return intent === 'start-dictation' ? 'الإملاء غير متاح في هذا السؤال؛ استخدم خانة إدخال أخرى.' : 'لا توجد جلسة إملاء ظاهرة لإيقافها.'
    this.environment.activate(matches[0])
    return intent === 'start-dictation' ? 'بدأ الإملاء. ستُضاف الكلمات إلى خانة الإجابة.' : 'تم إيقاف الإملاء.'
  }

  private scroll(intent: VoicePageIntent, scope: VoicePageScope): string {
    if (intent === 'start-scroll-down' || intent === 'start-scroll-up') {
      this.stopScroll()
      const target = this.environment.getScroller(scope)
      if (!target) return 'لا توجد مساحة قابلة للتمرير في الصفحة الحالية.'
      this.scrollTarget = target
      this.scrollScopeId = scope.id
      this.scrollDirection = intent === 'start-scroll-down' ? 1 : -1
      this.lastScrollTime = 0
      this.scrollFrame = this.environment.requestFrame(this.continueScroll)
      return intent === 'start-scroll-down' ? 'بدأ التمرير المستمر إلى أسفل. قل «توقف عن التمرير» لإيقافه.' : 'بدأ التمرير المستمر إلى أعلى. قل «توقف عن التمرير» لإيقافه.'
    }

    this.stopScroll()
    const target = this.environment.getScroller(scope)
    if (!target) return 'لا توجد مساحة قابلة للتمرير في الصفحة الحالية.'
    if (intent === 'scroll-top') { this.environment.scrollTo(target, 'top'); return 'تم الانتقال إلى أعلى الصفحة.' }
    if (intent === 'scroll-bottom') { this.environment.scrollTo(target, 'bottom'); return 'تم الانتقال إلى آخر الصفحة.' }
    const direction: -1 | 1 = intent === 'scroll-up' || intent === 'scroll-page-up' ? -1 : 1
    const distance = intent === 'scroll-page-up' || intent === 'scroll-page-down' ? 0.85 : 0.35
    this.environment.scrollBy(target, direction * distance)
    return direction < 0 ? 'تم التمرير إلى أعلى قليلًا.' : 'تم التمرير إلى أسفل قليلًا.'
  }

  private continueScroll = (time: number) => {
    const target = this.scrollTarget
    if (!target || !this.environment.isPageVisible() || !this.environment.isScopeCurrent(this.scrollScopeId)
      || !this.environment.canScroll(target, this.scrollDirection)) {
      this.stopScroll()
      return
    }
    const elapsed = this.lastScrollTime ? Math.min(time - this.lastScrollTime, 50) : 16
    this.lastScrollTime = time
    this.environment.scrollBy(target, this.scrollDirection * elapsed * 0.24)
    this.scrollFrame = this.environment.requestFrame(this.continueScroll)
  }
}

const INTERACTIVE_SELECTOR = 'button, a[href], input:not([type="hidden"]):not([type="password"]):not([type="file"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"]'
const FORM_SELECTOR = 'input:not([type="hidden"]):not([type="password"]):not([type="file"]), select, textarea, [contenteditable="true"]'
const FOCUS_SELECTOR = `${INTERACTIVE_SELECTOR}, [tabindex]:not([tabindex="-1"])`
const SECTION_SELECTOR = 'h1, h2, h3, h4, [role="heading"], main, section[aria-label], section[aria-labelledby], [role="region"][aria-label], [role="region"][aria-labelledby]'
const DANGEROUS_NAME = /(?:حذف|احذف|إرسال|ارسل|تسليم|اعتماد|اعتمد|رفض|انشر|نشر|publish|delete|submit|approve|reject|send|purchase|buy)/iu

function elementVisible(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"]')) return false
  if (element.matches(':disabled, [aria-disabled="true"]')) return false
  const style = window.getComputedStyle(element)
  const rect = element.getBoundingClientRect()
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0' && rect.width > 0 && rect.height > 0
}

function getAccessibleName(element: HTMLElement): string {
  const labelledBy = element.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim()
  const label = (element as HTMLInputElement).labels ? [...(element as HTMLInputElement).labels!].map((item) => item.textContent ?? '').join(' ').trim() : ''
  const value = element instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(element.type) ? element.value : ''
  return (element.getAttribute('aria-label') || labelledBy || label || value || element.getAttribute('title') || element.innerText || element.textContent || element.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim()
}

function getDescription(element: HTMLElement): string {
  const describedBy = element.getAttribute('aria-describedby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
  return (element.getAttribute('aria-description') || describedBy || element.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
}

function wrapTarget(element: HTMLElement): VoicePageTarget {
  const kind: VoiceTargetKind = element.matches('input, textarea, select')
    ? element instanceof HTMLTextAreaElement ? 'textarea' : element instanceof HTMLSelectElement ? 'select' : ['checkbox', 'radio'].includes((element as HTMLInputElement).type) ? 'checkable' : 'input'
    : element.matches('a[href], [role="link"]') ? 'link'
      : element.matches('button, [role="button"]') ? 'button'
        : element.matches('h1, h2, h3, h4, [role="heading"]') ? 'heading' : 'landmark'
  const name = getAccessibleName(element)
  const input = element as HTMLInputElement
  return {
    native: element,
    name,
    description: getDescription(element),
    kind,
    disabled: element.matches(':disabled, [aria-disabled="true"]'),
    visible: elementVisible(element),
    destructive: DANGEROUS_NAME.test(name) || element.matches('[data-assistive-sensitive="true"]') || (element instanceof HTMLButtonElement && element.type === 'submit'),
    readOnly: input.readOnly || element.getAttribute('contenteditable') !== 'true' && kind === 'landmark',
    value: 'value' in element ? String((element as HTMLInputElement).value) : undefined,
    maxLength: 'maxLength' in element ? Number((element as HTMLInputElement).maxLength) : undefined,
  }
}

function asHTMLElement(target: VoicePageTarget): HTMLElement | null {
  return target.native instanceof HTMLElement ? target.native : null
}

function scopeInfo(): VoicePageScope | null {
  const visibleModal = [...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [aria-modal="true"]')].filter(elementVisible).at(-1)
  const native = visibleModal ?? document.getElementById('app-shell-workspace') ?? document.querySelector<HTMLElement>('.main-content') ?? document.querySelector<HTMLElement>('main')
  return native ? { native, id: visibleModal ? `modal:${visibleModal.id || visibleModal.getAttribute('aria-label') || ''}` : `page:${native.id || native.className}`, isModal: Boolean(visibleModal) } : null
}

export function createBrowserVoicePageEnvironment(): VoicePageEnvironment {
  const scrollers = new Map<string, HTMLElement | Document>()
  const targets = (scope: VoicePageScope, includeSections = false) => {
    const root = scope.native as HTMLElement
    const selector = includeSections ? `${INTERACTIVE_SELECTOR}, ${SECTION_SELECTOR}` : INTERACTIVE_SELECTOR
    const elements = [...root.querySelectorAll<HTMLElement>(selector)]
    if (root.matches(selector)) elements.unshift(root)
    const wrapped = [...new Set(elements)].map(wrapTarget)
    if (!includeSections) {
      const focusedField = focused(scope)
      if (focusedField?.kind === 'select') {
        const select = focusedField.native as HTMLSelectElement
        wrapped.push(...[...select.options].filter((option) => !option.disabled).map((option) => ({
          ...wrapTarget(option), native: option, name: option.label || option.textContent || '', kind: 'option' as const,
          visible: true, disabled: option.disabled, destructive: false,
        })))
      }
    }
    return wrapped
  }
  const focused = (scope: VoicePageScope) => {
    const element = document.activeElement
    return element instanceof HTMLElement && (scope.native as HTMLElement).contains(element) && element.matches(FORM_SELECTOR) ? wrapTarget(element) : null
  }
  return {
    getScope: scopeInfo,
    getTargets: targets,
    getFocusedField: focused,
    getFocusableControls: (scope) => [...(scope.native as HTMLElement).querySelectorAll<HTMLElement>(FOCUS_SELECTOR)].map(wrapTarget),
    isUsable: (scope, target) => {
      const element = asHTMLElement(target)
      if (!element || !scope.native || !(scope.native as HTMLElement).contains(element) || !elementVisible(element)) return false
      if (element instanceof HTMLInputElement && ['password', 'file', 'hidden'].includes(element.type)) return false
      if (element instanceof HTMLAnchorElement && element.origin !== window.location.origin) return false
      return true
    },
    getAccessibleName: (target) => { const element = asHTMLElement(target); return element ? getAccessibleName(element) : '' },
    focus: (target) => { const element = asHTMLElement(target); if (element) { element.focus({ preventScroll: true }); element.scrollIntoView({ block: 'nearest', behavior: 'auto' }) } },
    activate: (target) => { const element = asHTMLElement(target); if (element) element.click() },
    describe: (target) => target.description,
    setValue: (target, value) => {
      const element = asHTMLElement(target)
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || element.readOnly || element.disabled) return false
      const prototype = Object.getPrototypeOf(element) as object
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
      if (setter) setter.call(element, value)
      else element.value = value
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    },
    clearValue: (target) => {
      const element = asHTMLElement(target)
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || element.readOnly || element.disabled) return false
      const prototype = Object.getPrototypeOf(element) as object
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
      if (setter) setter.call(element, '')
      else element.value = ''
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward', data: null }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    },
    select: (target) => {
      const element = asHTMLElement(target)
      if (element instanceof HTMLSelectElement) {
        const options = [...element.options].filter((option) => normalizeArabic(option.label || option.textContent || '') === normalizeArabic(target.name))
        if (options.length !== 1) return false
        element.value = options[0].value
        element.dispatchEvent(new Event('change', { bubbles: true }))
        return true
      }
      if (element instanceof HTMLOptionElement && element.parentElement instanceof HTMLSelectElement) {
        const select = element.parentElement
        select.value = element.value
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return true
      }
      if (element instanceof HTMLInputElement && element.type === 'checkbox') { if (!element.checked) element.click(); return true }
      if (element instanceof HTMLInputElement && element.type === 'radio') { if (!element.checked) element.click(); return true }
      if (element instanceof HTMLOptionElement && element.parentElement instanceof HTMLSelectElement) {
        const select = element.parentElement
        select.value = element.value
        select.dispatchEvent(new Event('change', { bubbles: true }))
        return true
      }
      if (element instanceof HTMLLabelElement) { element.click(); return true }
      return false
    },
    getFocusedSelectOptions: (scope) => {
      const element = document.activeElement
      if (!(element instanceof HTMLSelectElement) || !(scope.native as HTMLElement).contains(element)) return []
      return [...element.options].filter((option) => !option.disabled).map((option) => ({ ...wrapTarget(option as unknown as HTMLElement), native: option, name: option.label || option.textContent || '', kind: 'option' as const, visible: true, disabled: option.disabled, destructive: false }))
    },
    closeTopDialog: (scope) => {
      if (!scope.isModal) return false
      const root = scope.native as HTMLElement
      const closeNames = /^(?:إغلاق|إلغاء|رجوع|close|cancel|dismiss)$/iu
      const closeTarget = [...root.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR)].map(wrapTarget).find((target) => closeNames.test(target.name) && target.visible && !target.disabled)
      if (!closeTarget) return false
      asHTMLElement(closeTarget)?.click()
      return true
    },
    getScroller: (scope) => {
      const root = scope.native as HTMLElement
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const candidates = [...(active ? [active, ...getAncestors(active, root)] : []), ...root.querySelectorAll<HTMLElement>('*'), root]
      const chosen = candidates.find((element) => {
        const style = window.getComputedStyle(element)
        return element.scrollHeight > element.clientHeight && /(auto|scroll)/.test(style.overflowY)
      })
      const native = chosen ?? document.scrollingElement as HTMLElement | null
      if (!native) return null
      const id = scope.isModal ? `modal-scroll:${scope.id}` : 'document-scroll'
      scrollers.set(id, native)
      return { native, id }
    },
    scrollBy: (target, amount) => { const native = scrollers.get(target.id); if (native instanceof HTMLElement) native.scrollTop += amount; else if (native) window.scrollBy({ top: amount, behavior: 'auto' }) },
    scrollTo: (target, edge) => {
      const native = scrollers.get(target.id)
      if (native instanceof HTMLElement) native.scrollTop = edge === 'top' ? 0 : native.scrollHeight
      else window.scrollTo({ top: edge === 'top' ? 0 : document.documentElement.scrollHeight, behavior: 'auto' })
    },
    canScroll: (target, direction) => {
      const native = scrollers.get(target.id)
      if (native instanceof HTMLElement) return direction < 0 ? native.scrollTop > 0 : native.scrollTop + native.clientHeight < native.scrollHeight - 1
      const y = window.scrollY
      return direction < 0 ? y > 0 : y + window.innerHeight < document.documentElement.scrollHeight - 1
    },
    requestFrame: (callback) => window.requestAnimationFrame(callback),
    cancelFrame: (frame) => window.cancelAnimationFrame(frame),
    isPageVisible: () => document.visibilityState === 'visible',
    isScopeCurrent: (scopeId) => scopeInfo()?.id === scopeId,
  }
}

function getAncestors(element: HTMLElement, root: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = []
  let current = element.parentElement
  while (current && current !== root) { result.push(current); current = current.parentElement }
  result.push(root)
  return result
}
