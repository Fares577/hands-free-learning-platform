import type { AssistiveActionRequest, AssistiveActionResult, AssistiveInputSource, AssistiveActionPayload } from './assistiveControl'

export type AssistiveDispatch = (request: AssistiveActionRequest) => AssistiveActionResult

/** Input adapters know how to label a source; they do not own application behavior. */
export type AssistiveInputAdapter = {
  source: AssistiveInputSource
  invoke: (actionId: string, eventId: string, payload?: AssistiveActionPayload, confirmed?: boolean) => AssistiveActionResult
  setActive: (active: boolean) => void
}

export function createAssistiveInputAdapter(
  source: AssistiveInputSource,
  dispatch: AssistiveDispatch,
  setSourceActive: (source: AssistiveInputSource, active: boolean) => void = () => {},
): AssistiveInputAdapter {
  return {
    source,
    invoke: (actionId, eventId, payload, confirmed) => dispatch({ actionId, source, eventId, payload, confirmed }),
    setActive: (active) => setSourceActive(source, active),
  }
}
