/**
 * The app's data session: the stored list, the open logs, the followed live log and the
 * flows that change them (spec screens.md 2.3, 2.4, 2.6; wcl.md 5.3, 5.4, 6.3, 6.4).
 * A small external store; React reads it through `useSyncExternalStore`.
 * The decisions themselves are the pure functions of `flows.ts`.
 */
import type { LogStatus, StoredLog } from '../contracts/api'
import type { Report } from '../contracts/report'
import { messageOf, type LogApi } from './api'
import { decideLiveTick, decideOpen, LIVE_POLL_MS, type StatusAnswer, type StoredCopy } from './flows'

export interface LogView {
  code: string
  report: Report | null
  /** a log that is not stored yet is being downloaded for the first time */
  connecting: boolean
  /** the live status is being asked */
  checking: boolean
  /** a new analysis runs in the background (new pulls or a newer engine) */
  updating: boolean
  /** red line inside the log */
  error: string | null
  status: LogStatus | null
}

export interface Followed {
  code: string
  status: LogStatus
  /** the pull selection is only the newest pull and moves with it */
  followLatest: boolean
  /** a manual refresh runs */
  refreshing: boolean
}

export interface SessionState {
  list: StoredLog[] | null
  listLoading: boolean
  listError: string | null
  views: Readonly<Record<string, LogView>>
  followed: Followed | null
  /** shown on home (last log that failed to open) */
  homeError: string | null
  /** pin, delete or background re-analysis failed */
  archiveError: string | null
  /** codes deleted in this page session */
  deleted: readonly string[]
  allNights: { loading: boolean; error: string | null; codes: readonly string[] | null }
}

export interface SessionDeps {
  api: LogApi
  /** leave the log on screen for home (replacing the history entry) */
  goHome: () => void
  /** dev logs answered without the server */
  fixtures?: Record<string, Report>
  setInterval?: (fn: () => void, ms: number) => unknown
  clearInterval?: (handle: unknown) => void
}

const EMPTY_VIEW = (code: string): LogView => ({
  code,
  report: null,
  connecting: false,
  checking: false,
  updating: false,
  error: null,
  status: null,
})

export class Session {
  private state: SessionState = {
    list: null,
    listLoading: false,
    listError: null,
    views: {},
    followed: null,
    homeError: null,
    archiveError: null,
    deleted: [],
    allNights: { loading: false, error: null, codes: null },
  }
  private readonly listeners = new Set<() => void>()
  private listPromise: Promise<void> | null = null
  /** a reload was asked while one ran: its answer may predate what changed, so load once more */
  private listAgain = false
  private readonly opening = new Map<string, Promise<void>>()
  private timer: unknown = null
  private tick: Promise<void> | null = null
  private lastVersion: string | null = null

  constructor(private readonly deps: SessionDeps) {}

  // ---------------------------------------------------------------- store plumbing

  getState = (): SessionState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private update(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  private setView(code: string, patch: Partial<LogView>) {
    const view = { ...(this.state.views[code] ?? EMPTY_VIEW(code)), ...patch }
    this.update({ views: { ...this.state.views, [code]: view } })
  }

  private dropView(code: string) {
    const views = { ...this.state.views }
    delete views[code]
    this.update({ views })
  }

  isFixture(code: string): boolean {
    return this.deps.fixtures?.[code] !== undefined
  }

  storedLog(code: string): StoredLog | undefined {
    return this.state.list?.find((log) => log.code === code)
  }

  // ---------------------------------------------------------------- stored list

  loadList(): Promise<void> {
    if (this.listPromise) {
      this.listAgain = true
      return this.listPromise
    }
    this.update({ listLoading: true })
    const load = async () => {
      do {
        this.listAgain = false
        try {
          const answer = await this.deps.api.listLogs()
          this.update({ list: answer.logs, listError: null })
        } catch (error) {
          this.update({ listError: `Could not load the stored logs: ${messageOf(error)}` })
        }
      } while (this.listAgain)
      // in the same step as the last check, so a reload asked from now on starts a new load
      this.listPromise = null
      this.update({ listLoading: false })
    }
    this.listPromise = load()
    return this.listPromise
  }

  private async ensureList(): Promise<void> {
    if (this.state.list === null) await this.loadList()
  }

  clearHomeError() {
    this.update({ homeError: null })
  }

  clearArchiveError() {
    this.update({ archiveError: null })
  }

  // ---------------------------------------------------------------- open and check

  /** Open a log (route change): show what is known at once, then check for new pulls. */
  open(code: string): Promise<void> {
    const fixture = this.deps.fixtures?.[code]
    if (fixture) {
      if (!this.state.views[code]) this.setView(code, { report: fixture })
      return Promise.resolve()
    }
    return this.check(code)
  }

  /** The open flow again for the log on screen ("check for new pulls"). */
  check(code: string): Promise<void> {
    const running = this.opening.get(code)
    if (running) return running
    const flow = this.runCheck(code).finally(() => this.opening.delete(code))
    this.opening.set(code, flow)
    return flow
  }

  private async runCheck(code: string): Promise<void> {
    if (decideOpen({ deletedInSession: this.state.deleted.includes(code), stored: null, status: null }).action === 'deleted') {
      this.update({ homeError: 'You deleted this log in this session. Connect it again to load it.' })
      this.deps.goHome()
      return
    }
    await this.ensureList()
    const meta = this.storedLog(code)
    const known = this.state.views[code]?.report ?? null
    this.setView(code, { checking: true, connecting: !meta && !known, error: null })

    const statusPromise: Promise<StatusAnswer> = this.deps.api.status(code).then(
      (status) => ({ ok: true, status }),
      (error) => ({ ok: false, error: messageOf(error) }),
    )
    // a stored copy is shown while the status is asked
    const reportPromise =
      !known && meta
        ? this.deps.api.report(code, 'stored').then(
            (report) => {
              this.setView(code, { report })
              return report
            },
            (error) => {
              this.setView(code, { error: `Could not load the stored analysis: ${messageOf(error)}` })
              return null
            },
          )
        : Promise.resolve(known)

    const [answer, report] = await Promise.all([statusPromise, reportPromise])
    const stored: StoredCopy | null = report
      ? { pulls: report.pulls.length, lastPullEndedAt: report.log.lastPullEndedAt, outdated: meta?.outdated ?? false }
      : meta
        ? { pulls: meta.pulls, lastPullEndedAt: meta.lastPullEndedAt, outdated: meta.outdated }
        : null
    const decision = decideOpen({ deletedInSession: this.state.deleted.includes(code), stored, status: answer })
    const status = answer.ok ? answer.status : null
    this.setView(code, { checking: false, ...(status ? { status } : {}) })
    if (status) this.noteStatus(code, status)

    switch (decision.action) {
      case 'deleted':
        this.dropView(code)
        this.update({ homeError: 'You deleted this log in this session. Connect it again to load it.' })
        this.deps.goHome()
        return
      case 'check':
        return
      case 'current':
        this.markOpened(code)
        if (decision.follow && status) this.follow(code, status)
        if (decision.reanalyze) void this.reanalyze(code)
        return
      case 'checkFailed':
        this.setView(code, { error: `Could not check for new pulls: ${decision.error}` })
        this.markOpened(code)
        return
      case 'home':
        this.dropView(code)
        this.update({ homeError: `Could not open ${code}: ${decision.error}` })
        this.deps.goHome()
        return
      case 'noPulls':
        if (decision.keep) this.setView(code, { error: 'The report has no Mythic pulls of this boss any more.' })
        else {
          this.dropView(code)
          this.update({ homeError: `${code} has no Mythic pulls of this boss yet.` })
          this.deps.goHome()
        }
        return
      case 'download': {
        if (decision.follow && status) this.follow(code, status)
        const hadCopy = stored !== null
        this.setView(code, { updating: hadCopy })
        try {
          const fresh = await this.deps.api.report(code, 'refresh')
          if (this.state.deleted.includes(code)) return
          this.setView(code, { report: fresh, connecting: false, updating: false })
          void this.loadList()
        } catch (error) {
          if (hadCopy) this.setView(code, { updating: false, error: `Could not load the new pulls: ${messageOf(error)}` })
          else {
            this.dropView(code)
            this.update({ homeError: `Could not open ${code}: ${messageOf(error)}` })
            this.deps.goHome()
          }
        }
        return
      }
    }
  }

  /** Re-analysis from stored answers by the current engine; the old report stays meanwhile. */
  private async reanalyze(code: string) {
    if (this.state.views[code]?.updating) return
    this.setView(code, { updating: true })
    try {
      const report = await this.deps.api.report(code, 'reanalyze')
      if (!this.state.deleted.includes(code)) this.setView(code, { report })
      void this.loadList()
    } catch (error) {
      this.update({ archiveError: `Could not update the analysis of ${code}: ${messageOf(error)}` })
    } finally {
      if (this.state.views[code]) this.setView(code, { updating: false })
    }
  }

  private markOpened(code: string) {
    this.deps.api.patch(code, {}).then(
      (log) => this.replaceListEntry(log),
      () => {
        /* the expiry restarts on the next open; nothing to show */
      },
    )
  }

  private replaceListEntry(log: StoredLog) {
    if (!this.state.list) return
    this.update({ list: this.state.list.map((entry) => (entry.code === log.code ? log : entry)) })
  }

  // ---------------------------------------------------------------- connect

  /**
   * Connect a log from the dialog. A stored log needs nothing (it opens by navigating);
   * otherwise it is downloaded and analysed. Throws with a readable message.
   */
  async connect(code: string, bossName: string): Promise<'stored' | 'loaded'> {
    this.update({ deleted: this.state.deleted.filter((entry) => entry !== code) })
    await this.ensureList()
    if (this.storedLog(code) || this.isFixture(code)) return 'stored'
    const status = await this.deps.api.status(code)
    if (status.pulls <= 0) throw new Error(`This report has no Mythic ${bossName} pulls yet.`)
    const report = await this.deps.api.report(code, 'refresh')
    this.setView(code, { report, status, connecting: false, error: null })
    if (status.live) this.follow(code, status)
    await this.loadList()
    return 'loaded'
  }

  // ---------------------------------------------------------------- all raid nights

  /** Load every stored log's report (on demand). */
  async loadAllNights(): Promise<void> {
    if (this.state.allNights.loading) return
    this.update({ allNights: { ...this.state.allNights, loading: true, error: null } })
    await this.ensureList()
    const logs = this.state.list ?? []
    const failures: string[] = []
    await Promise.all(
      logs.map(async (log) => {
        if (this.state.views[log.code]?.report) return
        try {
          this.setView(log.code, { report: await this.deps.api.report(log.code, 'stored') })
        } catch (error) {
          failures.push(`${log.code}: ${messageOf(error)}`)
        }
      }),
    )
    this.update({
      allNights: {
        loading: false,
        error: failures.length ? `Some nights could not be loaded (${failures.join('; ')})` : null,
        codes: logs.map((log) => log.code),
      },
    })
  }

  /** The reports of "All raid nights", newest log start first. */
  allNightReports(): Report[] {
    const reports: Report[] = []
    for (const log of this.state.list ?? []) {
      const report = this.state.views[log.code]?.report
      if (report) reports.push(report)
    }
    return reports.sort((a, b) => b.log.startedAt - a.log.startedAt)
  }

  // ---------------------------------------------------------------- archive actions

  async pin(code: string, pinned: boolean): Promise<void> {
    try {
      this.replaceListEntry(await this.deps.api.patch(code, { pinned }))
    } catch (error) {
      this.update({ archiveError: `Could not ${pinned ? 'pin' : 'unpin'} ${code}: ${messageOf(error)}` })
    }
  }

  /** Delete a stored log. Resolves true when it was deleted. */
  async remove(code: string): Promise<boolean> {
    if (this.state.followed?.code === code) this.stopFollowing()
    try {
      await this.deps.api.remove(code)
    } catch (error) {
      this.update({ archiveError: `Could not delete ${code}: ${messageOf(error)}` })
      return false
    }
    this.update({
      deleted: [...this.state.deleted.filter((entry) => entry !== code), code],
      list: this.state.list?.filter((log) => log.code !== code) ?? null,
    })
    this.dropView(code)
    void this.loadList()
    return true
  }

  // ---------------------------------------------------------------- live

  private noteStatus(code: string, status: LogStatus) {
    const followed = this.state.followed
    if (followed?.code !== code) return
    this.update({ followed: { ...followed, status } })
    if (!status.live) this.stopPolling()
  }

  /** Follow a live log; replaces any other followed log. */
  follow(code: string, status: LogStatus) {
    const followed = this.state.followed
    if (followed?.code === code) {
      this.update({ followed: { ...followed, status } })
    } else {
      this.update({ followed: { code, status, followLatest: true, refreshing: false } })
      this.lastVersion = status.version
    }
    if (status.live) this.startPolling()
    else this.stopPolling()
  }

  stopFollowing() {
    this.stopPolling()
    this.update({ followed: null })
  }

  setFollowLatest(on: boolean) {
    const followed = this.state.followed
    if (followed && followed.followLatest !== on) this.update({ followed: { ...followed, followLatest: on } })
  }

  get polling(): boolean {
    return this.timer !== null
  }

  private startPolling() {
    if (this.timer !== null) return
    const every = this.deps.setInterval ?? ((fn: () => void, ms: number) => globalThis.setInterval(fn, ms))
    this.timer = every(() => void this.liveTick(), LIVE_POLL_MS)
  }

  private stopPolling() {
    if (this.timer === null) return
    const clear = this.deps.clearInterval ?? ((handle: unknown) => globalThis.clearInterval(handle as number))
    clear(this.timer)
    this.timer = null
  }

  /** One 30 s tick; skipped while a check runs. Failures are silent. */
  liveTick(): Promise<void> {
    if (this.tick) return this.tick
    const followed = this.state.followed
    if (!followed) return Promise.resolve()
    const code = followed.code
    this.tick = (async () => {
      let status: LogStatus
      try {
        status = await this.deps.api.status(code)
      } catch {
        return
      }
      if (this.state.followed?.code !== code) return
      const decision = decideLiveTick(this.lastVersion, status)
      this.lastVersion = status.version
      this.update({ followed: { ...this.state.followed, status } })
      this.setView(code, { status })
      if (decision.stop) this.stopPolling()
      if (decision.reanalyze) {
        try {
          this.setView(code, { updating: true })
          const report = await this.deps.api.report(code, 'refresh')
          if (!this.state.deleted.includes(code)) this.setView(code, { report })
          void this.loadList()
        } catch {
          /* the next tick tries again */
        } finally {
          if (this.state.views[code]) this.setView(code, { updating: false })
        }
      }
    })().finally(() => {
      this.tick = null
    })
    return this.tick
  }

  /** Manual refresh of the followed log: waits for a running check, then always analyses again. */
  async refreshFollowed(): Promise<void> {
    const followed = this.state.followed
    if (!followed || followed.refreshing) return
    const code = followed.code
    this.update({ followed: { ...followed, refreshing: true } })
    // deleted or no longer followed meanwhile: leave it gone, not downloaded again, and the timer off
    const stillFollowed = () => this.state.followed?.code === code && !this.state.deleted.includes(code)
    try {
      if (this.tick) await this.tick
      if (!stillFollowed()) return
      const status = await this.deps.api.status(code)
      if (!stillFollowed()) return
      this.lastVersion = status.version
      this.update({ followed: { ...this.state.followed!, status } })
      const report = await this.deps.api.report(code, 'refresh')
      if (!stillFollowed()) return
      this.setView(code, { report, status, error: null })
      if (status.live) this.startPolling()
      else this.stopPolling()
      void this.loadList()
    } catch (error) {
      if (this.state.views[code]) this.setView(code, { error: `Could not check for new pulls: ${messageOf(error)}` })
    } finally {
      if (this.state.followed?.code === code) this.update({ followed: { ...this.state.followed, refreshing: false } })
    }
  }

  dispose() {
    this.stopPolling()
    this.listeners.clear()
  }
}
