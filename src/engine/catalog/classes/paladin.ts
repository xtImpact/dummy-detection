/**
 * Paladin (spec encounter.md 2.1, 2.3, 2.5).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * Not in the dump, left out (rulings encounter 1): Bestow Faith, Holy Prism, Barrier of Faith.
 */
import type { ClassCatalog } from '../types'

export const paladin: ClassCatalog = {
  className: 'Paladin',
  defensives: [
    { name: 'Divine Shield', ids: [642], kind: 'kit', cooldownSec: 300, protects: 'any', base: true },
    { name: 'Divine Protection', ids: [498, 403876], kind: 'kit', cooldownSec: 60, protects: 'any', base: true },
    { name: 'Ardent Defender', ids: [31850, 66235], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Guardian of Ancient Kings', ids: [86659, 212641, 393108], kind: 'kit', cooldownSec: 180, protects: 'any' },
    { name: 'Shield of Vengeance', ids: [184662, 184689], kind: 'kit', cooldownSec: 90, protects: 'any' },
    { name: 'Lay on Hands', ids: [633, 471195], kind: 'kit', cooldownSec: 420, protects: 'any' },
    { name: 'Blessing of Sacrifice', ids: [6940], kind: 'ext', protects: 'any' },
    { name: 'Blessing of Protection', ids: [1022], kind: 'ext', protects: 'physical' },
    { name: 'Blessing of Spellwarding', ids: [204018], kind: 'ext', protects: 'magic' },
    { name: 'Aura Mastery', ids: [31821], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Rebuke', ids: [96231], cooldownSec: 15, tankDefault: true }],
  heals: [
    { name: 'Holy Shock', ids: [20473, 25912, 25914] },
    { name: 'Word of Glory', ids: [85673] },
    { name: 'Flash of Light', ids: [19750] },
    { name: 'Holy Light', ids: [82326] },
    { name: 'Lay on Hands', ids: [633, 471195] },
    { name: 'Eternal Flame', ids: [156322] },
  ],
  externals: [{ name: 'Blessing of Sacrifice' }, { name: 'Blessing of Protection' }, { name: 'Blessing of Spellwarding' }],
  buttons: {
    Holy: [
      { name: 'Holy Shock', cooldownSec: 8, charges: 1, baseline: true },
      { name: 'Lay on Hands', cooldownSec: 420, charges: 1, baseline: false },
      { name: 'Blessing of Sacrifice', cooldownSec: 120, charges: 1, baseline: false },
    ],
  },
}
