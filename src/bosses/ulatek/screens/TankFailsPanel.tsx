/** Mechanics / P1 / Tank Fails (screens 4.3). */
import { useState } from 'react'
import { HeartCrack, Shield, ShieldAlert, Skull, Swords } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { abilityHitsLink, playerHitsLink, replayLink } from '../../../app/links'
import { MomentLine, abilityLabel, formatMoment, playerName } from '../../../app/pieces'
import { Card, DASH, DataTable, EmptyState, Kpi, KpiGrid, Note, Pill, Segmented, formatPercent, type Column } from '../../../ui'
import { type FromNight } from '../../../panels'
import { SPELL } from '../definition'
import type { TankFail } from '../engine/tankDuty'
import { Count, Drill, NameChip, SideCard, WithSide, goodWhenZero } from './p1Pieces'
import { classIn, deathLimitText, itemKey, tenths } from './p1Select'
import { isUncertain, selectTankFails, type TankFilter, type TankRow } from './tankFailsSelect'

const FILTERS: { value: TankFilter; label: string }[] = [
  { value: 'general', label: 'Main' },
  { value: 'rattlerSlam', label: 'Rattler Slam' },
  { value: 'goreRattleKill', label: 'Tentacle kills' },
  { value: 'stoneVenom', label: 'Stone Venom' },
  { value: 'uncheckedRage', label: 'Unchecked Rage' },
]

export function TankFailsPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const [filter, setFilter] = useState<TankFilter>('general')
  const view = selectTankFails(reports, scope, filter)

  const columns: Column<TankRow>[] = [
    {
      key: 'tank',
      header: 'Tank',
      sortValue: (r) => r.name,
      sortFirst: 'asc',
      render: (r) =>
        r.name === '' ? (
          <span className="text-ink-muted">unknown tank</span>
        ) : (
          <NameChip name={r.name} playerClass={r.playerClass} suffix={<span className="text-xs text-ink-faint">{r.playerClass}</span>} />
        ),
    },
    { key: 'total', header: 'Total', align: 'right', sortValue: (r) => r.items.length, render: (r) => `${r.items.length}×` },
  ]
  if (filter === 'general') {
    columns.push(
      { key: 'slam', header: 'Rattler Slam', align: 'right', sortValue: (r) => r.rattlerSlam, render: (r) => <Count value={r.rattlerSlam} tone="bad" /> },
      { key: 'tentacle', header: 'Tentacle', align: 'right', sortValue: (r) => r.goreRattleKill, render: (r) => <Count value={r.goreRattleKill} tone="bad" /> },
      { key: 'venom', header: 'Venom deaths', align: 'right', sortValue: (r) => r.stoneVenomDeaths, render: (r) => <Count value={r.stoneVenomDeaths} tone="bad" /> },
    )
  }
  if (filter === 'stoneVenom') {
    columns.push(
      { key: 'died', header: 'Died', align: 'right', sortValue: (r) => r.stoneVenomDeaths, render: (r) => <Count value={r.stoneVenomDeaths} tone="bad" /> },
      {
        key: 'lowest',
        header: 'Lowest HP',
        align: 'right',
        sortValue: (r) => r.lowestHealthPct,
        sortFirst: 'asc',
        render: (r) => (r.lowestHealthPct === null ? DASH : formatPercent(r.lowestHealthPct)),
      },
    )
  }

  const total = view.items.length
  return (
    <WithSide
      main={
        <>
          <KpiGrid>
            <Kpi label="Tank fails" icon={ShieldAlert} value={total} tone={goodWhenZero(total, 'bad')} sub={deathLimitText(scope)} />
            <Kpi label="Rattler Slam" icon={Swords} value={view.counts.rattlerSlam} tone={goodWhenZero(view.counts.rattlerSlam, 'bad')} sub="Gore Rattle hit the raid untanked" />
            <Kpi label="Tentacle kills" icon={Skull} value={view.counts.goreRattleKill} tone={goodWhenZero(view.counts.goreRattleKill, 'bad')} sub="Gore Rattle killed someone" />
            <Kpi label="Stone Venom deaths" icon={HeartCrack} value={view.stoneVenomDeaths} tone={goodWhenZero(view.stoneVenomDeaths, 'bad')} sub="tank died with no defensive up" />
          </KpiGrid>
          <Segmented<TankFilter>
            size="sm"
            ariaLabel="Tank fail kind"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map((f) => ({ ...f, count: view.counts[f.value] }))}
          />
          <Card title="Tank fails by tank" padded={false}>
            <DataTable
              columns={columns}
              rows={view.rows}
              rowKey={(r) => r.name}
              renderDetail={(r) => (
                <Drill>
                  {r.items.map((item, i) => (
                    <TankLine key={itemKey(item, i)} item={item} night={allNights} />
                  ))}
                </Drill>
              )}
              empty={<EmptyState icon={Shield} compact title="Nothing in scope for this filter" />}
            />
          </Card>
        </>
      }
      side={
        <SideCard title="What counts as covered">
          <p className="text-xs text-ink-muted">
            A Stone Venom fail is a hit below 30 % health during a Stone Venom burst while the tank had no defensive up. Tank
            cooldowns of every tanking spec count, and so do raid externals on the tank.
          </p>
          <p className="text-xs text-ink-muted">
            A cooldown that only reduces physical or only magic damage counts only against that kind of hit. Bear Form, Ignore
            Pain and Blood Shield are always up and never count.
          </p>
          <Note tone="neutral">The full list of defensives is the class catalog of the analysis.</Note>
          {/* OPEN: screens 4.3 wants the catalog list shown here; boss screens may not import src/engine/catalog. */}
        </SideCard>
      }
    />
  )
}

function TankLine(props: { item: FromNight<TankFail>; night: boolean }) {
  const { report, record } = props.item
  const name = (id: number | null) => (id === null ? 'unknown' : playerName(report, id))
  const chip = (id: number | null) =>
    id === null ? <span className="text-ink-muted">unknown</span> : <NameChip name={playerName(report, id)} playerClass={classIn(report, id)} />
  const replay = replayLink(report, record.pull, record.t)

  if (record.kind === 'uncheckedRage' || record.kind === 'rattlerSlam') {
    const rage = record.kind === 'uncheckedRage'
    const damageId = rage ? SPELL.uncheckedRage : SPELL.rattlerSlam
    return (
      <MomentLine report={report} moment={record} night={props.night} eventsHref={abilityHitsLink(report, record.pull, record.t, damageId)} replayHref={replay}>
        <Pill size="sm" tone="bad">
          {rage ? 'Ula’tek untanked' : 'Gore Rattle untanked'}
        </Pill>
        <span className="tabular-nums text-ink-muted">
          {record.playersHit.length} hit · {(record.damage / 1_000_000).toFixed(1)}M
        </span>
        {record.killed.length > 0 && (
          <Pill size="sm" tone="bad" icon={Skull}>
            killed {record.killed.map((id) => name(id)).join(', ')}
          </Pill>
        )}
        <span className="inline-flex items-center gap-1 text-ink-muted">
          {rage ? 'Gore Rattle tank' : 'boss tank'}: {chip(record.otherTank)}
          {record.otherTankDead && <Pill size="sm">dead</Pill>}
        </span>
        {isUncertain(record) && record.signGapMs !== null && (
          <Pill size="sm" tone="warn">
            assignment unclear · nearest sign {tenths(record.signGapMs).toFixed(1)} s away
          </Pill>
        )}
      </MomentLine>
    )
  }

  if (record.kind === 'goreRattleKill') {
    return (
      <MomentLine report={report} moment={record} night={props.night} eventsHref={playerHitsLink(report, record.pull, record.t, record.victim)} replayHref={replay}>
        <Pill size="sm" tone="bad" icon={Skull}>
          killed {name(record.victim)}
        </Pill>
        <span className="inline-flex items-center gap-1 text-ink-muted">boss tank: {chip(record.otherTank)}</span>
      </MomentLine>
    )
  }

  if (record.kind !== 'stoneVenom') return null
  return (
    <MomentLine report={report} moment={record} night={props.night} eventsHref={playerHitsLink(report, record.pull, record.t, record.tank)} replayHref={replay}>
      <Pill size="sm" tone="warn">
        down to {formatPercent(record.lowestHealthPct)}
      </Pill>
      {record.lethal ? (
        <Pill size="sm" tone="bad" icon={Skull}>
          died{record.deathT !== null ? ` at ${formatMoment(record.deathT)}` : ''}
          {record.killingAbilityId !== null ? ` · ${abilityLabel(report, record.killingAbilityId)}` : ''}
        </Pill>
      ) : (
        <Pill size="sm" tone="good">
          survived
        </Pill>
      )}
      <span className="text-ink-muted">{record.stacks} stacks, no defensive or external</span>
      {record.readyDefensives.length > 0 ? (
        <Pill size="sm" tone="bad">
          ready: {record.readyDefensives.join(', ')}
        </Pill>
      ) : (
        <Pill size="sm" tone="info">
          own cooldowns were down, an external was needed
        </Pill>
      )}
    </MomentLine>
  )
}
