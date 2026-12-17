/** Casts & buffs (spec compare.md 7, 10, 11.4). */
import { ChevronDown, ChevronRight, Swords } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { CastLog, CompareWindows, RaidDeaths, TopListEntry } from '../contracts/api'
import type { Report } from '../contracts/report'
import { Button, Card, EmptyState, Kpi, KpiGrid, LoadingLine, Note, Pill, Segmented, Spinner, Tooltip, cx, formatPercent, useSortedRows, type Sorter } from '../ui'
import { compareUrl, useCompare, useCompareMany, useCompareVersion, type Loaded } from './api'
import { DrillView } from './Drill'
import { analyzeComparison, type Comparison, type LogState, type Phase } from './logic/analysis'
import type { Finding } from './logic/drill'
import { compactAmount, minSec, ordinal, percent } from './logic/format'
import { poolPulls, pullsOver60, type PoolKind } from './logic/pool'
import type { AbilityRow, HitRow } from './logic/rows'
import { compareSurvival, type SurvivalComparison } from './logic/survival'
import { specIdOf } from './logic/specs'
import type { Interval } from './logic/stats'
import { loadClassRules, mitigationIds, type ClassRules } from './rules'
import { GameIcon, SIDE, SideDot, Wowhead, signedPercent } from './pieces'
import { Picker } from './Picker'
import { prefsOf, usePrefsVersion } from './prefs'
import { useCompareSetup, type CompareSetup } from './setup'

export function CastsView() {
  const setup = useCompareSetup(true)
  const { me, reference, report, mate } = setup
  const topEntry = reference?.kind === 'top' ? reference.entry : null
  const resetKey = [report?.log.code, me?.name, me?.spec, setup.selection.opponent?.kind, mate?.name, mate?.spec, topEntry?.code, topEntry?.fightId, topEntry?.name].join('|')
  return (
    <div className="flex flex-col gap-4">
      <Picker setup={setup} />
      <CastsContent key={resetKey} setup={setup} />
    </div>
  )
}

function CastsContent({ setup }: { setup: CompareSetup }) {
  const { me, reference, report, pull } = setup
  if (!report || !pull || !me) return null
  if (!reference) return null
  if (reference.kind === 'top') {
    if (setup.similar.loading || setup.topList.loading) return <Spinner label="Finding a player to compare with…" />
    if (setup.similar.error && !reference.entry) return <Note tone="bad" title="No suggestion from the top list">{setup.similar.error}</Note>
    if (!reference.entry)
      return (
        <Card>
          <EmptyState icon={Swords} title="Nobody to compare with">
            The top list has no kill of this spec that can be opened.
          </EmptyState>
        </Card>
      )
  }
  return <CastsBody setup={setup} report={report} />
}

function toState(loaded: Loaded<CastLog> | undefined): LogState {
  if (!loaded || loaded.loading || (!loaded.data && !loaded.error)) return { status: 'loading' }
  if (loaded.error) return { status: 'failed', error: loaded.error }
  return { status: 'ready', log: loaded.data! }
}

function useRules(className: string): { rules: ClassRules | null; mitigation: number[] | null; loading: boolean } {
  const [state, setState] = useState<{ cls: string; rules: ClassRules | null; mitigation: number[] | null } | null>(null)
  useEffect(() => {
    let live = true
    Promise.all([loadClassRules(className), mitigationIds()])
      .then(([rules, mitigation]) => live && setState({ cls: className, rules, mitigation }))
      .catch(() => live && setState({ cls: className, rules: null, mitigation: null }))
    return () => {
      live = false
    }
  }, [className])
  if (!state || state.cls !== className) return { rules: null, mitigation: null, loading: true }
  return { ...state, loading: false }
}

const POOL_LABEL: Record<PoolKind, string> = {
  this: 'This pull',
  longest5: 'Longest 5',
  all60: 'All over a minute',
  best: 'Best pull',
}

function CastsBody({ setup, report }: { setup: CompareSetup; report: Report }) {
  const me = setup.me!
  const pull = setup.pull!
  const reference = setup.reference!
  const top = reference.kind === 'top'
  const entry: TopListEntry | null = reference.kind === 'top' ? reference.entry : null
  const mate = reference.kind === 'mate' ? reference.player : null
  const otherSpec = reference.kind === 'mate' && reference.otherSpec
  const boss = report.boss.id
  const code = report.log.code
  const allFights = report.pulls.map((p) => p.fightId).join(',')

  const [pool, setPool] = useState<PoolKind>('longest5')
  const [phase, setPhase] = useState<Phase>({ kind: 'whole' })
  const [bloodlust, setBloodlust] = useState<boolean | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [showMinor, setShowMinor] = useState(false)
  const [allUptimes, setAllUptimes] = useState(false)

  // best pull of mine (top player only); a live log keeps the previous answer while loading
  const best = useCompare<'bestpull'>(
    top
      ? compareUrl('bestpull', { code, fights: allFights, until: report.log.lastPullEndedAt, player: me.actorId, spec: setup.mySpecId, role: me.role })
      : null,
  )
  const lastBest = useRef<{ fightId: number; aliveMs: number } | null>(null)
  if (best.data !== undefined) lastBest.current = best.data
  const bestPull = best.data ?? (best.loading ? lastBest.current : null)

  // my pulls: those I was present in
  const myReportId = report.roster.find((p) => p.name === me.name)?.id
  const present = report.pulls.filter((p) => myReportId === undefined || p.playerIds.includes(myReportId))
  const effectivePool: PoolKind = pool === 'best' && !top ? 'longest5' : pool === 'all60' && top ? 'longest5' : pool
  const waitingBest = effectivePool === 'best' && best.loading && !bestPull
  const pulls = waitingBest ? [] : poolPulls(effectivePool, present.length ? present : report.pulls, pull, bestPull?.fightId ?? null)

  const myUrls = pulls.map((p) => compareUrl('castlog', { code, fight: p.fightId, name: me.name, server: me.server, role: me.role }))
  const theirUrls = mate
    ? pulls.map((p) => compareUrl('castlog', { code, fight: p.fightId, name: mate.name, server: mate.server, role: mate.role }))
    : entry
      ? [compareUrl('castlog', { code: entry.code, fight: entry.fightId, name: entry.name, server: entry.server, role: me.role })]
      : []
  const myLogs = useCompareMany<'castlog'>(myUrls)
  const theirLogs = useCompareMany<'castlog'>(theirUrls)

  const myWindows = useCompare<'windows'>(compareUrl('windows', { boss, code, fights: allFights }))
  const theirWindows = useCompare<'windows'>(entry ? compareUrl('windows', { boss, code: entry.code, fights: String(entry.fightId) }) : null)
  const deaths = useCompare<'deaths'>(otherSpec ? compareUrl('deaths', { code, fights: allFights, until: report.log.lastPullEndedAt }) : null)
  const rules = useRules(me.class)
  const prefsVersion = usePrefsVersion()
  const requestVersion = useCompareVersion()
  const specKey = `${me.class}-${me.spec}`

  const windows = useMemo(() => {
    const map = new Map<string, Interval[]>()
    const add = (c: string, answer: CompareWindows | undefined) => {
      for (const [fight, list] of Object.entries(answer?.byFight ?? {})) map.set(`${c}:${fight}`, list)
    }
    add(code, myWindows.data)
    if (entry) add(entry.code, theirWindows.data)
    return map
  }, [code, entry, myWindows.data, theirWindows.data])
  const windowLabel = myWindows.data?.label ?? null
  const reportHasWindows = report.pulls.some((p) => (windows.get(`${code}:${p.fightId}`) ?? []).length > 0)
  const windowCount = Math.max(0, ...pulls.map((p) => (windows.get(`${code}:${p.fightId}`) ?? []).length))

  const states = myLogs.map((loaded, i) => ({
    pull: pulls[i].n,
    mine: toState(loaded),
    theirs: toState(mate ? theirLogs[i] : theirLogs[0]),
  }))
  const mateSpecId = mate ? specIdOf(mate.class, mate.spec) : setup.mySpecId
  const theirTalents = mate ? mate.talents : (entry?.talents ?? null)

  const comparison: Comparison | null = useMemo(() => {
    if (rules.loading) return null
    return analyzeComparison({
      pairs: states,
      reference: mate ? { kind: 'mate', name: mate.name, otherSpec } : { kind: 'top', name: entry?.name ?? '' },
      mySpecId: setup.mySpecId,
      theirSpecId: mateSpecId,
      myRole: me.role,
      theirRole: mate ? mate.role : me.role,
      windows,
      phase,
      bloodlust,
      rules: rules.rules,
      spec: me.spec,
      mitigation: rules.mitigation,
      tree: setup.topList.data?.tree ?? null,
      myTalents: me.talents,
      theirTalents,
      prefs: (ability) => prefsOf(specKey, ability),
    })
    // the pair states are rebuilt every render; they only change with the request version
  }, [requestVersion, myUrls.join('|'), theirUrls.join('|'), windows, phase, bloodlust, rules, prefsVersion, setup.topList.data])

  const survival: SurvivalComparison | null = useMemo(
    () => (comparison && otherSpec ? compareSurvival(report, comparison.usable, (deaths.data as RaidDeaths | undefined) ?? null) : null),
    [comparison, otherSpec, report, deaths.data],
  )

  const theirName = mate?.name ?? entry?.name ?? 'the reference'
  const pullName = (who: 'mine' | 'theirs', index: number) => {
    if (!comparison) return ''
    if (who === 'theirs' && top) return 'kill'
    return `#${comparison.usable[index]?.pull ?? '?'}`
  }

  const poolOptions: PoolKind[] = ['this', 'longest5']
  if (!top) poolOptions.push('all60')
  if (top && (best.loading || bestPull)) poolOptions.push('best')

  const phaseOptions: { value: string; label: string }[] = [{ value: 'whole', label: 'Whole fight' }]
  if (reportHasWindows && windowLabel) {
    phaseOptions.push({ value: 'all', label: `All ${windowLabel.toLowerCase()}` })
    const singular = windowLabel.replace(/s$/, '').toLowerCase()
    if (windowCount > 1) for (let n = 1; n <= windowCount; n++) phaseOptions.push({ value: `w${n}`, label: `${ordinal(n)} ${singular}` })
  }
  const phaseValue = phase.kind === 'whole' ? 'whole' : phase.kind === 'allWindows' ? 'all' : `w${phase.n}`
  const setPhaseValue = (value: string) =>
    setPhase(value === 'whole' ? { kind: 'whole' } : value === 'all' ? { kind: 'allWindows' } : { kind: 'window', n: Number(value.slice(1)) })

  const openRow = (key: string) => {
    setOpen(key)
    requestAnimationFrame(() => document.getElementById(`row-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const controls = (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented
        size="sm"
        ariaLabel="Pulls"
        value={effectivePool}
        onChange={setPool}
        options={poolOptions.map((value) => ({
          value,
          label: POOL_LABEL[value],
          count: value === 'all60' ? pullsOver60(present) : value === 'this' && pull.fightId === setup.longest?.fightId ? 'longest' : undefined,
        }))}
      />
      {phaseOptions.length > 1 && <Segmented size="sm" ariaLabel="Part of the fight" value={phaseValue} onChange={setPhaseValue} options={phaseOptions} />}
      {comparison?.alignment && (
        <Button size="sm" variant="ghost" onClick={() => setBloodlust(!comparison.alignment!.bloodlustOut)}>
          {comparison.alignment.bloodlustOut ? 'Bloodlust left out' : 'Bloodlust counted'}
          {bloodlust === null ? ' (automatic)' : ''}
        </Button>
      )}
    </div>
  )

  const loadingCount = states.filter((s) => s.mine.status === 'loading' || s.theirs.status === 'loading').length
  if (waitingBest || rules.loading || (comparison && !comparison.usable.length && loadingCount > 0))
    return (
      <Card title="Casts and buffs" actions={controls}>
        <Spinner label={waitingBest ? 'Looking for your best pull…' : `Loading ${loadingCount || ''} cast logs…`} />
      </Card>
    )
  if (!comparison) return null

  if (top && theirLogs[0]?.error)
    return (
      <Card title="Casts and buffs" actions={controls}>
        <Note tone="bad" title={`The log of ${theirName} could not be loaded`}>
          {theirLogs[0].error}
        </Note>
      </Card>
    )
  if (!comparison.usable.length)
    return (
      <Card title="Casts and buffs" actions={controls}>
        <EmptyState icon={Swords} title="Nothing to compare">
          {comparison.notes.failed && comparison.notes.firstError
            ? comparison.notes.firstError
            : 'In these pulls one of you played another spec, or was not there.'}
        </EmptyState>
      </Card>
    )
  if (!comparison.alignment?.parts.length)
    return (
      <Card title="Casts and buffs" actions={controls}>
        <EmptyState icon={Swords} title="Never alive at the same time">
          {phase.kind === 'whole' ? 'There is no stretch where both of you were alive.' : 'Nobody was alive in the chosen window.'}
        </EmptyState>
      </Card>
    )

  const healer = comparison.outputRole === 'healer'
  const unit = healer ? 'HPS' : 'DPS'
  const pairsText = comparison.usable.length === 1 ? `pull #${comparison.usable[0].pull}` : `${comparison.usable.length} pulls`
  const whatWindow =
    phase.kind === 'whole' ? '' : phase.kind === 'allWindows' ? `, ${windowLabel?.toLowerCase()}` : `, ${ordinal(phase.n)} ${windowLabel?.replace(/s$/, '').toLowerCase()}`
  const against = top ? `against the kill of rank ${entry?.rank} (${theirName})` : `next to ${theirName}`
  const when =
    phase.kind === 'whole'
      ? top
        ? `at the same times of the fight, up to ${minSec(comparison.alignment.window)}`
        : 'at the same times of the fight'
      : 'counted from the start of each window'

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Casts and buffs"
        subtitle={`Your ${pairsText}${whatWindow} ${against}, ${when}, only while alive.`}
        actions={controls}
        bodyClassName="flex flex-col gap-3"
      >
        <LoadingLine active={loadingCount > 0} />
        <KpiGrid min={180}>
          <Kpi label={<><SideDot side="mine" className="mr-1" />Your {unit}</>} value={compactAmount(comparison.totals!.mine)} />
          <Kpi label={<><SideDot side="theirs" className="mr-1" />{theirName} {unit}</>} value={compactAmount(comparison.totals!.theirs)} />
          {comparison.damageTotals && (
            <>
              <Kpi label="Your DPS" value={compactAmount(comparison.damageTotals.mine)} />
              <Kpi label={`${theirName} DPS`} value={compactAmount(comparison.damageTotals.theirs)} />
            </>
          )}
        </KpiGrid>
        {!healer && (
          <p className="text-xs text-ink-faint">
            Damage here is everything done to every enemy, so it is higher than Warcraft Logs shows (which credits Augmentation Evokers and leaves some adds out).
          </p>
        )}
        <Notes comparison={comparison} setup={setup} best={top && pool === 'best' && !!best.error} theirName={theirName} windowLabel={windowLabel} />
      </Card>

      {comparison.windowRows.length > 1 && (
        <WindowTable comparison={comparison} unit={unit} label={windowLabel ?? ''} onPick={(n) => setPhase({ kind: 'window', n })} />
      )}

      {comparison.findings.length > 0 && (
        <Card title="Biggest differences">
          <ul className="flex flex-col gap-1.5">
            {comparison.findings.map((f, i) => (
              <li key={i}>
                <button type="button" className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-sm hover:bg-raised" onClick={() => openRow(f.ability)}>
                  <LevelPill finding={f} />
                  <span>
                    <span className="font-medium text-ink">{f.name}</span>
                    {f.kind === 'hit' && <span className="text-ink-faint"> (hit taken)</span>}
                    <span className="text-ink-muted"> · {f.text}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {me.role === 'tank' && !otherSpec && (
        <HitsTable comparison={comparison} open={open} setOpen={setOpen} specKey={specKey} theirName={theirName} pullName={pullName} />
      )}

      {survival && <SurvivalCard survival={survival} theirName={theirName} />}

      {!otherSpec && (
        <CastTable
          comparison={comparison}
          healer={healer}
          open={open}
          setOpen={setOpen}
          showMinor={showMinor}
          setShowMinor={setShowMinor}
          specKey={specKey}
          theirName={theirName}
          pullName={pullName}
        />
      )}

      {!otherSpec && comparison.uptimes && (comparison.uptimes.rows.length > 0 || comparison.uptimes.onlyMine.length > 0 || comparison.uptimes.onlyTheirs.length > 0) && (
        <UptimeCard comparison={comparison} all={allUptimes} setAll={setAllUptimes} theirName={theirName} />
      )}
    </div>
  )
}

function Pair({ a, b }: { a: string; b: string }) {
  return (
    <span className="inline-flex items-center justify-end gap-1.5 tabular-nums">
      <span style={{ color: SIDE.mine }}>{a}</span>
      <span className="text-ink-faint">/</span>
      <span style={{ color: SIDE.theirs }}>{b}</span>
    </span>
  )
}

function LevelPill({ finding }: { finding: Pick<Finding, 'level'> }) {
  return (
    <Pill size="sm" tone={finding.level === 'strong' ? 'bad' : 'warn'}>
      {finding.level === 'strong' ? 'clear' : 'likely'}
    </Pill>
  )
}

function FindingLabels({ findings }: { findings: Finding[] }) {
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      {findings.slice(0, 3).map((f, i) => (
        <Tooltip key={i} content={f.text}>
          <Pill size="sm" tone={f.level === 'strong' ? 'bad' : 'warn'}>
            {f.label}
          </Pill>
        </Tooltip>
      ))}
    </span>
  )
}

function Notes(props: { comparison: Comparison; setup: CompareSetup; best: boolean; theirName: string; windowLabel: string | null }) {
  const { comparison, setup } = props
  const notes: string[] = []
  const mate = setup.reference?.kind === 'mate' ? setup.reference.player : null
  if (mate && setup.me && mate.role !== setup.me.role) notes.push(`You play ${setup.me.role === 'dps' ? 'damage' : setup.me.role}, ${mate.name} plays ${mate.role === 'dps' ? 'damage' : mate.role}; compare the numbers with care.`)
  if (props.best) notes.push('Your best pull could not be found, so the longest pulls are used.')
  if (comparison.notes.loading) notes.push(`${comparison.notes.loading} pulls are still loading.`)
  if (comparison.notes.failed) notes.push(`${comparison.notes.failed} pulls are left out: they failed to load or one of you was not in them.`)
  if (comparison.notes.otherSpec) notes.push(`${comparison.notes.otherSpec} pulls are left out because one of you played another spec.`)
  if (comparison.notes.windowsLostToBloodlust.length)
    notes.push(
      `Bloodlust covered all of ${comparison.notes.windowsLostToBloodlust.map(ordinal).join(', ')} ${(props.windowLabel ?? 'windows').toLowerCase()}, so they are not compared.`,
    )
  if (comparison.referenceDiedAt !== null) notes.push(`${props.theirName} died at ${minSec(comparison.referenceDiedAt)}; nothing after that is compared.`)
  if (!notes.length) return null
  return (
    <Note tone="warn">
      <ul className="flex flex-col gap-0.5">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </Note>
  )
}

type WindowRow = Comparison['windowRows'][number]

/** "you / them" cells sort by your value */
const WINDOW_SORTERS = {
  n: { value: (row: WindowRow) => row.n, first: 'asc' },
  pulls: { value: (row: WindowRow) => row.pulls },
  exposure: { value: (row: WindowRow) => row.exposure },
  mine: { value: (row: WindowRow) => row.mine },
  difference: { value: (row: WindowRow) => (row.theirs > 0 ? row.mine / row.theirs - 1 : null) },
} satisfies Record<string, Sorter<WindowRow>>

function WindowTable(props: { comparison: Comparison; unit: string; label: string; onPick(n: number): void }) {
  const singular = props.label.replace(/s$/, '')
  const table = useSortedRows(props.comparison.windowRows, WINDOW_SORTERS)
  const columns: { key: keyof typeof WINDOW_SORTERS; label: string }[] = [
    { key: 'n', label: singular },
    { key: 'pulls', label: 'Your pulls' },
    { key: 'exposure', label: 'Seconds' },
    { key: 'mine', label: `${props.unit} you / them` },
    { key: 'difference', label: 'Difference' },
  ]
  return (
    <Card title={`Each ${singular.toLowerCase()}`} padded={false}>
      <table className="w-full text-sm tabular-nums">
        <thead className="bg-sunken">
          <tr className="dd-caps text-left text-ink-faint">
            {columns.map((c, i) => (
              <th key={c.key} aria-sort={table.ariaSort(c.key)} className={cx('px-3 py-2', i > 0 && 'text-right')}>
                {table.header(c.key, c.label, i > 0 ? 'right' : 'left')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.n} className="cursor-pointer border-t border-line hover:bg-raised" onClick={() => props.onPick(row.n)}>
              <td className="px-3 py-1.5">{ordinal(row.n)}</td>
              <td className="px-3 py-1.5 text-right">{row.pulls}</td>
              <td className="px-3 py-1.5 text-right">{Math.round(row.exposure / 1000)}</td>
              <td className="px-3 py-1.5 text-right">
                <Pair a={compactAmount(row.mine)} b={compactAmount(row.theirs)} />
              </td>
              <td className="px-3 py-1.5 text-right">{row.theirs > 0 ? signedPercent(row.mine / row.theirs - 1) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

interface TableProps {
  comparison: Comparison
  open: string | null
  setOpen(key: string | null): void
  specKey: string
  theirName: string
  pullName(who: 'mine' | 'theirs', pull: number): string
}

function ExpandRow(props: {
  rowKey: string
  open: boolean
  canOpen: boolean
  onToggle(): void
  cells: React.ReactNode[]
  detail: () => React.ReactNode
  columns: number
}) {
  return (
    <Fragment>
      <tr
        id={`row-${props.rowKey}`}
        className={cx('border-t border-line', props.canOpen && 'cursor-pointer hover:bg-raised', props.open && 'bg-raised')}
        onClick={props.canOpen ? props.onToggle : undefined}
      >
        <td className="w-6 px-2 py-1.5 text-ink-faint">{props.canOpen ? props.open ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : null}</td>
        {props.cells.map((cell, i) => (
          <td key={i} className={cx('px-2 py-1.5', i > 0 && 'text-right')}>
            {cell}
          </td>
        ))}
      </tr>
      {props.open && (
        <tr>
          <td colSpan={props.columns + 1} className="border-t border-line bg-sunken/50 px-3">
            {props.detail()}
          </td>
        </tr>
      )}
    </Fragment>
  )
}

/** "you / them" cells sort by your value; Findings does not sort */
const CAST_SORTERS: Record<string, Sorter<AbilityRow>> = {
  name: { value: (row) => row.name, first: 'asc' },
  perMinute: { value: (row) => (row.kind === 'cast' ? row.mine.perMinute : null) },
  share: { value: (row) => row.mine.share },
  perSecond: { value: (row) => row.mine.perSecond },
  perCast: { value: (row) => (row.kind === 'cast' && row.mine.share > 0 ? row.mine.perCast : null) },
  overheal: { value: (row) => row.mine.overhealShare },
}

const HIT_SORTERS: Record<string, Sorter<HitRow>> = {
  name: { value: (row) => row.name, first: 'asc' },
  perMinute: { value: (row) => row.mine.perMinute },
  through: { value: (row) => row.mine.through },
  perHit: { value: (row) => row.mine.perHit },
}

function CastTable(props: TableProps & { healer: boolean; showMinor: boolean; setShowMinor(v: boolean): void }) {
  const { comparison, healer } = props
  const rows = comparison.rows
  const minor = (row: AbilityRow) =>
    Math.max(row.mine.share, row.theirs.share) < 0.005 && Math.max(row.mine.perMinute, row.theirs.perMinute) < 0.5 && props.open !== `cast:${row.name}`
  const hidden = rows.filter(minor).length
  const visible = props.showMinor ? rows : rows.filter((row) => !minor(row))
  const headers = [
    { key: 'name', label: 'Ability' },
    { key: 'perMinute', label: 'Casts / min' },
    { key: 'share', label: 'Share' },
    { key: 'perSecond', label: 'Per second' },
    { key: 'perCast', label: 'Per cast' },
    ...(healer ? [{ key: 'overheal', label: 'Overheal' }] : []),
    { key: 'findings', label: 'Findings' },
  ]
  const table = useSortedRows(visible, CAST_SORTERS)
  const pct1 = (x: number) => formatPercent(x, 1, { fraction: true })
  return (
    <Card title={healer ? 'Casts and healing' : 'Casts and damage'} padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-sunken">
            <tr className="dd-caps text-ink-faint">
              <th />
              {headers.map((h, i) => (
                <th key={h.key} aria-sort={table.ariaSort(h.key)} className={cx('px-2 py-2', i === 0 ? 'text-left' : 'text-right')}>
                  {table.header(h.key, h.label, i === 0 ? 'left' : 'right')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => {
              const key = `cast:${row.name}`
              const drill = comparison.drills.get(key)
              const cast = row.kind === 'cast'
              const perCast = (side: AbilityRow['mine']) => (side.share === 0 || side.perCast === null ? '–' : compactAmount(side.perCast))
              return (
                <ExpandRow
                  key={row.key}
                  rowKey={row.pet ? `pet:${row.name}` : key}
                  open={props.open === key && !!drill && !row.pet}
                  canOpen={cast && !!drill}
                  onToggle={() => props.setOpen(props.open === key ? null : key)}
                  columns={headers.length}
                  cells={[
                    <span className="flex items-center gap-1.5">
                      <GameIcon icon={row.icon} />
                      <Wowhead spell={row.spellId} className="text-ink">
                        {row.name}
                      </Wowhead>
                      {row.kind !== 'cast' && <Pill size="sm">{row.kind === 'pet' ? 'pet' : 'proc'}</Pill>}
                    </span>,
                    cast ? <Pair a={row.mine.perMinute.toFixed(1)} b={row.theirs.perMinute.toFixed(1)} /> : null,
                    <Pair a={pct1(row.mine.share)} b={pct1(row.theirs.share)} />,
                    <Pair a={compactAmount(row.mine.perSecond)} b={compactAmount(row.theirs.perSecond)} />,
                    cast ? <Pair a={perCast(row.mine)} b={perCast(row.theirs)} /> : null,
                    ...(healer
                      ? [<Pair a={row.mine.overhealShare === null ? '–' : percent(row.mine.overhealShare)} b={row.theirs.overhealShare === null ? '–' : percent(row.theirs.overhealShare)} />]
                      : []),
                    drill && !row.pet ? <FindingLabels findings={drill.findings} /> : null,
                  ]}
                  detail={() =>
                    drill ? <DrillView drill={drill} comparison={comparison} specKey={props.specKey} theirName={props.theirName} pullName={props.pullName} /> : null
                  }
                />
              )
            })}
          </tbody>
        </table>
      </div>
      {hidden > 0 && (
        <div className="border-t border-line px-3 py-2">
          <Button size="sm" variant="ghost" onClick={() => props.setShowMinor(!props.showMinor)}>
            {props.showMinor ? 'Hide the small ones' : `Show ${hidden} small ${hidden === 1 ? 'one' : 'ones'}`}
          </Button>
        </div>
      )}
    </Card>
  )
}

function HitsTable(props: TableProps) {
  const { comparison } = props
  const headers = [
    { key: 'name', label: 'Hit' },
    { key: 'perMinute', label: 'Hits / min' },
    { key: 'through', label: 'Got through' },
    { key: 'perHit', label: 'Per hit' },
    { key: 'findings', label: 'Findings' },
  ]
  const table = useSortedRows(comparison.hits, HIT_SORTERS)
  return (
    <Card title="Hits taken" padded={false}>
      {comparison.hits.length === 0 ? (
        <EmptyState compact title="No hits to compare">Neither of you took enough hits in the compared time.</EmptyState>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-sunken">
            <tr className="dd-caps text-ink-faint">
              <th />
              {headers.map((h, i) => (
                <th key={h.key} aria-sort={table.ariaSort(h.key)} className={cx('px-2 py-2', i === 0 ? 'text-left' : 'text-right')}>
                  {table.header(h.key, h.label, i === 0 ? 'left' : 'right')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row: HitRow) => {
              const key = `hit:${row.name}`
              const drill = comparison.drills.get(key)
              const through = (x: number | null) => (x === null ? '–' : percent(x))
              return (
                <ExpandRow
                  key={key}
                  rowKey={key}
                  open={props.open === key && !!drill}
                  canOpen={!!drill}
                  onToggle={() => props.setOpen(props.open === key ? null : key)}
                  columns={headers.length}
                  cells={[
                    <Wowhead spell={row.spellId} className="text-ink">
                      {row.name}
                    </Wowhead>,
                    <Pair a={row.mine.perMinute.toFixed(1)} b={row.theirs.perMinute.toFixed(1)} />,
                    <Pair a={through(row.mine.through)} b={through(row.theirs.through)} />,
                    <Pair a={row.mine.perHit === null ? '–' : compactAmount(row.mine.perHit)} b={row.theirs.perHit === null ? '–' : compactAmount(row.theirs.perHit)} />,
                    drill ? <FindingLabels findings={drill.findings} /> : null,
                  ]}
                  detail={() =>
                    drill ? <DrillView drill={drill} comparison={comparison} specKey={props.specKey} theirName={props.theirName} pullName={props.pullName} /> : null
                  }
                />
              )
            })}
          </tbody>
        </table>
      )}
    </Card>
  )
}

function SurvivalCard({ survival, theirName }: { survival: SurvivalComparison; theirName: string }) {
  const one = (x: number) => x.toFixed(1)
  const rows: [string, string, string][] = [
    ['Time alive on average', minSec(survival.mine.meanAlive), minSec(survival.theirs.meanAlive)],
    ['Died before the other', String(survival.mine.diedFirst), String(survival.theirs.diedFirst)],
    ...(survival.deathsKnown ? [['Among the first 4 deaths', String(survival.mine.diedEarly), String(survival.theirs.diedEarly)] as [string, string, string]] : []),
    ['Own defensives per pull', one(survival.mine.defensivesPerPull), one(survival.theirs.defensivesPerPull)],
    ['Health potions per pull', one(survival.mine.potionsPerPull), one(survival.theirs.potionsPerPull)],
    ['Healthstones per pull', one(survival.mine.healthstonesPerPull), one(survival.theirs.healthstonesPerPull)],
    [
      'Dangerous moments (nothing used though something was ready)',
      `${survival.mine.dangers} (${survival.mine.dangersMissed})`,
      `${survival.theirs.dangers} (${survival.theirs.dangersMissed})`,
    ],
  ]
  return (
    <Card title="Survival and cooldowns" subtitle={`Over ${survival.pulls} ${survival.pulls === 1 ? 'pull' : 'pulls'} you both played. Different specs, so only these are compared.`} padded={false}>
      <table className="w-full text-sm tabular-nums">
        <thead className="bg-sunken">
          <tr className="dd-caps text-ink-faint">
            <th className="px-3 py-2 text-left" />
            <th className="px-3 py-2 text-right">
              <SideDot side="mine" className="mr-1" />
              You
            </th>
            <th className="px-3 py-2 text-right">
              <SideDot side="theirs" className="mr-1" />
              {theirName}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b]) => (
            <tr key={label} className="border-t border-line">
              <td className="px-3 py-1.5 text-ink-muted">{label}</td>
              <td className="px-3 py-1.5 text-right">{a}</td>
              <td className="px-3 py-1.5 text-right">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

type UptimeRow = NonNullable<Comparison['uptimes']>['rows'][number]

function whereText(row: UptimeRow): string {
  return row.meta.kind === 'enemy' ? 'enemies' : row.meta.kind === 'ally' ? 'allies' : 'you'
}

const UPTIME_SORTERS: Record<string, Sorter<UptimeRow>> = {
  name: { value: (row) => row.meta.name, first: 'asc' },
  where: { value: whereText, first: 'asc' },
  uptime: { value: (row) => row.mine },
  stacks: { value: (row) => row.myStacks },
}

function UptimeCard(props: { comparison: Comparison; all: boolean; setAll(v: boolean): void; theirName: string }) {
  const ups = props.comparison.uptimes!
  const table = useSortedRows(ups.rows, UPTIME_SORTERS)
  const rows = props.all ? table.rows : table.rows.slice(0, 15)
  const headers = [
    { key: 'name', label: 'Buff or debuff' },
    { key: 'where', label: 'Where' },
    { key: 'uptime', label: 'Uptime' },
    { key: 'stacks', label: 'Stacks while up' },
  ]
  return (
    <Card title="Uptimes" padded={false}>
      {rows.length > 0 && (
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-sunken">
            <tr className="dd-caps text-ink-faint">
              {headers.map((h, i) => (
                <th key={h.key} aria-sort={table.ariaSort(h.key)} className={cx('px-3 py-2', i < 2 ? 'text-left' : 'text-right')}>
                  {table.header(h.key, h.label, i < 2 ? 'left' : 'right')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.identity} className="border-t border-line">
                <td className="px-3 py-1.5">
                  <span className="flex items-center gap-1.5">
                    <GameIcon icon={row.meta.icon} />
                    <Wowhead spell={row.meta.auraId}>{row.meta.name}</Wowhead>
                  </span>
                </td>
                <td className="px-3 py-1.5 text-ink-muted">{whereText(row)}</td>
                <td className="px-3 py-1.5 text-right">
                  <Pair a={percent(row.mine)} b={percent(row.theirs)} />
                </td>
                <td className="px-3 py-1.5 text-right">
                  {row.myStacks !== null || row.theirStacks !== null ? (
                    <Tooltip content={row.meta.kind === 'ally' ? 'How many allies had it' : null}>
                      <Pair a={row.myStacks?.toFixed(1) ?? '–'} b={row.theirStacks?.toFixed(1) ?? '–'} />
                    </Tooltip>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex flex-col gap-1 border-t border-line px-3 py-2 text-xs text-ink-muted">
        {ups.rows.length > 15 && (
          <Button size="sm" variant="ghost" onClick={() => props.setAll(!props.all)}>
            {props.all ? 'Show the first 15' : `Show all ${ups.rows.length}`}
          </Button>
        )}
        {ups.onlyMine.length > 0 && (
          <span>
            <SideDot side="mine" className="mr-1" />
            Only you, the whole time: {ups.onlyMine.join(', ')}
          </span>
        )}
        {ups.onlyTheirs.length > 0 && (
          <span>
            <SideDot side="theirs" className="mr-1" />
            Only {props.theirName}, the whole time: {ups.onlyTheirs.join(', ')}
          </span>
        )}
      </div>
    </Card>
  )
}


/** for render tests */
export { CastTable, HitsTable, UptimeCard, WindowTable }
