/** Select a one-based item from the ordered, currently visible results. */
export function itemAtPosition<T>(items: readonly T[], position: number): T | null {
  if (!Number.isInteger(position) || position < 1) return null
  return items[position - 1] ?? null
}

/** Return the adjacent item without wrapping at either end of the current ordered list. */
export function adjacentItem<T extends { id: string }>(items: readonly T[], currentId: string, direction: -1 | 1): T | null {
  const index = items.findIndex((item) => item.id === currentId)
  if (index < 0) return null
  return items[index + direction] ?? null
}
