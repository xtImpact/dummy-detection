/**
 * Eggs carried in Phase 2 (spec ulatek-rest.md 4.6): every Doomscale Shell (big egg) and
 * Noxious Shell (small egg) put on a player from the P2 start, and how long it was held.
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Moment } from '../../../contracts/report'
import { MECHANIC, PHASE, SPELL } from '../definition'

export type P2Egg = 'big' | 'small'

/** One pickup; moment = the shell landing on the player. */
export interface P2EggCarry extends Moment {
  player: number
  egg: P2Egg
  /** until the shell left the player; null when it never did before the pull ended */
  heldMs: number | null
}

const EGG_OF = new Map<number | undefined, P2Egg>([
  [SPELL.doomscaleShell, 'big'],
  [SPELL.noxiousShell, 'small'],
])

export const p2EggCarries: MechanicModule<P2EggCarry[]> = {
  id: MECHANIC.p2EggCarries,
  requests: [{ stream: 'ability', ids: [SPELL.doomscaleShell, SPELL.noxiousShell] }],
  analyze(encounter) {
    const out: P2EggCarry[] = []
    for (const attempt of encounter.attempts) {
      const start = attempt.phaseStart(PHASE.p2)
      if (start === null) continue
      // player + egg → the open carry
      const open = new Map<string, { record: P2EggCarry; at: number }>()
      for (const event of attempt.events) {
        const egg = EGG_OF.get(event.abilityGameID)
        const player = event.targetID
        if (egg === undefined || player === undefined || !encounter.roster.isPlayer(player)) continue
        const key = `${player}:${egg}`
        if (event.type === 'applydebuff' && event.timestamp >= start) {
          const record: P2EggCarry = { ...attempt.moment(event.timestamp), player, egg, heldMs: null }
          out.push(record)
          open.set(key, { record, at: event.timestamp })
        } else if (event.type === 'removedebuff') {
          const carry = open.get(key)
          if (carry) carry.record.heldMs = event.timestamp - carry.at
          open.delete(key)
        }
      }
    }
    return out
  },
}
