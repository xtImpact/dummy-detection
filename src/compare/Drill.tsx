/** The drill-down of one ability row (spec compare.md 11.4 "Ability drill-down"). */
import { Eye, EyeOff, Pin, PinOff } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, DataTable, ExternalLink, IconButton, Pill, Tooltip, cx, type Column } from '../ui'
import type { Comparison } from './logic/analysis'
import { auraAt, type Drill, type ShownAura } from './logic/drill'
import { compactAmount, minSec, momentLink, percent } from './logic/format'
import type { AuraRole } from './logic/relevance'
import type { WeightedMoment } from './logic/rows'
import { inSegments } from './logic/align'
import type { Identity, Moment } from './logic/side'
import { GameIcon, SIDE, SideDot, Wowhead } from './pieces'
import { prefsOf as localPrefs, togglePref } from './prefs'
import { CastStrip, StackBars } from './Strip'

const ROLE_TEXT: Record<AuraRole, string> = {
  consumed: 'used up by it',
  castWith: 'cast while up',
  highStacks: 'cast at high stacks',
  lowStacks: 'cast at low stacks',
  builds: 'it builds this',
  castWithout: 'cast while down',
  lessDamage: 'less damage taken',
  condition: 'in the list rule',
  none: 'pinned',
}

export interface DrillProps {
  drill: Drill
  comparison: Comparison
  specKey: string
  theirName: string
  pullName: (who: 'mine' | 'theirs', pull: number) => string
}

interface AuraRow {
  identity: Identity
  shown: ShownAura | null
  comparison: ShownAura['comparison']
  role: AuraRole
  folded: Identity[]
  condition: boolean
}

export function DrillView({ drill, comparison, specKey, theirName, pullName }: DrillProps) {
  const [extra, setExtra] = useState<'none' | 'more' | 'all'>('none')
  const mine = comparison.mine!
  const theirs = comparison.theirs!
  const hits = drill.kind === 'hit'
  const lists = hits ? comparison.lists.hits : comparison.lists.casts
  const alignment = (hits ? comparison.hitAlignment : comparison.alignment)!
  const meta = (id: Identity) => mine.meta.get(id) ?? theirs.meta.get(id)
  const prefs = { ability: drill.key }

  const split = useMemo(() => {
    const otherMine = lists.mine.filter((x) => x.m.ability !== drill.name)
    const otherTheirs = lists.theirs.filter((x) => x.m.ability !== drill.name)
    return { mine: drill.mine, theirs: drill.theirs, otherMine, otherTheirs }
  }, [lists, drill])

  const rows: AuraRow[] = drill.auras.map((a) => ({ identity: a.identity, shown: a, comparison: a.comparison, role: a.role, folded: a.folded, condition: a.condition }))
  const shownIds = new Set(rows.map((r) => r.identity))
  if (extra !== 'none') {
    const candidates: { identity: Identity; role: AuraRole; folded: Identity[] }[] =
      extra === 'more'
        ? drill.more.map((m) => ({ identity: m.identity, role: m.role, folded: m.folded }))
        : [...new Set([...drill.mine, ...drill.theirs].flatMap((x) => Object.keys(x.m.before)))]
            .filter((id) => !shownIds.has(id))
            .sort((a, b) => (meta(a)?.name ?? a).localeCompare(meta(b)?.name ?? b))
            .map((identity) => ({ identity, role: 'none' as AuraRole, folded: [] }))
    for (const c of candidates) {
      if (shownIds.has(c.identity)) continue
      shownIds.add(c.identity)
      rows.push({ ...c, shown: null, condition: false, comparison: auraAt(mine, theirs, c.identity, split, hits ? 'hits' : 'casts') })
    }
  }

  const prefsHidden = [...new Set([...mine.meta.keys(), ...theirs.meta.keys()])].filter((id) => {
    const stored = localPrefs(specKey, prefs.ability)
    return stored.hidden.has(id)
  })

  const counted = (list: readonly WeightedMoment[]) => list.filter((x) => x.w > 0).length
  const enough = counted(drill.mine) >= 5 || counted(drill.theirs) >= 5

  const columns: Column<AuraRow>[] = [
    {
      key: 'aura',
      header: 'Buff or debuff',
      sortValue: (row) => meta(row.identity)?.name ?? row.identity,
      sortFirst: 'asc',
      render: (row) => {
        const m = meta(row.identity)
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <GameIcon icon={m?.icon} />
            <Wowhead spell={m?.auraId} className="text-ink">
              {m?.name ?? row.identity}
            </Wowhead>
            {row.role !== 'none' || row.shown?.pinned ? (
              <Pill size="sm" tone={row.condition ? 'info' : 'accent'}>
                {row.shown?.pinned && row.role === 'none' ? 'pinned' : ROLE_TEXT[row.role]}
              </Pill>
            ) : null}
            {m?.kind === 'enemy' && <span className="text-xs text-ink-faint">on the target</span>}
            {m?.kind === 'ally' && <span className="text-xs text-ink-faint">on the ally</span>}
            {row.folded.length > 0 && (
              <Tooltip content={row.folded.map((id) => meta(id)?.name ?? id).join(', ')}>
                <span className="text-xs text-ink-faint">+{row.folded.length} that go with it</span>
              </Tooltip>
            )}
          </div>
        )
      },
    },
    {
      key: 'up',
      header: 'Up at the moment',
      align: 'right',
      sortValue: (row) => row.comparison.mine.upShare,
      render: (row) => <Pair a={percent(row.comparison.mine.upShare)} b={percent(row.comparison.theirs.upShare)} />,
    },
    {
      key: 'stacks',
      header: 'Stacks',
      align: 'right',
      sortValue: (row) => (row.comparison.maxStacks > 1 ? row.comparison.mine.stackMean : null),
      render: (row) =>
        row.comparison.maxStacks > 1 ? (
          <Pair a={row.comparison.mine.stackMean?.toFixed(1) ?? '–'} b={row.comparison.theirs.stackMean?.toFixed(1) ?? '–'} />
        ) : null,
    },
    {
      key: 'bars',
      header: 'Spread',
      render: (row) => (row.comparison.maxStacks > 1 ? <StackBars comparison={row.comparison} /> : null),
    },
    {
      key: 'n',
      header: hits ? 'Hits' : 'Casts',
      align: 'right',
      sortValue: (row) => row.comparison.mine.n,
      render: (row) => <Pair a={String(row.comparison.mine.n)} b={String(Math.round(row.comparison.theirs.nEff))} />,
    },
    {
      key: 'prefs',
      header: '',
      align: 'right',
      render: (row) => {
        const pinned = localPrefs(specKey, prefs.ability).pins.includes(row.identity)
        return (
          <span className="inline-flex gap-0.5" onClick={(e) => e.stopPropagation()}>
            <IconButton size="sm" icon={pinned ? PinOff : Pin} label={pinned ? 'Unpin' : 'Always show for this ability'} onClick={() => togglePref(specKey, prefs.ability, row.identity, 'pin')} />
            <IconButton size="sm" icon={EyeOff} label="Hide for this ability" onClick={() => togglePref(specKey, prefs.ability, row.identity, 'hide')} />
          </span>
        )
      },
    },
  ]

  return (
    <div className="flex flex-col gap-3 py-2">
      {drill.findings.length > 0 && (
        <ul className="flex flex-col gap-1">
          {drill.findings.map((f, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <Pill size="sm" tone={f.level === 'strong' ? 'bad' : 'warn'}>
                {f.level === 'strong' ? 'clear' : 'likely'}
              </Pill>
              <span className="text-ink-muted">
                <span className="text-ink">{f.label}:</span> {f.text}
              </span>
            </li>
          ))}
        </ul>
      )}

      {drill.rule && <RuleBox drill={drill} theirName={theirName} />}

      {rows.length > 0 ? (
        <DataTable
          dense
          columns={columns}
          rows={rows}
          rowKey={(row) => row.identity}
          renderDetail={(row) => (
            <AuraDetail
              row={row}
              drill={drill}
              comparison={comparison}
              alignment={alignment}
              theirName={theirName}
              pullName={pullName}
              otherShown={rows.map((r) => r.identity).filter((id) => id !== row.identity)}
            />
          )}
        />
      ) : enough ? (
        <p className="text-sm text-ink-muted">
          {hits ? 'No buff clearly makes these hits hurt less.' : 'No buff clearly changes when or how this is cast.'}
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <CastList who="mine" drill={drill} comparison={comparison} identity={null} otherShown={[]} pullName={pullName} theirName={theirName} />
          <CastList who="theirs" drill={drill} comparison={comparison} identity={null} otherShown={[]} pullName={pullName} theirName={theirName} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {drill.more.length > 0 && extra !== 'more' && (
          <Button size="sm" variant="ghost" onClick={() => setExtra('more')}>
            {drill.more.length} more {drill.more.length === 1 ? 'buff' : 'buffs'}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setExtra(extra === 'all' ? 'none' : 'all')}>
          {extra === 'all' ? 'Only the ones that matter' : 'Every buff'}
        </Button>
        {prefsHidden.map((id) => (
          <Button key={id} size="sm" variant="ghost" icon={Eye} onClick={() => togglePref(specKey, prefs.ability, id, 'hide')}>
            Show {meta(id)?.name ?? id} again
          </Button>
        ))}
      </div>
    </div>
  )
}


function Pair({ a, b }: { a: string; b: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span style={{ color: SIDE.mine }}>{a}</span>
      <span className="text-ink-faint">/</span>
      <span style={{ color: SIDE.theirs }}>{b}</span>
    </span>
  )
}

function RuleBox({ drill, theirName }: { drill: Drill; theirName: string }) {
  const rule = drill.rule!
  const texts = new Map<string, string[]>()
  if (rule.mine) texts.set(rule.mine.text, ['you'])
  if (rule.theirs) texts.set(rule.theirs.text, [...(texts.get(rule.theirs.text) ?? []), theirName])
  return (
    <div className="rounded-md border border-line bg-sunken px-3 py-2 text-sm">
      <div className="dd-caps mb-1 text-ink-faint">SimulationCraft priority list</div>
      {[...texts].map(([text, who]) => (
        <div key={text} className="text-ink">
          Cast when: <span className="font-medium">{text}</span> <span className="text-ink-faint">({who.join(' and ')})</span>
        </div>
      ))}
      <div className="mt-1 flex flex-wrap gap-3 text-ink-muted">
        {rule.mine && (
          <span>
            <SideDot side="mine" className="mr-1" />
            you followed it {percent(rule.mine.followed)} of the time
          </span>
        )}
        {rule.theirs && (
          <span>
            <SideDot side="theirs" className="mr-1" />
            {theirName}: {percent(rule.theirs.followed)}
          </span>
        )}
      </div>
    </div>
  )
}

function AuraDetail(props: {
  row: AuraRow
  drill: Drill
  comparison: Comparison
  alignment: NonNullable<Comparison['alignment']>
  theirName: string
  pullName: DrillProps['pullName']
  otherShown: Identity[]
}) {
  const { row, drill, comparison } = props
  const c = row.comparison
  const broken = row.condition && drill.rule ? drill.rule.broken : null
  const amounts = c.maxStacks > 1 && !row.condition && drill.kind === 'cast' ? c.bins.filter((b) => c.mine.amountByBin.has(b) || c.theirs.amountByBin.has(b)) : []
  return (
    <div className="flex flex-col gap-3 py-2">
      <div className="flex flex-wrap gap-3 text-xs text-ink-muted">
        <span><SideDot side="mine" className="mr-1" />you</span>
        <span><SideDot side="theirs" className="mr-1" />{props.theirName}</span>
        <span><span className="mr-1 inline-block size-2" style={{ background: SIDE.wrong }} />{row.condition ? 'against the list' : 'without it'}</span>
        {c.lowMark !== null && !row.condition && (
          <span><span className="mr-1 inline-block size-2" style={{ background: SIDE.weak }} />below {c.lowMark} stacks</span>
        )}
        <span><span className="mr-1 inline-block h-2 w-3" style={{ background: SIDE.bloodlust }} />Bloodlust</span>
        <span className="text-ink-faint">{c.verdict.text}</span>
      </div>
      <CastStrip
        alignment={props.alignment}
        mine={comparison.mine!}
        theirs={comparison.theirs!}
        pullName={props.pullName}
        theirName={props.theirName}
        moments={{ mine: drill.mine, theirs: drill.theirs }}
        identity={row.identity}
        lowMark={c.lowMark}
        broken={broken}
        hits={drill.kind === 'hit'}
      />
      {amounts.length >= 2 && (
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <span className="dd-caps text-ink-faint">Per cast by stacks</span>
          {amounts.map((bin) => (
            <span key={bin} className="flex flex-col items-center tabular-nums">
              <Tooltip content={`${c.mine.amountByBin.get(bin)?.count ?? 0} of your casts, ${c.theirs.amountByBin.get(bin)?.count ?? 0} of theirs`}>
                <Pair a={c.mine.amountByBin.has(bin) ? compactAmount(c.mine.amountByBin.get(bin)!.mean) : '–'} b={c.theirs.amountByBin.has(bin) ? compactAmount(c.theirs.amountByBin.get(bin)!.mean) : '–'} />
              </Tooltip>
              <span className="text-ink-faint">{bin}</span>
            </span>
          ))}
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        <CastList who="mine" drill={drill} comparison={comparison} identity={row.identity} lowMark={c.lowMark} broken={broken} otherShown={props.otherShown} pullName={props.pullName} theirName={props.theirName} />
        <CastList who="theirs" drill={drill} comparison={comparison} identity={row.identity} lowMark={c.lowMark} broken={broken} otherShown={props.otherShown} pullName={props.pullName} theirName={props.theirName} />
      </div>
    </div>
  )
}

const LIST_LIMIT = 25

function CastList(props: {
  who: 'mine' | 'theirs'
  drill: Drill
  comparison: Comparison
  identity: Identity | null
  lowMark?: number | null
  broken?: ReadonlySet<Moment> | null
  otherShown: Identity[]
  pullName: DrillProps['pullName']
  theirName: string
}) {
  const { who, drill, comparison, identity } = props
  const [sort, setSort] = useState<'time' | 'weak'>('time')
  const [all, setAll] = useState(false)
  const side = who === 'mine' ? comparison.mine! : comparison.theirs!
  const alignment = (drill.kind === 'hit' ? comparison.hitAlignment : comparison.alignment)!
  const ruleBroken = drill.rule?.broken
  let list = (who === 'mine' ? drill.mine : drill.theirs).filter((x) => inSegments(alignment, who, x.m))
  if (sort === 'weak' && identity) {
    const stacks = (x: WeightedMoment) => x.m.before[identity] ?? 0
    list = [...list].sort((a, b) => {
      if ((a.w > 0) !== (b.w > 0)) return a.w > 0 ? -1 : 1
      if (props.broken) return Number(props.broken.has(b.m)) - Number(props.broken.has(a.m))
      return stacks(a) - stacks(b)
    })
  }
  const shown = all ? list : list.slice(0, LIST_LIMIT)
  const meta = (id: Identity) => comparison.mine!.meta.get(id) ?? comparison.theirs!.meta.get(id)
  const stacking = identity ? (meta(identity)?.maxStacks ?? 1) > 1 : false
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs">
        <SideDot side={who} />
        <span className="font-medium text-ink">{who === 'mine' ? 'Your' : `${props.theirName}'s`} {drill.kind === 'hit' ? 'hits' : 'casts'}</span>
        <span className="text-ink-faint">{list.length}</span>
        {identity && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSort(sort === 'time' ? 'weak' : 'time')}>
            {sort === 'time' ? 'Weakest first' : 'By time'}
          </Button>
        )}
      </div>
      <div className="max-h-80 overflow-auto rounded-md border border-line">
        <table className="w-full text-xs tabular-nums">
          <tbody>
            {shown.map(({ m, w }) => {
              const stacks = identity ? (m.before[identity] ?? 0) : null
              const tone =
                stacks === null || props.broken
                  ? undefined
                  : stacks === 0
                    ? SIDE.wrong
                    : props.lowMark != null && stacks < props.lowMark
                      ? SIDE.weak
                      : undefined
              const log = side.pulls[m.pull]?.log
              return (
                <tr key={`${m.pull}-${m.t}-${m.abilityId}`} className={cx('border-b border-line last:border-0', w <= 0 && 'opacity-40')} title={w <= 0 ? 'Not compared: outside the shared time' : undefined}>
                  <td className="px-2 py-1 text-ink-muted">
                    {minSec(m.t)} <span className="text-ink-faint">{props.pullName(who, m.pull)}</span>
                  </td>
                  {identity && (
                    <td className="px-2 py-1" style={{ color: tone }}>
                      {stacking ? stacks : stacks ? 'yes' : 'no'}
                    </td>
                  )}
                  {ruleBroken && drill.kind === 'cast' && (
                    <td className="px-2 py-1">{ruleBroken.has(m) ? <span style={{ color: SIDE.wrong }}>wrong</span> : <span className="text-ink-faint">ok</span>}</td>
                  )}
                  <td className="px-2 py-1">
                    <span className="inline-flex gap-0.5">
                      {props.otherShown
                        .filter((id) => (m.before[id] ?? 0) > 0)
                        .map((id) => (
                          <GameIcon key={id} icon={meta(id)?.icon} size={14} title={`${meta(id)?.name ?? id}: ${m.before[id]}`} />
                        ))}
                    </span>
                  </td>
                  <td className="px-2 py-1 text-right text-ink">{m.hits > 0 ? compactAmount(m.amount) : '–'}</td>
                  <td className="px-2 py-1 text-right">
                    {log && <ExternalLink href={momentLink(log, m.t, drill.kind === 'hit' ? 'damage-taken' : 'casts')} title="Events on Warcraft Logs" />}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {list.length > LIST_LIMIT && (
        <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </Button>
      )}
    </div>
  )
}
