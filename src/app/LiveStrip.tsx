/**
 * The strip under the top bar while the followed live log is on screen (spec screens.md 2.4).
 */
import { RefreshCw } from 'lucide-react'
import { IconButton, Pill, Switch } from '../ui'
import { useNow } from './hooks'
import type { Followed } from './session'
import { useShell } from './shellContext'
import { lastPullText, sinceLastPullMs, timeSinceText } from './texts'

export function LiveStrip({ followed }: { followed: Followed }) {
  const { session } = useShell()
  const now = useNow(15_000)
  const { status } = followed
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-sunken/60 px-6 py-2 text-sm">
      {status.live ? (
        <Pill tone="good" dot>
          Live · checked every 30 s
        </Pill>
      ) : (
        <Pill tone="warn">Log ended over 45 min ago · live updates off</Pill>
      )}
      <span className="text-ink">{lastPullText(status)}</span>
      <span className="text-ink-muted">{timeSinceText(sinceLastPullMs(status, now))}</span>
      <Switch
        size="sm"
        label="Follow latest pull"
        checked={followed.followLatest}
        onChange={(on) => session.setFollowLatest(on)}
      />
      <IconButton
        icon={RefreshCw}
        size="sm"
        label="Check now and analyse again"
        disabled={followed.refreshing}
        className={followed.refreshing ? 'animate-spin' : undefined}
        onClick={() => void session.refreshFollowed()}
      />
    </div>
  )
}
