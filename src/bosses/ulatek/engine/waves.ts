/**
 * Caustic Waves hits (spec ulatek-p1.md section 4): every direct hit on a player, and whether
 * it broke that player's egg.
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Encounter } from '../../../contracts/encounter'
import type { Moment } from '../../../contracts/report'
import { MECHANIC, SPELL } from '../definition'
import { EGG_ABILITY_IDS, findEggBreaks } from './eggCarriers'
import { isDirectHit } from './p1Common'

export interface WaveHit extends Moment {
  player: number
  damage: number
  overkill: number
  lethal: boolean
  /** this hit popped the player's Noxious Shell (a wave-kind egg fail at exactly this time) */
  brokeEgg: boolean
}

export function analyzeWaves(encounter: Encounter): WaveHit[] {
  const hits: WaveHit[] = []
  for (const attempt of encounter.attempts) {
    const eggBreaks = new Set(
      findEggBreaks(encounter, attempt)
        .fails.filter((fail) => fail.kind === 'wave')
        .map((fail) => `${fail.player}:${fail.time}`),
    )
    for (const event of attempt.events) {
      if (!isDirectHit(event) || event.abilityGameID !== SPELL.causticWaves) continue
      const player = event.targetID
      if (player === undefined || !encounter.roster.isPlayer(player)) continue
      hits.push({
        ...attempt.moment(event.timestamp),
        player,
        damage: event.amount ?? 0,
        overkill: event.overkill ?? 0,
        lethal: attempt.isLethal(event),
        brokeEgg: eggBreaks.has(`${player}:${event.timestamp}`),
      })
    }
  }
  return hits
}

export const waves: MechanicModule<WaveHit[]> = {
  id: MECHANIC.waves,
  // the same events as eggCarriers: the hits and the Noxious Shell removals they break
  requests: [{ stream: 'ability', ids: EGG_ABILITY_IDS }],
  analyze: (encounter) => analyzeWaves(encounter),
}
