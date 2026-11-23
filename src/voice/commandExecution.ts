import { COMMAND_REGISTRY, type CommandAction, type CommandIntent } from './commandRegistry'

export type CommandHandlers = Record<CommandAction, (intent: CommandIntent) => string>

/** Prevents duplicated browser result events from running the same action twice. */
export class CommandExecutionGuard {
  private lastKey = ''
  private lastAt = Number.NEGATIVE_INFINITY

  shouldExecute(intent: CommandIntent, normalizedTranscript: string, now: number, cooldownMs = 1200) {
    const key = `${intent}:${normalizedTranscript}`
    if (key === this.lastKey && now - this.lastAt < cooldownMs) return false
    this.lastKey = key
    this.lastAt = now
    return true
  }
}

export function runCommand(intent: CommandIntent, handlers: CommandHandlers) {
  const command = COMMAND_REGISTRY.find((item) => item.intent === intent)
  if (!command) return 'لم يتم تنفيذ الأمر.'
  return handlers[command.action](intent)
}
