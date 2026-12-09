/**
 * Vicious Echoes kicks and casts that went off (spec ulatek-rest.md 5.2): one side for the
 * whole raid, every player present in the pull, no tank.
 */
import { interruptsMechanic, type InterruptSide } from '../../../engine/kit'
import { MECHANIC, SPELL_NAME_PART } from '../definition'

export const ECHO_SIDE: InterruptSide = { key: 'all', instance: null, tank: null }

export const echoInterrupts = interruptsMechanic(MECHANIC.echoInterrupts, {
  cast: { nameContains: SPELL_NAME_PART.viciousEchoes },
  sides(attempt) {
    const players = attempt.players
    return () => ({ side: ECHO_SIDE, players })
  },
})
