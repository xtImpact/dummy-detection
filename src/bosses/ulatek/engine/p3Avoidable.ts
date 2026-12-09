/** Phase 3 avoidable hits, known by name only (spec ulatek-rest.md 5.3). */
import { avoidableHitsMechanic } from '../../../engine/kit'
import { MECHANIC, SPELL_NAME_PART } from '../definition'

export const p3Avoidable = avoidableHitsMechanic(MECHANIC.p3Avoidable, {
  nameContains: [SPELL_NAME_PART.serpentsBite, SPELL_NAME_PART.volatilePurge],
})
