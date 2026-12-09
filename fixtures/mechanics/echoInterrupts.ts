/** Vicious Echoes kicks and raid stuns on the sample report (one side for the raid). */
import type { InterruptRecord, InterruptSide } from '../../src/engine/kit'

const raid: InterruptSide = { key: 'all', instance: null, tank: null }
const ECHOES = 1400010

const records: InterruptRecord[] = [
  {
    pull: 2, t: 259_000, deathsBefore: 3, kind: 'wentOff', side: raid, player: null, kickAbilityId: null,
    castAbilityId: ECHOES, damage: 0,
    ready: [{ player: 6, spell: 'Kick' }, { player: 7, spell: 'Counter Shot' }], onCooldown: [],
  },
  {
    pull: 3, t: 283_000, deathsBefore: 2, kind: 'kick', side: raid, player: 7, kickAbilityId: 147362,
    castAbilityId: ECHOES, damage: 0,
    ready: [{ player: 1, spell: 'Pummel' }, { player: 5, spell: 'Counterspell' }], onCooldown: [],
  },
  {
    pull: 3, t: 291_500, deathsBefore: 3, kind: 'wentOff', side: raid, player: null, kickAbilityId: null,
    castAbilityId: ECHOES, damage: 0,
    ready: [{ player: 5, spell: 'Counterspell' }], onCooldown: [{ player: 7, spell: 'Counter Shot' }],
  },
]

export default records
