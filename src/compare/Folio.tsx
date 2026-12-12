/** Omnium Folio card on Casts & buffs (spec compare.md 11.4, 7.12). */
import type { CastLog } from '../contracts/api'
import { Card, Pill, Tooltip } from '../ui'
import type { Comparison } from './logic/analysis'
import { FOLIO_ROWS, readFolio, type FolioPick, type FolioRow } from './logic/folio'
import { GameIcon, SideDot, Wowhead } from './pieces'

/** Shares under 1 % keep two decimals: in raids the rune damage is tiny. */
export function shareText(share: number): string {
  const pct = share * 100
  return `${pct < 1 ? pct.toFixed(2) : pct.toFixed(1)}%`
}

function detailOf(pick: FolioPick): string | null {
  if (pick.damageShare !== null) return `${shareText(pick.damageShare)} of damage${pick.healingShare !== null ? `, ${shareText(pick.healingShare)} of healing` : ''}`
  if (pick.healingShare !== null) return `${shareText(pick.healingShare)} of healing`
  if (pick.procsPerMinute !== null) return `${pick.procsPerMinute.toFixed(1)} procs a minute`
  return null
}

function uniqueLogs(logs: CastLog[]): CastLog[] {
  const seen = new Set<string>()
  return logs.filter((log) => {
    const key = `${log.code}:${log.fightId}:${log.playerId}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function Cell({ row, pulls }: { row: FolioRow; pulls: number }) {
  if (row.status === 'either')
    return (
      <Tooltip content="Neither leaves anything of its own in logs; they only make the other runes stronger.">
        <span className="text-ink-muted">Overload or Residual Energy</span>
      </Tooltip>
    )
  if (row.status === 'notSeen') {
    const why =
      row.id === 'defensive'
        ? row.healingKept
          ? 'Defensive runes only show when they trigger.'
          : 'Defensive runes only show when they trigger, and Self-Mending heals are only kept for healers.'
        : 'Nothing of this row showed up: not picked, or never triggered.'
    return (
      <Tooltip content={why}>
        <span className="text-ink-faint">not seen</span>
      </Tooltip>
    )
  }
  return (
    <span className="flex flex-col gap-0.5">
      {row.picks.map((pick) => {
        const detail = detailOf(pick)
        return (
          <span key={pick.name} className="flex flex-wrap items-center gap-1.5">
            <GameIcon icon={pick.icon} size={16} />
            <Wowhead spell={pick.spellId} className="text-ink">
              {pick.name}
            </Wowhead>
            {pulls > 1 && pick.pulls < pulls && <span className="text-xs text-ink-faint">{`${pick.pulls} of ${pulls} pulls`}</span>}
            {detail && <span className="text-xs text-ink-faint">{detail}</span>}
          </span>
        )
      })}
    </span>
  )
}

export function FolioCard({ comparison, theirName }: { comparison: Comparison; theirName: string }) {
  const mine = readFolio(uniqueLogs(comparison.usable.map((pair) => pair.mine)))
  const theirs = readFolio(uniqueLogs(comparison.usable.map((pair) => pair.theirs)))
  if (!mine.anySeen && !theirs.anySeen) return null
  const differs = (i: number) => {
    const a = mine.rows[i]
    const b = theirs.rows[i]
    if (a.status !== 'seen' || b.status !== 'seen') return a.status !== b.status && a.status !== 'notSeen' && b.status !== 'notSeen'
    return a.picks[0].name !== b.picks[0].name
  }
  return (
    <Card
      title="Omnium Folio"
      subtitle="Logs do not record the picks, so each rune is read from what it did in the compared pulls: its damage, healing or buff."
      padded={false}
    >
      <table className="w-full text-sm">
        <thead className="bg-sunken">
          <tr className="dd-caps text-ink-faint">
            <th className="px-3 py-2 text-left">Row</th>
            <th className="px-3 py-2 text-left">
              <SideDot side="mine" className="mr-1" />
              You
            </th>
            <th className="px-3 py-2 text-left">
              <SideDot side="theirs" className="mr-1" />
              {theirName}
            </th>
          </tr>
        </thead>
        <tbody>
          {FOLIO_ROWS.map((def, i) => (
            <tr key={def.id} className="border-t border-line align-top">
              <td className="px-3 py-1.5 text-ink-muted">
                <span className="flex flex-wrap items-center gap-1.5">
                  {def.label}
                  {differs(i) && (
                    <Pill size="sm" tone="info">
                      differs
                    </Pill>
                  )}
                </span>
              </td>
              <td className="px-3 py-1.5">
                <Cell row={mine.rows[i]} pulls={mine.pulls} />
              </td>
              <td className="px-3 py-1.5">
                <Cell row={theirs.rows[i]} pulls={theirs.pulls} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-3 py-2 text-xs text-ink-faint">
        Rune of Empowerment leaves nothing in logs. Damage dealers got fewer rune procs than tanks and healers until the hotfix of 8 December 2026.
      </p>
    </Card>
  )
}
