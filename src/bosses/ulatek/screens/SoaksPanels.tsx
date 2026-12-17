/** Mechanics / P1 / Soaks (screens 4.4) and Mechanics / Intermission / Shattering Soaks (screens 6). */
import { useState, type ReactNode } from 'react'
import { CircleCheck, Layers, NotebookPen, RotateCcw, TriangleAlert, Users, UserX } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { auraLink, replayLink } from '../../../app/links'
import { MomentLine, playerName } from '../../../app/pieces'
import { useStoredSetting } from '../../../app/settings'
import { Button, Card, DataTable, EmptyState, Kpi, KpiGrid, Note, Pill, Switch, cx, toneEdge, type Column, type Tone } from '../../../ui'
import type { Report } from '../../../contracts/report'
import { type FromNight } from '../../../panels'
import { SPELL } from '../definition'
import type { SoakRecord } from '../engine/soaks'
import { Count, NameChip, goodWhenZero } from './p1Pieces'
import { classIn, classOfName, deathLimitText, itemKey } from './p1Select'
import { assignedGroupsNote } from './assignmentsCheck'
import { useAssignments } from './assignmentsPanel'
import { groupsAsNote, isNoteActive, parseGroupsNote } from './soaksNote'
import {
  expectedGroupLabel,
  noteRoster,
  selectP1Soaks,
  selectShatteringSoaks,
  type SoakGroup,
  type SoakPlayerRow,
  type SoaksView,
} from './soaksSelect'

export const SHATTERING_NOTE_KEY = 'shattering.note'

// ---------------------------------------------------------------- P1

export function P1SoaksPanel() {
  const { reports } = useReports()
  const scope = useScope()
  const view = selectP1Soaks(reports, scope)
  return (
    <SoaksBody
      view={view}
      title="Phase 1 group soaks"
      subtitle="Soul Constrictor from Spectral Coils alternates between two groups; the tank on the boss sits it out."
      empty="No phase 1 group soak in scope. Raise the death or Viper limit or choose more pulls."
    />
  )
}

// ---------------------------------------------------------------- Shattering

export function ShatteringSoaksPanel() {
  const { reports } = useReports()
  const scope = useScope()
  const [text, setText, clearText] = useStoredSetting<string>(SHATTERING_NOTE_KEY, '')
  const [open, setOpen] = useState(false)
  const roster = noteRoster(reports)
  const own = text.trim() === '' ? null : parseGroupsNote(text, roster)
  // a groups note pasted here wins; else the Shattering groups of the P2 assignments note
  const { assignments } = useAssignments()
  const fromAssignments = isNoteActive(own) ? null : assignedGroupsNote(assignments)
  const saved = isNoteActive(own) ? own : fromAssignments
  const view = selectShatteringSoaks(reports, scope, saved)
  const noteActive = isNoteActive(own)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ConfidencePill view={view} />
        {fromAssignments && <Pill tone="info">Groups from the P2 assignments note</Pill>}
        <Button size="sm" variant={open || noteActive ? 'primary' : 'secondary'} icon={NotebookPen} onClick={() => setOpen(!open)}>
          Groups note
        </Button>
      </div>
      {open && (
        <NoteDrawer
          saved={text}
          roster={roster}
          detected={view.confidence !== 'note' && view.roundsObserved > 0 ? view.groups.map((g) => g.members) : null}
          onApply={(next) => (next.trim() === '' ? clearText() : setText(next))}
          onReset={clearText}
        />
      )}
      {view.confidence === 'provisional' && (
        <Note tone="warn" title="Groups not settled yet">
          Until two full rounds have been seen only certain fails count: soaking again within the last two soaks, and living
          players who skipped a whole round. Full checks start after two rounds, or right away with a groups note.
        </Note>
      )}
      <SoaksBody
        view={view}
        title="Shattering soaks"
        subtitle="Three groups rotate: round 1 is soaks 1–3, round 2 soaks 4–6. Certain fails count from the first pull; the full check needs two rounds or a pasted note."
        empty="No pull reached the Shattering in scope. Double soaks and skipped rounds are flagged from the first pull, full groups after two rounds, and a note can be pasted now."
        restLabel="Unassigned"
      />
    </div>
  )
}

function ConfidencePill(props: { view: SoaksView }) {
  switch (props.view.confidence) {
    case 'note':
      return <Pill tone="good">Note active · three fixed groups</Pill>
    case 'high':
      return <Pill tone="good">Detected · {props.view.roundsObserved} rounds seen</Pill>
    case 'provisional':
      return <Pill tone="warn">Provisional · one round, certain fails only</Pill>
    default:
      return <Pill tone="info">Waiting for rounds to detect three groups</Pill>
  }
}

function NoteDrawer(props: {
  saved: string
  roster: string[]
  detected: string[][] | null
  onApply: (text: string) => void
  onReset: () => void
}) {
  const [draft, setDraft] = useState(props.saved)
  const parsed = parseGroupsNote(draft, props.roster)
  return (
    <Card title="Groups note" subtitle="Paste three groups, for example from an MRT note. Colour codes, raid icons and accents are handled. An empty note means the groups are detected from the log.">
      <div className="space-y-3">
        <textarea
          aria-label="Groups note"
          className="h-32 w-full rounded-md border border-line bg-raised p-2 font-mono text-xs text-ink"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={'Group 1: name name name\nGroup 2: …\nGroup 3: …'}
        />
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {parsed.recognised > 0 ? (
            parsed.groups.map((g, i) => (
              <Pill key={i} size="sm" tone={g.length > 0 ? 'info' : 'neutral'}>
                Group {i + 1}: {g.length} players
              </Pill>
            ))
          ) : (
            <span className="text-ink-faint">No names recognised yet.</span>
          )}
          {parsed.unknown.length > 0 && (
            <Pill size="sm" tone="warn" icon={TriangleAlert}>
              not in the roster: {parsed.unknown.join(', ')}
            </Pill>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {props.detected && (
            <Button size="sm" variant="ghost" icon={Layers} onClick={() => setDraft(groupsAsNote(props.detected!))}>
              Fill with detected groups
            </Button>
          )}
          {props.saved.trim() !== '' && (
            <Button
              size="sm"
              variant="ghost"
              icon={RotateCcw}
              onClick={() => {
                setDraft('')
                props.onReset()
              }}
            >
              Clear note
            </Button>
          )}
          <Button size="sm" variant="primary" disabled={parsed.recognised === 0} onClick={() => props.onApply(draft)}>
            Apply
          </Button>
        </div>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- shared body

const rateTone = (rate: number): Tone => (rate >= 100 ? 'good' : rate >= 80 ? 'warn' : 'bad')

function SoaksBody(props: { view: SoaksView; title: string; subtitle: string; empty: string; restLabel?: string }) {
  const { view } = props
  const { allNights, reports } = useReports()
  const scope = useScope()
  const [errorsOnly, setErrorsOnly] = useState(false)
  const { totals } = view
  const errors = totals.missed + totals.wrong

  if (view.soaks.length === 0) {
    return (
      <div className="space-y-4">
        {view.groups.some((g) => g.members.length > 0) && <GroupPreview groups={view.groups} reports={reports} />}
        <EmptyState icon={Users} title="No soaks in scope">
          {props.empty}
        </EmptyState>
      </div>
    )
  }

  const shown = errorsOnly ? view.soaks.filter((s) => !s.record.clean) : view.soaks
  return (
    <div className="space-y-4">
      <KpiGrid>
        <Kpi label="Soaks" icon={Users} value={totals.soaks} sub={errors === 0 ? 'every rotation clean' : `${errors} errors`} />
        <Kpi label="Clean" icon={CircleCheck} value={`${totals.cleanRate}%`} tone={rateTone(totals.cleanRate)} sub={`${totals.clean} / ${totals.soaks}`} />
        <Kpi
          label="Missed while alive"
          icon={UserX}
          value={totals.missed}
          tone={goodWhenZero(totals.missed, 'bad')}
          sub={`dead players never count${totals.exemptions > 0 ? ` · ${totals.exemptions} boss-tank exemptions` : ''}`}
        />
        <Kpi label="Wrong soak" icon={TriangleAlert} value={totals.wrong} tone={goodWhenZero(totals.wrong, 'warn')} sub={`${totals.double} double soaks`} />
      </KpiGrid>

      <Card
        title={props.title}
        subtitle={props.subtitle}
        actions={
          <Switch size="sm" checked={errorsOnly} onChange={setErrorsOnly} label={`Only soaks with errors (${totals.soaks - totals.clean})`} />
        }
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {view.tables.map(({ group, rows }) => (
            <GroupTable key={group?.number ?? 0} group={group} rows={rows} restLabel={props.restLabel ?? 'Other players'} single={view.tables.length === 1 && group === null} night={allNights} />
          ))}
        </div>
      </Card>

      <Card title="Timeline" actions={<Pill size="sm">{shown.length} of {view.soaks.length}</Pill>} subtitle={deathLimitText(scope)}>
        {shown.length === 0 ? (
          <Note tone="good">No soak with errors.</Note>
        ) : (
          <div className="space-y-2">
            {shown.map((item, i) => (
              <SoakCard key={itemKey(item, i)} item={item} night={allNights} />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function GroupTitle(props: { group: SoakGroup | null; restLabel: string; single: boolean; count: number }) {
  const { group } = props
  const label = group ? group.label : props.single ? 'All players' : props.restLabel
  return (
    <span className="inline-flex items-center gap-2">
      {label}
      <Pill size="sm">{props.count}</Pill>
    </span>
  )
}

function GroupTable(props: { group: SoakGroup | null; rows: SoakPlayerRow[]; restLabel: string; single: boolean; night: boolean }) {
  const missed = props.rows.reduce((s, r) => s + r.missed, 0)
  const wrong = props.rows.reduce((s, r) => s + r.wrong, 0)
  const columns: Column<SoakPlayerRow>[] = [
    {
      key: 'player',
      header: 'Player',
      sortValue: (r) => r.name,
      sortFirst: 'asc',
      render: (r) => (
        <span className="inline-flex items-center gap-1.5">
          <NameChip name={r.name} playerClass={r.playerClass} />
          {r.exempt > 0 && <Pill size="sm" tone="info">{r.exempt}× boss tank</Pill>}
        </span>
      ),
    },
    { key: 'correct', header: 'Right', align: 'right', sortValue: (r) => r.correct, render: (r) => <span className="text-good">{r.correct}</span> },
    { key: 'missed', header: 'Missed', align: 'right', sortValue: (r) => r.missed, render: (r) => <Count value={r.missed} tone="bad" /> },
    {
      key: 'wrong',
      header: 'Wrong',
      align: 'right',
      sortValue: (r) => r.wrong,
      render: (r) => (
        <span>
          <Count value={r.wrong} tone="warn" />
          {r.double > 0 && <span className="text-bad"> ({r.double}× double)</span>}
        </span>
      ),
    },
    {
      key: 'dead',
      header: 'Dead',
      align: 'right',
      hint: 'Already dead when their group was up. Not a fail, and left out of the rate.',
      sortValue: (r) => r.dead,
      render: (r) => <Count value={r.dead} />,
    },
    { key: 'rate', header: 'Rate', align: 'right', sortValue: (r) => r.rate, render: (r) => <span className={rateTextClass(r.rate)}>{r.rate}%</span> },
  ]
  return (
    <Card
      title={<GroupTitle group={props.group} restLabel={props.restLabel} single={props.single} count={props.rows.length} />}
      padded={false}
      actions={
        <span className="flex gap-1">
          <Pill size="sm" tone={goodWhenZero(missed, 'bad')}>{missed} missed</Pill>
          <Pill size="sm" tone={wrong > 0 ? 'warn' : 'neutral'}>{wrong} wrong</Pill>
        </span>
      }
    >
      <DataTable
        dense
        columns={columns}
        rows={props.rows}
        rowKey={(r) => r.name}
        canExpand={(r) => r.incidents.length > 0}
        renderDetail={(r) => (
          <div className="space-y-1.5 px-2 py-2">
            {r.incidents.map((incident, i) => (
              <MomentLine
                key={itemKey(incident.item, i)}
                report={incident.item.report}
                moment={incident.item.record}
                night={props.night}
                label={`Pull ${incident.item.record.pull} · soak #${incident.item.record.soak}`}
                eventsHref={auraLink(incident.item.report, incident.item.record.pull, incident.item.record.t, SPELL.soulConstrictor)}
                replayHref={replayLink(incident.item.report, incident.item.record.pull, incident.item.record.t)}
              >
                {incident.kind === 'missed' && <Pill size="sm" tone="bad">missed · {expectedGroupLabel(incident.item)}</Pill>}
                {incident.kind === 'wrong' && (
                  <Pill size="sm" tone={incident.double ? 'bad' : 'warn'}>
                    {incident.double ? 'double soak' : 'wrong group'} · {expectedGroupLabel(incident.item)} was up
                  </Pill>
                )}
                {incident.kind === 'dead' && <Pill size="sm">already dead, not a fail</Pill>}
              </MomentLine>
            ))}
          </div>
        )}
        empty={<div className="px-3 py-2 text-xs text-good">Nothing in this group.</div>}
      />
    </Card>
  )
}

const rateTextClass = (rate: number) => (rate >= 100 ? 'text-good' : rate >= 80 ? 'text-warn' : 'text-bad')

function SoakCard(props: { item: FromNight<SoakRecord>; night: boolean }) {
  const { report, record } = props.item
  const chips = (ids: number[]) =>
    ids.map((id) => <NameChip key={id} name={playerName(report, id)} playerClass={classIn(report, id)} />)
  return (
    <div className={cx('space-y-1.5 rounded-md border-l-2 pl-2', record.clean ? 'border-transparent' : toneEdge.bad)}>
      <MomentLine
        report={report}
        moment={record}
        night={props.night}
        eventsHref={auraLink(report, record.pull, record.t, SPELL.soulConstrictor)}
        replayHref={replayLink(report, record.pull, record.t)}
      >
        {record.phase === 'intermission' && <Pill size="sm">round {record.round}</Pill>}
        <Pill size="sm">soak #{record.soak}</Pill>
        <Pill size="sm" tone="info">{record.phase === 'p1' ? 'P1' : 'Shattering'}</Pill>
        <span className="text-ink-muted">{expectedGroupLabel(props.item)}</span>
        <span className="tabular-nums text-ink-muted">
          ({record.soakers.length} soaked · {record.correct.length} right)
        </span>
        {record.clean ? <Pill size="sm" tone="good">clean</Pill> : <Pill size="sm" tone="bad">errors</Pill>}
      </MomentLine>
      {record.missed.length > 0 && (
        <Line label="Missed" tone="bad">
          {chips(record.missed)}
        </Line>
      )}
      {record.wrong.length > 0 && (
        <Line label="Wrong" tone="warn">
          {record.wrong.map((w) => (
            <span key={w.player} className={cx('inline-flex items-center gap-1', w.double && 'text-bad')}>
              <NameChip name={playerName(report, w.player)} playerClass={classIn(report, w.player)} />
              {w.double && <span className="text-xs">double</span>}
            </span>
          ))}
        </Line>
      )}
      {record.exemptTank !== null && (
        <Line label="Boss tank, sat out" tone="info">
          {chips([record.exemptTank])}
        </Line>
      )}
      {record.deadExpected.length > 0 && (
        <Line label="Already dead" tone="neutral">
          {chips(record.deadExpected)}
        </Line>
      )}
    </div>
  )
}

function Line(props: { label: string; tone: Tone; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pl-2 text-xs">
      <Pill size="sm" tone={props.tone}>
        {props.label}
      </Pill>
      {props.children}
    </div>
  )
}

function GroupPreview(props: { groups: SoakGroup[]; reports: readonly Report[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {props.groups.map((group) => (
        <Card key={group.number} title={group.label}>
          <div className="flex flex-wrap gap-2 text-sm">
            {group.members.length === 0 ? (
              <span className="text-xs text-ink-faint">nobody yet</span>
            ) : (
              group.members.map((name) => <NameChip key={name} name={name} playerClass={classOfName(props.reports, name)} />)
            )}
          </div>
        </Card>
      ))}
    </div>
  )
}
