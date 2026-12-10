/** Anguished Cry kicks on the sample report (one side for the raid). */
import type { InterruptRecord, InterruptSide } from '../../src/engine/kit'

const raid: InterruptSide = { key: 'all', instance: null, tank: null }
const CRY = 1400020

const records: InterruptRecord[] = [
  {
    pull: 2, t: 265_000, deathsBefore: 0, kind: 'kick', side: raid, player: 7, kickAbilityId: 147362,
    castAbilityId: CRY, damage: 0, ready: [], onCooldown: [],
  },
  {
    pull: 3, t: 270_000, deathsBefore: 0, kind: 'kick', side: raid, player: 6, kickAbilityId: 1766,
    castAbilityId: CRY, damage: 0, ready: [], onCooldown: [],
  },
  {
    pull: 3, t: 285_000, deathsBefore: 0, kind: 'kick', side: raid, player: 5, kickAbilityId: 2139,
    castAbilityId: CRY, damage: 0, ready: [], onCooldown: [],
  },
  {
    pull: 3, t: 300_000, deathsBefore: 0, kind: 'wentOff', side: raid, player: null, kickAbilityId: null,
    castAbilityId: CRY, damage: 0, ready: [{ player: 6, spell: 'Kick' }], onCooldown: [],
  },
]

export default records
