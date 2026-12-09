/**
 * Connect a Warcraft Logs report by link or code (spec screens.md 2.2).
 */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link2, X } from 'lucide-react'
import { Button, IconButton, Note } from '../ui'
import { messageOf, parseReportCode } from './api'
import { openLogRoute } from './route'
import { useShell } from './shellContext'

export function ConnectDialog(props: { initialCode: string; onClose: () => void }) {
  const shell = useShell()
  const [text, setText] = useState(props.initialCode)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const open = useRef(true)
  const input = useRef<HTMLInputElement>(null)
  const close = useRef(props.onClose)
  close.current = props.onClose

  useEffect(() => {
    open.current = true
    input.current?.focus()
    input.current?.select()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    return () => {
      open.current = false
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const code = parseReportCode(text)
    if (!code) {
      setError('Enter a Warcraft Logs report link, or its code of 10 to 24 letters and digits.')
      return
    }
    setError(null)
    setBusy(true)
    shell.session.connect(code, shell.bossName).then(
      () => {
        // closed meanwhile: the log joins the stored list but does not open
        if (!open.current) return
        props.onClose()
        shell.go(openLogRoute(code, shell.bossId))
      },
      (failure) => {
        if (!open.current) return
        setBusy(false)
        setError(messageOf(failure))
      },
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-night/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="connect-title"
        onSubmit={submit}
        className="w-full max-w-lg rounded-lg border border-line bg-panel p-5 shadow-[var(--shadow-pop)]"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="connect-title" className="text-base font-semibold text-ink">
              Connect a log
            </h2>
            <p className="text-sm text-ink-muted">Paste a Warcraft Logs report link or type its code.</p>
          </div>
          <IconButton icon={X} label="Close" onClick={props.onClose} />
        </div>
        <input
          ref={input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="https://www.warcraftlogs.com/reports/…"
          spellCheck={false}
          autoComplete="off"
          className="h-10 w-full rounded-md border border-line bg-raised px-3 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-accent/60"
        />
        {error && (
          <div className="mt-3">
            <Note tone="bad">{error}</Note>
          </div>
        )}
        <ul className="mt-4 flex list-disc flex-col gap-1 pl-5 text-xs text-ink-muted">
          <li>Every Mythic {shell.bossName} pull of the report is loaded and analysed.</li>
          <li>
            A report from today whose last pull ended at most 45 minutes ago is followed live: it is checked every
            30 seconds and opens on its newest pull.
          </li>
          <li>Stored logs are removed 30 days after they were last opened, unless you pin them.</li>
        </ul>
        <div className="mt-5 flex items-center gap-2">
          <Button type="submit" variant="primary" icon={Link2} busy={busy}>
            {busy ? 'Loading the report…' : 'Connect'}
          </Button>
          <Button variant="ghost" onClick={props.onClose}>
            {busy ? 'Close, keep loading' : 'Cancel'}
          </Button>
        </div>
      </form>
    </div>
  )
}
