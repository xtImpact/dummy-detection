import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { briefProblems, commandRefusal, filesOverlap, parseBrief, pathRefusal, relativeTo, reportProblems, verdictOf } from './protocol.mjs'

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hook.mjs')

const WORKER_BRIEF = `Task: soak-deaths/t1
Round: 1
Goal: count deaths in the soak table
Files:
- src/bosses/ulatek/engine/soaks.ts
- src/bosses/ulatek/screens/
Done when: soaks.test.ts covers a death before the soak`

const WORKER_REPORT = '## Done\nAdded it.\n## Changed files\n- src/bosses/ulatek/engine/soaks.ts\n## Checks\nnpm test: pass\n## Open\nNone'

describe('briefs', () => {
  it('reads the lines and the file list', () => {
    const b = parseBrief(WORKER_BRIEF)
    expect(b).toMatchObject({ task: 'soak-deaths', sub: 't1', round: 1, goal: 'count deaths in the soak table' })
    expect(b.files).toEqual(['src/bosses/ulatek/engine/soaks.ts', 'src/bosses/ulatek/screens/'])
    expect(parseBrief('Task: x-y\nFiles: `a.ts`, b.ts\n').files).toEqual(['a.ts', 'b.ts'])
  })

  it('asks a worker brief for task, goal, files and a done check', () => {
    expect(briefProblems('worker', parseBrief(WORKER_BRIEF))).toEqual([])
    expect(briefProblems('worker', parseBrief('Goal: x'))).toHaveLength(3)
    expect(briefProblems('worker', parseBrief(''))).toHaveLength(4)
    expect(briefProblems('reviewer', parseBrief('Task: soak-deaths'))).toEqual([])
    expect(briefProblems('architect', parseBrief('Task: Soak Deaths\nGoal: x'))[0]).toMatch(/valid task id/)
  })

  it('never lets a brief hand out secrets, data or generated files', () => {
    for (const f of ['.env', 'data/', 'src/compare/rules/data/x.json', '.claude/settings.json']) {
      expect(briefProblems('worker', parseBrief(`Task: a-b\nGoal: x\nFiles: ${f}\nDone when: y`)).join()).toMatch(/never change/)
    }
  })

  it('finds clashing worker files, folders included', () => {
    expect(filesOverlap(['src/a.ts'], ['src/b.ts'])).toBeNull()
    expect(filesOverlap(['src/x/'], ['src/x/y.ts'])).toBe('src/x/ / src/x/y.ts')
  })
})

describe('reports', () => {
  it('checks the headings of each role', () => {
    expect(reportProblems('worker', WORKER_REPORT)).toEqual([])
    expect(reportProblems('worker', '## Done\nok')).toHaveLength(3)
    expect(reportProblems('architect', '## Approach\n## Spec changes\n## Tasks\n### T1\n## Open')[0]).toMatch(/Files:/)
  })

  it('needs a verdict word from the reviewer and the tester', () => {
    expect(verdictOf('reviewer', '## Verdict\nCHANGES\n## Findings\n- x')).toBe('CHANGES')
    expect(reportProblems('reviewer', '## Verdict\nlooks fine\n## Findings\n')).toHaveLength(1)
    expect(verdictOf('tester', '## Verdict\n**PASS**')).toBe('PASS')
    expect(verdictOf('log-analyst', '## Verdict\nMISMATCH: two ids')).toBe('MISMATCH')
    expect(reportProblems('clean-room-auditor', '## Verdict\nCLEAN\n## Compared\nx\n## Findings\nNone')).toEqual([])
    expect(briefProblems('ui-checker', parseBrief('Task: soak-deaths'))).toEqual([])
    expect(briefProblems('docs-keeper', parseBrief('Task: soak-deaths'))).toHaveLength(1)
  })
})

describe('files', () => {
  const brief = parseBrief(WORKER_BRIEF)

  it('holds a worker to its brief, plus the test next to each listed file', () => {
    expect(pathRefusal('worker', 'src/bosses/ulatek/engine/soaks.ts', brief)).toBeNull()
    expect(pathRefusal('worker', 'src/bosses/ulatek/engine/soaks.test.ts', brief)).toBeNull()
    expect(pathRefusal('worker', 'src/bosses/ulatek/screens/soakPanel.tsx', brief)).toBeNull()
    expect(pathRefusal('worker', 'src/engine/kit/index.ts', brief)).toMatch(/not in your brief/)
    expect(pathRefusal('worker', 'src/x.ts', null)).toMatch(/could not find your brief/)
  })

  it('gives each other role its own corner', () => {
    expect(pathRefusal('architect', 'docs/spec/ulatek-p1.md', null)).toBeNull()
    expect(pathRefusal('architect', 'src/a.ts', null)).not.toBeNull()
    expect(pathRefusal('tester', 'src/a.test.ts', null)).toBeNull()
    expect(pathRefusal('tester', 'fixtures/mechanics/soaks.ts', null)).toBeNull()
    expect(pathRefusal('tester', 'src/a.ts', null)).not.toBeNull()
    expect(pathRefusal('reviewer', 'docs/x.md', null)).not.toBeNull()
  })

  it('keeps every role out of secrets, data, generated rules and the harness', () => {
    const all = parseBrief('Task: a-b\nFiles: ./\n')
    for (const p of ['.env', '.env.local', 'data/logs/x/meta.json', 'src/compare/rules/data/a.json', '.claude/settings.json', null]) {
      expect(pathRefusal('worker', p, all)).not.toBeNull()
    }
  })

  it('keeps the checking roles read-only and the docs keeper in the docs', () => {
    for (const role of ['log-analyst', 'ui-checker', 'clean-room-auditor']) {
      expect(pathRefusal(role, 'docs/spec/x.md', null)).toMatch(/changes nothing/)
      expect(commandRefusal(role, 'git diff -- src && grep -rn x src')).toBeNull()
      expect(commandRefusal(role, 'npm run dev')).not.toBeNull()
    }
    expect(commandRefusal('log-analyst', 'node .claude/skills/find-log-ids/scripts/find-log-ids.mjs ABC soak --live')).toBeNull()
    expect(pathRefusal('docs-keeper', 'docs/architecture.md', null)).toBeNull()
    expect(pathRefusal('docs-keeper', 'NOTICE.md', null)).toBeNull()
    expect(pathRefusal('docs-keeper', 'src/a.ts', null)).not.toBeNull()
  })

  it('turns Windows, Git Bash and relative paths into project paths', () => {
    expect(relativeTo('D:\\dummy-detector', 'D:\\dummy-detector\\src\\a.ts')).toBe('src/a.ts')
    expect(relativeTo('D:\\dummy-detector', 'd:/dummy-detector/src/a.ts')).toBe('src/a.ts')
    expect(relativeTo('D:\\dummy-detector', '/d/dummy-detector/src/a.ts')).toBe('src/a.ts')
    expect(relativeTo('D:\\dummy-detector', 'src/../.env')).toBe('.env')
    expect(relativeTo('D:\\dummy-detector', 'D:\\dummy-detector-old\\a.ts')).toBeNull()
    expect(relativeTo('/home/u/dd', '/home/u/dd/src/a.ts')).toBe('src/a.ts')
  })
})

describe('commands', () => {
  it('lets roles run the checks', () => {
    for (const c of ['npm test', 'npm run typecheck', 'npx vitest run src/a.test.ts 2>&1 | tail -20', 'git diff -- src', 'node .claude/skills/find-log-ids/scripts/find-log-ids.mjs ABC soak']) {
      expect(commandRefusal('worker', c)).toBeNull()
    }
    expect(commandRefusal('reviewer', 'cd /d/dummy-detector && git diff --stat && grep -rn "cp " src | head')).toBeNull()
  })

  it('refuses secrets, git changes, installs, network, deletes and side writes', () => {
    for (const c of ['cat .env', 'Get-Content D:\\dummy-detector\\.env', 'type .env.local', 'git commit -m x', 'git push', 'git checkout -- src',
      'npm install left-pad', 'npx some-tool', 'gh pr create', 'curl https://x', 'rm -rf data', 'sed -i s/a/b/ src/a.ts', 'echo x > src/a.ts',
      'Set-Content src/a.ts x', 'npm run update-rules']) {
      expect(commandRefusal('worker', c), c).not.toBeNull()
    }
    expect(commandRefusal('worker', 'node -e "console.log(process.env.HOME)"')).toBeNull()
    expect(commandRefusal('worker', 'cat .env.example')).toBeNull()
    expect(commandRefusal('worker', 'npm test > /dev/null 2>&1')).toBeNull()
  })

  it('lets the reviewer only read', () => {
    expect(commandRefusal('reviewer', 'npm run dev')).not.toBeNull()
    expect(commandRefusal('reviewer', 'node -e "1"')).not.toBeNull()
  })
})

describe('hook', () => {
  let dir
  let transcript
  const run = (event, input) => {
    const r = spawnSync(process.execPath, [HOOK, event], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: 'utf8' })
    expect(r.stderr).toBe('')
    return r.stdout ? JSON.parse(r.stdout) : null
  }
  const denied = (o) => o?.hookSpecificOutput?.permissionDecision === 'deny'
  const spawnWorker = (id, prompt) => run('pre-tool', { session_id: 's1', transcript_path: transcript, tool_name: 'Agent', tool_use_id: `tu-${id}`, tool_input: { subagent_type: 'worker', prompt } })
  const asAgent = (id, role, rest) => ({ session_id: 's1', transcript_path: transcript, agent_id: id, agent_type: role, ...rest })
  const writeTranscript = (id, prompt, handback) => {
    const sub = path.join(dir, 'transcripts', 's1', 'subagents')
    fs.mkdirSync(sub, { recursive: true })
    const lines = [{ type: 'user', message: { role: 'user', content: prompt } }]
    if (handback) lines.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'SubagentHandback', input: { message: handback } }] } })
    fs.writeFileSync(path.join(sub, `agent-${id}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'))
    fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify({ toolUseId: `tu-${id}` }))
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-'))
    transcript = path.join(dir, 'transcripts', 's1.jsonl')
  })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('ignores agents and sessions outside the harness', () => {
    expect(run('pre-tool', { session_id: 's1', tool_name: 'Agent', tool_input: { subagent_type: 'Explore', prompt: 'look' } })).toBeNull()
    expect(run('pre-tool', { session_id: 's1', tool_name: 'Bash', tool_input: { command: 'git push' } })).toBeNull()
    expect(run('pre-tool', { session_id: 's1', agent_type: 'Explore', tool_name: 'Bash', tool_input: { command: 'git push' } })).toBeNull()
    expect(run('stop', { session_id: 's1' })).toBeNull()
  })

  it('refuses a bad brief, the orchestrator as subagent and a third worker', () => {
    expect(denied(spawnWorker('w0', 'Task: soak-deaths\nGoal: x'))).toBe(true)
    expect(denied(run('pre-tool', { session_id: 's1', tool_name: 'Agent', tool_input: { subagent_type: 'orchestrator', prompt: 'Task: a-b' } }))).toBe(true)
    expect(spawnWorker('w1', WORKER_BRIEF)).toBeNull()
    expect(spawnWorker('w2', 'Task: soak-deaths/t2\nGoal: x\nFiles: src/bosses/ulatek/screens/a.ts\nDone when: y').hookSpecificOutput.permissionDecisionReason).toMatch(/clash/)
    expect(spawnWorker('w2', 'Task: soak-deaths/t2\nGoal: x\nFiles: src/b.ts\nDone when: y')).toBeNull()
    expect(spawnWorker('w3', 'Task: soak-deaths/t3\nGoal: x\nFiles: src/c.ts\nDone when: y').hookSpecificOutput.permissionDecisionReason).toMatch(/2 workers/)
  })

  it('carries a worker from brief to board and holds it to its files', () => {
    spawnWorker('w1', WORKER_BRIEF)
    writeTranscript('w1', WORKER_BRIEF)
    const start = run('subagent-start', asAgent('agent-w1', 'worker'))
    expect(start.hookSpecificOutput.additionalContext).toMatch(/worker for task soak-deaths\/t1/)
    expect(start.hookSpecificOutput.additionalContext).toMatch(/01-brief-worker-t1\.md/)

    const write = (file) => run('pre-tool', asAgent('w1', 'worker', { tool_name: 'Edit', tool_input: { file_path: path.join(dir, file) } }))
    expect(write('src/bosses/ulatek/engine/soaks.ts')).toBeNull()
    expect(denied(write('src/engine/kit/index.ts'))).toBe(true)
    expect(denied(write('.env'))).toBe(true)

    expect(denied(run('pre-tool', asAgent('w1', 'worker', { tool_name: 'SubagentHandback', tool_input: { message: '## Done' } })))).toBe(true)
    expect(denied(run('pre-tool', asAgent('w1', 'worker', { tool_name: 'Agent', tool_input: { subagent_type: 'Explore', prompt: 'x' } })))).toBe(true)

    expect(run('subagent-stop', asAgent('w1', 'worker', { stop_hook_active: false, last_assistant_message: 'done' })).decision).toBe('block')
    writeTranscript('w1', WORKER_BRIEF, WORKER_REPORT)
    expect(run('subagent-stop', asAgent('w1', 'worker', { stop_hook_active: false, last_assistant_message: 'Handed back.' }))).toBeNull()
    const files = fs.readdirSync(path.join(dir, '.claude', 'board', 'tasks', 'soak-deaths'))
    expect(files).toEqual(['01-brief-worker-t1.md', '02-worker-t1-r1.md'])

    expect(denied(run('pre-tool', { session_id: 's1', tool_name: 'SendMessage', tool_input: { to: 'w1', message: 'fix it' } }))).toBe(true)
    expect(run('prompt', { session_id: 's1' }).hookSpecificOutput.additionalContext).toMatch(/soak-deaths: worker reported/)

    // The main session may not stop until a reviewer and a tester were briefed after the work.
    expect(run('stop', { session_id: 's1', stop_hook_active: false }).decision).toBe('block')
    expect(run('stop', { session_id: 's1', stop_hook_active: true })).toBeNull()
    for (const role of ['reviewer', 'tester']) {
      expect(run('pre-tool', { session_id: 's1', tool_name: 'Agent', tool_use_id: `tu-${role}`, tool_input: { subagent_type: role, prompt: 'Task: soak-deaths\nRound: 1' } })).toBeNull()
    }
    expect(run('stop', { session_id: 's1', stop_hook_active: false })).toBeNull()
  })
})
