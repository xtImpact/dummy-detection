/**
 * Warlock (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * From the dump: Spell Lock, Optical Blast.
 */
import type { ClassCatalog } from '../types'

export const warlock: ClassCatalog = {
  className: 'Warlock',
  defensives: [
    { name: 'Unending Resolve', ids: [104773], kind: 'kit', cooldownSec: 180, protects: 'any', base: true },
    { name: 'Dark Pact', ids: [108416], kind: 'kit', cooldownSec: 60, protects: 'any' },
  ],
  interrupts: [
    { name: 'Spell Lock', ids: [19647, 119910], cooldownSec: 24, classDefault: true },
    { name: 'Optical Blast', ids: [115781, 119911], cooldownSec: 24 },
    { name: 'Axe Toss', ids: [89766, 119914], cooldownSec: 30 },
  ],
}
