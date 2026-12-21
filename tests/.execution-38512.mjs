import { COMMAND_REGISTRY } from './registry-38512.mjs';
/** Prevents duplicated browser result events from running the same action twice. */
export class CommandExecutionGuard {
    lastKey = '';
    lastAt = Number.NEGATIVE_INFINITY;
    shouldExecute(intent, normalizedTranscript, now, cooldownMs = 1200) {
        const key = `${intent}:${normalizedTranscript}`;
        if (key === this.lastKey && now - this.lastAt < cooldownMs)
            return false;
        this.lastKey = key;
        this.lastAt = now;
        return true;
    }
}
export function runCommand(intent, handlers) {
    const command = COMMAND_REGISTRY.find((item) => item.intent === intent);
    if (!command)
        return 'لم يتم تنفيذ الأمر.';
    return handlers[command.action](intent);
}
