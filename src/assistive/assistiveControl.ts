import type { CommandIntent } from '../voice/commandRegistry'

export type AssistiveInputSource = 'voice' | 'dictation' | 'head' | 'keyboard' | 'pointer'
export type AssistiveRole = 'demo' | 'student' | 'teacher' | 'administrator'
export type AssistiveActionPayload = Record<string, unknown>

export type AssistiveActionContext = { role: AssistiveRole; page: string }
export type AssistiveActionDefinition = {
  id: string
  commandIntent?: CommandIntent
  label: string
  description: string
  pages: readonly string[]
  roles: readonly AssistiveRole[]
  sources: readonly AssistiveInputSource[]
  requiresConfirmation: boolean
  isAvailable?: (context: AssistiveActionContext, payload?: AssistiveActionPayload) => boolean
}
export type AssistiveActionRequest = {
  actionId: string
  source: AssistiveInputSource
  eventId: string
  payload?: AssistiveActionPayload
  confirmed?: boolean
}
export type AssistiveActionResult = {
  status: 'executed' | 'rejected' | 'confirmation-required' | 'duplicate' | 'failed'
  actionId: string
  source: AssistiveInputSource
  message: string
}
export type AssistiveActionHandler = (payload?: AssistiveActionPayload) => string | void

export class AssistiveActionRegistry {
  private readonly actions = new Map<string, AssistiveActionDefinition>()

  constructor(definitions: readonly AssistiveActionDefinition[]) {
    for (const action of definitions) {
      if (!action.id.trim() || !action.pages.length || !action.roles.length || !action.sources.length) {
        throw new Error(`Assistive action ${action.id || '(empty)'} must define explicit pages, roles, and sources.`)
      }
      if (this.actions.has(action.id)) throw new Error(`Duplicate assistive action id: ${action.id}`)
      this.actions.set(action.id, action)
    }
  }

  get(actionId: string) { return this.actions.get(actionId) }
  list() { return [...this.actions.values()] }
}

/** Checks every action against the trusted app scope before calling its existing UI handler. */
export class AssistiveActionDispatcher {
  private readonly recentEvents = new Map<string, number>()
  private registry: AssistiveActionRegistry
  private context: AssistiveActionContext
  private readonly getHandler: (actionId: string) => AssistiveActionHandler | undefined
  private readonly onResult?: (result: AssistiveActionResult) => void
  private readonly dedupeWindowMs: number

  constructor(
    registry: AssistiveActionRegistry,
    context: AssistiveActionContext,
    getHandler: (actionId: string) => AssistiveActionHandler | undefined,
    onResult?: (result: AssistiveActionResult) => void,
    dedupeWindowMs = 1200,
  ) {
    this.registry = registry
    this.context = context
    this.getHandler = getHandler
    this.onResult = onResult
    this.dedupeWindowMs = dedupeWindowMs
  }

  update(registry: AssistiveActionRegistry, context: AssistiveActionContext) {
    this.registry = registry
    this.context = context
  }

  dispatch(request: AssistiveActionRequest): AssistiveActionResult {
    const action = this.registry.get(request.actionId)
    let result: AssistiveActionResult
    if (!action) result = this.reject(request, `الإجراء غير مسجل: ${request.actionId}.`)
    else if (!action.roles.includes(this.context.role)) result = this.reject(request, 'هذا الإجراء غير متاح لهذا الدور.')
    else if (!action.pages.includes(this.context.page)) result = this.reject(request, 'هذا الإجراء غير متاح في الصفحة الحالية.')
    else if (!action.sources.includes(request.source)) result = this.reject(request, 'مصدر الإدخال غير مسموح لهذا الإجراء.')
    else if (action.isAvailable && !action.isAvailable(this.context, request.payload)) result = this.reject(request, 'الإجراء غير متاح في الحالة الحالية.')
    else if (action.requiresConfirmation && request.confirmed !== true) {
      result = { status: 'confirmation-required', actionId: request.actionId, source: request.source, message: 'يتطلب هذا الإجراء تأكيدًا صريحًا.' }
    } else {
      const now = Date.now()
      for (const [eventId, occurredAt] of this.recentEvents) {
        if (now - occurredAt >= this.dedupeWindowMs) this.recentEvents.delete(eventId)
      }
      const previousAt = this.recentEvents.get(request.eventId)
      if (previousAt !== undefined && now - previousAt < this.dedupeWindowMs) {
        result = { status: 'duplicate', actionId: request.actionId, source: request.source, message: 'تم تجاهل حدث إدخال مكرر.' }
      } else {
        const handler = this.getHandler(request.actionId)
        if (!handler) result = this.reject(request, 'لم يُربط هذا الإجراء بمعالج متاح.')
        else {
          this.recentEvents.set(request.eventId, now)
          while (this.recentEvents.size > 256) this.recentEvents.delete(this.recentEvents.keys().next().value as string)
          try {
            const message = handler(request.payload)
            result = { status: 'executed', actionId: request.actionId, source: request.source, message: message ?? 'تم تنفيذ الإجراء.' }
          } catch {
            result = { status: 'failed', actionId: request.actionId, source: request.source, message: 'تعذر تنفيذ الإجراء.' }
          }
        }
      }
    }
    this.onResult?.(result)
    return result
  }

  private reject(request: AssistiveActionRequest, message: string): AssistiveActionResult {
    return { status: 'rejected', actionId: request.actionId, source: request.source, message }
  }
}


