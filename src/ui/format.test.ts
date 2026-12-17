import { describe, expect, it } from 'vitest'
import {
  DASH,
  formatDamage,
  formatDuration,
  formatInt,
  formatPercent,
  formatSeconds,
  formatSignedSeconds,
} from './format'

describe('formatDuration', () => {
  it('formats mm:ss with two-digit minutes', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(5_000)).toBe('00:05')
    expect(formatDuration(101_600)).toBe('01:41')
    expect(formatDuration(599_999)).toBe('09:59')
    expect(formatDuration(754_000)).toBe('12:34')
  })
  it('adds hours past 60 minutes', () => {
    expect(formatDuration(3_600_000)).toBe('1:00:00')
    expect(formatDuration(3_723_000)).toBe('1:02:03')
  })
  it('handles negatives and missing values', () => {
    expect(formatDuration(-5_000)).toBe('-00:05')
    expect(formatDuration(-400)).toBe('00:00')
    expect(formatDuration(null)).toBe(DASH)
    expect(formatDuration(undefined)).toBe(DASH)
    expect(formatDuration(Number.NaN)).toBe(DASH)
  })
})

describe('formatDamage', () => {
  it('keeps small numbers whole', () => {
    expect(formatDamage(0)).toBe('0')
    expect(formatDamage(512)).toBe('512')
    expect(formatDamage(999.4)).toBe('999')
  })
  it('uses k', () => {
    expect(formatDamage(999.6)).toBe('1.0k')
    expect(formatDamage(4_520)).toBe('4.5k')
    expect(formatDamage(9_960)).toBe('10k')
    expect(formatDamage(12_345)).toBe('12k')
    expect(formatDamage(369_123)).toBe('369k')
  })
  it('uses M with two decimals', () => {
    expect(formatDamage(999_700)).toBe('1.00M')
    expect(formatDamage(1_234_567)).toBe('1.23M')
    expect(formatDamage(687_990_000)).toBe('687.99M')
  })
  it('uses B with one decimal', () => {
    expect(formatDamage(999_996_000)).toBe('1.0B')
    expect(formatDamage(1_200_000_000)).toBe('1.2B')
    expect(formatDamage(12_340_000_000)).toBe('12.3B')
  })
  it('accepts a decimals override and negatives', () => {
    expect(formatDamage(1_234_567, { decimals: 1 })).toBe('1.2M')
    expect(formatDamage(369_123, { decimals: 1 })).toBe('369.1k')
    expect(formatDamage(-1_234_567)).toBe('-1.23M')
  })
  it('returns a dash for missing values', () => {
    expect(formatDamage(null)).toBe(DASH)
    expect(formatDamage(Number.NaN)).toBe(DASH)
  })
})

describe('formatPercent', () => {
  it('formats percent values with fixed decimals', () => {
    expect(formatPercent(92.66)).toBe('92.7%')
    expect(formatPercent(70, 0)).toBe('70%')
    expect(formatPercent(3.14159, 2)).toBe('3.14%')
    expect(formatPercent(0)).toBe('0.0%')
  })
  it('accepts fractions', () => {
    expect(formatPercent(0.355, 1, { fraction: true })).toBe('35.5%')
    expect(formatPercent(1, 0, { fraction: true })).toBe('100%')
  })
  it('returns a dash for missing values', () => {
    expect(formatPercent(undefined)).toBe(DASH)
  })
})

describe('formatSeconds', () => {
  it('seconds from ms with a space before the unit', () => {
    expect(formatSeconds(1_234)).toBe('1.2 s')
    expect(formatSeconds(570, 2)).toBe('0.57 s')
    expect(formatSeconds(-800)).toBe('-0.8 s')
  })
  it('returns a dash for missing values', () => {
    expect(formatSeconds(null)).toBe(DASH)
  })
})

describe('formatSignedSeconds', () => {
  it('signs every non-zero value', () => {
    expect(formatSignedSeconds(1_234)).toBe('+1.2s')
    expect(formatSignedSeconds(-800)).toBe('−0.8s')
    expect(formatSignedSeconds(12_000, 0)).toBe('+12s')
  })
  it('shows zero without a sign, also when rounding to zero', () => {
    expect(formatSignedSeconds(0)).toBe('0.0s')
    expect(formatSignedSeconds(-40)).toBe('0.0s')
    expect(formatSignedSeconds(40)).toBe('0.0s')
  })
  it('returns a dash for missing values', () => {
    expect(formatSignedSeconds(null)).toBe(DASH)
  })
})

describe('formatInt', () => {
  it('groups thousands and rounds', () => {
    expect(formatInt(12_345)).toBe('12,345')
    expect(formatInt(999.6)).toBe('1,000')
    expect(formatInt(-1_500_000)).toBe('-1,500,000')
    expect(formatInt(null)).toBe(DASH)
  })
})
