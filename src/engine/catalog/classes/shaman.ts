/**
 * Shaman (spec encounter.md 2.1, 2.3, 2.5).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Stone Bulwark Totem, Earthen Wall Totem,
 * Ancestral Protection Totem (also as a healer external).
 * From the dump: Spirit Link Totem, Riptide, Healing Wave, Chain Heal, Unleash Life, Primordial Wave.
 */
import type { ClassCatalog } from '../types'

export const shaman: ClassCatalog = {
  className: 'Shaman',
  defensives: [
    { name: 'Astral Shift', ids: [108271], kind: 'kit', cooldownSec: 90, protects: 'any', base: true },
    { name: 'Earth Elemental', ids: [198103], kind: 'kit', cooldownSec: 300, protects: 'any' },
    { name: 'Spirit Link Totem', ids: [98007, 98008, 325174], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Wind Shear', ids: [57994], cooldownSec: 12, classDefault: true }],
  heals: [
    { name: 'Riptide', ids: [61295] },
    { name: 'Healing Surge', ids: [8004, 447415] },
    { name: 'Healing Wave', ids: [77472] },
    { name: 'Chain Heal', ids: [1064, 458235, 458352, 458357] },
    { name: 'Unleash Life', ids: [73685] },
    { name: 'Earth Shield', ids: [379, 974, 383648] },
    { name: 'Primordial Wave', ids: [326059, 327161, 327162, 327163, 327164, 335941] },
  ],
  externals: [{ name: 'Spirit Link Totem' }],
  buttons: {
    Restoration: [
      { name: 'Riptide', cooldownSec: 6, charges: 2, baseline: true },
      { name: "Nature's Swiftness", cooldownSec: 60, charges: 1, baseline: false },
      { name: 'Ancestral Swiftness', cooldownSec: 45, charges: 1, baseline: false },
      { name: 'Unleash Life', cooldownSec: 15, charges: 1, baseline: false },
    ],
  },
  buttonSpells: [
    { name: "Nature's Swiftness", ids: [132158] },
    { name: 'Ancestral Swiftness', ids: [443454] },
  ],
}
