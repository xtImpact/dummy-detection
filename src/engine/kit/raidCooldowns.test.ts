import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../fixtures/bundle'
import type { AskReport, WindowEventsRequest, WclEvent } from '../../contracts/wcl'
import { buildEncounter } from '../encounter'
import { testBoss } from '../test/testBoss'
import { RAID_COOLDOWN_IDS, raidCooldownsMechanic } from './raidCooldowns'

const TRANQ = 740
const AMZ = 51052

describe('raid cooldown casts', () => {
  const encounter = buildEncounter(
    makeBundle({
      players: [
        { id: 1, name: 'Alpha', class: 'Druid' },
        { id: 2, name: 'Bravo', class: 'DeathKnight' },
      ],
      npcs: [{ id: 50, gameId: 1, name: 'Boss' }],
      fights: [
        { id: 1, start: 0, end: 100_000 },
        { id: 2, start: 200_000, end: 300_000 },
      ],
      // Bravo dies 50 s into pull 2 and is back (a cast) 20 s later
      streams: { deaths: [ev('death', 250_000, 2, { targetID: 2 })], bossRequested: [ev('cast', 270_000, 2, { sourceID: 2 })] },
    }),
    testBoss(),
  )
  const asked: WindowEventsRequest[] = []
  const answers: WclEvent[][] = [
    [
      ev('cast', 30_000, 1, { sourceID: 1, abilityGameID: TRANQ }),
      ev('cast', 30_000, 1, { sourceID: 1, abilityGameID: TRANQ }), // the same cast twice
      ev('cast', 10_000, 1, { sourceID: 2, abilityGameID: AMZ }),
      ev('cast', 12_000, 1, { sourceID: 50, abilityGameID: TRANQ }), // not a player
      ev('cast', 13_000, 1, { sourceID: 1, abilityGameID: 8936 }), // not a raid cooldown
    ],
    [ev('cast', 205_000, 2, { sourceID: 2, abilityGameID: AMZ })],
  ]
  const ask: AskReport = {
    tables: async () => [],
    events: async (requests) => {
      asked.push(...requests)
      return answers
    },
  }

  it('asks for the casts of each whole pull', async () => {
    await raidCooldownsMechanic('cds').fetchExtra!(encounter, ask)
    expect(asked).toEqual([
      { fightId: 1, startTime: 0, endTime: 100_000, dataType: 'Casts', filter: { types: ['cast'], abilityIds: [...RAID_COOLDOWN_IDS] } },
      { fightId: 2, startTime: 200_000, endTime: 300_000, dataType: 'Casts', filter: { types: ['cast'], abilityIds: [...RAID_COOLDOWN_IDS] } },
    ])
  })

  it('keeps player casts of known cooldowns once, in time order, with the deaths', () => {
    const result = raidCooldownsMechanic('cds').analyze(encounter, answers)
    expect(result).toEqual([
      {
        pull: 1, t: 0, deathsBefore: 0, deaths: [],
        casts: [{ player: 2, spellId: AMZ, t: 10_000 }, { player: 1, spellId: TRANQ, t: 30_000 }],
      },
      {
        pull: 2, t: 0, deathsBefore: 0, deaths: [{ player: 2, t: 50_000, back: 70_000 }],
        casts: [{ player: 2, spellId: AMZ, t: 5000 }],
      },
    ])
  })
})
