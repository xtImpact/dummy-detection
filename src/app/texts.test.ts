import { describe, expect, it } from 'vitest'
import { archiveLine, bestResultText, DAY_MS, displayName, isoDate, lastPullText, longNightDate, sinceLastPullMs, timeSinceText } from './texts'

const NOW = Date.UTC(2026, 11, 9, 12, 0, 0)

describe('archive line', () => {
  it('says kept when pinned or without an expiry', () => {
    expect(archiveLine({ pinned: true, expiresAt: NOW + 3 * DAY_MS }, NOW)).toEqual({ text: 'Kept', kept: true })
    expect(archiveLine({ pinned: false, expiresAt: null }, NOW)).toEqual({ text: 'Kept', kept: true })
  })

  it('counts days up, and says within a day at one day or less', () => {
    expect(archiveLine({ pinned: false, expiresAt: NOW + 30 * DAY_MS }, NOW).text).toBe('Removed in 30 days')
    expect(archiveLine({ pinned: false, expiresAt: NOW + DAY_MS + 1 }, NOW).text).toBe('Removed in 2 days')
    expect(archiveLine({ pinned: false, expiresAt: NOW + DAY_MS }, NOW).text).toBe('Removed within a day')
    expect(archiveLine({ pinned: false, expiresAt: NOW + 60_000 }, NOW).text).toBe('Removed within a day')
    expect(archiveLine({ pinned: false, expiresAt: NOW - 60_000 }, NOW).kept).toBe(false)
  })
})

describe('time since', () => {
  const min = 60_000
  it('follows the steps of spec 1.3', () => {
    expect(timeSinceText(Number.NaN)).toBe('–')
    expect(timeSinceText(-5)).toBe('–')
    expect(timeSinceText(59_999)).toBe('just now')
    expect(timeSinceText(12.4 * min)).toBe('12 min ago')
    expect(timeSinceText(59.4 * min)).toBe('59 min ago')
    expect(timeSinceText(60 * min)).toBe('1 h ago')
    expect(timeSinceText(185 * min)).toBe('3 h 5 min ago')
    expect(timeSinceText(119.8 * min)).toBe('2 h ago')
    expect(timeSinceText(24 * 60 * min)).toBe('1 day ago')
    expect(timeSinceText(3.5 * 24 * 60 * min)).toBe('3 days ago')
  })

  it('measures from the last pull end, else the report start', () => {
    expect(sinceLastPullMs({ lastPullEndedAt: NOW - 5000, startedAt: NOW - 90_000 }, NOW)).toBe(5000)
    expect(sinceLastPullMs({ lastPullEndedAt: 0, startedAt: NOW - 90_000 }, NOW)).toBe(90_000)
    expect(sinceLastPullMs({ lastPullEndedAt: 0, startedAt: 0 }, NOW)).toBeNaN()
  })
})

describe('home best result', () => {
  it('is Kill, else the lowest boss %, else nothing', () => {
    expect(bestResultText({ pulls: 12, kills: 1, bestPct: 0 })).toBe('Kill')
    expect(bestResultText({ pulls: 12, kills: 0, bestPct: 41.25 })).toBe('best 41.3%')
    expect(bestResultText({ pulls: 0, kills: 0, bestPct: null })).toBeNull()
  })
})

describe('dates and names', () => {
  it('writes British long dates and ISO dates in UTC', () => {
    expect(longNightDate(Date.UTC(2026, 11, 8, 19))).toBe('Tue 8 Dec 2026')
    expect(isoDate(Date.UTC(2026, 11, 8, 23, 59))).toBe('2026-12-08')
  })

  it('names a log by title, else code', () => {
    expect(displayName({ title: 'Tuesday raid', code: 'abc' })).toBe('Tuesday raid')
    expect(displayName({ title: '  ', code: 'abc' })).toBe('abc')
  })

  it('describes the last pull', () => {
    expect(lastPullText({ lastPull: null })).toBe('No pull yet')
    expect(lastPullText({ lastPull: { fightId: 9, n: 12, bossPct: 0, kill: true } })).toBe('Pull 12 · kill')
    expect(lastPullText({ lastPull: { fightId: 9, n: 12, bossPct: 43.14, kill: false } })).toBe('Pull 12 · 43.1%')
  })
})
