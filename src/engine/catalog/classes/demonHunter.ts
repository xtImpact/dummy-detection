/**
 * Demon Hunter (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Netherwalk.
 * From the dump: Fiery Brand, Fel Devastation, Demon Spikes.
 */
import type { ClassCatalog } from '../types'

export const demonHunter: ClassCatalog = {
  className: 'DemonHunter',
  defensives: [
    { name: 'Blur', ids: [198589, 212800], kind: 'kit', cooldownSec: 60, protects: 'any', base: true },
    // the tank and the damage-dealer form share the name
    { name: 'Metamorphosis', ids: [162264, 200166], kind: 'kit', cooldownSec: 180, protects: 'any' },
    { name: 'Fiery Brand', ids: [204021, 207744, 207771, 209245, 209247, 320962], kind: 'kit', cooldownSec: 60, protects: 'any' },
    { name: 'Fel Devastation', ids: [212084, 212105, 212106, 320639, 333105, 333110, 333120, 346502, 346503, 393831, 393834], kind: 'kit', cooldownSec: 40, protects: 'any' },
    { name: 'Demon Spikes', ids: [203720, 203819, 321028, 391159], kind: 'active', protects: 'physical' },
    { name: 'Darkness', ids: [196718, 209426], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Disrupt', ids: [183752, 218903], cooldownSec: 15, classDefault: true }],
}
