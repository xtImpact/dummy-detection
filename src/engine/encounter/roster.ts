/** Name, class and ownership questions of one log (spec encounter.md 4.2, 6.4). */
import type { Roster } from '../../contracts/encounter'
import type { LogActor } from '../../contracts/wcl'

export function buildRoster(actors: readonly LogActor[]): Roster {
  const byId = new Map<number, LogActor>()
  for (const a of actors) if (!byId.has(a.id)) byId.set(a.id, a)
  const playerIds = [...byId.values()].filter((a) => a.type === 'Player').map((a) => a.id).sort((a, b) => a - b)
  const npcByGame = new Map<number, LogActor>()
  for (const a of [...byId.values()].sort((x, y) => x.id - y.id)) {
    if (a.gameId != null && !npcByGame.has(a.gameId)) npcByGame.set(a.gameId, a)
  }

  const actor = (id: number | null | undefined) => (id == null ? undefined : byId.get(id))
  const isPlayer = (id: number | null | undefined) => actor(id)?.type === 'Player'
  const name = (id: number | null | undefined) => actor(id)?.name ?? ''
  const compareByName = (a: number, b: number) => name(a).localeCompare(name(b))

  return {
    playerIds,
    isPlayer,
    actor,
    name,
    classOf: (id) => (isPlayer(id) ? actor(id)!.subType ?? '' : ''),
    ownerOf(id) {
      if (isPlayer(id)) return id as number
      const owner = actor(id)?.petOwner
      return owner != null && isPlayer(owner) ? owner : null
    },
    npcByGameId: (gameId) => npcByGame.get(gameId),
    gameIdOf: (id) => actor(id)?.gameId ?? null,
    isNamed: (id, names) => {
      const a = actor(id)
      return a !== undefined && names.includes(a.name)
    },
    compareByName,
    sortedByName: (ids) => [...ids].sort(compareByName),
  }
}
