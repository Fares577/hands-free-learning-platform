export const MAX_DICTATION_LENGTH = 20_000

/** Append recognized words to an answer draft without exceeding the textarea limit. */
export function appendDictationTranscript(current: string, transcript: string, maxLength = MAX_DICTATION_LENGTH): string {
  const spoken = transcript.replace(/[\s\u00a0]+/g, ' ').trim()
  if (!spoken || maxLength <= 0) return current.slice(0, Math.max(0, maxLength))
  const separator = current && !/[\s\u00a0]$/.test(current) ? ' ' : ''
  return `${current}${separator}${spoken}`.slice(0, maxLength)
}
