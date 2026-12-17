/** Small pieces the generic and boss panels share: count cells, group titles, player cells. */
import type { ReactNode } from 'react'
import { PlayerLabel, playerOf } from '../app/pieces'
import { Note, PlayerName, cx, toneText, type Column, type Tone } from '../ui'
import type { PlayerGroup, PlayerRef } from './records'

/** A count in a table: `3×` in the column's tone above 0, a dim 0 otherwise. */
export function Count(props: { value: number; tone?: Tone }) {
  if (props.value <= 0) return <span className="text-ink-faint">0</span>
  return <span className={cx('font-medium', toneText[props.tone ?? 'neutral'])}>{props.value}×</span>
}

/** The player of a row, by the night it was first seen in. */
export function PlayerCell(props: { who: PlayerRef; suffix?: ReactNode }) {
  return <PlayerLabel report={props.who.report} id={props.who.player} suffix={props.suffix} />
}

/** The name a player row sorts by. */
export function playerSortName(who: PlayerRef): string {
  return playerOf(who.report, who.player)?.name ?? ''
}

/** The usual "Player" column: the player cell, sorted by name (A first). */
export function playerColumn<Row extends PlayerRef>(header: ReactNode = 'Player'): Column<Row> {
  return { key: 'player', header, render: (row) => <PlayerCell who={row} />, sortValue: playerSortName, sortFirst: 'asc' }
}

/** Title of a group table: the tank's name in its class colour, else the group's label. */
export function GroupTitle(props: { group: PlayerGroup | null; restLabel?: string }) {
  const { group } = props
  if (!group) return <>{props.restLabel ?? 'No group'}</>
  if (!group.tank) return <>{group.label}</>
  const tank = playerOf(group.tank.report, group.tank.player)
  return (
    <span className="inline-flex items-center gap-1.5">
      <PlayerName name={tank?.name ?? group.tank.key} playerClass={tank?.class} />
      <span className="text-ink-muted">side</span>
    </span>
  )
}

/** The note an empty group table shows. */
export function EmptyGroupNote(props: { children: ReactNode; good?: boolean }) {
  return (
    <Note tone={props.good === false ? 'neutral' : 'good'} icon={null}>
      {props.children}
    </Note>
  )
}

/** Two columns of cards from two cards on. */
export function CardColumns(props: { count: number; children: ReactNode }) {
  return <div className={cx('grid gap-3', props.count >= 2 && 'lg:grid-cols-2')}>{props.children}</div>
}
