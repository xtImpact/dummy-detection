import { describe, expect, it } from 'vitest'
import { sampleReport } from '../../fixtures/index'
import {
  abilityHitsLink,
  addDamageLink,
  auraLink,
  playerHitsLink,
  pullLink,
  raidDamageLink,
  replayLink,
  wentOffLink,
} from './links'
import { parseReportCode } from './api'

// pull 2 of the sample report: fight 5, log time 200 000 … 466 000
const BASE = 'https://www.warcraftlogs.com/reports/FixtureLog000001?fight=5'
const report = sampleReport

describe('links to Warcraft Logs', () => {
  it('pull', () => {
    expect(pullLink(report, 2)).toBe(BASE)
    expect(pullLink(report, 99)).toBeUndefined()
  })

  it('player hits ± 3 s, clamped to the pull', () => {
    expect(playerHitsLink(report, 2, 10_000, 6)).toBe(`${BASE}&type=damage-taken&view=events&source=6&start=207000&end=213000`)
    expect(playerHitsLink(report, 2, 1_000, 6)).toBe(`${BASE}&type=damage-taken&view=events&source=6&start=200000&end=204000`)
    expect(playerHitsLink(report, 2, 265_000, 6)).toBe(`${BASE}&type=damage-taken&view=events&source=6&start=462000&end=466000`)
    expect(playerHitsLink(report, 2, 20_000, 6, { beforeMs: 8000, afterMs: 8000 })).toContain('start=212000&end=228000')
  })

  it('replay 3 s before, floored, never below 0', () => {
    expect(replayLink(report, 2, 10_500.7)).toBe(`${BASE}&view=replay&position=7500`)
    expect(replayLink(report, 2, 1_000)).toBe(`${BASE}&view=replay&position=0`)
    expect(replayLink(report, 2, 20_000, 11_000)).toBe(`${BASE}&view=replay&position=9000`)
  })

  it('raid damage in a span, clamped', () => {
    expect(raidDamageLink(report, 2, 215_000, 300_000)).toBe(`${BASE}&type=damage-done&start=415000&end=466000`)
    expect(raidDamageLink(report, 2, -500, 1_000.9)).toBe(`${BASE}&type=damage-done&start=200000&end=201000`)
  })

  it('one ability ± 3 s', () => {
    expect(abilityHitsLink(report, 2, 50_000, 1287265)).toBe(
      `${BASE}&type=damage-taken&view=events&ability=1287265&start=247000&end=253000`,
    )
  })

  it('soak aura from 2 s before to 4 s after', () => {
    expect(auraLink(report, 2, 50_000, 1234)).toBe(`${BASE}&type=auras&ability=1234&view=events&start=248000&end=254000`)
  })

  it('add damage, not clamped, end + 1', () => {
    expect(addDamageLink(report, 2, 77, 150_000.4, 480_000.6)).toBe(`${BASE}&type=damage-done&target=77&start=150000&end=480001`)
  })

  it('a cast that went off: its damage, else enemy casts; − 2 s to + 5 s', () => {
    expect(wentOffLink(report, 2, 50_000, 999)).toBe(`${BASE}&type=damage-taken&ability=999&start=248000&end=255000`)
    expect(wentOffLink(report, 2, 50_000, null)).toBe(`${BASE}&type=casts&hostility=1&start=248000&end=255000`)
    expect(wentOffLink(report, 2, 264_000, null)).toContain('start=462000&end=466000')
  })

  it('every builder answers undefined for an unknown pull', () => {
    expect(playerHitsLink(report, 9, 0, 1)).toBeUndefined()
    expect(replayLink(report, 9, 0)).toBeUndefined()
    expect(raidDamageLink(report, 9, 0, 1)).toBeUndefined()
    expect(abilityHitsLink(report, 9, 0, 1)).toBeUndefined()
    expect(auraLink(report, 9, 0, 1)).toBeUndefined()
    expect(addDamageLink(report, 9, 1, 0, 1)).toBeUndefined()
    expect(wentOffLink(report, 9, 0, null)).toBeUndefined()
  })
})

describe('report code', () => {
  it('takes the code from a link or a bare code', () => {
    expect(parseReportCode('https://www.warcraftlogs.com/reports/aBcD1234EfGh5678#fight=3')).toBe('aBcD1234EfGh5678')
    expect(parseReportCode('  aBcD1234Ef  ')).toBe('aBcD1234Ef')
    expect(parseReportCode('short')).toBeNull()
    expect(parseReportCode('aBcD-1234-EfGh')).toBeNull()
    expect(parseReportCode('x'.repeat(25))).toBeNull()
  })
})
