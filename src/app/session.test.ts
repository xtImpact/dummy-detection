import { describe, expect, it, vi } from 'vitest'
import { sampleReport } from '../../fixtures/index'
import type { LogStatus, StoredLog } from '../contracts/api'
import type { Report } from '../contracts/report'
import type { LogApi, ReportMode } from './api'
import { Session } from './session'

const CODE = sampleReport.log.code
const stored: StoredLog = {
  code: CODE,
  title: sampleReport.log.title,
  bossId: 'ulatek',
  startedAt: sampleReport.log.startedAt,
  lastPullEndedAt: sampleReport.log.lastPullEndedAt,
  pulls: 3,
  kills: 0,
  bestPct: 52.4,
  analyzedAt: sampleReport.log.analyzedAt,
  pinned: false,
  lastOpenedAt: 0,
  expiresAt: 1,
  outdated: false,
}
const status = (patch: Partial<LogStatus> = {}): LogStatus => ({
  code: CODE,
  title: 'Fixture raid night',
  startedAt: sampleReport.log.startedAt,
  pulls: 3,
  lastPull: { fightId: 7, n: 3, bossPct: 52.4, kill: false },
  lastPullEndedAt: sampleReport.log.lastPullEndedAt,
  version: '3:7:900000',
  checkedAt: '2026-12-08T21:00:00Z',
  live: false,
  minutesSince: 50,
  ...patch,
})
const withPull = (report: Report): Report => ({
  ...report,
  pulls: [...report.pulls, { ...report.pulls[2], n: 4, fightId: 9 }],
  log: { ...report.log, lastPullEndedAt: report.log.lastPullEndedAt + 400_000 },
})

function fakeApi(options: { list?: StoredLog[]; status?: () => Promise<LogStatus> } = {}) {
  const calls: string[] = []
  const api: LogApi = {
    listLogs: async () => ({ logs: options.list ?? [stored] }),
    report: async (_code: string, mode: ReportMode = 'stored') => {
      calls.push(`report:${mode}`)
      return mode === 'refresh' ? withPull(sampleReport) : sampleReport
    },
    status: options.status ?? (async () => status()),
    patch: async (code, body) => {
      calls.push(`patch:${JSON.stringify(body)}`)
      return { ...stored, code }
    },
    remove: async () => {
      calls.push('remove')
      return { deleted: true }
    },
  }
  return { api, calls }
}

function session(api: LogApi) {
  const goHome = vi.fn()
  const timers: (() => void)[] = []
  const s = new Session({
    api,
    goHome,
    setInterval: (fn) => timers.push(fn),
    clearInterval: () => timers.splice(0),
  })
  return { s, goHome, timers }
}

describe('session: opening a log', () => {
  it('stored and up to date: shows the stored copy and marks it opened', async () => {
    const { api, calls } = fakeApi()
    const { s } = session(api)
    await s.open(CODE)
    expect(s.getState().views[CODE].report).toBe(sampleReport)
    expect(calls).toEqual(['report:stored', 'patch:{}'])
    expect(s.getState().views[CODE].checking).toBe(false)
  })

  it('stored but new pulls: downloads again and replaces the copy', async () => {
    const { api, calls } = fakeApi({ status: async () => status({ pulls: 4, lastPullEndedAt: stored.lastPullEndedAt + 400_000 }) })
    const { s } = session(api)
    await s.open(CODE)
    expect(calls).toEqual(['report:stored', 'report:refresh'])
    expect(s.getState().views[CODE].report?.pulls).toHaveLength(4)
  })

  it('outdated: re-analyses from stored answers in the background', async () => {
    const { api, calls } = fakeApi({ list: [{ ...stored, outdated: true }] })
    const { s } = session(api)
    await s.open(CODE)
    await vi.waitFor(() => expect(calls).toContain('report:reanalyze'))
  })

  it('check failed with a stored copy: keeps it with an error line', async () => {
    const { api } = fakeApi({ status: async () => Promise.reject(new Error('timeout')) })
    const { s, goHome } = session(api)
    await s.open(CODE)
    expect(s.getState().views[CODE].report).toBe(sampleReport)
    expect(s.getState().views[CODE].error).toContain('timeout')
    expect(goHome).not.toHaveBeenCalled()
  })

  it('check failed without a stored copy: home with the error', async () => {
    const { api } = fakeApi({ list: [], status: async () => Promise.reject(new Error('not found')) })
    const { s, goHome } = session(api)
    await s.open('zZzZ1234zZzZ')
    expect(goHome).toHaveBeenCalled()
    expect(s.getState().homeError).toContain('not found')
    expect(s.getState().views['zZzZ1234zZzZ']).toBeUndefined()
  })

  it('a log deleted in this session goes home', async () => {
    const { api } = fakeApi()
    const { s, goHome } = session(api)
    await s.loadList()
    expect(await s.remove(CODE)).toBe(true)
    await s.open(CODE)
    expect(goHome).toHaveBeenCalled()
    expect(s.getState().homeError).toMatch(/deleted/)
  })
})

describe('session: following a live log', () => {
  it('follows a live log and polls; a new version analyses again; not live stops', async () => {
    let answer = status({ live: true })
    const { api, calls } = fakeApi({ status: async () => answer })
    const { s, timers } = session(api)
    await s.open(CODE)
    expect(s.getState().followed).toMatchObject({ code: CODE, followLatest: true })
    expect(timers).toHaveLength(1)

    await s.liveTick() // same version
    expect(calls.filter((call) => call === 'report:refresh')).toHaveLength(0)

    answer = status({ live: true, pulls: 4, version: '4:9:1300000' })
    await s.liveTick()
    expect(calls.filter((call) => call === 'report:refresh')).toHaveLength(1)

    answer = status({ live: false, pulls: 4, version: '4:9:1300000' })
    await s.liveTick()
    expect(timers).toHaveLength(0)
    expect(s.getState().followed?.status.live).toBe(false)
  })

  it('deleting the followed log stops following it', async () => {
    const { api } = fakeApi({ status: async () => status({ live: true }) })
    const { s, timers } = session(api)
    await s.open(CODE)
    await s.remove(CODE)
    expect(s.getState().followed).toBeNull()
    expect(timers).toHaveLength(0)
  })
})
