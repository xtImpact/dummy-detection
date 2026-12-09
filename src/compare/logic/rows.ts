/**
 * Ability rows, totals per second and the rate verdict (spec compare.md 7.5), uptimes (7.6)
 * and hit rows (7.9, first half).
 */
import { weightOf, weightedRanges, type Alignment, type Who } from './align'
import { abilityName, stackSegments, type AuraMeta, type Identity, type Moment, type Side } from './side'
import { kish, levelOf, mean, overlap, variance, welchFrom, type Level } from './stats'

export interface Verdict {
  level: 'strong' | 'likely' | 'same' | 'few'
  text: string
  /** signed distance of the finding (z or t); 0 for same/few */
  distance: number
}

export interface WeightedMoment {
  m: Moment
  w: number
}

export function weighted(side: Side, alignment: Alignment, who: Who, kind: 'cast' | 'hit'): WeightedMoment[] {
  const out: WeightedMoment[] = []
  for (const pull of side.pulls) {
    for (const m of kind === 'cast' ? pull.casts : pull.hits) out.push({ m, w: weightOf(alignment, who, pull.index, m.t) })
  }
  return out
}

function exposureOf(alignment: Alignment, who: Who): number {
  return who === 'mine' ? alignment.myExposure : alignment.theirExposure
}

// ---------------------------------------------------------------- ability rows (7.5)

export interface SideRow {
  n: number
  sumW: number
  sumW2: number
  output: number
  overheal: number
  perMinute: number
  perSecond: number
  share: number
  perCast: number | null
  overhealShare: number | null
}

export interface AbilityRow {
  key: string
  name: string
  pet: boolean
  kind: 'cast' | 'proc' | 'pet'
  icon: string
  /** a spell id of the ability (lowest seen), null when unknown */
  spellId: number | null
  mine: SideRow
  theirs: SideRow
}

interface Totals {
  rows: Map<string, { name: string; pet: boolean; n: number; sumW: number; sumW2: number; output: number; overheal: number }>
  total: number
}

function sideTotals(side: Side, alignment: Alignment, who: Who): Totals {
  const rows: Totals['rows'] = new Map()
  const row = (name: string, pet: boolean) => {
    const key = `${pet ? 'pet' : 'own'}:${name}`
    let entry = rows.get(key)
    if (!entry) {
      entry = { name, pet, n: 0, sumW: 0, sumW2: 0, output: 0, overheal: 0 }
      rows.set(key, entry)
    }
    return entry
  }
  for (const { m, w } of weighted(side, alignment, who, 'cast')) {
    if (w <= 0) continue
    const entry = row(m.ability, false)
    entry.n++
    entry.sumW += w
    entry.sumW2 += w * w
  }
  let total = 0
  for (const pull of side.pulls) {
    const events: { t: number; abilityId: number; amount: number; pet: boolean; overheal?: number }[] =
      side.outputRole === 'healer' ? pull.log.healing : pull.log.damage
    for (const event of events) {
      const w = weightOf(alignment, who, pull.index, event.t)
      if (w <= 0) continue
      const entry = row(abilityName(pull.log, event.abilityId), event.pet)
      entry.output += event.amount * w
      entry.overheal += (event.overheal ?? 0) * w
      total += event.amount * w
    }
  }
  return { rows, total }
}

function sideRow(entry: Totals['rows'] extends Map<string, infer V> ? V | undefined : never, total: number, exposure: number): SideRow {
  const e = entry ?? { n: 0, sumW: 0, sumW2: 0, output: 0, overheal: 0 }
  const minutes = exposure / 60_000
  const seconds = exposure / 1000
  return {
    n: e.n,
    sumW: e.sumW,
    sumW2: e.sumW2,
    output: e.output,
    overheal: e.overheal,
    perMinute: minutes > 0 ? e.sumW / minutes : 0,
    perSecond: seconds > 0 ? e.output / seconds : 0,
    share: total > 0 ? e.output / total : 0,
    perCast: e.sumW > 0 ? e.output / e.sumW : null,
    overhealShare: e.overheal > 0 ? e.overheal / (e.output + e.overheal) : null,
  }
}

export function abilityRows(mine: Side, theirs: Side, alignment: Alignment): AbilityRow[] {
  const a = sideTotals(mine, alignment, 'mine')
  const b = sideTotals(theirs, alignment, 'theirs')
  const keys = new Set([...a.rows.keys(), ...b.rows.keys()])
  const rows: AbilityRow[] = []
  for (const key of keys) {
    const x = a.rows.get(key)
    const y = b.rows.get(key)
    const name = (x ?? y)!.name
    const pet = (x ?? y)!.pet
    const myRow = sideRow(x, a.total, alignment.myExposure)
    const theirRow = sideRow(y, b.total, alignment.theirExposure)
    if (myRow.n === 0 && theirRow.n === 0 && myRow.output === 0 && theirRow.output === 0) continue
    rows.push({
      key,
      name,
      pet,
      kind: pet ? 'pet' : myRow.n > 0 || theirRow.n > 0 ? 'cast' : 'proc',
      icon: mine.icons.get(name) ?? theirs.icons.get(name) ?? '',
      spellId: mine.spellIds.get(name) ?? theirs.spellIds.get(name) ?? null,
      mine: myRow,
      theirs: theirRow,
    })
  }
  return rows.sort((p, q) => q.theirs.share - p.theirs.share || q.mine.share - p.mine.share || q.theirs.n - p.theirs.n)
}

/** All output (own and pet) per exposure second. */
export function totalPerSecond(side: Side, alignment: Alignment, who: Who): number {
  const seconds = exposureOf(alignment, who) / 1000
  return seconds > 0 ? sideTotals(side, alignment, who).total / seconds : 0
}

/** Casts per minute: clearly more or fewer (spec 7.5). Null without a finding. */
export function rateVerdict(row: AbilityRow, alignment: Alignment): Verdict | null {
  const myMinutes = alignment.myExposure / 60_000
  const theirMinutes = alignment.theirExposure / 60_000
  if (myMinutes <= 0 || theirMinutes <= 0) return null
  const a = row.mine.sumW / myMinutes
  const b = row.theirs.sumW / theirMinutes
  const error = Math.sqrt(row.mine.sumW / myMinutes ** 2 + row.theirs.sumW2 / theirMinutes ** 2)
  const distance = error === 0 ? 0 : (a - b) / error
  if (!(a >= 1.25 * b || a <= 0.8 * b) || Math.abs(distance) < 2) return null
  const level: Level = levelOf(distance)
  return {
    level,
    distance,
    text: `You cast it ${a.toFixed(1)} times a minute, the reference ${b.toFixed(1)}.`,
  }
}

// ---------------------------------------------------------------- uptimes (7.6)

export interface UptimeRow {
  identity: Identity
  meta: AuraMeta
  mine: number
  theirs: number
  myStacks: number | null
  theirStacks: number | null
}

export interface Uptimes {
  rows: UptimeRow[]
  /** names only I had all the time / only the reference had */
  onlyMine: string[]
  onlyTheirs: string[]
}

function sideUptime(side: Side, alignment: Alignment, who: Who, identity: Identity, meta: AuraMeta) {
  let covered = 0
  let stacked = 0
  for (const pull of side.pulls) {
    const tracks = pull.tracks.filter((track) => track.identity === identity)
    if (!tracks.length) continue
    const segments = stackSegments(tracks, pull.alive, meta.kind === 'ally')
    for (const range of weightedRanges(alignment, who, pull.index)) {
      for (const segment of segments) {
        const o = overlap(segment, range) * range.w
        covered += o
        stacked += o * segment.value
      }
    }
  }
  const exposure = exposureOf(alignment, who)
  const uptime = exposure > 0 ? covered / exposure : 0
  const showStacks = meta.kind === 'ally' || meta.maxStacks > 1
  return { uptime, stacks: showStacks && covered > 0 ? stacked / covered : null }
}

export function uptimes(mine: Side, theirs: Side, alignment: Alignment): Uptimes {
  const identities = new Map<Identity, AuraMeta>()
  for (const side of [mine, theirs])
    for (const [identity, meta] of side.meta) {
      const known = identities.get(identity)
      if (!known) identities.set(identity, { ...meta })
      else known.maxStacks = Math.max(known.maxStacks, meta.maxStacks)
    }
  const kept: UptimeRow[] = []
  for (const [identity, meta] of identities) {
    const a = sideUptime(mine, alignment, 'mine', identity, meta)
    const b = sideUptime(theirs, alignment, 'theirs', identity, meta)
    const high = Math.max(a.uptime, b.uptime)
    const low = Math.min(a.uptime, b.uptime)
    if (high < 0.02 || low > 0.95) continue
    kept.push({ identity, meta, mine: a.uptime, theirs: b.uptime, myStacks: a.stacks, theirStacks: b.stacks })
  }
  kept.sort((x, y) => Math.abs(y.mine - y.theirs) - Math.abs(x.mine - x.theirs))
  const onlyMine = new Set<string>()
  const onlyTheirs = new Set<string>()
  const rows: UptimeRow[] = []
  for (const row of kept) {
    if (row.mine >= 0.95 && row.theirs <= 0.05) onlyMine.add(row.meta.name)
    else if (row.theirs >= 0.95 && row.mine <= 0.05) onlyTheirs.add(row.meta.name)
    else rows.push(row)
  }
  const both = new Set([...onlyMine].filter((name) => onlyTheirs.has(name)))
  return {
    rows,
    onlyMine: [...onlyMine].filter((name) => !both.has(name)),
    onlyTheirs: [...onlyTheirs].filter((name) => !both.has(name)),
  }
}

// ---------------------------------------------------------------- hit rows (7.9)

export interface HitSide {
  n: number
  nEff: number
  perMinute: number
  share: number
  through: number | null
  perHit: number | null
  ratios: number[]
  weights: number[]
}

export interface HitRow {
  name: string
  /** a spell id of the hit (lowest seen), null when unknown */
  spellId: number | null
  mine: HitSide
  theirs: HitSide
}

function hitSides(list: readonly WeightedMoment[], exposure: number): { byName: Map<string, HitSide> } {
  let allUnmitigated = 0
  const groups = new Map<string, WeightedMoment[]>()
  for (const entry of list) {
    if (entry.w <= 0) continue
    allUnmitigated += entry.w * entry.m.unmitigated
    groups.set(entry.m.ability, [...(groups.get(entry.m.ability) ?? []), entry])
  }
  const byName = new Map<string, HitSide>()
  for (const [name, entries] of groups) {
    let sumW = 0
    let taken = 0
    let raw = 0
    for (const { m, w } of entries) {
      sumW += w
      taken += w * m.amount
      raw += w * m.unmitigated
    }
    byName.set(name, {
      n: entries.length,
      nEff: kish(entries.map((e) => e.w)),
      perMinute: exposure > 0 ? sumW / (exposure / 60_000) : 0,
      share: allUnmitigated > 0 ? raw / allUnmitigated : 0,
      through: raw > 0 ? taken / raw : null,
      perHit: sumW > 0 ? taken / sumW : null,
      ratios: entries.map((e) => e.m.amount / e.m.unmitigated),
      weights: entries.map((e) => e.w),
    })
  }
  return { byName }
}

const EMPTY_HITS: HitSide = { n: 0, nEff: 0, perMinute: 0, share: 0, through: null, perHit: null, ratios: [], weights: [] }

export function hitRows(mine: Side, theirs: Side, alignment: Alignment): HitRow[] {
  const a = hitSides(weighted(mine, alignment, 'mine', 'hit'), alignment.myExposure).byName
  const b = hitSides(weighted(theirs, alignment, 'theirs', 'hit'), alignment.theirExposure).byName
  const rows: HitRow[] = []
  for (const name of new Set([...a.keys(), ...b.keys()])) {
    const row = { name, spellId: mine.spellIds.get(name) ?? theirs.spellIds.get(name) ?? null, mine: a.get(name) ?? EMPTY_HITS, theirs: b.get(name) ?? EMPTY_HITS }
    if (Math.max(row.mine.share, row.theirs.share) >= 0.03) rows.push(row)
  }
  return rows.sort((x, y) => y.theirs.share - x.theirs.share || y.mine.share - x.mine.share)
}

/** Share of the hit that got through: clearly different? (spec 7.9) */
export function hitVerdict(row: HitRow): Verdict | null {
  if (row.mine.through === null || row.theirs.through === null) return null
  if (row.mine.n < 5 || row.theirs.nEff < 5) return null
  if (Math.abs(row.mine.through - row.theirs.through) < 0.05) return null
  const t = welchFrom(
    mean(row.mine.ratios),
    variance(row.mine.ratios),
    row.mine.ratios.length,
    mean(row.theirs.ratios),
    variance(row.theirs.ratios),
    row.theirs.nEff,
  )
  if (Math.abs(t) < 2) return null
  return {
    level: levelOf(t),
    distance: t,
    text: `${Math.round(row.mine.through * 100)}% of the hit got through for you, ${Math.round(row.theirs.through * 100)}% for the reference.`,
  }
}
