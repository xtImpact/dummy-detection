/**
 * Structured event filters and the WCL filter expressions written from them (spec wcl.md 2.3, 2.4).
 * The answer store keys on the structured form, so the wording here is free as long as the set of
 * events returned stays the same.
 */
import type { EventFilter } from '../contracts/wcl'
import { chunk } from './round'

/** WCL allows at most this many ids in one `in (...)` list (spec wcl.md 2.3). */
export const MAX_IDS_PER_LIST = 250

/** One condition of a filter. `all` = AND, `any` = OR. */
export type Cond =
  | { all: Cond[] }
  | { any: Cond[] }
  | { abilityIn: number[] }
  | { abilityAbove: number }
  | { typeIn: string[] }
  | { typeNotIn: string[] }
  | { sourceNameIn: string[] }
  | { targetNameIn: string[] }
  /** NPC game ids of the target (`target.id` compares game ids in expressions) */
  | { targetGameIdIn: number[] }
  | { noTicks: true }
  /** the hit actor's health sample: hitPoints > 0 and hitPoints × 100 < maxHitPoints × pct */
  | { healthBelowPct: number }

/** A name as a string inside a WCL expression: double quotes, `"` and `\` escaped. */
export function exprString(text: string): string {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function idList(field: string, ids: number[]): string {
  const lists = chunk(ids, MAX_IDS_PER_LIST).map((part) =>
    part.length === 1 ? `${field} = ${part[0]}` : `${field} in (${part.join(', ')})`,
  )
  return lists.length === 1 ? lists[0] : `(${lists.join(' or ')})`
}

function either(parts: string[]): string {
  return parts.length === 1 ? parts[0] : `(${parts.join(' or ')})`
}

/** The WCL expression for a condition. Empty `all` is "true"; callers leave empty lists out. */
export function filterText(cond: Cond): string {
  if ('all' in cond) {
    const parts = cond.all.map(filterText)
    return parts.length === 1 ? parts[0] : `(${parts.join(' and ')})`
  }
  if ('any' in cond) return either(cond.any.map(filterText))
  if ('abilityIn' in cond) return idList('ability.id', cond.abilityIn)
  if ('abilityAbove' in cond) return `ability.id > ${cond.abilityAbove}`
  if ('typeIn' in cond) return either(cond.typeIn.map((type) => `type = ${exprString(type)}`))
  if ('typeNotIn' in cond) {
    const parts = cond.typeNotIn.map((type) => `type != ${exprString(type)}`)
    return parts.length === 1 ? parts[0] : `(${parts.join(' and ')})`
  }
  if ('sourceNameIn' in cond) return either(cond.sourceNameIn.map((name) => `source.name = ${exprString(name)}`))
  if ('targetNameIn' in cond) return either(cond.targetNameIn.map((name) => `target.name = ${exprString(name)}`))
  if ('targetGameIdIn' in cond) return idList('target.id', cond.targetGameIdIn)
  if ('noTicks' in cond) return 'isTick = false'
  if ('healthBelowPct' in cond) {
    return `(resources.hitPoints > 0 and resources.hitPoints * 100 < resources.maxHitPoints * ${cond.healthBelowPct})`
  }
  const never: never = cond
  throw new Error(`unknown filter condition ${JSON.stringify(never)}`)
}

/** The structured condition of a contract `EventFilter` (all parts AND-ed); undefined = no filter. */
export function fromEventFilter(filter: EventFilter | undefined): Cond | undefined {
  if (!filter) return undefined
  const parts: Cond[] = []
  if (filter.types && filter.types.length > 0) parts.push({ typeIn: [...filter.types] })
  if (filter.abilityIds && filter.abilityIds.length > 0) parts.push({ abilityIn: [...filter.abilityIds] })
  if (filter.abilityIdAbove !== undefined) parts.push({ abilityAbove: filter.abilityIdAbove })
  if (filter.noTicks) parts.push({ noTicks: true })
  if (filter.targetGameIds && filter.targetGameIds.length > 0) parts.push({ targetGameIdIn: [...filter.targetGameIds] })
  if (parts.length === 0) return undefined
  return parts.length === 1 ? parts[0] : { all: parts }
}
