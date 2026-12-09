/** Raid deaths and the best pull of a player (spec compare.md 2.8). Pure parts. */
import type { RaidDeaths } from '../../contracts/api'
import type { WclEvent } from '../../contracts/wcl'

export interface DeathFight {
  id: number
  startTime: number
  endTime: number
  friendlyPlayers?: number[] | null
}

/** Per fight: duration and the deaths of its players, by `t`. */
export function raidDeaths(fights: readonly DeathFight[], events: readonly WclEvent[]): RaidDeaths {
  const result: RaidDeaths = {}
  for (const fight of fights) {
    const present = new Set(fight.friendlyPlayers ?? [])
    const deaths = events
      .filter((event) => event.type === 'death' && event.fight === fight.id && event.targetID !== undefined && present.has(event.targetID))
      .map((event) => ({ player: event.targetID as number, t: event.timestamp - fight.startTime }))
      .sort((a, b) => a.t - b.t)
    result[fight.id] = { durationMs: fight.endTime - fight.startTime, deaths }
  }
  return result
}

export interface BestPullCandidate {
  fightId: number
  aliveMs: number
}

/**
 * Pulls the player played as the spec (a combatant-info event with a matching or missing spec)
 * whose duration is known, and how long they lived in each. `fights` in report order.
 */
export function playedPulls(
  fights: readonly number[],
  deaths: RaidDeaths,
  infos: readonly WclEvent[],
  player: number,
  specId: number,
): BestPullCandidate[] {
  const played = new Set<number>()
  for (const event of infos) {
    if (event.sourceID !== player) continue
    const spec = typeof event.specID === 'number' ? event.specID : 0
    if (specId === 0 || spec === 0 || spec === specId) played.add(event.fight)
  }
  const result: BestPullCandidate[] = []
  for (const fightId of fights) {
    const info = deaths[fightId]
    if (!played.has(fightId) || !info) continue
    const death = info.deaths.find((entry) => entry.player === player)
    result.push({ fightId, aliveMs: death ? death.t : info.durationMs })
  }
  return result
}

/** The pulls tied on the most whole seconds alive (report order). */
export function longestAlive(candidates: readonly BestPullCandidate[]): BestPullCandidate[] {
  if (!candidates.length) return []
  const best = Math.max(...candidates.map((candidate) => Math.floor(candidate.aliveMs / 1000)))
  return candidates.filter((candidate) => Math.floor(candidate.aliveMs / 1000) === best)
}

/** Among tied pulls, the highest output per alive ms; the earlier one wins on equal values. */
export function pickByOutput(tied: readonly BestPullCandidate[], totals: readonly number[]): BestPullCandidate {
  let best = 0
  let bestRate = Number.NEGATIVE_INFINITY
  tied.forEach((candidate, index) => {
    const rate = (totals[index] ?? 0) / Math.max(candidate.aliveMs, 1)
    if (rate > bestRate) {
      bestRate = rate
      best = index
    }
  })
  return tied[best]
}
