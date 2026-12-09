/** Compare / Similar player: who plays like me, gear and stats side by side (spec compare.md 5, 11.3). */
import { Shirt, UserSearch } from 'lucide-react'
import type { GearItem, RosterPlayer, Similarity, TopListEntry } from '../contracts/api'
import { Card, DataTable, EmptyState, ExternalLink, LoadingLine, Note, Pill, cx, formatInt, type Column } from '../ui'
import { compareUrl, useCompare } from './api'
import { minSec, percent, pullLink } from './logic/format'
import { gearRows, type GearRow } from './logic/similarity'
import { openableEntries, sameEntry, statRows, statsFromRoster, type StatRow } from './logic/similarView'
import { GEAR_SLOTS } from './logic/specs'
import { GameIcon, SIDE, SideDot, Wowhead, signed } from './pieces'
import { Picker } from './Picker'
import { useCompareSetup, type CompareSetup } from './setup'
import { chooseOpponent } from './store'

const selectClass = 'h-8 rounded-md border border-line bg-raised px-2 text-sm text-ink outline-none focus:border-line-strong'

const slotName = (slot: number) => GEAR_SLOTS.find((s) => s.slot === slot)?.name ?? `Slot ${slot}`

function amountText(amount: number, metric: 'dps' | 'hps' | undefined): string {
  return `${formatInt(amount / 1000)}k ${metric === 'hps' ? 'HPS' : 'DPS'}`
}

export function SimilarView() {
  const setup = useCompareSetup(true)
  const { me, reference } = setup
  return (
    <div className="flex flex-col gap-4">
      <Picker setup={setup} />
      {me && reference?.kind === 'top' && <Suggestions setup={setup} />}
      {me && reference && <Sides setup={setup} />}
    </div>
  )
}

// ---------------------------------------------------------------- suggestions

function Badges({ similarity }: { similarity: Similarity }) {
  return (
    <div className="flex flex-wrap gap-1">
      <Pill size="sm" title="Items you both wear">
        Same items {similarity.sharedItems}/{similarity.comparableItems}
      </Pill>
      <Pill size="sm" tone={similarity.sharedTrinkets === 2 ? 'good' : 'neutral'}>
        Trinkets {similarity.sharedTrinkets}/2
      </Pill>
      <Pill size="sm" title="Their item level minus yours">
        Item level {signed(similarity.itemLevelDiff)}
      </Pill>
      <Pill size="sm">{similarity.stats === null ? 'No stats' : `Stats ${percent(similarity.stats)}`}</Pill>
      <Pill size="sm">Talents {percent(similarity.talents)}</Pill>
    </div>
  )
}

function Suggestions({ setup }: { setup: CompareSetup }) {
  const { similar, topList, reference } = setup
  if (similar.loading) return <LoadingLine />
  if (similar.error)
    return (
      <Note tone="bad" title="Similar players could not be found">
        {similar.error}
      </Note>
    )
  const suggestions = similar.data?.suggestions ?? []
  const current = reference?.kind === 'top' ? reference.entry : null
  const metric = topList.data?.metric
  const choose = (entry: TopListEntry) => chooseOpponent({ kind: 'top', code: entry.code, fightId: entry.fightId, name: entry.name })
  const entries = openableEntries(topList.data?.entries ?? [])
  return (
    <Card
      title="Players who play like you"
      subtitle="Scored on gear, item level, talents and secondary stats. The pick applies to all three views."
      icon={UserSearch}
      actions={
        entries.length > 0 && (
          <select
            className={selectClass}
            aria-label="Any player of the list"
            value={current ? `${current.code}|${current.fightId}|${current.name}` : ''}
            onChange={(e) => {
              const entry = entries.find((x) => `${x.code}|${x.fightId}|${x.name}` === e.target.value)
              if (entry) choose(entry)
            }}
          >
            {!current && <option value="">Anyone from the list…</option>}
            {entries.map((entry) => (
              <option key={`${entry.code}|${entry.fightId}|${entry.name}`} value={`${entry.code}|${entry.fightId}|${entry.name}`}>
                #{entry.rank} {entry.name} · {amountText(entry.amount, metric)}
              </option>
            ))}
          </select>
        )
      }
    >
      {suggestions.length === 0 ? (
        <EmptyState compact icon={UserSearch} title="No one to suggest">
          The list has no player whose log can be opened.
        </EmptyState>
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
          {suggestions.slice(0, 3).map((s, index) => {
            const active = !!current && sameEntry(current, s.entry)
            return (
              <button
                key={`${s.entry.code}|${s.entry.fightId}|${s.entry.name}`}
                type="button"
                onClick={() => choose(s.entry)}
                className={cx(
                  'flex flex-col gap-2 rounded-lg border bg-sunken p-3 text-left transition-colors hover:bg-raised',
                  active ? 'border-accent' : 'border-line',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="font-medium text-ink">{s.entry.name}</span>
                    <span className="text-xs text-ink-faint">{s.entry.region}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {index === 0 && (
                      <Pill size="sm" tone="accent">
                        Suggested
                      </Pill>
                    )}
                    <span className="text-lg font-semibold tabular-nums text-ink">{percent(s.similarity.score)}</span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs text-ink-muted tabular-nums">
                  <span>Rank {s.entry.rank}</span>
                  <span>{amountText(s.entry.amount, metric)}</span>
                  <span>Kill in {minSec(s.entry.durationMs)}</span>
                </div>
                <Badges similarity={s.similarity} />
              </button>
            )
          })}
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- gear and stats

interface TheirSide {
  name: string
  gear: GearItem[]
  itemLevel: number
  stats: Record<string, number> | null
  link: string | null
  statsLoading: boolean
}

function useTheirSide(setup: CompareSetup): TheirSide | null {
  const { reference, similar, me, report, pull } = setup
  const entry = reference?.kind === 'top' ? reference.entry : null
  const suggestion = entry ? similar.data?.suggestions.find((s) => sameEntry(s.entry, entry)) : undefined
  // a top player outside the suggestions: their stats from the roster of their kill (rulings compare 8)
  const needRoster = !!entry && !suggestion && !similar.loading && !entry.code.startsWith('a:')
  const roster = useCompare<'roster'>(needRoster && entry ? compareUrl('roster', { code: entry.code, fight: entry.fightId }) : null)
  if (!me) return null
  if (reference?.kind === 'mate') {
    const mate: RosterPlayer = reference.player
    return {
      name: mate.name,
      gear: mate.gear,
      itemLevel: mate.itemLevel,
      stats: Object.keys(mate.stats).length ? mate.stats : null,
      link: report && pull ? pullLink(report.log.code, pull.fightId) : null,
      statsLoading: false,
    }
  }
  if (!entry) return null
  return {
    name: entry.name,
    gear: entry.gear,
    itemLevel: entry.itemLevel,
    stats: suggestion ? suggestion.stats : statsFromRoster(roster.data, entry.name, me.spec),
    link: entry.code.startsWith('a:') ? null : pullLink(entry.code, entry.fightId),
    statsLoading: needRoster && roster.loading,
  }
}

function ItemCell({ item, same }: { item: GearItem | null; same: boolean }) {
  if (!item) return <span className="text-ink-faint">–</span>
  return (
    <span className={cx('flex items-center gap-2', same && 'font-medium')}>
      <GameIcon icon={item.icon} />
      <Wowhead item={item} className="text-ink">
        {item.name || `Item ${item.id}`}
      </Wowhead>
      {item.itemLevel > 0 && <span className="tabular-nums text-ink-faint">{item.itemLevel}</span>}
    </span>
  )
}

function Sides({ setup }: { setup: CompareSetup }) {
  const theirs = useTheirSide(setup)
  const me = setup.me
  if (!me) return null
  if (!theirs) return null
  const myStats = Object.keys(me.stats).length ? me.stats : null
  const stats = statRows({ itemLevel: me.itemLevel, stats: myStats }, { itemLevel: theirs.itemLevel, stats: theirs.stats })

  const gearColumns: Column<GearRow>[] = [
    { key: 'slot', header: 'Slot', render: (row) => <span className="text-ink-muted">{slotName(row.slot)}</span>, width: 110 },
    {
      key: 'mine',
      header: (
        <span className="flex items-center gap-1.5">
          <SideDot side="mine" /> You
        </span>
      ),
      render: (row) => <ItemCell item={row.mine} same={row.same} />,
    },
    {
      key: 'theirs',
      header: (
        <span className="flex items-center gap-1.5">
          <SideDot side="theirs" /> {theirs.name}
        </span>
      ),
      render: (row) => <ItemCell item={row.theirs} same={row.same} />,
    },
  ]
  const statColumns: Column<StatRow>[] = [
    { key: 'label', header: 'Stat', render: (row) => <span className="text-ink-muted">{row.label}</span> },
    { key: 'mine', header: 'You', align: 'right', render: (row) => <span style={{ color: SIDE.mine }}>{formatInt(row.mine)}</span> },
    { key: 'theirs', header: theirs.name, align: 'right', render: (row) => <span style={{ color: SIDE.theirs }}>{formatInt(row.theirs)}</span> },
    { key: 'diff', header: 'You − them', align: 'right', render: (row) => signed(Math.round(row.diff)) },
  ]

  return (
    <>
      <Card
        title="Gear"
        subtitle="Rows in green are the same item on both"
        icon={Shirt}
        padded={false}
        actions={theirs.link && <ExternalLink href={theirs.link}>Their pull on Warcraft Logs</ExternalLink>}
      >
        {me.gear.length === 0 ? (
          <EmptyState compact icon={Shirt} title="No gear for you in this pull">
            This log has no gear record of {me.name} in this pull.
          </EmptyState>
        ) : (
          <DataTable columns={gearColumns} rows={gearRows(me.gear, theirs.gear)} rowKey={(row) => row.slot} rowTone={(row) => (row.same ? 'good' : undefined)} dense />
        )}
      </Card>
      {theirs.statsLoading && <LoadingLine />}
      {stats && (
        <Card title="Secondary stats" subtitle="At the pull. Versatility and the main stat are left out: buffs and runes move them more than gear." padded={false}>
          <DataTable columns={statColumns} rows={stats} rowKey={(row) => row.label} dense />
        </Card>
      )}
    </>
  )
}
