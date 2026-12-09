/**
 * Priest (spec encounter.md 2.1, 2.3, 2.5). Priests have no default interrupt.
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Luminous Barrier, Power Word: Life
 * (also as a Holy and Discipline button: without ids it could never be known, so never ready).
 * From the dump: Translucent Image, Pain Suppression, Power Word: Barrier, Heal, Void Shift.
 */
import type { ClassCatalog } from '../types'

export const priest: ClassCatalog = {
  className: 'Priest',
  defensives: [
    { name: 'Desperate Prayer', ids: [19236], kind: 'kit', cooldownSec: 90, protects: 'any', base: true },
    { name: 'Dispersion', ids: [47585], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Vampiric Embrace', ids: [15286, 15290], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Fade', ids: [586], kind: 'active', protects: 'any' },
    { name: 'Translucent Image', ids: [373446, 373447], kind: 'active', protects: 'any' },
    { name: 'Pain Suppression', ids: [33206], kind: 'ext', protects: 'any' },
    { name: 'Guardian Spirit', ids: [47788, 48153], kind: 'ext', protects: 'any' },
    { name: 'Power Word: Barrier', ids: [62618, 81782], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Silence', ids: [15487, 220543], cooldownSec: 45 }],
  heals: [
    { name: 'Holy Word: Serenity', ids: [2050] },
    { name: 'Flash Heal', ids: [2061] },
    { name: 'Heal', ids: [2060] },
    { name: 'Prayer of Mending', ids: [33076, 33110, 41635] },
    { name: 'Power Word: Shield', ids: [17, 1246768] },
    { name: 'Penance', ids: [47540, 47666, 47750] },
    { name: 'Renew', ids: [139] },
    { name: 'Binding Heal', ids: [368276] },
    { name: 'Leap of Faith', ids: [73325] },
    { name: 'Desperate Prayer', ids: [19236] },
  ],
  externals: [{ name: 'Guardian Spirit' }, { name: 'Pain Suppression' }, { name: 'Void Shift', ids: [108968, 118594] }],
  buttons: {
    Holy: [
      { name: 'Holy Word: Serenity', cooldownSec: 60, charges: 2, baseline: true },
      { name: 'Guardian Spirit', cooldownSec: 180, charges: 1, baseline: false },
    ],
    Discipline: [
      { name: 'Power Word: Shield', cooldownSec: 8, charges: 1, baseline: true },
      { name: 'Penance', cooldownSec: 9, charges: 1, baseline: true },
      { name: 'Pain Suppression', cooldownSec: 180, charges: 2, baseline: false },
    ],
  },
}
