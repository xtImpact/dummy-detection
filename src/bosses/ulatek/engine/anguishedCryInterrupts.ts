/**
 * Anguished Cry kicks and casts that went off (spec ulatek-rest.md 4.7): the Doomscales of
 * Phase 2 cast it; like Vicious Echoes, one side for the whole raid. Known by name only.
 */
import { interruptsMechanic } from '../../../engine/kit'
import { MECHANIC, SPELL_NAME_PART } from '../definition'
import { ECHO_SIDE } from './echoInterrupts'

export const anguishedCryInterrupts = interruptsMechanic(MECHANIC.anguishedCryInterrupts, {
  cast: { nameContains: SPELL_NAME_PART.anguishedCry },
  sides(attempt) {
    const players = attempt.players
    return () => ({ side: ECHO_SIDE, players })
  },
})
