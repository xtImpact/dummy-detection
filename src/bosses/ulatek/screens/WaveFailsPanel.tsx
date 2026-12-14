/** Mechanics / P1 / Wave Fails (screens 4.2). */
import { useState } from 'react'
import { Egg, Skull, Target, Waves } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { playerHitsLink, replayLink } from '../../../app/links'
import { MomentLine } from '../../../app/pieces'
import { Card, DASH, DataTable, EmptyState, Kpi, KpiGrid, Pill, formatDamage, type Column } from '../../../ui'
import { Count, Drill, NameChip, RoundBars, RoundFilterCard, goodWhenZero } from './p1Pieces'
import { EGG_ROUNDS, deathLimitText, itemKey } from './p1Select'
import { selectWaveFails, type WavePlayerRow } from './waveFailsSelect'

export function WaveFailsPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  /** index into EGG_ROUNDS */
  const [round, setRound] = useState<number | null>(null)
  const view = selectWaveFails(reports, scope, round)
  const roundLabel = round === null ? null : EGG_ROUNDS[round].label

  const columns: Column<WavePlayerRow>[] = [
    {
      key: 'player',
      header: 'Player',
      sortValue: (r) => r.name,
      sortFirst: 'asc',
      render: (r) => <NameChip name={r.name} playerClass={r.playerClass} suffix={<span className="text-xs text-ink-faint">{r.playerClass}</span>} />,
    },
    { key: 'hits', header: 'Hits', align: 'right', sortValue: (r) => r.items.length, render: (r) => `${r.items.length}×` },
    { key: 'egg', header: 'With an egg', align: 'right', sortValue: (r) => r.withEgg, render: (r) => <Count value={r.withEgg} tone="warn" /> },
    { key: 'damage', header: 'Avg damage', align: 'right', sortValue: (r) => r.averageDamage, render: (r) => formatDamage(r.averageDamage) },
    { key: 'lethal', header: 'Lethal', align: 'right', sortValue: (r) => r.lethal, render: (r) => <Count value={r.lethal} tone="bad" /> },
  ]

  const hits = view.hits.length
  return (
    <div className="space-y-4">
      <KpiGrid>
        <Kpi label="Wave hits" icon={Waves} value={hits} tone={goodWhenZero(hits, 'warn')} sub={deathLimitText(scope)} />
        <Kpi label="With an egg" icon={Egg} value={view.withEgg} tone={goodWhenZero(view.withEgg, 'bad')} sub="the wave broke the carrier’s shell" />
        <Kpi label="Lethal" icon={Skull} value={view.lethal} tone={goodWhenZero(view.lethal, 'bad')} sub={`${view.playersHit} players hit`} />
        <Kpi
          label="Worst round"
          icon={Target}
          value={view.worstRound ? `${view.worstRound.percent}%` : DASH}
          sub={view.worstRound ? `${view.worstRound.label} · ${view.worstRound.count}×` : 'no hits'}
        />
      </KpiGrid>

      <RoundFilterCard hint="Pick a round to filter the table below; pick it again to clear it." picked={roundLabel} onClear={() => setRound(null)}>
        <RoundBars
          title="Hits by round"
          buckets={view.rounds}
          tone="warn"
          total={hits}
          selected={round}
          onPick={(index) => setRound(round === index ? null : index)}
        />
      </RoundFilterCard>

      <Card
        title="Caustic Waves by player"
        subtitle={`Direct hits only; the one-second ticks are left out${roundLabel ? ` · ${roundLabel} only` : ''}`}
        padded={false}
        actions={<Pill size="sm">{view.rows.length} players</Pill>}
      >
        <DataTable
          columns={columns}
          rows={view.rows}
          rowKey={(r) => r.name}
          renderDetail={(r) => (
            <Drill>
              {r.items.map((item, i) => (
                <MomentLine
                  key={itemKey(item, i)}
                  report={item.report}
                  moment={item.record}
                  night={allNights}
                  eventsHref={playerHitsLink(item.report, item.record.pull, item.record.t, item.record.player)}
                  replayHref={replayLink(item.report, item.record.pull, item.record.t)}
                >
                  <span className="tabular-nums text-ink-muted">{formatDamage(item.record.damage)}</span>
                  {item.record.brokeEgg && (
                    <Pill size="sm" tone="warn" icon={Egg}>
                      carrying Noxious Shell
                    </Pill>
                  )}
                  {item.record.lethal && (
                    <Pill size="sm" tone="bad" icon={Skull}>
                      died
                    </Pill>
                  )}
                </MomentLine>
              ))}
            </Drill>
          )}
          empty={
            roundLabel ? (
              <EmptyState icon={Waves} compact title={`No wave hits in ${roundLabel.toLowerCase()}`} />
            ) : (
              <EmptyState icon={Waves} compact title="Nobody stood in a wave">
                No direct Caustic Waves hit within the death and Viper limits.
              </EmptyState>
            )
          }
        />
      </Card>
    </div>
  )
}
