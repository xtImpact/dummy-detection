/**
 * Monk (spec encounter.md 2.1, 2.3, 2.5).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Dampen Harm, Zen Meditation.
 * From the dump: Celestial Infusion (the Monk id only; the Druid spell of that name is
 * another spell), Celestial Brew, Invoke Niuzao, the Black Ox, Diffuse Magic, Sheilun's Gift, Zen Pulse.
 */
import type { ClassCatalog } from '../types'

export const monk: ClassCatalog = {
  className: 'Monk',
  defensives: [
    { name: 'Fortifying Brew', ids: [115203, 120954], kind: 'kit', cooldownSec: 120, protects: 'any', base: true },
    { name: 'Celestial Infusion', ids: [1241059], kind: 'kit', cooldownSec: 60, protects: 'any' },
    { name: 'Celestial Brew', ids: [322507, 425965], kind: 'kit', cooldownSec: 60, protects: 'any' },
    { name: 'Invoke Niuzao, the Black Ox', ids: [132578, 395267], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Diffuse Magic', ids: [1243287], kind: 'kit', cooldownSec: 90, protects: 'magic' },
    { name: 'Touch of Karma', ids: [122470, 124280, 125174], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Life Cocoon', ids: [116849], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Spear Hand Strike', ids: [116705], cooldownSec: 15, tankDefault: true }],
  heals: [
    { name: 'Vivify', ids: [116670] },
    { name: 'Enveloping Mist', ids: [124682, 274062] },
    { name: 'Soothing Mist', ids: [115175, 198533, 1260617] },
    { name: 'Renewing Mist', ids: [115151, 119611] },
    { name: "Sheilun's Gift", ids: [205406, 214483, 399491, 399494, 399496, 399497, 399510] },
    { name: 'Expel Harm', ids: [115129, 451968] },
    { name: 'Zen Pulse', ids: [124081, 198487, 388609, 388668, 446326, 446334] },
  ],
  externals: [{ name: 'Life Cocoon' }],
  buttons: {
    Mistweaver: [
      { name: 'Renewing Mist', cooldownSec: 9, charges: 2, baseline: true },
      { name: 'Life Cocoon', cooldownSec: 120, charges: 1, baseline: true },
      { name: 'Thunder Focus Tea', cooldownSec: 30, charges: 1, baseline: false },
    ],
  },
  buttonSpells: [{ name: 'Thunder Focus Tea', ids: [116680] }],
}
