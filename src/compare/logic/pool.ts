/** Pull choices of the Compare picker and the casts view (spec compare.md 6, 11.1, 11.4). Pure. */
import type { PullSummary } from '../../contracts/report'

const duration = (pull: PullSummary) => pull.endMs - pull.startMs

/** The longest pull, first of equal length. */
export function longestPull(pulls: readonly PullSummary[]): PullSummary | undefined {
  let best: PullSummary | undefined
  for (const pull of pulls) if (!best || duration(pull) > duration(best)) best = pull
  return best
}

export type PoolKind = 'this' | 'longest5' | 'all60' | 'best'

export const MIN_POOL_MS = 60_000

/** Pull numbers of a pool, in pull order. `best`: the best pull's fight id when known. */
export function poolPulls(
  kind: PoolKind,
  pulls: readonly PullSummary[],
  current: PullSummary,
  best: number | null,
): PullSummary[] {
  let chosen: PullSummary[]
  if (kind === 'this') chosen = [current]
  else if (kind === 'best') {
    const found = best === null ? undefined : pulls.find((p) => p.fightId === best)
    chosen = found ? [found] : poolPulls('longest5', pulls, current, null)
  } else {
    const long = pulls.filter((p) => duration(p) >= MIN_POOL_MS)
    chosen = kind === 'all60' ? long : [...long].sort((a, b) => duration(b) - duration(a)).slice(0, 5)
  }
  if (!chosen.length) chosen = [current]
  return [...chosen].sort((a, b) => a.n - b.n)
}

export function pullsOver60(pulls: readonly PullSummary[]): number {
  return pulls.filter((p) => duration(p) >= MIN_POOL_MS).length
}
