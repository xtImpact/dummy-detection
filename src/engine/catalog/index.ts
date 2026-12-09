/**
 * Class spell catalog (spec encounter.md 2), keyed by ability id. One file per class in
 * `classes/`; this file builds the lookups the engine uses.
 */
import type { School } from '../../contracts/encounter'
import { deathKnight } from './classes/deathKnight'
import { demonHunter } from './classes/demonHunter'
import { druid } from './classes/druid'
import { evoker } from './classes/evoker'
import { hunter } from './classes/hunter'
import { mage } from './classes/mage'
import { monk } from './classes/monk'
import { paladin } from './classes/paladin'
import { priest } from './classes/priest'
import { rogue } from './classes/rogue'
import { shaman } from './classes/shaman'
import { warlock } from './classes/warlock'
import { warrior } from './classes/warrior'
import {
  DEMONIC_HEALTHSTONE_ID,
  DEMONIC_NAME_PART,
  HEALTHSTONE_IDS,
  HEALTHSTONE_NAME_PARTS,
  POTION_IDS,
  POTION_NAME_PARTS,
} from './consumables'
import type { ButtonEntry, ClassCatalog, DefensiveEntry, InterruptEntry } from './types'

export type { ButtonEntry, ClassCatalog, DefensiveEntry, InterruptEntry } from './types'
export * from './consumables'

export const CLASSES: readonly ClassCatalog[] = [
  deathKnight, demonHunter, druid, evoker, hunter, mage, monk, paladin, priest, rogue, shaman, warlock, warrior,
]

// ---------------------------------------------------------------- defensives

const defensiveByName = new Map<string, DefensiveEntry>()
const defensiveById = new Map<number, DefensiveEntry>()
for (const c of CLASSES) {
  for (const d of c.defensives) {
    defensiveByName.set(d.name, d)
    for (const id of d.ids) if (!defensiveById.has(id)) defensiveById.set(id, d)
  }
}

/** Any defensive row (kit, active or external) of that id. */
export function defensiveOfId(id: number | null | undefined): DefensiveEntry | undefined {
  return id == null ? undefined : defensiveById.get(id)
}

export function defensiveNamed(name: string): DefensiveEntry | undefined {
  return defensiveByName.get(name)
}

/** Catalog names of the class baseline kit rows. */
export function baselineKit(className: string): string[] {
  const c = CLASSES.find((x) => x.className === className)
  return c ? c.defensives.filter((d) => d.kind === 'kit' && d.base).map((d) => d.name) : []
}

/** A defensive helps against a hit (spec 2.2). */
export function helpsAgainst(protects: School, school: School): boolean {
  return school === 'any' || protects === 'any' || protects === school
}

/**
 * Ability ids of the trackable personal defensives: every id of the catalog's "kit" rows
 * (rulings compare 2).
 */
export function trackablePersonalDefensiveIds(): number[] {
  const ids = new Set<number>()
  for (const c of CLASSES) for (const d of c.defensives) if (d.kind === 'kit') for (const id of d.ids) ids.add(id)
  return [...ids].sort((a, b) => a - b)
}

// ---------------------------------------------------------------- interrupts

const interruptById = new Map<number, InterruptEntry>()
for (const c of CLASSES) for (const i of c.interrupts) for (const id of i.ids) interruptById.set(id, i)

export function interruptOfId(id: number | null | undefined): InterruptEntry | undefined {
  return id == null ? undefined : interruptById.get(id)
}

/** Class default, else (for a player in the log's tank list) the tank default (spec 3.1). */
export function defaultInterrupt(className: string, isTank: boolean): InterruptEntry | null {
  const c = CLASSES.find((x) => x.className === className)
  if (!c) return null
  return c.interrupts.find((i) => i.classDefault) ?? (isTank ? c.interrupts.find((i) => i.tankDefault) ?? null : null)
}

// ---------------------------------------------------------------- consumables

const lower = (name: string | undefined) => (name ?? '').trim().toLowerCase()

/** The potion test comes first: an ability that is both is a potion. */
export function isHealthPotion(id: number | null | undefined, name: string | undefined): boolean {
  if (id != null && POTION_IDS.includes(id)) return true
  const n = lower(name)
  return n !== '' && POTION_NAME_PARTS.some((p) => n.includes(p))
}

export function isHealthstone(id: number | null | undefined, name: string | undefined): boolean {
  if (id != null && HEALTHSTONE_IDS.includes(id)) return true
  const n = lower(name)
  return n !== '' && HEALTHSTONE_NAME_PARTS.some((p) => n.includes(p))
}

export function isDemonicHealthstone(id: number | null | undefined, name: string | undefined): boolean {
  return id === DEMONIC_HEALTHSTONE_ID || lower(name).includes(DEMONIC_NAME_PART)
}

// ---------------------------------------------------------------- healer spells

/** Healer spell name of an id: direct heals, externals and button-only spells. */
const healerSpellById = new Map<number, { name: string; heal: boolean; external: boolean }>()
for (const c of CLASSES) {
  for (const h of c.heals ?? []) for (const id of h.ids) healerSpellById.set(id, { name: h.name, heal: true, external: false })
  for (const e of c.externals ?? []) {
    const ids = e.ids ?? defensiveByName.get(e.name)?.ids ?? []
    for (const id of ids) healerSpellById.set(id, { name: e.name, heal: true, external: true })
  }
}
for (const c of CLASSES) {
  for (const b of c.buttonSpells ?? []) {
    for (const id of b.ids) if (!healerSpellById.has(id)) healerSpellById.set(id, { name: b.name, heal: false, external: false })
  }
}

/** Catalog name of a healer spell id, and whether it is a heal (direct or external) and an external. */
export function healerSpellOfId(id: number | null | undefined): { name: string; heal: boolean; external: boolean } | undefined {
  return id == null ? undefined : healerSpellById.get(id)
}

/** Emergency buttons of a class and healer spec, in table order (spec 2.5). */
export function emergencyButtons(className: string, spec: string): ButtonEntry[] {
  return CLASSES.find((x) => x.className === className)?.buttons?.[spec] ?? []
}

// ---------------------------------------------------------------- fetch plan

const sortedUnique = (ids: Iterable<number>) => [...new Set(ids)].sort((a, b) => a - b)

/** The catalog part of a FetchPlan (contracts/wcl.ts). */
export function catalogPlan(): {
  defensiveAuraIds: number[]
  interruptIds: number[]
  consumableIds: number[]
  consumableNameParts: string[]
  healerSpellIds: number[]
} {
  return {
    defensiveAuraIds: sortedUnique(defensiveById.keys()),
    interruptIds: sortedUnique(interruptById.keys()),
    consumableIds: sortedUnique([...POTION_IDS, ...HEALTHSTONE_IDS]),
    consumableNameParts: [...POTION_NAME_PARTS, ...HEALTHSTONE_NAME_PARTS],
    healerSpellIds: sortedUnique(healerSpellById.keys()),
  }
}
