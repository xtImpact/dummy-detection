import { describe, expect, it } from 'vitest'
import { fixtureReport } from './index'
import { ev, makeBundle } from './bundle'

describe('fixture report', () => {
  const players = new Set(fixtureReport.roster.map((p) => p.id))
  const pulls = new Map(fixtureReport.pulls.map((p) => [p.n, p]))

  it('refers only to known players and pulls', () => {
    for (const pull of fixtureReport.pulls) {
      for (const id of [...pull.playerIds, ...pull.tankIds]) expect(players.has(id)).toBe(true)
      expect(pull.phases[0].bossPct).toBeNull()
      expect(pull.phases[0].startMs).toBe(pull.startMs)
    }
    const moments = [
      ...fixtureReport.survival.checks.map((c) => ({ ...c, who: c.player })),
      ...fixtureReport.healing.emergencies.map((e) => ({ ...e, who: e.victim })),
      ...fixtureReport.healing.tankHits.map((h) => ({ ...h, who: h.tank })),
    ]
    for (const record of moments) {
      const pull = pulls.get(record.pull)
      expect(pull).toBeDefined()
      expect(pull!.playerIds).toContain(record.who)
      expect(record.t).toBeLessThanOrEqual(pull!.endMs - pull!.startMs)
    }
  })

  it('merges fixtures/mechanics/<id>.ts under report.mechanics', () => {
    expect(typeof fixtureReport.mechanics).toBe('object')
  })
})

describe('makeBundle', () => {
  it('fills in a complete LogBundle', () => {
    const bundle = makeBundle({
      players: [{ id: 1, name: 'A', class: 'Mage' }],
      npcs: [{ id: 50, gameId: 257758, name: "Ula'tek" }],
      fights: [{ id: 2, start: 5000, end: 9000 }, { id: 1, start: 0, end: 4000, phases: [[1, 0], [2, 3000]] }],
      streams: { bossRequested: [ev('cast', 100, 1, { sourceID: 50, abilityGameID: 1299010 })] },
      healers: { 1: 'Holy' },
    })
    expect(bundle.fights.map((f) => f.id)).toEqual([1, 2])
    expect(bundle.fights[1].phaseTransitions).toEqual([{ id: 1, startTime: 5000 }])
    expect(bundle.healers).toHaveLength(2)
    expect(bundle.streams.deaths).toEqual([])
    expect(bundle.streams.bossRequested[0].fight).toBe(1)
  })
})
