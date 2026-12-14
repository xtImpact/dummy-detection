/**
 * Doomscale Wardens: per pull that reached P2 the damage to them from P2 start to the pull
 * end, how many died and how far apart (spec ulatek-rest.md 4.5); and the log's two Warden
 * groups (spec ulatek-p1.md 5.7, rulings ulatek-p1 5).
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Moment } from '../../../contracts/report'
import { fetchPhaseDamage, type DamageByPlayer, type PhaseDamage } from '../../../engine/kit'
import { MECHANIC, NPC, NPC_NAME, PHASE } from '../definition'
import { wardenGroups, wardenSides, type WardenGroup } from './wardenSides'

export type { WardenGroup } from './wardenSides'

export interface WardenDamage extends DamageByPlayer {
  /** ms of P2 (start to pull end) the player was alive */
  aliveMs: number
}

/** Moment = P2 start. */
export interface WardenPull extends Moment {
  /** death events of Doomscale Wardens in the pull */
  kills: number
  /** second Warden death − first, ms; null with fewer than two */
  killSyncMs: number | null
  /** P2 start to pull end, ms */
  durationMs: number
  /** damage to the Wardens from P2 start to the pull end, with each player's time alive in it */
  players: WardenDamage[]
  total: number
  /** who worked on which Warden in this pull (spec 4.1), in the order the sides formed */
  sides: { instance: number; players: number[] }[]
}

export interface WardensResult {
  /** pull order; one per pull that reached P2 */
  pulls: WardenPull[]
  /** the log's two Warden groups, A then B */
  groups: WardenGroup[]
}

export const wardens: MechanicModule<WardensResult, PhaseDamage[]> = {
  id: MECHANIC.wardens,
  requests: [
    { stream: 'damageToNpc', npcGameId: NPC.doomscaleWarden, reachedPhase: PHASE.p2 },
    { stream: 'npcDeaths', npcNames: [NPC_NAME.doomscaleWarden] },
  ],
  fetchExtra(encounter, ask) {
    return fetchPhaseDamage(encounter, ask, { npcGameId: NPC.doomscaleWarden, phase: PHASE.p2 })
  },
  analyze(encounter, extra) {
    const damage = new Map((extra ?? []).map((entry) => [entry.pull, entry]))
    const pulls: WardenPull[] = []
    const pullSides = encounter.attempts.map((attempt) => wardenSides(attempt, encounter).sides)
    encounter.attempts.forEach((attempt, index) => {
      const start = attempt.phaseStart(PHASE.p2)
      if (start === null) return
      const deaths = attempt.events
        .filter((event) => event.type === 'death' && encounter.roster.isNamed(event.targetID, [NPC_NAME.doomscaleWarden]))
        .map((event) => event.timestamp)
      const entry = damage.get(attempt.n)
      pulls.push({
        ...attempt.moment(start),
        kills: deaths.length,
        killSyncMs: deaths.length >= 2 ? deaths[1] - deaths[0] : null,
        durationMs: attempt.end - start,
        players: (entry?.players ?? []).map((p) => ({ ...p, aliveMs: attempt.aliveMs(p.player, start, attempt.end) })),
        total: entry?.total ?? 0,
        sides: pullSides[index].map((side) => ({ instance: side.instance, players: side.players })),
      })
    })
    return { pulls, groups: wardenGroups(pullSides, encounter.logTanks, encounter.roster) }
  },
}
