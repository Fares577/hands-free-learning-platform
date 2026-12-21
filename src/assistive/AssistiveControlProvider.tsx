import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AssistiveActionDispatcher,
  AssistiveActionRegistry,
  type AssistiveActionContext as ActionContext,
  type AssistiveActionDefinition,
  type AssistiveActionHandler,
  type AssistiveActionRequest,
  type AssistiveActionResult,
  type AssistiveInputSource,
  type AssistiveRole,
} from './assistiveControl'
import { createAssistiveInputAdapter, type AssistiveInputAdapter } from './inputAdapters'
import type { CommandIntent } from '../voice/commandRegistry'
import './assistiveControl.css'

type ControlState = {
  status: 'idle' | 'active' | 'executed' | 'rejected' | 'confirmation-required' | 'duplicate' | 'failed'
  lastAction: string
  lastSource: AssistiveInputSource | ''
  message: string
  activeSources: AssistiveInputSource[]
}

type AssistiveControlValue = {
  context: ActionContext
  state: ControlState
  setPage: (page: string) => void
  dispatch: (request: AssistiveActionRequest) => AssistiveActionResult
  dispatchVoiceIntent: (intent: CommandIntent, eventId: string, payload?: AssistiveActionRequest['payload']) => AssistiveActionResult
  availableVoiceIntents: readonly CommandIntent[]
  registerHandler: (actionId: string, handler: AssistiveActionHandler) => () => void
  input: (source: AssistiveInputSource) => AssistiveInputAdapter
}

const AssistiveControlContext = createContext<AssistiveControlValue | null>(null)

export function AssistiveControlProvider({ role, page, actions, children }: {
  role: AssistiveRole
  page: string
  actions: AssistiveActionRegistry | readonly AssistiveActionDefinition[]
  children: ReactNode
}) {
  const registry = useMemo(() => actions instanceof AssistiveActionRegistry ? actions : new AssistiveActionRegistry(actions), [actions])
  const [currentPage, setCurrentPage] = useState(page)
  const [state, setState] = useState<ControlState>({ status: 'idle', lastAction: '', lastSource: '', message: '', activeSources: [] })
  const [, setRegistryRevision] = useState(0)
  const [runtime] = useState(() => ({ handlers: new Map<string, Array<{ token: symbol; handler: AssistiveActionHandler }>>() }))
  const activeSourcesRef = useRef<AssistiveInputSource[]>([])
  const [dispatcher] = useState(() => new AssistiveActionDispatcher(registry, { role, page: currentPage }, (id) => runtime.handlers.get(id)?.at(-1)?.handler, (result) => {
      setState((current) => ({ ...current, status: result.status, lastAction: result.actionId, lastSource: result.source, message: result.message }))
    }))
  const context = useMemo(() => ({ role, page: currentPage }), [currentPage, role])
  useEffect(() => dispatcher.update(registry, context), [context, dispatcher, registry])

  const dispatch = useCallback((request: AssistiveActionRequest) => dispatcher.dispatch(request), [dispatcher])
  const availableVoiceIntents = registry.list()
    .filter((action) => action.commandIntent && action.roles.includes(role) && action.pages.includes(currentPage) && action.sources.includes('voice') && runtime.handlers.has(action.id))
    .map((action) => action.commandIntent as CommandIntent)
  const dispatchVoiceIntent = useCallback((intent: CommandIntent, eventId: string, payload?: AssistiveActionRequest['payload']) => {
    const matchingActions = registry.list().filter((action) => action.commandIntent === intent)
    if (matchingActions.length !== 1) {
      const message = matchingActions.length
        ? 'هذا الأمر يطابق أكثر من إجراء؛ لم يتم تنفيذ أي منها.'
        : 'هذا الأمر غير مسجل في مساحة العمل الحالية.'
      const result: AssistiveActionResult = { status: 'rejected', actionId: `voice.${intent}`, source: 'voice', message }
      setState((current) => ({ ...current, status: result.status, lastAction: result.actionId, lastSource: 'voice', message }))
      return result
    }
    return dispatcher.dispatch({ actionId: matchingActions[0].id, source: 'voice', eventId, payload })
  }, [dispatcher, registry])
  const setPage = useCallback((nextPage: string) => setCurrentPage(nextPage), [])
  const registerHandler = useCallback((actionId: string, handler: AssistiveActionHandler) => {
    const token = Symbol(actionId)
    const stack = runtime.handlers.get(actionId) ?? []
    runtime.handlers.set(actionId, [...stack, { token, handler }])
    setRegistryRevision((revision) => revision + 1)
    return () => {
      const current = runtime.handlers.get(actionId)
      if (!current) return
      const next = current.filter((item) => item.token !== token)
      if (next.length) runtime.handlers.set(actionId, next)
      else runtime.handlers.delete(actionId)
      setRegistryRevision((revision) => revision + 1)
    }
  }, [runtime])
  const setSourceActive = useCallback((source: AssistiveInputSource, active: boolean) => {
    const sources = activeSourcesRef.current
    activeSourcesRef.current = active
      ? sources.includes(source) ? sources : [...sources, source]
      : sources.filter((item) => item !== source)
    setState((current) => ({ ...current, status: activeSourcesRef.current.length ? 'active' : current.status === 'active' ? 'idle' : current.status, activeSources: activeSourcesRef.current }))
    if (source === 'dictation' && !active && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('assistive-dictation-stop'))
    }
  }, [])
  const input = useCallback((source: AssistiveInputSource) => createAssistiveInputAdapter(source, dispatch, setSourceActive), [dispatch, setSourceActive])
  const value = useMemo(() => ({ context, state, setPage, dispatch, dispatchVoiceIntent, availableVoiceIntents, registerHandler, input }), [availableVoiceIntents, context, dispatch, dispatchVoiceIntent, input, registerHandler, setPage, state])

  return <AssistiveControlContext.Provider value={value}>
    {children}
    <span className="assistive-visually-hidden" aria-live="polite" aria-atomic="true">{state.message}</span>
  </AssistiveControlContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAssistiveControl() {
  const context = useContext(AssistiveControlContext)
  if (!context) throw new Error('useAssistiveControl must be used inside AssistiveControlProvider.')
  return context
}
