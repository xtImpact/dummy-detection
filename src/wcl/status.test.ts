import { describe, expect, it } from 'vitest'
import type { WclTransport } from '../contracts/wcl'
import { clientOver } from './client'
import { fetchStatus, isoSeconds, liveness, statusOf, statusQuery } from './status'

const MIN = 60_000

describe('status (spec wcl.md 5.1)', () => {
  const report = {
    title: 'Raid night',
    startTime: 1_000_000_000_000,
    endTime: 1_000_000_900_000,
    fights: [
      { id: 12, startTime: 500_000, endTime: 600_000, bossPercentage: 33.35, fightPercentage: 40, kill: false },
      { id: 4, startTime: 100_000, endTime: 200_000, bossPercentage: null, fightPercentage: 71.45, kill: false },
    ],
  }

  it('derives pull count, last pull, version and last pull end', () => {
    const now = 1_000_000_600_000 + 10 * MIN + 1234
    const status = statusOf('AbCdEfGhIjKl', report, now)
    expect(status).toMatchObject({
      code: 'AbCdEfGhIjKl',
      title: 'Raid night',
      startedAt: 1_000_000_000_000,
      pulls: 2,
      lastPull: { fightId: 12, n: 2, bossPct: 33.4, kill: false },
      lastPullEndedAt: 1_000_000_600_000,
      version: '2:12:600000',
      minutesSince: 10,
    })
    expect(status.checkedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
  })

  it('without fights: report end, no last pull', () => {
    const status = statusOf('AbCdEfGhIjKl', { ...report, fights: [] }, 1_000_000_900_000)
    expect(status).toMatchObject({ pulls: 0, lastPull: null, lastPullEndedAt: 1_000_000_900_000, version: '0::' })
  })

  it('9999 minutes without a reference time', () => {
    const status = statusOf('AbCdEfGhIjKl', { title: '', startTime: 0, endTime: 0, fights: [] }, Date.UTC(2026, 11, 9))
    expect(status).toMatchObject({ title: 'AbCdEfGhIjKl', minutesSince: 9999, live: false })
  })

  it('asks once, never through the store, and says not found for a null report', async () => {
    const queries: string[] = []
    const transport: WclTransport = {
      async graphql<T>(query: string) {
        queries.push(query)
        return { reportData: { report: queries.length === 1 ? report : null } } as T
      },
    }
    const store = { get: async () => { throw new Error('store used') }, put: () => { throw new Error('store used') } }
    const client = clientOver(transport, store)
    expect((await fetchStatus(client, 'AbCdEfGhIjKl', 3492, 1_000_000_700_000)).pulls).toBe(2)
    await expect(fetchStatus(client, 'AbCdEfGhIjKl', 3492, 0)).rejects.toThrow(/not found or is private/)
    expect(queries[0]).toBe(statusQuery('AbCdEfGhIjKl', 3492))
    expect(queries[0]).toContain('fights(encounterID: 3492, difficulty: 5)')
  })
})

describe('live (spec wcl.md 5.2)', () => {
  const noonUtc = Date.UTC(2026, 11, 9, 12, 0, 0)

  it('45.0 minutes is still live, 45.1 is not', () => {
    expect(liveness(noonUtc, noonUtc + 45 * MIN)).toEqual({ live: true, minutesSince: 45 })
    expect(liveness(noonUtc, noonUtc + 45 * MIN + 2_999)).toEqual({ live: true, minutesSince: 45 })
    expect(liveness(noonUtc, noonUtc + 45 * MIN + 3_000)).toEqual({ live: false, minutesSince: 45.1 })
  })

  it('never below 0 minutes', () => {
    expect(liveness(noonUtc, noonUtc - 5 * MIN)).toEqual({ live: true, minutesSince: 0 })
  })

  it('same day by the Berlin date counts across UTC midnight', () => {
    // 23:40 UTC on 9 Dec = 00:40 on 10 Dec in Berlin; 00:10 UTC on 10 Dec = 01:10 in Berlin:
    // the UTC dates differ, the Berlin dates match
    expect(liveness(Date.UTC(2026, 11, 9, 23, 40), Date.UTC(2026, 11, 10, 0, 10))).toEqual({ live: true, minutesSince: 30 })
    // 22:50 UTC (23:50 Berlin) → 23:20 UTC (00:20 Berlin next day): the UTC dates match
    expect(liveness(Date.UTC(2026, 11, 9, 22, 50), Date.UTC(2026, 11, 9, 23, 20)).live).toBe(true)
  })

  it('in summer Berlin is UTC+2', () => {
    // 23:50 UTC 9 Jul (01:50 Berlin 10 Jul) → 00:20 UTC 10 Jul (02:20 Berlin): only the Berlin dates match
    expect(liveness(Date.UTC(2026, 6, 9, 23, 50), Date.UTC(2026, 6, 10, 0, 20)).live).toBe(true)
  })

  it('a reference on another day in both calendars is not live', () => {
    const status = liveness(Date.UTC(2026, 11, 8, 23, 50), Date.UTC(2026, 11, 10, 0, 20))
    expect(status.live).toBe(false)
    expect(status.minutesSince).toBe(1470)
  })

  it('whole-second ISO time', () => {
    expect(isoSeconds(Date.UTC(2026, 11, 9, 20, 15, 3, 987))).toBe('2026-12-09T20:15:03Z')
  })
})
