import { describe, expect, it } from 'vitest'
import { parseReportCode } from './code'

describe('parseReportCode', () => {
  it('takes a bare code, trimmed', () => {
    expect(parseReportCode('  HTdZgcaDzBPXJjGM ')).toBe('HTdZgcaDzBPXJjGM')
  })

  it('takes the code out of a link', () => {
    expect(parseReportCode('https://www.warcraftlogs.com/reports/4fKpdtPgmQBLy8zA#fight=12&type=damage-done')).toBe(
      '4fKpdtPgmQBLy8zA',
    )
    expect(parseReportCode('warcraftlogs.com/reports/a:AbCdEfGhIjKl')).toBeNull()
  })

  it('accepts 10 to 24 letters and digits only', () => {
    expect(parseReportCode('abcdefghij')).toBe('abcdefghij')
    expect(parseReportCode('abcdefghi')).toBeNull()
    expect(parseReportCode('a'.repeat(24))).toBe('a'.repeat(24))
    expect(parseReportCode('a'.repeat(25))).toBeNull()
    expect(parseReportCode('abcdefghij!')).toBeNull()
    expect(parseReportCode('abcdé fghij')).toBeNull()
    expect(parseReportCode('')).toBeNull()
  })
})
