/**
 * Mage (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Mass Barrier.
 * From the dump: Ice Block, Blazing Barrier, Ice Barrier.
 */
import type { ClassCatalog } from '../types'

export const mage: ClassCatalog = {
  className: 'Mage',
  defensives: [
    { name: 'Alter Time', ids: [342245, 342246, 342247, 1219545], kind: 'kit', cooldownSec: 50, protects: 'any', base: true },
    { name: 'Ice Block', ids: [45438], kind: 'kit', cooldownSec: 240, protects: 'any' },
    { name: 'Ice Cold', ids: [414658], kind: 'kit', cooldownSec: 240, protects: 'any' },
    { name: 'Greater Invisibility', ids: [110959, 110960], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Mirror Image', ids: [55342, 321686], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Blazing Barrier', ids: [235313, 235314, 1265927], kind: 'active', protects: 'any' },
    { name: 'Prismatic Barrier', ids: [235450], kind: 'active', protects: 'any' },
    { name: 'Ice Barrier', ids: [11426], kind: 'active', protects: 'any' },
  ],
  interrupts: [{ name: 'Counterspell', ids: [2139], cooldownSec: 24, classDefault: true }],
}
