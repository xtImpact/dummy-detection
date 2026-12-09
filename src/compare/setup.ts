/**
 * What every Compare view needs: the chosen log, pull, me, the opponent and the top list
 * (spec compare.md 6, 11.1). Reads the picker store and the shared requests.
 */
import type { RosterPlayer, SimilarPlayers, SpecTopList, TopListEntry } from '../contracts/api'
import type { PullSummary, Report } from '../contracts/report'
import { useReports } from '../app/context'
import { compareUrl, useCompare, type Loaded } from './api'
import { longestPull } from './logic/pool'
import { specIdOf } from './logic/specs'
import { useSelection, type Selection } from './store'

export type Reference =
  | { kind: 'top'; entry: TopListEntry | null; suggested: boolean }
  | { kind: 'mate'; player: RosterPlayer; otherSpec: boolean }

export interface CompareSetup {
  selection: Selection
  reports: readonly Report[]
  report: Report | null
  pull: PullSummary | null
  longest: PullSummary | null
  roster: Loaded<RosterPlayer[]> & { reload(): void }
  me: RosterPlayer | null
  /** the chosen name is not in this pull's roster */
  meMissing: boolean
  /** null while there is no opponent of either kind yet */
  reference: Reference | null
  /** the chosen mate (also when they play another spec) */
  mate: RosterPlayer | null
  otherSpec: boolean
  topList: Loaded<SpecTopList> & { reload(refresh?: boolean): void }
  /** only asked when `needSimilar` */
  similar: Loaded<SimilarPlayers>
  mySpecId: number
}

/** `needSimilar`: the view needs the suggestions (Similar player, or casts against the default). */
export function useCompareSetup(needSimilar: boolean): CompareSetup {
  const { reports } = useReports()
  const selection = useSelection()
  const report = reports.find((r) => r.log.code === selection.code) ?? reports[0] ?? null
  const longest = report ? (longestPull(report.pulls) ?? null) : null
  const pull = report?.pulls.find((p) => p.fightId === selection.fightId) ?? longest
  const roster = useCompare<'roster'>(report && pull ? compareUrl('roster', { code: report.log.code, fight: pull.fightId }) : null)
  const me = (selection.name && roster.data?.find((p) => p.name === selection.name)) || null
  const meMissing = !!selection.name && !!roster.data && !me
  const mateName = selection.opponent?.kind === 'mate' ? selection.opponent.name : null
  const mate = (mateName && roster.data?.find((p) => p.name === mateName && p.name !== me?.name)) || null
  const otherSpec = !!me && !!mate && (mate.class !== me.class || mate.spec !== me.spec)
  const boss = report?.boss.id
  const topList = useCompare<'toplist'>(
    me && boss && !otherSpec && me.class && me.spec ? compareUrl('toplist', { boss, class: me.class, spec: me.spec }) : null,
  )
  const similar = useCompare<'similar'>(
    me && boss && report && pull && !mate && needSimilar
      ? compareUrl('similar', { boss, code: report.log.code, fight: pull.fightId, name: me.name })
      : null,
  )

  let reference: Reference | null = null
  if (mate && me) reference = { kind: 'mate', player: mate, otherSpec }
  else if (me) {
    const chosen = selection.opponent?.kind === 'top' ? selection.opponent : null
    if (chosen) {
      const entry =
        topList.data?.entries.find((e) => e.code === chosen.code && e.fightId === chosen.fightId && e.name === chosen.name) ??
        similar.data?.suggestions.find((s) => s.entry.code === chosen.code && s.entry.fightId === chosen.fightId && s.entry.name === chosen.name)?.entry ??
        null
      reference = { kind: 'top', entry, suggested: false }
    } else {
      const first = similar.data?.suggestions.find((s) => !s.entry.code.startsWith('a:'))?.entry ?? null
      reference = { kind: 'top', entry: first, suggested: true }
    }
  }

  return {
    selection,
    reports,
    report,
    pull: pull ?? null,
    longest,
    roster,
    me,
    meMissing,
    reference,
    mate,
    otherSpec,
    topList,
    similar,
    mySpecId: me ? specIdOf(me.class, me.spec) : 0,
  }
}
