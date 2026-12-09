/**
 * Fixed tables of Compare (spec compare.md 3): roles, metric, spec ids, aura sets, compared
 * gear slots and stats. Class and spec names use Warcraft Logs' spelling without spaces.
 */
import type { Role } from '../../contracts/report'

/** class → spec → spec id as logs carry it (spec 3.2) */
export const SPEC_IDS: Record<string, Record<string, number>> = {
  DeathKnight: { Blood: 250, Frost: 251, Unholy: 252 },
  DemonHunter: { Havoc: 577, Vengeance: 581, Devourer: 1480 },
  Druid: { Balance: 102, Feral: 103, Guardian: 104, Restoration: 105 },
  Evoker: { Devastation: 1467, Preservation: 1468, Augmentation: 1473 },
  Hunter: { BeastMastery: 253, Marksmanship: 254, Survival: 255 },
  Mage: { Arcane: 62, Fire: 63, Frost: 64 },
  Monk: { Brewmaster: 268, Windwalker: 269, Mistweaver: 270 },
  Paladin: { Holy: 65, Protection: 66, Retribution: 70 },
  Priest: { Discipline: 256, Holy: 257, Shadow: 258 },
  Rogue: { Assassination: 259, Outlaw: 260, Subtlety: 261 },
  Shaman: { Elemental: 262, Enhancement: 263, Restoration: 264 },
  Warlock: { Affliction: 265, Demonology: 266, Destruction: 267 },
  Warrior: { Arms: 71, Fury: 72, Protection: 73 },
}

const TANKS = new Set([
  'DeathKnight-Blood',
  'DemonHunter-Vengeance',
  'Druid-Guardian',
  'Monk-Brewmaster',
  'Paladin-Protection',
  'Warrior-Protection',
])

const HEALERS = new Set([
  'Druid-Restoration',
  'Evoker-Preservation',
  'Monk-Mistweaver',
  'Paladin-Holy',
  'Priest-Discipline',
  'Priest-Holy',
  'Shaman-Restoration',
])

/** WCL spelling without spaces: 'Death Knight' → 'DeathKnight'. */
export function compact(name: string): string {
  return name.replace(/\s+/g, '')
}

function pair(className: string, specName: string): string {
  return `${compact(className)}-${compact(specName)}`
}

/** Role of a class/spec pair (spec 3.1); anything not a tank or healer is damage. */
export function roleOf(className: string, specName: string): Role {
  const key = pair(className, specName)
  if (TANKS.has(key)) return 'tank'
  if (HEALERS.has(key)) return 'healer'
  return 'dps'
}

/** Healers are ranked by healing, everyone else by damage. */
export function metricOf(className: string, specName: string): 'dps' | 'hps' {
  return roleOf(className, specName) === 'healer' ? 'hps' : 'dps'
}

/** Spec id of a pair; 0 = unknown, matches anything. */
export function specIdOf(className: string, specName: string): number {
  return SPEC_IDS[compact(className)]?.[compact(specName)] ?? 0
}

/** Two spec ids match when equal or either is unknown (0). */
export function specMatches(a: number, b: number): boolean {
  return a === 0 || b === 0 || a === b
}

/** 'BeastMastery' → 'Beast Mastery', 'DeathKnight' → 'Death Knight'. */
export function spaced(name: string): string {
  return name.replace(/([a-z])([A-Z])/g, '$1 $2')
}

/** Bloodlust-like auras (spec 3.3). */
export const BLOODLUST_IDS: ReadonlySet<number> = new Set([2825, 32182, 80353, 390386, 264667, 466904, 381301])

/** Kept as own buffs although someone else cast them: Bloodlust-like plus Power Infusion. */
export const EXTERNAL_IDS: ReadonlySet<number> = new Set([...BLOODLUST_IDS, 10060])

/** Compared gear slots, WCL slot index → name (spec 3.4). */
export const GEAR_SLOTS: { slot: number; name: string }[] = [
  { slot: 0, name: 'Head' },
  { slot: 1, name: 'Neck' },
  { slot: 2, name: 'Shoulders' },
  { slot: 4, name: 'Chest' },
  { slot: 5, name: 'Waist' },
  { slot: 6, name: 'Legs' },
  { slot: 7, name: 'Feet' },
  { slot: 8, name: 'Wrists' },
  { slot: 9, name: 'Hands' },
  { slot: 10, name: 'Ring' },
  { slot: 11, name: 'Ring' },
  { slot: 12, name: 'Trinket' },
  { slot: 13, name: 'Trinket' },
  { slot: 14, name: 'Back' },
  { slot: 15, name: 'Main hand' },
  { slot: 16, name: 'Off hand' },
]

export const COMPARED_SLOTS: ReadonlySet<number> = new Set(GEAR_SLOTS.map((entry) => entry.slot))

/** Compared stats; Versatility and the primary stat are left out on purpose. */
export const COMPARED_STATS = ['Crit', 'Haste', 'Mastery'] as const
