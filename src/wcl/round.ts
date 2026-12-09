/** Shared number rules of spec wcl.md. */

/** One decimal, half up (spec wcl.md 3.2): ×10, round with .5 going up, ÷10. */
export function roundPct(value: number): number {
  return Math.floor(value * 10 + 0.5) / 10
}

/** Boss % at the end of a pull: `bossPercentage`, else `fightPercentage`, else 0. */
export function endBossPct(fight: { bossPercentage: number | null; fightPercentage: number | null }): number {
  return roundPct(fight.bossPercentage ?? fight.fightPercentage ?? 0)
}

/** A finite number, or null. Accepts numeric strings (WCL sends some numbers as text). */
export function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** `items` cut into consecutive groups of at most `size`. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = []
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size))
  return groups
}

/** Ascending, without duplicates. */
export function sortedIds(ids: Iterable<number>): number[] {
  return [...new Set(ids)].sort((a, b) => a - b)
}
