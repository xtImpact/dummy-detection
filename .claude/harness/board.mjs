// The board: where the harness keeps briefs, reports and who is running, under .claude/board/
// (git-ignored). hook.mjs writes it; the orchestrator reads it and closes tasks with this file:
//
//   node .claude/harness/board.mjs status            open tasks and what happened last
//   node .claude/harness/board.mjs show <task>       the briefs and reports of a task, oldest first
//   node .claude/harness/board.mjs close <task> [why]   done (or dropped): no more reminders
//   node .claude/harness/board.mjs reopen <task>
//   node .claude/harness/board.mjs reset             forget running agents (after a crash)

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROLES } from './protocol.mjs'

const STALE_MS = 4 * 60 * 60 * 1000

export function projectDirOf(input) {
  return process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd()
}

export const boardDir = (projectDir) => path.join(projectDir, '.claude', 'board')
const taskDir = (projectDir, task) => path.join(boardDir(projectDir), 'tasks', task)

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** Runs `fn(state)` with the board locked, and saves the state it leaves. Parallel hooks wait their turn. */
export function withState(projectDir, fn) {
  const dir = boardDir(projectDir)
  fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, '.lock')
  for (let i = 0; ; i++) {
    try {
      fs.mkdirSync(lock)
      break
    } catch {
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now())
      if (age > 10_000 || i > 200) fs.rmSync(lock, { recursive: true, force: true })
      else sleep(25)
    }
  }
  try {
    const file = path.join(dir, 'state.json')
    let state
    try {
      state = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      state = {}
    }
    state.pending ??= {}
    state.agents ??= {}
    const now = Date.now()
    for (const [k, v] of Object.entries(state.pending)) if (now - v.at > 15 * 60 * 1000) delete state.pending[k]
    for (const [k, v] of Object.entries(state.agents)) if (now - v.start > STALE_MS && !v.stop) v.stop = now
    for (const [k, v] of Object.entries(state.agents)) if (v.stop && now - v.stop > 7 * 24 * 60 * 60 * 1000) delete state.agents[k]
    const result = fn(state)
    fs.writeFileSync(file, JSON.stringify(state, null, 2))
    return result
  } finally {
    fs.rmSync(lock, { recursive: true, force: true })
  }
}

export function appendLog(projectDir, event) {
  fs.mkdirSync(boardDir(projectDir), { recursive: true })
  fs.appendFileSync(path.join(boardDir(projectDir), 'log.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`)
}

export function readLog(projectDir) {
  try {
    return fs.readFileSync(path.join(boardDir(projectDir), 'log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  } catch {
    return []
  }
}

/** Writes `text` as the next numbered file of a task and returns its project-relative path. */
export function writeTaskFile(projectDir, task, name, text) {
  const dir = taskDir(projectDir, task)
  fs.mkdirSync(dir, { recursive: true })
  const n = fs.readdirSync(dir).filter((f) => /^\d{2,}-/.test(f)).length + 1
  const file = path.join(dir, `${String(n).padStart(2, '0')}-${name}.md`)
  fs.writeFileSync(file, text)
  return path.relative(projectDir, file).replace(/\\/g, '/')
}

export function taskFiles(projectDir, task) {
  try {
    return fs.readdirSync(taskDir(projectDir, task)).filter((f) => f.endsWith('.md')).sort()
      .map((f) => path.relative(projectDir, path.join(taskDir(projectDir, task), f)).replace(/\\/g, '/'))
  } catch {
    return []
  }
}

export const isClosed = (projectDir, task) => fs.existsSync(path.join(taskDir(projectDir, task), 'closed'))

function openTasks(projectDir) {
  try {
    return fs.readdirSync(path.join(boardDir(projectDir), 'tasks')).filter((t) => !isClosed(projectDir, t))
  } catch {
    return []
  }
}

/** One line per open task: the last brief and report of each role. */
export function statusLines(projectDir, onlySession = null) {
  const log = readLog(projectDir)
  return openTasks(projectDir).flatMap((task) => {
    const events = log.filter((e) => e.task === task)
    if (onlySession && !events.some((e) => e.session === onlySession)) return []
    const last = (ev, role) => events.findLast((e) => e.ev === ev && e.role === role)
    const parts = ROLES.flatMap((role) => {
      const r = last('report', role)
      const s = last('spawn', role)
      if (!r && !s) return []
      if (s && (!r || s.at > r.at)) return [`${role} running or briefed (round ${s.round})`]
      return [`${role} ${r.verdict ?? 'reported'} (round ${r.round})`]
    })
    return [`- ${task}: ${parts.join(', ') || 'no reports yet'}`]
  })
}

/**
 * Open tasks of this session where a worker reported after the last reviewer or tester brief,
 * and no harness agent of the session is still running on it.
 */
export function unreviewedWork(projectDir, state, session) {
  const log = readLog(projectDir)
  return openTasks(projectDir).filter((task) => {
    const events = log.filter((e) => e.task === task)
    const work = events.findLast((e) => e.ev === 'report' && e.role === 'worker' && e.session === session)
    if (!work) return false
    const running = Object.values(state.agents).some((a) => a.task === task && a.session === session && !a.stop)
    if (running) return false
    const after = (role) => events.some((e) => e.ev === 'spawn' && e.role === role && e.at > work.at)
    return !after('reviewer') || !after('tester')
  })
}

// ---------- command line ----------

function main([command, task, ...rest]) {
  const projectDir = process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
  switch (command) {
    case 'status': {
      const lines = statusLines(projectDir)
      const running = withState(projectDir, (s) => Object.entries(s.agents).filter(([, a]) => !a.stop))
      console.log(lines.length ? `Open tasks:\n${lines.join('\n')}` : 'No open tasks.')
      for (const [id, a] of running) console.log(`running: ${a.role} ${id} on ${a.task}${a.sub ? `/${a.sub}` : ''}`)
      return
    }
    case 'show':
      if (!task) throw new Error('show <task>')
      for (const f of taskFiles(projectDir, task)) console.log(`\n===== ${f}\n${fs.readFileSync(path.join(projectDir, f), 'utf8')}`)
      return
    case 'close':
    case 'reopen': {
      if (!task) throw new Error(`${command} <task>`)
      const marker = path.join(taskDir(projectDir, task), 'closed')
      if (!fs.existsSync(taskDir(projectDir, task))) throw new Error(`no task ${task} on the board`)
      if (command === 'close') fs.writeFileSync(marker, `${rest.join(' ') || 'closed'}\n`)
      else fs.rmSync(marker, { force: true })
      appendLog(projectDir, { ev: command, task, why: rest.join(' ') || undefined })
      console.log(`${task} ${command === 'close' ? 'closed' : 'reopened'}.`)
      return
    }
    case 'reset':
      withState(projectDir, (s) => {
        for (const a of Object.values(s.agents)) a.stop ??= Date.now()
        s.pending = {}
      })
      console.log('Forgot running agents and unstarted briefs.')
      return
    default:
      console.log('usage: node .claude/harness/board.mjs status | show <task> | close <task> [why] | reopen <task> | reset')
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
