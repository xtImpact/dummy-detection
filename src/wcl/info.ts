/** The report-fields answer (spec wcl.md 3.1) → master data and fights of the bundle. */
import type { LogAbility, LogActor, LogFight } from '../contracts/wcl'
import { numberOrNull } from './round'

export interface ReportInfo {
  title: string
  /** epoch ms; 0 when missing */
  startTime: number
  endTime: number
  actors: LogActor[]
  abilities: LogAbility[]
  /** sorted by startTime (stable) */
  fights: LogFight[]
}

type Raw = Record<string, unknown>

const asArray = (value: unknown): Raw[] => (Array.isArray(value) ? (value.filter((x) => x && typeof x === 'object') as Raw[]) : [])
const str = (value: unknown) => (typeof value === 'string' ? value : '')

function actorOf(raw: Raw): LogActor | null {
  const id = numberOrNull(raw.id)
  if (id === null) return null
  const type = str(raw.type)
  return {
    id,
    gameId: numberOrNull(raw.gameID),
    name: str(raw.name),
    type,
    subType: type === 'Player' ? str(raw.subType) : '',
    petOwner: numberOrNull(raw.petOwner),
  }
}

function abilityOf(raw: Raw): LogAbility | null {
  const gameId = numberOrNull(raw.gameID)
  if (gameId === null) return null
  return { gameId, name: str(raw.name), school: numberOrNull(raw.type) }
}

function fightOf(raw: Raw): LogFight | null {
  const id = numberOrNull(raw.id)
  const startTime = numberOrNull(raw.startTime)
  const endTime = numberOrNull(raw.endTime)
  if (id === null || startTime === null || endTime === null) return null
  const transitions = asArray(raw.phaseTransitions)
    .map((entry) => ({ id: numberOrNull(entry.id), startTime: numberOrNull(entry.startTime) }))
    .filter((entry): entry is { id: number; startTime: number } => entry.id !== null && entry.startTime !== null)
    .sort((a, b) => a.startTime - b.startTime || a.id - b.id)
  return {
    id,
    name: str(raw.name),
    startTime,
    endTime,
    kill: raw.kill === true,
    bossPercentage: numberOrNull(raw.bossPercentage),
    fightPercentage: numberOrNull(raw.fightPercentage),
    friendlyPlayers: Array.isArray(raw.friendlyPlayers)
      ? raw.friendlyPlayers.map(numberOrNull).filter((x): x is number => x !== null)
      : null,
    phaseTransitions: transitions,
    wipeCalledTime: numberOrNull(raw.wipeCalledTime),
  }
}

/** Fights by startTime; equal starts keep WCL's order. */
export function sortFights<T extends { startTime: number }>(fights: T[]): T[] {
  return fights
    .map((fight, index) => ({ fight, index }))
    .sort((a, b) => a.fight.startTime - b.fight.startTime || a.index - b.index)
    .map(({ fight }) => fight)
}

export function parseReportInfo(code: string, raw: unknown): ReportInfo {
  const report = (raw ?? {}) as Raw
  const masterData = (report.masterData ?? {}) as Raw
  return {
    title: str(report.title) || code,
    startTime: numberOrNull(report.startTime) ?? 0,
    endTime: numberOrNull(report.endTime) ?? 0,
    actors: asArray(masterData.actors).map(actorOf).filter((x): x is LogActor => x !== null),
    abilities: asArray(masterData.abilities).map(abilityOf).filter((x): x is LogAbility => x !== null),
    fights: sortFights(asArray(report.fights).map(fightOf).filter((x): x is LogFight => x !== null)),
  }
}
