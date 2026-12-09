/**
 * Hunter (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * From the dump: Fortitude of the Bear, Muzzle.
 */
import type { ClassCatalog } from '../types'

export const hunter: ClassCatalog = {
  className: 'Hunter',
  defensives: [
    { name: 'Aspect of the Turtle', ids: [186265], kind: 'kit', cooldownSec: 180, protects: 'any', base: true },
    { name: 'Exhilaration', ids: [109304, 128594], kind: 'kit', cooldownSec: 120, protects: 'any', base: true },
    { name: 'Survival of the Fittest', ids: [264735], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Fortitude of the Bear', ids: [272679, 388035, 392956], kind: 'kit', cooldownSec: 120, protects: 'any' },
  ],
  interrupts: [
    { name: 'Counter Shot', ids: [147362], cooldownSec: 24, classDefault: true },
    { name: 'Muzzle', ids: [187707], cooldownSec: 15 },
  ],
}
