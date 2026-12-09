/**
 * Druid (spec encounter.md 2.1, 2.3, 2.5).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * From the dump: Survival Instincts, Cenarion Ward, Grove Guardians, Adaptive Swarm.
 */
import type { ClassCatalog } from '../types'

export const druid: ClassCatalog = {
  className: 'Druid',
  defensives: [
    { name: 'Barkskin', ids: [22812], kind: 'kit', cooldownSec: 60, protects: 'any', base: true },
    { name: 'Survival Instincts', ids: [50322, 61336], kind: 'kit', cooldownSec: 180, protects: 'any' },
    { name: 'Incarnation: Guardian of Ursoc', ids: [102558], kind: 'kit', cooldownSec: 180, protects: 'any' },
    { name: 'Frenzied Regeneration', ids: [22842], kind: 'active', protects: 'any' },
    { name: 'Bear Form', ids: [5487, 17057], kind: 'active', protects: 'any', notVsTankHit: true },
    { name: 'Ironbark', ids: [102342], kind: 'ext', protects: 'any' },
  ],
  interrupts: [
    { name: 'Skull Bash', ids: [93985, 106839], cooldownSec: 15, tankDefault: true },
    { name: 'Solar Beam', ids: [78675, 97547], cooldownSec: 60 },
  ],
  heals: [
    { name: 'Swiftmend', ids: [18562] },
    { name: 'Regrowth', ids: [8936] },
    { name: 'Rejuvenation', ids: [774] },
    { name: 'Rejuvenation (Germination)', ids: [155777] },
    { name: 'Lifebloom', ids: [33763, 33778, 1227806] },
    { name: 'Cenarion Ward', ids: [102352] },
    { name: 'Wild Growth', ids: [48438] },
    { name: 'Grove Guardians', ids: [102693, 1226140] },
    { name: 'Adaptive Swarm', ids: [325727, 325733, 325748, 335935] },
    { name: 'Overgrowth', ids: [1301989] },
  ],
  externals: [{ name: 'Ironbark' }],
  buttons: {
    Restoration: [
      { name: 'Swiftmend', cooldownSec: 15, charges: 1, baseline: true },
      { name: "Nature's Swiftness", cooldownSec: 60, charges: 1, baseline: false },
      { name: 'Ironbark', cooldownSec: 90, charges: 1, baseline: false },
    ],
  },
  buttonSpells: [{ name: "Nature's Swiftness", ids: [132158] }],
}
