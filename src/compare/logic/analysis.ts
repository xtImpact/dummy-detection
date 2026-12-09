/** The whole casts-and-buffs comparison (spec compare.md 7.11). Pure. */
import type { CastLog, TalentPick, TalentTree } from '../../contracts/api'
import type { Role } from '../../contracts/report'
import type { ClassRules } from '../rules/types'
import { align, windowSegments, wholePullSegments, type Alignment, type Segment } from './align'
import { castRate, drillCast, drillHit, topFindings, type Drill, type Finding, type Prefs } from './drill'
import { abilityRows, hitRows, totalPerSecond, uptimes, weighted, type AbilityRow, type HitRow, type Uptimes, type WeightedMoment } from './rows'
import { knownAuras, playerBuild } from './rules'
import { buildSide, type Side } from './side'
import { specMatches } from './specs'
import type { Interval } from './stats'

/** One of my pulls in the pool and its counterpart. */
export interface PairInput {
  /** my pull number (labels) */
  pull: number
  mine: LogState
  theirs: LogState
}

export type LogState = { status: 'loading' } | { status: 'failed'; error: string } | { status: 'ready'; log: CastLog }

export type Phase = { kind: 'whole' } | { kind: 'allWindows' } | { kind: 'window'; n: number }

export interface ComparisonInput {
  pairs: PairInput[]
  reference: { kind: 'top'; name: string } | { kind: 'mate'; name: string; otherSpec: boolean }
  mySpecId: number
  /** the mate's spec id (other-spec mates); else my spec id */
  theirSpecId: number
  myRole: Role
  theirRole: Role
  /** windows per log, key `${code}:${fightId}` */
  windows: ReadonlyMap<string, readonly Interval[]>
  phase: Phase
  /** user's Bloodlust choice: true = leave out; null = automatic */
  bloodlust: boolean | null
  rules: ClassRules | null
  /** my spec in WCL spelling */
  spec: string
  mitigation: readonly number[] | null
  tree: TalentTree | null
  myTalents: readonly TalentPick[] | null
  theirTalents: readonly TalentPick[] | null
  prefs: (abilityKey: string) => Prefs
}

export interface UsablePair {
  pull: number
  mine: CastLog
  theirs: CastLog
}

export interface WindowRow {
  n: number
  pulls: number
  exposure: number
  mine: number
  theirs: number
}

export interface Comparison {
  usable: UsablePair[]
  notes: { failed: number; firstError: string | null; otherSpec: number; loading: number; windowsLostToBloodlust: number[] }
  outputRole: Role
  otherSpec: boolean
  mine: Side | null
  theirs: Side | null
  alignment: Alignment | null
  totals: { mine: number; theirs: number } | null
  /** both healers of different specs: their damage too */
  damageTotals: { mine: number; theirs: number } | null
  windowRows: WindowRow[]
  rows: AbilityRow[]
  hits: HitRow[]
  hitAlignment: Alignment | null
  uptimes: Uptimes | null
  drills: Map<string, Drill>
  findings: Finding[]
  /** every cast (and hit) moment with its weight, for drill-down extras */
  lists: { casts: { mine: WeightedMoment[]; theirs: WeightedMoment[] }; hits: { mine: WeightedMoment[]; theirs: WeightedMoment[] } }
  /** the reference died before the end of the compared window (top player, whole fight), ms */
  referenceDiedAt: number | null
}

export const windowKey = (log: Pick<CastLog, 'code' | 'fightId'>) => `${log.code}:${log.fightId}`

/** Spec 7.11 step 2: comparable pairs. */
export function usablePairs(input: Pick<ComparisonInput, 'pairs' | 'reference' | 'mySpecId' | 'theirSpecId'>) {
  const usable: UsablePair[] = []
  let failed = 0
  let firstError: string | null = null
  let otherSpec = 0
  let loading = 0
  const mate = input.reference.kind === 'mate' && input.reference.otherSpec
  for (const pair of input.pairs) {
    if (pair.mine.status === 'failed' || pair.theirs.status === 'failed') {
      failed++
      firstError ??= pair.mine.status === 'failed' ? pair.mine.error : pair.theirs.status === 'failed' ? pair.theirs.error : null
      continue
    }
    if (pair.mine.status === 'loading' || pair.theirs.status === 'loading') {
      loading++
      continue
    }
    const mine = pair.mine.log
    const theirs = pair.theirs.log
    const comparable = mate
      ? specMatches(mine.specId, input.mySpecId) && specMatches(theirs.specId, input.theirSpecId)
      : specMatches(mine.specId, theirs.specId)
    if (!comparable) {
      otherSpec++
      continue
    }
    if (mine.aliveUntil <= 0) continue
    usable.push({ pull: pair.pull, mine, theirs })
  }
  usable.sort((a, b) => a.pull - b.pull)
  return { usable, failed, firstError, otherSpec, loading }
}

function segmentsFor(usable: UsablePair[], top: boolean, windows: ComparisonInput['windows'], phase: Phase, only: number | null = null): Segment[] {
  const pairs = usable.map((_, index) => ({ mine: index, theirs: top ? 0 : index }))
  if (phase.kind === 'whole') return wholePullSegments(pairs)
  return windowSegments(
    usable.map((pair, index) => ({
      mine: index,
      theirs: top ? 0 : index,
      myWindows: windows.get(windowKey(pair.mine)) ?? [],
      theirWindows: windows.get(windowKey(pair.theirs)) ?? [],
    })),
    only ?? (phase.kind === 'window' ? phase.n : null),
  )
}

export function analyzeComparison(input: ComparisonInput): Comparison {
  const top = input.reference.kind === 'top'
  const otherSpec = input.reference.kind === 'mate' && input.reference.otherSpec
  const { usable, failed, firstError, otherSpec: otherSpecPairs, loading } = usablePairs(input)
  const outputRole: Role = otherSpec ? (input.myRole === 'healer' && input.theirRole === 'healer' ? 'healer' : 'dps') : input.myRole
  const empty: Comparison = {
    usable,
    notes: { failed, firstError, otherSpec: otherSpecPairs, loading, windowsLostToBloodlust: [] },
    outputRole,
    otherSpec,
    mine: null,
    theirs: null,
    alignment: null,
    totals: null,
    damageTotals: null,
    windowRows: [],
    rows: [],
    hits: [],
    hitAlignment: null,
    uptimes: null,
    drills: new Map(),
    findings: [],
    lists: { casts: { mine: [], theirs: [] }, hits: { mine: [], theirs: [] } },
    referenceDiedAt: null,
  }
  if (!usable.length) return empty

  const myLogs = usable.map((pair) => pair.mine)
  const theirLogs = top ? [usable[0].theirs] : usable.map((pair) => pair.theirs)
  const mine = buildSide(myLogs, outputRole)
  const theirs = buildSide(theirLogs, outputRole)
  const segments = segmentsFor(usable, top, input.windows, input.phase)
  const alignment = align(segments, mine, theirs, input.bloodlust)
  const leaveOut = alignment.bloodlustOut

  // windows lost to Bloodlust (7.11 step 7)
  const lost: number[] = []
  if (leaveOut && input.phase.kind !== 'whole') {
    const withBl = align(segments, mine, theirs, false)
    const numbers = new Set(withBl.parts.map((p) => p.segment.window).filter((n): n is number => n !== null))
    const kept = new Set(alignment.parts.map((p) => p.segment.window))
    for (const n of [...numbers].sort((a, b) => a - b)) if (!kept.has(n)) lost.push(n)
  }

  // all windows mode: one alignment per window number
  const windowRows: WindowRow[] = []
  if (input.phase.kind === 'allWindows') {
    const numbers = new Set(segments.map((s) => s.window).filter((n): n is number => n !== null))
    for (const n of [...numbers].sort((a, b) => a - b)) {
      const one = align(segmentsFor(usable, top, input.windows, input.phase, n), mine, theirs, leaveOut)
      if (!one.parts.length) continue
      windowRows.push({
        n,
        pulls: new Set(one.parts.map((p) => p.segment.myPull)).size,
        exposure: one.myExposure,
        mine: totalPerSecond(mine, one, 'mine'),
        theirs: totalPerSecond(theirs, one, 'theirs'),
      })
    }
  }

  const totals = { mine: totalPerSecond(mine, alignment, 'mine'), theirs: totalPerSecond(theirs, alignment, 'theirs') }
  let damageTotals: Comparison['damageTotals'] = null
  if (otherSpec && outputRole === 'healer') {
    const dMine = buildSide(myLogs, 'dps')
    const dTheirs = buildSide(theirLogs, 'dps')
    const dAlign = align(segments, dMine, dTheirs, leaveOut)
    damageTotals = { mine: totalPerSecond(dMine, dAlign, 'mine'), theirs: totalPerSecond(dTheirs, dAlign, 'theirs') }
  }

  let referenceDiedAt: number | null = null
  if (top && input.phase.kind === 'whole') {
    const theirLog = theirLogs[0]
    if (theirLog.aliveUntil < theirLog.durationMs && myLogs.some((log) => log.aliveUntil > theirLog.aliveUntil)) referenceDiedAt = theirLog.aliveUntil
  }

  const result: Comparison = { ...empty, mine, theirs, alignment, totals, damageTotals, windowRows, notes: { ...empty.notes, windowsLostToBloodlust: lost }, referenceDiedAt }
  if (otherSpec) return result

  const rows = abilityRows(mine, theirs, alignment)
  const ups = uptimes(mine, theirs, alignment)
  const myCasts = weighted(mine, alignment, 'mine', 'cast')
  const theirCasts = weighted(theirs, alignment, 'theirs', 'cast')
  const specRules = input.rules?.specs[input.spec] ?? null
  const known = knownAuras([mine, theirs])
  const builds = specRules
    ? {
        mine: playerBuild(input.tree, input.myTalents, specRules, known),
        theirs: playerBuild(input.tree, input.theirTalents, specRules, known),
      }
    : null
  const healer = outputRole === 'healer'
  const castCtx = { mine, theirs, myCasts, theirCasts, healer, affected: input.rules?.affected ?? null, rules: specRules, builds }
  const drills = new Map<string, Drill>()
  for (const row of rows) {
    if (row.kind !== 'cast') continue
    const key = `cast:${row.name}`
    drills.set(key, drillCast(castCtx, row.name, input.prefs(key), castRate(row, healer, alignment)))
  }

  let hits: HitRow[] = []
  let hitAlignment: Alignment | null = null
  let hitLists: { mine: WeightedMoment[]; theirs: WeightedMoment[] } = { mine: [], theirs: [] }
  if (input.myRole === 'tank') {
    hitAlignment = align(segments, mine, theirs, leaveOut)
    hits = hitRows(mine, theirs, hitAlignment)
    hitLists = { mine: weighted(mine, hitAlignment, 'mine', 'hit'), theirs: weighted(theirs, hitAlignment, 'theirs', 'hit') }
    const hitCtx = {
      mine,
      theirs,
      myHits: hitLists.mine,
      theirHits: hitLists.theirs,
      mitigation: input.rules && input.mitigation ? new Set(input.mitigation) : null,
    }
    for (const row of hits) {
      const key = `hit:${row.name}`
      drills.set(key, drillHit(hitCtx, row, input.prefs(key)))
    }
  }

  return {
    ...result,
    rows,
    hits,
    hitAlignment,
    uptimes: ups,
    drills,
    findings: topFindings([...drills.values()], rows),
    lists: { casts: { mine: myCasts, theirs: theirCasts }, hits: hitLists },
  }
}
