/**
 * Warrior (spec encounter.md 2.1, 2.3).
 * Ids marked in spec encounter.md 2 as "—" come from the SimulationCraft spell dump that
 * tools/simc writes (12.1.7.71319): every id of the class's dump with exactly that name.
 * From the dump: Shield Wall, Last Stand, Enraged Regeneration, Demoralizing Shout, Ignore Pain, Intervene.
 */
import type { ClassCatalog } from '../types'

export const warrior: ClassCatalog = {
  className: 'Warrior',
  defensives: [
    { name: 'Spell Reflection', ids: [23920, 385391], kind: 'kit', cooldownSec: 25, protects: 'magic', base: true },
    { name: 'Shield Wall', ids: [871], kind: 'kit', cooldownSec: 210, protects: 'any' },
    { name: 'Last Stand', ids: [12975, 1243659], kind: 'kit', cooldownSec: 180, protects: 'any' },
    { name: 'Die by the Sword', ids: [118038], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Enraged Regeneration', ids: [184364], kind: 'kit', cooldownSec: 120, protects: 'any' },
    { name: 'Demoralizing Shout', ids: [1160], kind: 'kit', cooldownSec: 45, protects: 'any' },
    { name: 'Defensive Stance', ids: [386208], kind: 'active', protects: 'any' },
    { name: 'Ignore Pain', ids: [190456, 1277297], kind: 'active', protects: 'any', notVsTankHit: true },
    { name: 'Intervene', ids: [3411, 147833, 199114, 316531], kind: 'ext', protects: 'physical' },
    { name: 'Rallying Cry', ids: [97462, 97463], kind: 'ext', protects: 'any' },
  ],
  interrupts: [{ name: 'Pummel', ids: [6552], cooldownSec: 15, classDefault: true }],
}
