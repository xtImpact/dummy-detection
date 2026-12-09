/**
 * Death Knight (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Rune Tap, Tombstone.
 */
import type { ClassCatalog } from '../types'

export const deathKnight: ClassCatalog = {
  className: 'DeathKnight',
  defensives: [
    { name: 'Icebound Fortitude', ids: [48792], kind: 'kit', cooldownSec: 120, protects: 'any', base: true },
    { name: 'Anti-Magic Shell', ids: [48707, 49088, 444740, 444741], kind: 'kit', cooldownSec: 45, protects: 'magic', base: true },
    { name: 'Vampiric Blood', ids: [55233], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Dancing Rune Weapon', ids: [49028, 81256, 1237128, 1264353], kind: 'kit', cooldownSec: 120, protects: 'physical' },
    { name: 'Purgatory', ids: [114556, 123982], kind: 'active', protects: 'any' },
    { name: 'Blood Shield', ids: [77535], kind: 'active', protects: 'any', notVsTankHit: true },
    { name: 'Anti-Magic Zone', ids: [51052, 145629], kind: 'ext', protects: 'magic' },
  ],
  interrupts: [{ name: 'Mind Freeze', ids: [47528], cooldownSec: 15, classDefault: true }],
}
