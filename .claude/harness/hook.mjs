// The one hook command of the role harness. .claude/settings.json calls it as
// `node .claude/harness/hook.mjs <event>` with the hook's JSON on stdin; it answers on stdout.
// It only acts on the harness roles (ROLES in protocol.mjs) and the session that
// briefs them; other agents and ordinary sessions pass through untouched.

import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  MAX_WORKERS, REPORT_FORMAT, ROLES, briefProblems, commandRefusal, filesOverlap, parseBrief, pathRefusal, relativeTo, reportProblems,
  verdictOf,
} from './protocol.mjs'
import { appendLog, isClosed, projectDirOf, statusLines, taskFiles, unreviewedWork, withState, writeTaskFile } from './board.mjs'

const BRIEF_TEMPLATE = `Start the brief with these lines:
Task: <task-id>            (same id for every role of one change; a part: <task-id>/t2)
Round: <n>                 (1 unless this is a fix round)
Goal: <one sentence>
Files: <path>, <path>      (worker only: every file it may change; a folder ends with /)
Done when: <check>         (worker only)`

const READING = 'You change nothing. Only reading commands (git diff/log/show, grep, cat, npm test, npm run typecheck, the find-log-ids script).'
const LIMITS = {
  architect: 'You write only under docs/ (specs, design notes). No git changes, installs or network calls.',
  'log-analyst': READING,
  worker: null,
  reviewer: READING,
  'ui-checker': `${READING} The dev server goes through the preview tool.`,
  'clean-room-auditor': READING,
  'docs-keeper': 'You write only under docs/ and README.md, CLAUDE.md, NOTICE.md, claude-skills.md, claude-harness.md.',
  tester: 'You write only test files (*.test.ts, *.test.tsx) and fixtures/. Product code that fails goes back to a worker through your report.',
}

const out = (value) => process.stdout.write(JSON.stringify(value))
const deny = (reason) => out({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `[harness] ${reason}` } })
const context = (hookEventName, additionalContext) => out({ hookSpecificOutput: { hookEventName, additionalContext } })
const block = (reason) => out({ decision: 'block', reason: `[harness] ${reason}` })

const roleOf = (input) => (ROLES.includes(input.agent_type) ? input.agent_type : null)
const bareId = (id) => String(id ?? '').replace(/^agent-/, '')
const label = (b) => `${b.task}${b.sub ? `/${b.sub}` : ''}`

/** A subagent's own transcript: the session transcript's folder, then subagents/agent-<id>.jsonl. */
function subTranscript(input) {
  if (input.agent_transcript_path) return input.agent_transcript_path
  const tp = input.transcript_path
  if (!tp || !input.agent_id) return null
  if (path.basename(tp).startsWith('agent-')) return tp
  return path.join(path.dirname(tp), path.basename(tp, '.jsonl'), 'subagents', `agent-${bareId(input.agent_id)}.jsonl`)
}

function readLines(file, limit = Infinity) {
  try {
    const text = fs.readFileSync(file, 'utf8')
    return (limit === Infinity ? text : text.slice(0, limit)).split('\n').filter(Boolean).flatMap((l) => {
      try {
        return [JSON.parse(l)]
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

const textOf = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c) => c.type === 'text').map((c) => c.text).join('\n') : '')

/** The brief a subagent was spawned with: the first user message of its transcript, else what SubagentStart bound. */
function briefOf(input, state) {
  const first = readLines(subTranscript(input), 400_000).find((l) => l.type === 'user' && textOf(l.message?.content))
  if (first) {
    const brief = parseBrief(textOf(first.message.content))
    if (brief.task) return brief
  }
  const bound = state.agents[bareId(input.agent_id)]
  return bound?.task ? bound : null
}

/** The final report: the last handback message in the transcript, else the last assistant text. */
function reportOf(input) {
  const lines = readLines(subTranscript(input))
  for (const l of lines.reverse()) {
    for (const c of l.type === 'assistant' && Array.isArray(l.message?.content) ? l.message.content : []) {
      if (c.type === 'tool_use' && c.name === 'SubagentHandback' && c.input?.message) return c.input.message
    }
  }
  return input.last_assistant_message ?? ''
}

// ---------- events ----------

function preTool(input, projectDir) {
  const role = roleOf(input)
  const tool = input.tool_name
  const ti = input.tool_input ?? {}

  if (tool === 'Agent' || tool === 'Task') {
    if (role) return deny('Roles do not brief other agents. Put what you need under ## Open; the orchestrator decides.')
    const type = ti.subagent_type
    if (type === 'orchestrator') return deny('The orchestrator is the main session, not a subagent: use /orchestrate here, or `claude --agent orchestrator`.')
    if (!ROLES.includes(type)) return
    const brief = parseBrief(ti.prompt)
    const problems = briefProblems(type, brief)
    if (problems.length) return deny(`The ${type} brief needs ${problems.join('; ')}.\n${BRIEF_TEMPLATE}`)
    if (isClosed(projectDir, brief.task)) return deny(`Task ${brief.task} is closed. Reopen it (node .claude/harness/board.mjs reopen ${brief.task}) or pick a new id.`)
    const refusal = withState(projectDir, (state) => {
      const running = [...Object.values(state.agents).filter((a) => !a.stop), ...Object.values(state.pending)]
      if (type === 'worker') {
        const mine = running.filter((a) => a.role === 'worker' && a.session === input.session_id)
        if (mine.length >= MAX_WORKERS) return `${MAX_WORKERS} workers are already running (${mine.map(label).join(', ')}). Wait for one to report.`
        for (const other of running.filter((a) => a.role === 'worker')) {
          const clash = filesOverlap(brief.files, other.files ?? [])
          if (clash) return `Files clash with the running worker on ${label(other)} (${clash}). Give each worker its own files, or wait.`
        }
      }
      const key = input.tool_use_id || randomUUID()
      state.pending[key] = { role: type, task: brief.task, sub: brief.sub, round: brief.round, files: brief.files, session: input.session_id, at: Date.now() }
      return null
    })
    if (refusal) return deny(refusal)
    const file = writeTaskFile(projectDir, brief.task, `brief-${type}${brief.sub ? `-${brief.sub}` : ''}`, `${ti.prompt}\n`)
    appendLog(projectDir, { ev: 'spawn', role: type, task: brief.task, sub: brief.sub, round: brief.round, session: input.session_id, file })
    return
  }

  if (tool === 'SendMessage') {
    const to = bareId(ti.to)
    const agent = withState(projectDir, (s) => s.agents[to])
    if (agent?.role === 'worker') {
      return deny(`Workers do one task each. Brief a fresh worker for ${label(agent)} (Round: ${(agent.round ?? 1) + 1}) with what it should change; its earlier report is on the board.`)
    }
    return
  }

  if (!role) return

  if (tool === 'SubagentHandback') {
    const problems = reportProblems(role, ti.message)
    if (problems.length) return deny(`Your report needs ${problems.join('; ')}. Headings, in order: ${REPORT_FORMAT[role].join(', ')}.`)
    return
  }

  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
    const file = ti.file_path ?? ti.notebook_path
    const rel = file ? relativeTo(projectDir, file) : null
    const brief = role === 'worker' ? withState(projectDir, (s) => briefOf(input, s)) : null
    const why = pathRefusal(role, rel, brief)
    if (why) {
      appendLog(projectDir, { ev: 'deny', role, agent: bareId(input.agent_id), tool, target: rel ?? file, why })
      return deny(`Not ${rel ?? file}: ${why}.`)
    }
    return
  }

  if (tool === 'Bash' || tool === 'PowerShell') {
    const why = commandRefusal(role, ti.command)
    if (why) {
      appendLog(projectDir, { ev: 'deny', role, agent: bareId(input.agent_id), tool, target: String(ti.command).slice(0, 200), why })
      return deny(`Not run: ${why}.`)
    }
  }
}

function subagentStart(input, projectDir) {
  const role = roleOf(input)
  if (!role) return
  const id = bareId(input.agent_id)
  const metaFile = subTranscript(input)?.replace(/\.jsonl$/, '.meta.json')
  let toolUseId = null
  try {
    toolUseId = JSON.parse(fs.readFileSync(metaFile, 'utf8')).toolUseId ?? null
  } catch {}
  const agent = withState(projectDir, (state) => {
    let key = toolUseId && state.pending[toolUseId] ? toolUseId : null
    key ??= Object.entries(state.pending)
      .filter(([, p]) => p.role === role && p.session === input.session_id)
      .sort(([, a], [, b]) => a.at - b.at)[0]?.[0]
    const entry = key ? state.pending[key] : { role, session: input.session_id }
    if (key) delete state.pending[key]
    state.agents[id] = { ...entry, start: Date.now() }
    return state.agents[id]
  })
  appendLog(projectDir, { ev: 'start', role, task: agent.task, sub: agent.sub, agent: id, session: input.session_id })
  if (!agent.task) return context('SubagentStart', `[harness] You are the ${role}, but your brief had no Task line. Report that to the orchestrator.`)
  const board = taskFiles(projectDir, agent.task)
  const limits = role === 'worker'
    ? `You may change only: ${agent.files.join(', ')} (and the test file next to each). Anything else you need goes under ## Open, with why.`
    : LIMITS[role]
  return context('SubagentStart', [
    `[harness] You are the ${role} for task ${label(agent)}, round ${agent.round}. You answer only to the orchestrator, through your final report; no other role reads your messages.`,
    board.length ? `Board of this task, oldest first (read the design and reports that concern you before you start):\n${board.map((f) => `- ${f}`).join('\n')}` : 'The board of this task is empty: yours is the first report.',
    `Your final report must have these headings, in order: ${REPORT_FORMAT[role].join(', ')}. The harness checks it and files it on the board for the next role.`,
    `Limits the harness enforces: ${limits} No commits, pushes, installs, network calls or reading .env.`,
  ].join('\n\n'))
}

function subagentStop(input, projectDir) {
  const role = roleOf(input)
  if (!role) return
  const id = bareId(input.agent_id)
  const report = reportOf(input)
  const problems = reportProblems(role, report)
  if (problems.length && !input.stop_hook_active) {
    return block(`Your report needs ${problems.join('; ')}. Send the whole report again with the headings ${REPORT_FORMAT[role].join(', ')}.`)
  }
  const agent = withState(projectDir, (state) => {
    const a = state.agents[id] ?? { role, session: input.session_id, start: Date.now() }
    if (!a.task) Object.assign(a, briefOf(input, state) ?? {})
    a.stop = Date.now()
    state.agents[id] = a
    return a
  })
  if (!agent.task) return
  const verdict = verdictOf(role, report)
  const file = writeTaskFile(projectDir, agent.task, `${role}${agent.sub ? `-${agent.sub}` : ''}-r${agent.round ?? 1}`,
    `<!-- ${role} ${id}, round ${agent.round ?? 1}${verdict ? `, ${verdict}` : ''}${problems.length ? ', report format incomplete' : ''} -->\n\n${report}\n`)
  appendLog(projectDir, { ev: 'report', role, task: agent.task, sub: agent.sub, round: agent.round ?? 1, verdict, agent: id, session: agent.session ?? input.session_id, file, incomplete: problems.length > 0 || undefined })
}

function sessionStart(input, projectDir) {
  const lines = statusLines(projectDir)
  if (lines.length) return context('SessionStart', `[harness] Open tasks on the board (node .claude/harness/board.mjs status | show <task> | close <task>):\n${lines.join('\n')}`)
}

function userPrompt(input, projectDir) {
  const lines = statusLines(projectDir, input.session_id)
  if (lines.length) return context('UserPromptSubmit', `[harness] Your open tasks:\n${lines.join('\n')}`)
}

function stop(input, projectDir) {
  if (input.stop_hook_active || roleOf(input)) return
  const tasks = withState(projectDir, (state) => unreviewedWork(projectDir, state, input.session_id))
  if (!tasks.length) return
  return block(`Workers changed code on ${tasks.join(', ')} after the last reviewer and tester briefs. Brief a reviewer and a tester before you report the work as done. If you are stopping on purpose (a question to the user, or the task is dropped), say so and close or keep it: node .claude/harness/board.mjs close <task> <why>.`)
}

const EVENTS = { 'pre-tool': preTool, 'subagent-start': subagentStart, 'subagent-stop': subagentStop, 'session-start': sessionStart, prompt: userPrompt, stop }

const event = process.argv[2]
let input = {}
try {
  input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}')
  EVENTS[event]?.(input, projectDirOf(input))
} catch (error) {
  // A broken harness must not stop ordinary work, but it must not wave a role through either.
  if (event === 'pre-tool' && roleOf(input)) deny(`The harness hook failed (${error.message}); report this to the orchestrator.`)
  else process.stderr.write(`[harness] ${event}: ${error.stack ?? error}\n`)
}
