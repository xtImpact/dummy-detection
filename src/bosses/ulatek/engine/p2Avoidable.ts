/** Phase 2 avoidable hits (spec ulatek-rest.md 4.4). */
import { avoidableHitsMechanic } from '../../../engine/kit'
import { MECHANIC, SPELL } from '../definition'

export const P2_AVOIDABLE_IDS: number[] = [SPELL.acidicBurst, SPELL.acidicExpulsion, SPELL.petrifyingSting, SPELL.virulentSpit]

export const p2Avoidable = avoidableHitsMechanic(MECHANIC.p2Avoidable, { ids: P2_AVOIDABLE_IDS })
