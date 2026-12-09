/** Rogue (spec encounter.md 2.1, 2.3). Every row has an id in the baseline logs. */
import type { ClassCatalog } from '../types'

export const rogue: ClassCatalog = {
  className: 'Rogue',
  defensives: [
    { name: 'Cloak of Shadows', ids: [31224], kind: 'kit', cooldownSec: 120, protects: 'magic', base: true },
    { name: 'Evasion', ids: [5277], kind: 'kit', cooldownSec: 120, protects: 'physical', base: true },
    { name: 'Feint', ids: [1966], kind: 'active', protects: 'any' },
    { name: 'Crimson Vial', ids: [185311], kind: 'active', protects: 'any' },
    { name: 'Cheat Death', ids: [31230], kind: 'active', protects: 'any' },
    { name: 'Cheating Death', ids: [45182], kind: 'active', protects: 'any' },
  ],
  interrupts: [{ name: 'Kick', ids: [1766], cooldownSec: 15, classDefault: true }],
}
