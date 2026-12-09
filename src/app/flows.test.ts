import { describe, expect, it } from 'vitest'
import type { LogStatus } from '../contracts/api'
import { decideLiveTick, decideOpen, type StoredCopy } from './flows'

const status = (patch: Partial<LogStatus> = {}): LogStatus => ({
  code: 'aBcD1234EfGh5678',
  title: 'Tuesday raid',
  startedAt: 1_000,
  pulls: 12,
  lastPull: { fightId: 40, n: 12, bossPct: 41.2, kill: false },
  lastPullEndedAt: 9_000_000,
  version: '12:40:8000000',
  checkedAt: '2026-12-09T20:00:00Z',
  live: false,
  minutesSince: 120,
  ...patch,
})
const stored = (patch: Partial<StoredCopy> = {}): StoredCopy => ({ pulls: 12, lastPullEndedAt: 9_000_000, outdated: false, ...patch })

describe('open flow', () => {
  it('asks for the status first', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored(), status: null })).toEqual({ action: 'check' })
    expect(decideOpen({ deletedInSession: false, stored: null, status: null })).toEqual({ action: 'check' })
  })

  it('stored and up to date: show it, mark it opened, nothing downloaded', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored(), status: { ok: true, status: status() } })).toEqual({
      action: 'current',
      reanalyze: false,
      follow: false,
    })
  })

  it('stored by an older engine: re-analyse in the background', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored({ outdated: true }), status: { ok: true, status: status() } })).toMatchObject({
      action: 'current',
      reanalyze: true,
    })
  })

  it('a live log becomes the followed one', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored(), status: { ok: true, status: status({ live: true }) } })).toMatchObject({
      action: 'current',
      follow: true,
    })
    expect(decideOpen({ deletedInSession: false, stored: null, status: { ok: true, status: status({ live: true }) } })).toEqual({
      action: 'download',
      follow: true,
    })
  })

  it('new pulls or a later last pull: download again', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored({ pulls: 11 }), status: { ok: true, status: status() } }).action).toBe('download')
    expect(decideOpen({ deletedInSession: false, stored: stored({ lastPullEndedAt: 8_999_000 }), status: { ok: true, status: status() } }).action).toBe(
      'download',
    )
  })

  it('not stored: download', () => {
    expect(decideOpen({ deletedInSession: false, stored: null, status: { ok: true, status: status() } })).toEqual({ action: 'download', follow: false })
  })

  it('a status with 0 pulls: no Mythic pulls yet', () => {
    const none = status({ pulls: 0, lastPull: null })
    expect(decideOpen({ deletedInSession: false, stored: null, status: { ok: true, status: none } })).toEqual({ action: 'noPulls', keep: false })
    expect(decideOpen({ deletedInSession: false, stored: stored(), status: { ok: true, status: none } })).toEqual({ action: 'noPulls', keep: true })
  })

  it('check failed: keep the stored copy with an error, else go home', () => {
    expect(decideOpen({ deletedInSession: false, stored: stored(), status: { ok: false, error: 'timeout' } })).toEqual({
      action: 'checkFailed',
      error: 'timeout',
    })
    expect(decideOpen({ deletedInSession: false, stored: null, status: { ok: false, error: 'not found' } })).toEqual({
      action: 'home',
      error: 'not found',
    })
  })

  it('a log deleted in this session is not loaded again', () => {
    expect(decideOpen({ deletedInSession: true, stored: null, status: null })).toEqual({ action: 'deleted' })
    expect(decideOpen({ deletedInSession: true, stored: null, status: { ok: true, status: status() } })).toEqual({ action: 'deleted' })
  })
})

describe('live tick', () => {
  it('the same version only updates the status', () => {
    expect(decideLiveTick('12:40:8000000', status({ live: true }))).toEqual({ reanalyze: false, stop: false })
  })

  it('a new version analyses again', () => {
    expect(decideLiveTick('11:39:7000000', status({ live: true }))).toEqual({ reanalyze: true, stop: false })
  })

  it('no pull yet never analyses', () => {
    expect(decideLiveTick('0:0:0', status({ live: true, pulls: 0, version: '0:-1:0' })).reanalyze).toBe(false)
  })

  it('a log that is no longer live stops the polling', () => {
    expect(decideLiveTick('12:40:8000000', status({ live: false }))).toEqual({ reanalyze: false, stop: true })
    expect(decideLiveTick('11:39:7000000', status({ live: false }))).toEqual({ reanalyze: true, stop: true })
  })
})
