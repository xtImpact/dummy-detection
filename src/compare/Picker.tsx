/** The picker card shared by the three Compare views (spec compare.md 11.1). */
import { RefreshCw, Users } from 'lucide-react'
import type { RosterPlayer } from '../contracts/api'
import { nightDate } from '../app/pieces'
import { Button, Card, EmptyState, LoadingLine, Note, PlayerName, ToggleChip, cx } from '../ui'
import { daysKept, minSec } from './logic/format'
import { spaced } from './logic/specs'
import type { CompareSetup } from './setup'
import { chooseLog, chooseOpponent, choosePlayer, choosePull } from './store'

const selectClass =
  'h-8 rounded-md border border-line bg-raised px-2 text-sm text-ink outline-none focus:border-line-strong'

const ROLE_ROWS: { role: RosterPlayer['role']; label: string }[] = [
  { role: 'tank', label: 'Tanks' },
  { role: 'healer', label: 'Healers' },
  { role: 'dps', label: 'Damage' },
]

const byClassThenName = (a: RosterPlayer, b: RosterPlayer) => a.class.localeCompare(b.class) || a.name.localeCompare(b.name)

function shortDay(epoch: number): string {
  return new Date(epoch).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function titleOf(setup: CompareSetup): string {
  const { me, reference, topList } = setup
  if (!me) return 'Pick a player to compare'
  if (reference?.kind === 'mate') return `${me.name} next to ${reference.player.name}`
  const n = topList.data?.entries.length
  return n ? `${me.name} against the top ${n}` : `${me.name} against the top list`
}

export function Picker({ setup }: { setup: CompareSetup }) {
  const { report, pull, longest, roster, me, reference, topList, reports, selection } = setup
  if (!report || !pull)
    return (
      <Card>
        <EmptyState icon={Users} title="No log is open">
          Open a log first; Compare works on the pulls of the log on screen.
        </EmptyState>
      </Card>
    )

  const players = roster.data ?? []
  const mates = me ? players.filter((p) => p.name !== me.name) : []
  const sameSpec = me ? mates.filter((p) => p.class === me.class && p.spec === me.spec) : []
  const others = me ? mates.filter((p) => !(p.class === me.class && p.spec === me.spec)) : []
  const mateName = selection.opponent?.kind === 'mate' ? selection.opponent.name : null

  return (
    <Card title={titleOf(setup)} icon={Users} bodyClassName="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {reports.length > 1 && (
          <select className={selectClass} value={report.log.code} onChange={(e) => chooseLog(e.target.value)} aria-label="Log">
            {reports.map((r) => (
              <option key={r.log.code} value={r.log.code}>
                {nightDate(r)} · {r.log.title}
              </option>
            ))}
          </select>
        )}
        <select className={selectClass} value={pull.fightId} onChange={(e) => choosePull(Number(e.target.value))} aria-label="Pull">
          {report.pulls.map((p) => (
            <option key={p.fightId} value={p.fightId}>
              Pull {p.n} · {minSec(p.endMs - p.startMs)} · {p.kill ? 'kill' : `${p.bossPct.toFixed(1)}%`}
              {p.fightId === longest?.fightId ? ' · longest' : ''}
            </option>
          ))}
        </select>
      </div>

      <LoadingLine active={roster.loading} />
      {roster.error && (
        <Note tone="bad" title="The players of this pull could not be loaded">
          {roster.error}{' '}
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => roster.reload()}>
            Try again
          </Button>
        </Note>
      )}

      {players.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {ROLE_ROWS.map(({ role, label }) => {
            const row = players.filter((p) => p.role === role).sort(byClassThenName)
            if (!row.length) return null
            return (
              <div key={role} className="flex flex-wrap items-center gap-1.5">
                <span className="dd-caps w-16 shrink-0 text-ink-faint">{label}</span>
                {row.map((p) => (
                  <ToggleChip key={p.actorId} on={p.name === me?.name} onToggle={() => choosePlayer(p.name)} title={`${spaced(p.spec)} ${spaced(p.class)}`}>
                    <PlayerName name={p.name} playerClass={p.class} suffix={<span className="text-ink-faint">{spaced(p.spec)}</span>} />
                  </ToggleChip>
                ))}
              </div>
            )
          })}
        </div>
      )}

      {setup.meMissing && (
        <Note tone="warn">{selection.name} did not play in pull {pull.n}. Pick another pull or another player.</Note>
      )}

      {me && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          <span className="dd-caps w-16 shrink-0 text-ink-faint">Against</span>
          <ToggleChip on={reference?.kind === 'top'} onToggle={() => chooseOpponent(null)}>
            Top {topList.data?.entries.length || ''} {spaced(me.spec)}
          </ToggleChip>
          {sameSpec.sort(byClassThenName).map((p) => (
            <ToggleChip key={p.actorId} on={mateName === p.name} onToggle={() => chooseOpponent({ kind: 'mate', name: p.name })}>
              <PlayerName name={p.name} playerClass={p.class} />
            </ToggleChip>
          ))}
          {others.length > 0 && (
            <select
              className={cx(selectClass, others.some((p) => p.name === mateName) && 'border-accent')}
              value={others.some((p) => p.name === mateName) ? (mateName ?? '') : ''}
              onChange={(e) => e.target.value && chooseOpponent({ kind: 'mate', name: e.target.value })}
              aria-label="Another raid member"
            >
              <option value="">Another raid member…</option>
              {ROLE_ROWS.map(({ role, label }) => {
                const group = others.filter((p) => p.role === role).sort(byClassThenName)
                return group.length ? (
                  <optgroup key={role} label={label}>
                    {group.map((p) => (
                      <option key={p.actorId} value={p.name}>
                        {p.name} · {spaced(p.spec)} {spaced(p.class)}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              })}
            </select>
          )}
        </div>
      )}

      {me && reference?.kind === 'top' && <TopListLine setup={setup} />}
    </Card>
  )
}

function TopListLine({ setup }: { setup: CompareSetup }) {
  const { topList, me } = setup
  if (!me) return null
  if (topList.loading) return <LoadingLine />
  if (topList.error)
    return (
      <Note tone="bad" title="The top list could not be loaded">
        {topList.error}{' '}
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => topList.reload()}>
          Try again
        </Button>
      </Note>
    )
  const list = topList.data
  if (!list) return null
  if (!list.entries.length)
    return <Note tone="info">Nobody playing {spaced(me.spec)} {spaced(me.class)} has a Mythic kill of this boss on Warcraft Logs yet.</Note>
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
      <span>
        Warcraft Logs ranking of {spaced(list.spec)} {spaced(list.class)}, Mythic, by {list.metric === 'hps' ? 'healing' : 'damage'} per second.
        Saved {shortDay(list.fetchedAt)}, kept for {daysKept(list.expiresAt, Date.now())} more day{daysKept(list.expiresAt, Date.now()) === 1 ? '' : 's'}.
      </span>
      <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => topList.reload(true)}>
        Load it again
      </Button>
    </div>
  )
}
