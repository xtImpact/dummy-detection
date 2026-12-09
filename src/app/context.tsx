/**
 * How panels reach the open reports and the scope (architecture section 4): React context,
 * not props. The shell supplies the values from the route. Panels use the hooks; tests and
 * previews wrap a panel in `PanelProviders`.
 */
import { createContext, useContext, type ReactNode } from 'react'
import type { BossScreens } from '../contracts/boss'
import type { Report } from '../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../contracts/scope'

export interface OpenReports {
  /**
   * The reports on screen, newest log start first. One entry for a single log; every stored
   * log in "All raid nights". Record lists are built per report and concatenated in this order.
   */
  reports: readonly Report[]
  /** "All raid nights" is on screen (moment lines show a night tag, there is no pull selection) */
  allNights: boolean
  /** screens of the boss on screen */
  screens: BossScreens | null
}

/** Where a link inside the app may point: a panel of Overview or Mechanics. */
export type PanelTarget =
  | { category: 'overview'; panel: string }
  | { category: 'mechanics'; phase: string; panel: string }

/**
 * Links inside the app, supplied by the shell. `panelHref` keeps the death limit and the
 * called-wipe switch, sets the pull selection, and switches to another log when `log` is given
 * (a row of "All raid nights").
 */
export interface AppLinks {
  panelHref(target: PanelTarget, options: { pulls: readonly number[] | null; log?: string }): string
}

const ReportsContext = createContext<OpenReports | null>(null)
const ScopeContext = createContext<Scope | null>(null)
const LinksContext = createContext<AppLinks | null>(null)

/** The reports on screen. Throws outside a provider. */
export function useReports(): OpenReports {
  const value = useContext(ReportsContext)
  if (!value) throw new Error('useReports needs a ReportsProvider (or PanelProviders) above it')
  return value
}

/** The current scope. Throws outside a provider. */
export function useScope(): Scope {
  const value = useContext(ScopeContext)
  if (!value) throw new Error('useScope needs a ScopeProvider (or PanelProviders) above it')
  return value
}

export const ReportsProvider = ReportsContext.Provider
export const ScopeProvider = ScopeContext.Provider
export const AppLinksProvider = LinksContext.Provider

/** Links inside the app; null outside the shell (tests, previews), where panels show no link. */
export function useAppLinks(): AppLinks | null {
  return useContext(LinksContext)
}

/** Both providers at once, for panel tests and previews. */
export function PanelProviders(props: {
  reports: readonly Report[]
  scope?: Partial<Scope>
  allNights?: boolean
  screens?: BossScreens | null
  children: ReactNode
}) {
  const open: OpenReports = {
    reports: props.reports,
    allNights: props.allNights ?? props.reports.length > 1,
    screens: props.screens ?? null,
  }
  return (
    <ReportsContext.Provider value={open}>
      <ScopeContext.Provider value={{ ...DEFAULT_SCOPE, ...props.scope }}>{props.children}</ScopeContext.Provider>
    </ReportsContext.Provider>
  )
}
