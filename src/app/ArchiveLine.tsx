/**
 * Archive line of a stored log: when it will be removed, pin toggle, delete with an inline
 * question (spec screens.md 2.6).
 */
import { useState } from 'react'
import { Pin, PinOff, Trash2 } from 'lucide-react'
import type { StoredLog } from '../contracts/api'
import { Button, IconButton, cx } from '../ui'
import { archiveLine } from './texts'

export function ArchiveLine(props: {
  log: StoredLog
  now: number
  onPin: (pinned: boolean) => void
  onDelete: () => void
  className?: string
}) {
  const [asking, setAsking] = useState(false)
  const line = archiveLine(props.log, props.now)
  if (asking) {
    return (
      <div className={cx('flex items-center justify-between gap-2 text-xs', props.className)}>
        <span className="text-bad">Delete this log and its downloads?</span>
        <span className="flex items-center gap-1">
          <Button
            size="sm"
            variant="danger"
            onClick={(event) => {
              event.stopPropagation()
              setAsking(false)
              props.onDelete()
            }}
          >
            Delete
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={(event) => {
              event.stopPropagation()
              setAsking(false)
            }}
          >
            Cancel
          </Button>
        </span>
      </div>
    )
  }
  return (
    <div className={cx('flex items-center justify-between gap-2 text-xs', props.className)}>
      <span className={line.kept ? 'text-accent' : 'text-ink-faint'}>{line.text}</span>
      <span className="flex items-center">
        <IconButton
          size="sm"
          icon={props.log.pinned ? PinOff : Pin}
          active={props.log.pinned}
          label={
            props.log.pinned
              ? 'Unpin: the log is removed 30 days after it was last opened'
              : 'Pin: keep the log past 30 days'
          }
          onClick={(event) => {
            event.stopPropagation()
            props.onPin(!props.log.pinned)
          }}
        />
        <IconButton
          size="sm"
          icon={Trash2}
          label="Delete this log"
          onClick={(event) => {
            event.stopPropagation()
            setAsking(true)
          }}
        />
      </span>
    </div>
  )
}
