/**
 * Blight Vein overlaps: a Grasping Fangs broken within 2.5 s of the previous break
 * (spec ulatek-rest.md 4.3). A fang that went away because its carrier died is not a break.
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Moment } from '../../../contracts/report'
import { MECHANIC, SPELL } from '../definition'

export const OVERLAP_GAP_MS = 2500
const DEATH_BEFORE_MS = 100
const DEATH_AFTER_MS = 150

/** Moment = the later break. */
export interface BlightOverlap extends Moment {
  /** who broke the later fang */
  player: number
  /** who broke the fang just before */
  previous: number
  /** ms between the two breaks */
  gapMs: number
}

export const blightVein: MechanicModule<BlightOverlap[]> = {
  id: MECHANIC.blightVein,
  requests: [{ stream: 'ability', ids: [SPELL.graspingFangs] }],
  analyze(encounter) {
    const overlaps: BlightOverlap[] = []
    for (const attempt of encounter.attempts) {
      let previous: { player: number; time: number } | null = null
      for (const event of attempt.events) {
        if (event.type !== 'removedebuff' || event.abilityGameID !== SPELL.graspingFangs) continue
        const player = event.targetID
        if (player === undefined || !encounter.roster.isPlayer(player)) continue
        const time = event.timestamp
        if (attempt.diedBetween(player, time - DEATH_BEFORE_MS, time + DEATH_AFTER_MS)) continue
        if (previous && time - previous.time <= OVERLAP_GAP_MS) {
          overlaps.push({ ...attempt.moment(time), player, previous: previous.player, gapMs: time - previous.time })
        }
        previous = { player, time }
      }
    }
    return overlaps
  },
}
