/**
 * Malice kicks and casts that went off on the sample report. Side of Brakka (tank 1,
 * Warden 1) and of Ysolde (tank 2, Warden 2). One went-off cast after pull 2's called wipe.
 */
import type { InterruptRecord, InterruptSide } from '../../src/engine/kit'

const brakka: InterruptSide = { key: 'tank:1', instance: 1, tank: 1 }
const ysolde: InterruptSide = { key: 'tank:2', instance: 2, tank: 2 }
const MALICE = 1290779

const records: InterruptRecord[] = [
  {
    pull: 2, t: 221_300, deathsBefore: 0, kind: 'kick', side: brakka, player: 5, kickAbilityId: 2139,
    castAbilityId: MALICE, damage: 0,
    ready: [{ player: 1, spell: 'Pummel' }, { player: 7, spell: 'Counter Shot' }], onCooldown: [],
  },
  {
    pull: 2, t: 222_100, deathsBefore: 0, kind: 'kick', side: ysolde, player: 2, kickAbilityId: 47528,
    castAbilityId: MALICE, damage: 0,
    ready: [{ player: 6, spell: 'Kick' }], onCooldown: [{ player: 8, spell: 'Quell' }],
  },
  {
    pull: 2, t: 236_800, deathsBefore: 1, kind: 'wentOff', side: ysolde, player: null, kickAbilityId: null,
    castAbilityId: MALICE, damage: 1_840_000,
    ready: [{ player: 6, spell: 'Kick' }], onCooldown: [{ player: 2, spell: 'Mind Freeze' }, { player: 8, spell: 'Quell' }],
  },
  {
    pull: 2, t: 254_500, deathsBefore: 3, kind: 'wentOff', side: brakka, player: null, kickAbilityId: null,
    castAbilityId: MALICE, damage: 2_120_000,
    ready: [{ player: 7, spell: 'Counter Shot' }], onCooldown: [],
  },
  {
    pull: 3, t: 219_000, deathsBefore: 0, kind: 'kick', side: brakka, player: 1, kickAbilityId: 6552,
    castAbilityId: MALICE, damage: 0,
    ready: [{ player: 5, spell: 'Counterspell' }], onCooldown: [],
  },
  {
    pull: 3, t: 220_400, deathsBefore: 0, kind: 'kick', side: ysolde, player: 6, kickAbilityId: 1766,
    castAbilityId: MALICE, damage: 0,
    ready: [{ player: 2, spell: 'Mind Freeze' }], onCooldown: [],
  },
  {
    pull: 3, t: 271_000, deathsBefore: 4, kind: 'wentOff', side: ysolde, player: null, kickAbilityId: null,
    castAbilityId: MALICE, damage: 1_990_000,
    ready: [], onCooldown: [{ player: 6, spell: 'Kick' }],
  },
]

export default records
