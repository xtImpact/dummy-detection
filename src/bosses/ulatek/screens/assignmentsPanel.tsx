/**
 * Mechanics / P2 / Assignments (screens 5.6): paste the raid's assignments note once, say what
 * each line is for, and see the P2 sides, the P2 egg carriers and the Anguished Cry kick order
 * against the log. The note's Shattering groups feed the Shattering soak check.
 */
import { useState } from 'react'
import { ClipboardList, Egg, HeartPulse, RotateCcw, Split, TriangleAlert, Zap } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { MomentLine } from '../../../app/pieces'
import { useStoredSetting } from '../../../app/settings'
import { Button, Card, DataTable, EmptyState, Note, Pill, formatSignedSeconds, type Column } from '../../../ui'
import {
  COOLDOWN_ON_TIME_MS,
  selectCooldownCheck,
  selectEggCheck,
  selectKickOrder,
  selectSideCheck,
  type CooldownRow,
  type CooldownStatus,
  type EggCheck,
  type EggRow,
  type KickStatus,
  type SideRow,
} from './assignmentsCheck'
import {
  ASSIGNMENT_USES,
  hasAssignments,
  parseAssignments,
  planTimeText,
  resolveAssignments,
  useOf,
  type AssignmentUse,
  type AssignmentUses,
  type Assignments,
} from './assignmentsNote'
import { Count, NameChip } from './p1Pieces'
import { itemKey } from './p1Select'
import { noteRoster } from './soaksSelect'

export const ASSIGNMENTS_KEY = 'assignments.note'

const pullsText = (n: number) => `${n} ${n === 1 ? 'pull' : 'pulls'}`

export interface StoredAssignments {
  text: string
  uses: AssignmentUses
}

const EMPTY: StoredAssignments = { text: '', uses: {} }

/** The saved note, read against the shown nights' players. */
export function useAssignments(): { stored: StoredAssignments; assignments: Assignments; save: (next: StoredAssignments) => void; clear: () => void } {
  const { reports } = useReports()
  const [stored, save, clear] = useStoredSetting<StoredAssignments>(ASSIGNMENTS_KEY, EMPTY)
  const parsed = parseAssignments(stored.text, noteRoster(reports))
  return { stored, assignments: resolveAssignments(parsed, stored.uses), save, clear }
}

export function AssignmentsPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const { stored, assignments, save, clear } = useAssignments()
  const [editing, setEditing] = useState(stored.text.trim() === '')
  const active = hasAssignments(assignments)

  return (
    <div className="space-y-4">
      <NoteCard stored={stored} editing={editing} setEditing={setEditing} onSave={save} onClear={clear} />
      {!active ? (
        <EmptyState icon={ClipboardList} title="No assignments yet">
          Paste the raid&apos;s assignments, for example the Viserio export for NSRT or MRT, and pick what each line is for. The
          P2 sides, egg carriers, Anguished Cry kick order and cooldown timings are then checked here, and Shattering groups go
          to the Shattering soak check.
        </EmptyState>
      ) : (
        <>
          <SidesCard assignments={assignments} night={allNights} reports={reports} scope={scope} />
          <div className="grid gap-4 xl:grid-cols-2">
            <EggCard check={selectEggCheck(reports, scope, assignments, 'big')} title="Doomscale eggs" night={allNights} />
            <EggCard check={selectEggCheck(reports, scope, assignments, 'small')} title="Small eggs in P2" night={allNights} />
          </div>
          <KickCard assignments={assignments} night={allNights} reports={reports} scope={scope} />
          <CooldownCard assignments={assignments} night={allNights} reports={reports} scope={scope} />
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the note

const selectClass = 'h-7 rounded-md border border-line bg-raised px-1.5 text-xs text-ink outline-none focus:border-line-strong'

function NoteCard(props: {
  stored: StoredAssignments
  editing: boolean
  setEditing: (open: boolean) => void
  onSave: (next: StoredAssignments) => void
  onClear: () => void
}) {
  const { reports } = useReports()
  const roster = noteRoster(reports)
  const [draft, setDraft] = useState(props.stored.text)
  const parsed = parseAssignments(props.editing ? draft : props.stored.text, roster)
  const setUse = (key: string, use: AssignmentUse) => props.onSave({ ...props.stored, uses: { ...props.stored.uses, [key]: use } })

  return (
    <Card
      title="Assignments note"
      subtitle="Lines that name raid members are read as assignments; the line above them is their heading. NSRT reminder lines and intstart/intend kick blocks are read by their fields."
      actions={
        !props.editing && (
          <Button size="sm" variant="secondary" onClick={() => props.setEditing(true)}>
            Edit note
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {props.editing && (
          <>
            <textarea
              aria-label="Assignments note"
              className="h-40 w-full rounded-md border border-line bg-raised p-2 font-mono text-xs text-ink"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={'Sides\nLeft: name name name\nRight: name name name\nSide Egg Pickups\nFar big egg: name\nintstart\nname\nname\nintend'}
            />
            <div className="flex flex-wrap gap-2">
              {props.stored.text.trim() !== '' && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={RotateCcw}
                  onClick={() => {
                    setDraft('')
                    props.onClear()
                  }}
                >
                  Clear note
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={parsed.lines.length === 0}
                onClick={() => {
                  props.onSave({ text: draft, uses: props.stored.uses })
                  props.setEditing(false)
                }}
              >
                Save
              </Button>
            </div>
          </>
        )}
        {parsed.unknown.length > 0 && (
          <Pill size="sm" tone="warn" icon={TriangleAlert}>
            not in the roster: {parsed.unknown.join(', ')}
          </Pill>
        )}
        {parsed.lines.length > 0 && (
          <div className="space-y-1">
            {parsed.lines.map((line) => (
              <div key={line.key} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-sunken px-2.5 py-1.5 text-xs">
                <select
                  aria-label={`Use of ${line.label || line.heading}`}
                  className={selectClass}
                  disabled={props.editing}
                  value={useOf(line, props.stored.uses)}
                  onChange={(e) => setUse(line.key, e.target.value as AssignmentUse)}
                >
                  {ASSIGNMENT_USES.map((option) => (
                    <option key={option.use} value={option.use}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {line.heading && <span className="text-ink-faint">{line.heading} ·</span>}
                <span className="font-medium text-ink">{line.label || '—'}</span>
                {line.when && <Pill size="sm">{line.when}</Pill>}
                <span className="flex flex-wrap gap-1.5">
                  {line.players.map((name) => (
                    <NameChip key={name} name={name} playerClass={classOf(reports, name)} />
                  ))}
                </span>
              </div>
            ))}
          </div>
        )}
        {props.editing && parsed.lines.length > 0 && (
          <p className="text-xs text-ink-faint">Save the note to choose what each line is for.</p>
        )}
        <Note tone="info" title="Uses are guessed">
          Each line&apos;s use is guessed from words like side, egg, soak, kick and intermission, and cooldown lines from their
          spell. Change any that are wrong; the choices are kept with the note.
        </Note>
      </div>
    </Card>
  )
}

function classOf(reports: ReturnType<typeof useReports>['reports'], name: string): string | undefined {
  for (const report of reports) {
    const player = report.roster.find((p) => p.name === name)
    if (player) return player.class
  }
  return undefined
}

// ---------------------------------------------------------------- sides

function SidesCard(props: { assignments: Assignments; reports: ReturnType<typeof useReports>['reports']; scope: ReturnType<typeof useScope>; night: boolean }) {
  const assigned = props.assignments.sides.some((s) => s.players.length > 0)
  if (!assigned) return null
  const check = selectSideCheck(props.reports, props.scope, props.assignments)
  const sideLabel = (row: SideRow) => (row.assigned === null ? 'not in the note' : check.labels[row.assigned])
  const columns: Column<SideRow>[] = [
    { key: 'player', header: 'Player', sortValue: (r) => r.name, sortFirst: 'asc', render: (r) => <NameChip name={r.name} playerClass={r.playerClass} /> },
    { key: 'assigned', header: 'Assigned', sortValue: (r) => sideLabel(r), sortFirst: 'asc', render: (r) => <span className={r.assigned === null ? 'text-ink-faint' : 'text-ink'}>{sideLabel(r)}</span> },
    { key: 'right', header: 'Right side', align: 'right', sortValue: (r) => r.right, render: (r) => (r.assigned === null ? <span className="text-ink-faint">—</span> : <span className="text-good">{r.right}</span>) },
    {
      key: 'wrong',
      header: 'Other side',
      align: 'right',
      sortValue: (r) => r.wrong,
      render: (r) => (r.assigned === null ? <span className="text-ink-faint">—</span> : <Count value={r.wrong} tone="bad" />),
    },
    { key: 'seen', header: 'P2 pulls', align: 'right', sortValue: (r) => r.seen, render: (r) => r.seen },
  ]
  return (
    <Card
      title="Sides"
      icon={Split}
      subtitle={`Each pull's two Warden sides are matched to ${check.labels[0]} and ${check.labels[1]} by whichever way round fits the note best. A player's side is the Warden they did the most damage and kicks on.`}
      padded={false}
      actions={
        <span className="flex gap-1">
          <Pill size="sm">{pullsText(check.pulls)}</Pill>
          <Pill size="sm" tone={check.wrong > 0 ? 'bad' : 'good'}>
            {`${check.wrong} on the other side`}
          </Pill>
        </span>
      }
    >
      {check.pulls === 0 ? (
        <EmptyState compact icon={Split} title="No Warden pull in scope" />
      ) : (
        <DataTable
          dense
          columns={columns}
          rows={check.rows}
          rowKey={(r) => r.name}
          canExpand={(r) => r.incidents.length > 0}
          renderDetail={(r) => (
            <div className="space-y-1.5 px-2 py-2">
              {r.incidents.map((incident, i) => (
                <MomentLine key={itemKey(incident.item, i)} report={incident.item.report} moment={incident.item.record} night={props.night}>
                  <Pill size="sm" tone="bad">
                    fought on {incident.on}
                  </Pill>
                </MomentLine>
              ))}
            </div>
          )}
        />
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- eggs

function EggCard(props: { check: EggCheck; title: string; night: boolean }) {
  const { check } = props
  const columns: Column<EggRow>[] = [
    { key: 'player', header: 'Player', sortValue: (r) => r.name, sortFirst: 'asc', render: (r) => <NameChip name={r.name} playerClass={r.playerClass} /> },
    {
      key: 'assigned',
      header: 'Assigned',
      sortValue: (r) => (r.assigned ? 1 : 0),
      render: (r) => (r.assigned ? <span className="text-ink">yes</span> : <Pill size="sm" tone="warn">not assigned</Pill>),
    },
    { key: 'carried', header: 'Carried', align: 'right', sortValue: (r) => r.carried, render: (r) => <span className="text-good">{r.carried}</span> },
    { key: 'missed', header: 'Left to others', align: 'right', sortValue: (r) => r.missed, render: (r) => <Count value={r.missed} tone="bad" /> },
  ]
  return (
    <Card
      title={props.title}
      icon={Egg}
      subtitle="Pulls where this egg was picked up at all. Left to others: an assigned player did not carry it in such a pull."
      padded={false}
      actions={<Pill size="sm">{pullsText(check.pulls)}</Pill>}
    >
      {check.rows.length === 0 ? (
        <EmptyState compact icon={Egg} title="Nobody carried this egg in scope, and nobody is assigned" />
      ) : (
        <DataTable
          dense
          columns={columns}
          rows={check.rows}
          rowKey={(r) => r.name}
          canExpand={(r) => r.incidents.length > 0}
          renderDetail={(r) => (
            <div className="space-y-1.5 px-2 py-2">
              {r.incidents.map((incident, i) => (
                <MomentLine key={itemKey(incident.item, i)} report={incident.item.report} moment={incident.item.record} night={props.night}>
                  {incident.kind === 'missed' ? (
                    <Pill size="sm" tone="bad">
                      someone else carried it
                    </Pill>
                  ) : (
                    <Pill size="sm" tone="warn">
                      carried, not assigned
                    </Pill>
                  )}
                </MomentLine>
              ))}
            </div>
          )}
        />
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- kick order

const KICK_PILL: Record<KickStatus, { tone: 'good' | 'bad' | 'warn' | 'neutral'; text: string }> = {
  right: { tone: 'good', text: 'kicked as planned' },
  wrongKicker: { tone: 'warn', text: 'kicked by someone else' },
  wentOff: { tone: 'bad', text: 'went off' },
  notInOrder: { tone: 'neutral', text: 'past the end of the order' },
}

function KickCard(props: { assignments: Assignments; reports: ReturnType<typeof useReports>['reports']; scope: ReturnType<typeof useScope>; night: boolean }) {
  if (props.assignments.kicks.length === 0) return null
  const check = selectKickOrder(props.reports, props.scope, props.assignments)
  return (
    <Card
      title="Anguished Cry kick order"
      icon={Zap}
      subtitle="Casts are numbered per pull across all Doomscales; cast N is compared with line N of the order, as the NSRT interrupt module reads it."
      actions={
        check.casts.length > 0 && (
          <span className="flex gap-1">
            <Pill size="sm" tone="good">
              {`${check.right} as planned`}
            </Pill>
            <Pill size="sm" tone={check.wrongKicker > 0 ? 'warn' : 'neutral'}>
              {`${check.wrongKicker} other kicker`}
            </Pill>
            <Pill size="sm" tone={check.wentOff > 0 ? 'bad' : 'good'}>
              {`${check.wentOff} went off`}
            </Pill>
          </span>
        )
      }
    >
      {check.casts.length === 0 ? (
        <EmptyState compact icon={Zap} title="No Anguished Cry in scope">
          The check starts once a pull reaches the Doomscales. The order has {props.assignments.kicks.length} lines.
        </EmptyState>
      ) : (
        <div className="space-y-1.5">
          {check.casts.map((cast, i) => (
            <MomentLine key={itemKey(cast.item, i)} report={cast.item.report} moment={cast.item.record} night={props.night}>
              <Pill size="sm">{`cast ${cast.number}`}</Pill>
              <Pill size="sm" tone={KICK_PILL[cast.status].tone}>
                {KICK_PILL[cast.status].text}
              </Pill>
              {cast.kicker && <span className="text-ink">by {cast.kicker}</span>}
              {cast.expected && <span className="text-ink-faint">planned: {cast.expected.join(', ') || 'nobody'}</span>}
            </MomentLine>
          ))}
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- cooldowns

const COOLDOWN_PILL: Record<CooldownStatus, { tone: 'good' | 'bad' | 'warn' | 'neutral'; text: string }> = {
  onTime: { tone: 'good', text: 'on time' },
  early: { tone: 'warn', text: 'early' },
  late: { tone: 'warn', text: 'late' },
  missed: { tone: 'bad', text: 'not cast' },
  dead: { tone: 'neutral', text: 'dead by then' },
}

const countOf = (row: CooldownRow, status: CooldownStatus) => row.uses.filter((u) => u.status === status).length

function CooldownCard(props: { assignments: Assignments; reports: ReturnType<typeof useReports>['reports']; scope: ReturnType<typeof useScope>; night: boolean }) {
  if (props.assignments.cooldowns.length === 0) return null
  const check = selectCooldownCheck(props.reports, props.scope, props.assignments.cooldowns)
  const count = (status: CooldownStatus, tone: 'good' | 'bad' | 'warn') => ({
    key: status,
    header: COOLDOWN_PILL[status].text.replace(/^./, (c) => c.toUpperCase()),
    align: 'right' as const,
    sortValue: (r: CooldownRow) => countOf(r, status),
    render: (r: CooldownRow) => <Count value={countOf(r, status)} tone={tone} />,
  })
  const columns: Column<CooldownRow>[] = [
    { key: 'when', header: 'Planned', sortValue: (r) => r.plan.phase * 100_000 + r.plan.seconds, sortFirst: 'asc', render: (r) => <span className="font-mono tabular-nums">{planTimeText(r.plan)}</span> },
    { key: 'player', header: 'Player', sortValue: (r) => r.plan.player, render: (r) => <NameChip name={r.plan.player} playerClass={r.playerClass || undefined} /> },
    { key: 'spell', header: 'Cooldown', sortValue: (r) => r.plan.name, render: (r) => <span className="text-ink">{r.plan.name}</span> },
    { key: 'pulls', header: 'Pulls', align: 'right', sortValue: (r) => r.uses.length, render: (r) => r.uses.length },
    count('onTime', 'good'),
    count('early', 'warn'),
    count('late', 'warn'),
    count('missed', 'bad'),
    { key: 'dead', header: 'Dead', align: 'right', sortValue: (r) => countOf(r, 'dead'), render: (r) => <span className="text-ink-muted">{countOf(r, 'dead')}</span> },
  ]
  const pulls = check.rows.reduce((n, r) => Math.max(n, r.uses.length), 0)
  return (
    <Card
      title="Cooldown timings"
      icon={HeartPulse}
      subtitle={`Each planned cooldown against the player's nearest cast of it within 30 s, in every pull that got that far with them in it. Within ${COOLDOWN_ON_TIME_MS / 1000} s is on time. Phase 1 times count from the pull start, later phases from the start of the pull's phase of that number.`}
      padded={false}
      actions={
        pulls > 0 && (
          <span className="flex gap-1">
            <Pill size="sm" tone="good">{`${check.counts.onTime} on time`}</Pill>
            <Pill size="sm" tone={check.counts.early + check.counts.late > 0 ? 'warn' : 'neutral'}>
              {`${check.counts.early + check.counts.late} early or late`}
            </Pill>
            <Pill size="sm" tone={check.counts.missed > 0 ? 'bad' : 'good'}>{`${check.counts.missed} not cast`}</Pill>
          </span>
        )
      }
    >
      {pulls === 0 ? (
        <EmptyState compact icon={HeartPulse} title="No pull in scope reached a planned cooldown">
          The plan has {props.assignments.cooldowns.length} cooldowns. Logs analysed before cooldown casts were recorded show them
          after a new analysis.
        </EmptyState>
      ) : (
        <DataTable
          dense
          columns={columns}
          rows={check.rows}
          rowKey={(r) => `${r.plan.player}|${r.plan.spellId}|${r.plan.phase}|${r.plan.seconds}`}
          canExpand={(r) => r.uses.length > 0}
          renderDetail={(r) => (
            <div className="space-y-1.5 px-2 py-2">
              {r.uses.map((use, i) => (
                <MomentLine key={itemKey(use.item, i)} report={use.item.report} moment={use.item.record} night={props.night}>
                  <Pill size="sm" tone={COOLDOWN_PILL[use.status].tone}>
                    {COOLDOWN_PILL[use.status].text}
                  </Pill>
                  {use.deltaMs !== null && <span className="font-mono tabular-nums text-ink-muted">{formatSignedSeconds(use.deltaMs)}</span>}
                </MomentLine>
              ))}
            </div>
          )}
        />
      )}
    </Card>
  )
}

