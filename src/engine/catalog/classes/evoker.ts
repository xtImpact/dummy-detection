/**
 * Evoker (spec encounter.md 2.1, 2.3, 2.5).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * From the dump: Twin Guardian, Spiritbloom.
 */
import type { ClassCatalog } from '../types'

export const evoker: ClassCatalog = {
  className: 'Evoker',
  defensives: [
    { name: 'Obsidian Scales', ids: [363916], kind: 'kit', cooldownSec: 90, protects: 'any', base: true },
    { name: 'Renewing Blaze', ids: [374349], kind: 'kit', cooldownSec: 60, protects: 'any' },
    { name: 'Zephyr', ids: [374227], kind: 'ext', protects: 'any' },
    { name: 'Rescue', ids: [370665, 370666, 370667, 420217], kind: 'ext', protects: 'any' },
    { name: 'Twin Guardian', ids: [370888, 370889], kind: 'ext', protects: 'any' },
    { name: 'Blistering Scales', ids: [360827, 360828], kind: 'ext', protects: 'physical' },
    { name: 'Rewind', ids: [363534], kind: 'ext', protects: 'any' },
    { name: 'Time Dilation', ids: [357170, 361029], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Quell', ids: [351338], cooldownSec: 20, classDefault: true }],
  heals: [
    { name: 'Verdant Embrace', ids: [360995, 361195] },
    { name: 'Reversion', ids: [366155, 367364] },
    { name: 'Echo', ids: [364343] },
    { name: 'Living Flame', ids: [361469, 361500, 361509] },
    { name: 'Spiritbloom', ids: [367226, 367230, 367231, 382731, 409894] },
    { name: 'Emerald Blossom', ids: [355913, 355916] },
    { name: 'Twin Flame', ids: [1265980, 1265991] },
    { name: "Merithra's Blessing", ids: [1256579, 1256581, 1256688] },
  ],
  externals: [{ name: 'Time Dilation' }, { name: 'Rescue' }],
  buttons: {
    Preservation: [
      { name: 'Reversion', cooldownSec: 9, charges: 2, baseline: true },
      { name: 'Verdant Embrace', cooldownSec: 24, charges: 1, baseline: true },
      { name: 'Time Dilation', cooldownSec: 60, charges: 1, baseline: false },
    ],
  },
}
