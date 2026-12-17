/**
 * The kick panel (spec screens.md 8.1): per side who kicked and who had a kick ready while a
 * cast went off, the casts that went off, and the individual kicks.
 */
import type { ReactNode } from 'react'
import { Zap } from 'lucide-react'
import { abilityLabel, MomentLine, PlayerLabel } from '../app/pieces'
import { playerHitsLink, replayLink, wentOffLink } from '../app/links'
import { useReports } from '../app/context'
import type { InterruptRecord } from '../engine/kit'
import { Card, DataTable, EmptyState, Note, Pill, formatDamage, type Column } from '../ui'
import { CardColumns, Count, GroupTitle, playerColumn } from './common'
import { selectKicks, sideLabel, type KickChances, type KickSideSummary } from './kicks'
import type { NightRecords, PlayerGroup } from './records'

export interface KickPanelProps {
  /** name of the cast to interrupt, as the header shows it */
  abilityName: string
  /** records in scope, newest night first */
  nights: readonly NightRecords<InterruptRecord>[]
  /** casts that went off in the pull selection that only the death limit leaves out */
  wentOffBeyondLimit: number
  /** damage ability of a cast that went off (for its link); null = the enemy's casts */
  damageAbilityId: number | null
  /** what a went-off cast is called ("raid stun"); default: the ability's name */
  wentOffNoun?: string
  /** what an enemy a side is around is called ("Warden" gives "Warden 2"); default "Add" */
  sideNoun?: string
  /** closing note */
  note?: ReactNode
}

function sideTitle(side: KickSideSummary) {
  if (!side.tank) return side.label
  const group: PlayerGroup = { key: side.label, label: side.label, tank: side.tank, members: new Set() }
  return <GroupTitle group={group} />
}

function SideTable(props: { side: KickSideSummary }) {
  const { side } = props
  const columns: Column<KickChances>[] = [
    playerColumn(),
    { key: 'kicked', header: 'Kicked', align: 'right', sortValue: (row) => row.kicked, render: (row) => <Count value={row.kicked} tone="good" /> },
  ]
  if (side.wentOff > 0) {
    columns.push({
      key: 'ready',
      header: 'Ready, not used',
      hint: 'Casts that went off while this player had a kick ready',
      align: 'right',
      sortValue: (row) => row.readyNotKicked,
      render: (row) => <Count value={row.readyNotKicked} tone="bad" />,
    })
  }
  columns.push({
    key: 'pulls',
    header: 'Pulls',
    sortValue: (row) => row.pulls.length,
    render: (row) => <span className="text-ink-muted">{row.pulls.map((n) => `Pull ${n}`).join(', ')}</span>,
  })
  return (
    <Card
      title={sideTitle(side)}
      padded={false}
      actions={
        <>
          <Pill size="sm" tone="good">
            {side.kicks}× kicked
          </Pill>
          <Pill size="sm" tone={side.wentOff > 0 ? 'bad' : 'neutral'}>
            {side.wentOff}× went off
          </Pill>
        </>
      }
    >
      <DataTable
        columns={columns}
        rows={side.players}
        rowKey={(row) => row.key}
        dense
        empty={<span className="text-ink-muted">Nobody on this side had a chance to kick.</span>}
      />
    </Card>
  )
}

export function KickPanel(props: KickPanelProps) {
  const { allNights } = useReports()
  const summary = selectKicks(props.nights, props.sideNoun)
  const noun = props.wentOffNoun ?? props.abilityName

  if (summary.kicks === 0 && summary.wentOff === 0) {
    return (
      <Card>
        <EmptyState icon={Zap} title={`No ${props.abilityName} in scope`}>
          Nothing was kicked and nothing went off in the chosen pulls and death limit.
        </EmptyState>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="text-sm text-ink-muted">
        <span className="font-semibold text-ink">{props.abilityName}</span> ({summary.kicks} kicks · {summary.wentOff} went
        off)
      </div>

      <CardColumns count={summary.sides.length}>
        {summary.sides.map((side) => (
          <SideTable key={side.label} side={side} />
        ))}
      </CardColumns>

      <Card title="Went off" actions={<Pill tone={summary.wentOff > 0 ? 'bad' : 'good'}>{summary.wentOff}</Pill>}>
        {summary.wentOff === 0 ? (
          <div className="flex flex-col gap-2">
            <Note tone="good" icon={null}>
              Every {props.abilityName} within the death limit was kicked.
            </Note>
            {props.wentOffBeyondLimit > 0 && (
              <Note tone="info">
                {props.wentOffBeyondLimit} more went off after more deaths than the limit allows. Raise max deaths to see
                them.
              </Note>
            )}
          </div>
        ) : (
          <div className="flex max-h-[32rem] flex-col gap-2 overflow-auto">
            {summary.wentOffList.map(({ report, record }, index) => (
              <div key={index} className="flex flex-col gap-1.5 rounded-md border border-line border-l-2 border-l-bad p-2">
                <MomentLine
                  report={report}
                  moment={record}
                  night={allNights}
                  eventsHref={wentOffLink(report, record.pull, record.t, props.damageAbilityId)}
                  replayHref={replayLink(report, record.pull, record.t)}
                >
                  <Pill size="sm" tone="neutral">
                    {sideLabel(report, record.side, props.sideNoun)}
                  </Pill>
                  <Pill size="sm" tone="bad">
                    {noun} not kicked
                  </Pill>
                  {record.damage > 0 && (
                    <Pill size="sm" tone="warn">
                      {formatDamage(record.damage)} raid damage
                    </Pill>
                  )}
                </MomentLine>
                <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs">
                  <span className="text-ink-muted">Kick ready, unused:</span>
                  {record.ready.length === 0 ? (
                    <span className="text-ink-faint">nobody alive on this side had a kick ready</span>
                  ) : (
                    record.ready.map((kicker) => (
                      <Pill key={kicker.player} size="sm" tone="bad">
                        <PlayerLabel report={report} id={kicker.player} dot={false} /> ({kicker.spell})
                      </Pill>
                    ))
                  )}
                </div>
                {record.onCooldown.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs">
                    <span className="text-ink-muted">On cooldown on this side:</span>
                    {record.onCooldown.map((kicker) => (
                      <Pill key={kicker.player} size="sm" tone="neutral">
                        <PlayerLabel report={report} id={kicker.player} dot={false} /> ({kicker.spell})
                      </Pill>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {summary.kicks > 0 && (
        <Card title="Kicks" actions={<Pill tone="good">{summary.kicks}</Pill>}>
          <div className="flex max-h-[32rem] flex-col gap-1.5 overflow-auto">
            {summary.kickList.map(({ report, record }, index) => (
              <MomentLine
                key={index}
                report={report}
                moment={record}
                night={allNights}
                eventsHref={record.player !== null ? playerHitsLink(report, record.pull, record.t, record.player) : undefined}
                replayHref={replayLink(report, record.pull, record.t)}
              >
                <Pill size="sm" tone="neutral">
                  {sideLabel(report, record.side, props.sideNoun)}
                </Pill>
                <Pill size="sm" tone="good">
                  <PlayerLabel report={report} id={record.player} dot={false} /> kicked (
                  {abilityLabel(report, record.kickAbilityId)})
                </Pill>
              </MomentLine>
            ))}
          </div>
        </Card>
      )}

      {props.note && <Note tone="info">{props.note}</Note>}
    </div>
  )
}
