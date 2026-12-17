/** Overview / Egg Damage (spec screens.md 3.2, rulings screens 8): who did damage to the eggs. */
import { useState } from 'react'
import { Clock, Egg, Flame, Timer } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { addDamageLink, replayLink } from '../../../app/links'
import { MomentLine } from '../../../app/pieces'
import { Count, playerColumn, pullsText } from '../../../panels'
import { Card, DataTable, EmptyState, Kpi, KpiGrid, Note, Pill, Segmented, formatDamage, type Column, type Tone } from '../../../ui'
import { PHASE, PHASES } from '../definition'
import {
  eggPhaseSummary,
  eggPlayerRows,
  eggsInView,
  eggStats,
  eggTiles,
  eggViewsOf,
  selectEggs,
  type EggPlayerRow,
  type EggPullEntry,
  type EggView,
} from './eggDamageSelect'

const phaseLabel = (key: string) => PHASES.find((phase) => phase.key === key)?.label ?? key
const aliveText = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)

function hitTone(entry: EggPullEntry): Tone {
  if (entry.hit === 0) return 'bad'
  return entry.hit >= entry.eggs ? 'good' : 'warn'
}

function EntryLine(props: { entry: EggPullEntry; night: boolean }) {
  const { entry } = props
  const egg = entry.firstEgg
  return (
    <MomentLine
      report={entry.report}
      moment={egg}
      showTime={false}
      night={props.night}
      eventsHref={addDamageLink(entry.report, entry.pull, egg.actorId, egg.firstMs, egg.lastMs)}
      replayHref={replayLink(entry.report, entry.pull, egg.t)}
    >
      <Pill size="sm" tone={hitTone(entry)}>
        hit {entry.hit} of {entry.eggs} eggs
      </Pill>
      <span className="text-ink-muted">{formatDamage(entry.damage)}</span>
    </MomentLine>
  )
}

function PlayerTable(props: { rows: EggPlayerRow[]; night: boolean }) {
  const columns: Column<EggPlayerRow>[] = [
    playerColumn(),
    { key: 'hit', header: 'Eggs hit', align: 'right', sortValue: (row) => row.eggsHit, render: (row) => <Count value={row.eggsHit} /> },
    { key: 'of', header: 'Of eggs', align: 'right', sortValue: (row) => row.ofEggs, render: (row) => `${row.ofEggs}%` },
    { key: 'damage', header: 'Damage', align: 'right', sortValue: (row) => row.damage, render: (row) => formatDamage(row.damage) },
    { key: 'perPull', header: 'Per pull', align: 'right', sortValue: (row) => row.averagePerPull, render: (row) => formatDamage(row.averagePerPull) },
  ]
  return (
    <DataTable
      columns={columns}
      rows={props.rows}
      rowKey={(row) => row.key}
      dense
      renderDetail={(row) => (
        <div className="flex max-h-80 flex-col gap-1.5 overflow-auto">
          {row.entries.map((entry, index) => (
            <EntryLine key={index} entry={entry} night={props.night} />
          ))}
        </div>
      )}
    />
  )
}

export function EggDamagePanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const views = eggViewsOf(scope.phase)
  const [chosen, setChosen] = useState<EggView>('all')
  const view = views.some((option) => option.value === chosen) ? chosen : views[0].value

  if (scope.phase === PHASE.intermission) {
    return (
      <Card>
        <EmptyState icon={Egg} title="Eggs are not tracked in the intermission">
          Choose Phase 1, Phase 2, Phase 3 or all phases to see the damage done to eggs.
        </EmptyState>
      </Card>
    )
  }

  const eggs = selectEggs(reports, scope)
  if (eggs.length === 0) {
    return (
      <Card>
        <EmptyState icon={Egg} title="No egg damage in scope">
          No egg took damage in the chosen pulls within the death and Viper limits.
        </EmptyState>
      </Card>
    )
  }

  const tiles = eggTiles(eggs, scope.phase)
  const shown = eggsInView(eggs, view)
  const shownStats = eggStats(shown)
  const rows = eggPlayerRows(shown)
  const viewLabel = views.find((option) => option.value === view)?.label ?? 'All eggs'

  return (
    <div className="flex flex-col gap-3">
      <KpiGrid>
        <Kpi label="Eggs" icon={Egg} value={tiles.eggs} sub={`in ${pullsText(tiles.pulls)}`} />
        <Kpi label="Average time alive" icon={Clock} value={aliveText(tiles.averageAliveMs)} sub="first hit to last hit" />
        {tiles.last && (
          <Kpi
            label="Last 3 of each wave"
            icon={Timer}
            value={aliveText(tiles.last.averageAliveMs)}
            sub={`average time alive of ${tiles.last.eggs} eggs`}
          />
        )}
        <Kpi label="Damage to eggs" icon={Flame} value={formatDamage(tiles.damage)} sub="all players together" />
      </KpiGrid>

      {scope.phase === null && (
        <Card title="By phase" padded={false}>
          <div className="divide-y divide-line">
            {eggPhaseSummary(eggs).map((line) => (
              <div key={line.phase} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                <span className="w-24 font-medium text-ink">{phaseLabel(line.phase)}</span>
                <span className="text-ink-muted">{line.eggs} eggs</span>
                <span className="text-ink-muted">{pullsText(line.pulls)}</span>
                <span className="text-ink-muted">alive {aliveText(line.averageAliveMs)} on average</span>
                <span className="ml-auto tabular-nums text-ink">{formatDamage(line.damage)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card
        title={viewLabel}
        padded={false}
        actions={
          <>
            {views.length > 1 && (
              <Segmented<EggView>
                size="sm"
                value={view}
                onChange={setChosen}
                ariaLabel="Which eggs"
                options={views.map((option) => ({
                  ...option,
                  count: eggsInView(eggs, option.value).length,
                }))}
              />
            )}
            <Pill size="sm">{shownStats.eggs} eggs</Pill>
            <Pill size="sm">{pullsText(shownStats.pulls)}</Pill>
          </>
        }
      >
        <PlayerTable rows={rows} night={allNights} />
      </Card>

      <Note tone="neutral">
        Damage counts what shields absorbed and what pets did. The share counts the eggs of the pulls each player was in.
        All eggs in this view took {formatDamage(shownStats.damage)}.
      </Note>
    </div>
  )
}
