import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../../fixtures/bundle'
import { buildEncounter } from '../../../engine/encounter'
import { SPELL } from '../definition'
import { ulatek } from './index'
import { analyzeWaves } from './waves'

const BOSS = 50

describe('Caustic Waves hits', () => {
  it('records every direct hit on a player and whether it broke an egg', () => {
    const wave = (t: number, target: number, fields = {}) =>
      ev('damage', t, 1, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.causticWaves, amount: 300_000, ...fields })
    const shell = (type: string, t: number, target: number) =>
      ev(type, t, 1, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.noxiousShell })
    const bundle = makeBundle({
      players: [
        { id: 1, name: 'Ash', class: 'Mage' },
        { id: 2, name: 'Birch', class: 'Rogue' },
      ],
      npcs: [{ id: BOSS, gameId: 257758, name: "Ula'tek" }],
      pets: [{ id: 9, name: 'Imp', owner: 1 }],
      fights: [{ id: 1, start: 0, end: 200_000, phases: [[1, 0], [2, 100_000]] }],
      streams: {
        bossRequested: [
          shell('applydebuff', 5000, 1),
          shell('removedebuff', 20_000, 1),
          wave(20_030, 1),
          wave(20_040, 1, { overkill: 12 }),
          wave(30_000, 2, { tick: true }),
          wave(30_000, 9),
          wave(150_000, 2),
        ],
        deaths: [ev('death', 20_040, 1, { targetID: 1, killerID: BOSS, killingAbilityGameID: SPELL.causticWaves })],
      },
    })
    const hits = analyzeWaves(buildEncounter(bundle, ulatek))
    expect(hits.map((h) => [h.player, h.t, h.brokeEgg, h.lethal, h.overkill])).toEqual([
      [1, 20_030, true, true, 0],
      [1, 20_040, false, true, 12],
      [2, 150_000, false, false, 0],
    ])
    expect(hits[0].deathsBefore).toBe(0)
  })
})
