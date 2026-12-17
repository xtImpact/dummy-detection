/** Omnium Folio card on the Talents tab (spec compare.md 11.2, 7.12). */
import type { CastLog } from '../contracts/api'
import { Card, LoadingLine, Pill, Tooltip, formatPercent } from '../ui'
import { compareUrl, useCompare } from './api'
import { FOLIO_ROWS, readFolio, type FolioPick, type FolioRow } from './logic/folio'
import { GameIcon, SideDot, Wowhead } from './pieces'
import type { CompareSetup } from './setup'

/** Shares under 1 % keep two decimals: in raids the rune damage is tiny. */
export function shareText(share: number): string {
  const pct = share * 100
  return formatPercent(pct, pct < 1 ? 2 : 1)
}

function detailOf(pick: FolioPick): string | null {
  if (pick.damageShare !== null) return `${shareText(pick.damageShare)} of damage${pick.healingShare !== null ? `, ${shareText(pick.healingShare)} of healing` : ''}`
  if (pick.healingShare !== null) return `${shareText(pick.healingShare)} of healing`
  if (pick.procsPerMinute !== null) return `${pick.procsPerMinute.toFixed(1)} procs a minute`
  return null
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

/** The Folio of the selected pull on the Talents tab: mine, and the raid member's or the chosen top player's when there is one. */
export function TalentsFolio({ setup }: { setup: CompareSetup }) {
  const { me, report, pull, mate, reference } = setup
  const entry = reference?.kind === 'top' ? reference.entry : null
  const mineUrl = me && report && pull ? compareUrl('castlog', { code: report.log.code, fight: pull.fightId, name: me.name, server: me.server, role: me.role }) : null
  const theirUrl =
    me && report && pull
      ? mate
        ? compareUrl('castlog', { code: report.log.code, fight: pull.fightId, name: mate.name, server: mate.server, role: mate.role })
        : entry
          ? compareUrl('castlog', { code: entry.code, fight: entry.fightId, name: entry.name, server: entry.server, role: me.role })
          : null
      : null
  const mine = useCompare<'castlog'>(mineUrl)
  const theirs = useCompare<'castlog'>(theirUrl)
  if (!mineUrl) return null
  if (mine.loading || (theirUrl && theirs.loading)) return <LoadingLine active />
  if (!mine.data) return null
  const theirName = mate?.name ?? entry?.name ?? null
  return <FolioCard mine={[mine.data]} theirs={theirUrl && theirs.data ? [theirs.data] : null} theirName={theirName} />
}

/** One column per player; `theirs` null shows only mine. */
export function FolioCard(props: { mine: CastLog[]; theirs: CastLog[] | null; theirName: string | null }) {
  const mine = readFolio(props.mine)
  const theirs = props.theirs ? readFolio(props.theirs) : null
  if (!mine.anySeen && !theirs?.anySeen) return null
  const differs = (i: number) => {
    if (!theirs) return false
    const a = mine.rows[i]
    const b = theirs.rows[i]
    if (a.status !== 'seen' || b.status !== 'seen') return a.status !== b.status && a.status !== 'notSeen' && b.status !== 'notSeen'
    return a.picks[0].name !== b.picks[0].name
  }
  return (
    <Card
      title="Omnium Folio"
      subtitle={`Logs do not record the picks, so each rune is read from what it did in this pull: its damage, healing or buff.${theirs ? '' : ' Pick a raid member or a top player to see theirs next to yours.'}`}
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
            {theirs && (
              <th className="px-3 py-2 text-left">
                <SideDot side="theirs" className="mr-1" />
                {props.theirName}
              </th>
            )}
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
              {theirs && (
                <td className="px-3 py-1.5">
                  <Cell row={theirs.rows[i]} pulls={theirs.pulls} />
                </td>
              )}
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
