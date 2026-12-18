// The rules of the role harness, as pure functions: who may be spawned with what brief, what each
// role's report must contain, and which files and commands each role may touch.
// hook.mjs applies them; harness.test.mjs tests them. claude-harness.md explains them in words.

export const ROLES = ['architect', 'log-analyst', 'worker', 'reviewer', 'tester', 'ui-checker', 'clean-room-auditor', 'docs-keeper']
// Roles that change nothing and run only reading commands.
export const READ_ONLY = ['log-analyst', 'reviewer', 'ui-checker', 'clean-room-auditor']
// Roles whose task and scope come from the board, so their brief needs no Goal line.
const GOAL_OPTIONAL = ['reviewer', 'tester', 'ui-checker', 'clean-room-auditor']
// Files the docs keeper may change besides docs/.
const DOC_FILES = ['README.md', 'CLAUDE.md', 'NOTICE.md', 'claude-skills.md', 'claude-harness.md']
export const MAX_WORKERS = 2

// ---------- briefs ----------

const TASK_ID = /^[a-z0-9][a-z0-9-]{1,40}(\/[a-z0-9][a-z0-9-]{0,20})?$/

/** Reads the `Key: value` lines of a brief. Files may also be a `- path` list under `Files:`. */
export function parseBrief(prompt) {
  const text = String(prompt ?? '')
  const line = (key) => text.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'mi'))?.[1].trim() ?? null
  const taskLine = line('Task')
  const [task, sub] = taskLine ? taskLine.replace(/`/g, '').split('/') : [null, null]
  return {
    task: task || null,
    sub: sub || null,
    taskLine,
    round: Number(line('Round') ?? 1) || 1,
    goal: line('Goal'),
    doneWhen: line('Done when'),
    files: parseFiles(text),
  }
}

function parseFiles(text) {
  const lines = text.split(/\r?\n/)
  const at = lines.findIndex((l) => /^Files:/i.test(l))
  if (at < 0) return []
  const items = [lines[at].replace(/^Files:/i, '')]
  for (const l of lines.slice(at + 1)) {
    if (!/^\s*[-*]\s+\S/.test(l)) break
    items.push(l.replace(/^\s*[-*]\s+/, ''))
  }
  return items
    .flatMap((s) => s.split(/[,\s]+/))
    .map((s) => s.replace(/[`'"]/g, '').replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter((s) => s && s !== '-' && !/^\(.*\)$/.test(s))
}

/** What is missing from the brief of a harness role; an empty list means it may be spawned. */
export function briefProblems(role, brief) {
  const problems = []
  if (!brief.taskLine) problems.push('a `Task: <task-id>` line (kebab-case, e.g. `Task: soak-deaths`, or `soak-deaths/t2` for a part)')
  else if (!TASK_ID.test(brief.taskLine.replace(/`/g, ''))) problems.push(`a valid task id (got "${brief.taskLine}"; use lower-case letters, digits and dashes)`)
  if (!GOAL_OPTIONAL.includes(role) && !brief.goal) problems.push('a `Goal:` line saying what the task must achieve')
  if (role === 'worker') {
    if (!brief.files.length) problems.push('a `Files:` line listing every file the worker may change (the guard holds it to them)')
    if (!brief.doneWhen) problems.push('a `Done when:` line with the check that shows the task is finished')
    for (const f of brief.files) {
      const why = forbidden(f) ?? forbidden(`${f.replace(/\/$/, '')}/x`)
      if (why) problems.push(`no file a role may never change (${f}: ${why})`)
    }
  }
  return problems
}

/** Two worker briefs collide when one claims a file, or a folder holding a file, of the other. */
export function filesOverlap(a, b) {
  for (const x of a) {
    for (const y of b) {
      if (x === y || (x.endsWith('/') && y.startsWith(x)) || (y.endsWith('/') && x.startsWith(y))) return `${x} / ${y}`
    }
  }
  return null
}

// ---------- reports ----------

export const REPORT_FORMAT = {
  architect: ['## Approach', '## Spec changes', '## Tasks', '## Open'],
  'log-analyst': ['## Verdict', '## Checked', '## Mismatches', '## Open'],
  worker: ['## Done', '## Changed files', '## Checks', '## Open'],
  reviewer: ['## Verdict', '## Findings'],
  tester: ['## Verdict', '## Checks', '## Tests added', '## Screen check'],
  'ui-checker': ['## Verdict', '## Looked at', '## Findings'],
  'clean-room-auditor': ['## Verdict', '## Compared', '## Findings'],
  'docs-keeper': ['## Done', '## Changed files', '## Open'],
}

const VERDICTS = {
  'log-analyst': ['CONFIRMED', 'MISMATCH'],
  reviewer: ['APPROVE', 'CHANGES'],
  tester: ['PASS', 'FAIL'],
  'ui-checker': ['PASS', 'FAIL'],
  'clean-room-auditor': ['CLEAN', 'CHANGES'],
}

/** The verdict word after `## Verdict`, or null. */
export function verdictOf(role, report) {
  const words = VERDICTS[role]
  if (!words) return null
  const after = String(report ?? '').split(/^## Verdict[^\n]*$/m)[1] ?? ''
  const found = after.match(new RegExp(`\\b(${words.join('|')})\\b`))
  return found ? found[1] : null
}

/** What is missing from a role's final report; an empty list means it is complete. */
export function reportProblems(role, report) {
  const text = String(report ?? '')
  const problems = (REPORT_FORMAT[role] ?? [])
    .filter((h) => !new RegExp(`^${h}\\b`, 'mi').test(text))
    .map((h) => `the heading \`${h}\``)
  if (VERDICTS[role] && text.includes('## Verdict') && !verdictOf(role, text)) {
    problems.push(`one verdict word under \`## Verdict\`: ${VERDICTS[role].join(' or ')}`)
  }
  if (role === 'architect' && /^## Tasks/m.test(text) && !/^\s*(\*\*)?Files:/mi.test(text.split(/^## Tasks/m)[1])) {
    problems.push('a `Files:` line for every task under `## Tasks`')
  }
  return problems
}

// ---------- files ----------

const NEVER = [
  [/(^|\/)\.env(\.[^/]*)?$/i, 'a secrets file'],
  [/^\.claude\//, 'the harness and Claude settings (only the user changes them)'],
  [/^\.git\//, 'git internals'],
  [/^data\//, 'stored logs (git-ignored user data)'],
  [/^parity\//, 'parity data'],
  [/^src\/compare\/rules\/data\//, 'generated rules (only `npm run update-rules` writes them)'],
  [/^(node_modules|dist|dist-server)\//, 'installed or built files'],
]

/** Why no role may write `rel`, or null. */
function forbidden(rel) {
  if (rel === '.env.example') return null
  for (const [pattern, what] of NEVER) if (pattern.test(rel)) return `it is ${what}`
  return null
}

const isTestFile = (p) => /\.test\.tsx?$/.test(p)

/** Files a worker brief covers: the listed files and folders, plus the test file next to each listed file. */
export function workerCovers(files, rel) {
  return files.some((f) => {
    if (f.endsWith('/')) return rel.startsWith(f)
    if (rel === f) return true
    const base = f.replace(/\.(test\.)?tsx?$/, '')
    return base !== f && (rel === `${base}.test.ts` || rel === `${base}.test.tsx`)
  })
}

/**
 * Why `role` may not write the repo-relative path `rel` (posix), or null when it may.
 * `rel` null means the path is outside the project.
 */
export function pathRefusal(role, rel, brief) {
  if (rel === null) return 'it is outside the project folder'
  if (rel === '.env.example') {
    if (role === 'worker' && brief && workerCovers(brief.files, rel)) return null
    return 'only a worker whose brief lists it changes .env.example'
  }
  const never = forbidden(rel)
  if (never) return never
  if (READ_ONLY.includes(role)) return `the ${role} changes nothing; findings go in its report`
  switch (role) {
    case 'architect':
      return rel.startsWith('docs/') ? null : 'the architect writes only under docs/ (specs and design notes); code goes to workers'
    case 'tester':
      return isTestFile(rel) || rel.startsWith('fixtures/') ? null : 'the tester writes only test files (*.test.ts, *.test.tsx) and fixtures/; product code goes back to a worker'
    case 'docs-keeper':
      return rel.startsWith('docs/') || DOC_FILES.includes(rel) ? null : `the docs keeper writes only under docs/ and ${DOC_FILES.join(', ')}`
    case 'worker':
      if (!brief) return 'the harness could not find your brief; report this to the orchestrator'
      return workerCovers(brief.files, rel) ? null : `it is not in your brief's Files (${brief.files.join(', ')}). Report under ## Open what you need and why`
    default:
      return null
  }
}

/** Turns an absolute or relative path into a project-relative posix path, or null if outside. */
export function relativeTo(projectDir, file) {
  const norm = (p) => {
    let s = String(p).replace(/\\/g, '/')
    const msys = s.match(/^\/([a-zA-Z])\/(.*)$/)
    if (msys) s = `${msys[1]}:/${msys[2]}`
    if (/^[a-zA-Z]:/.test(s)) s = s[0].toLowerCase() + s.slice(1)
    return s.replace(/\/+$/, '')
  }
  const root = norm(projectDir)
  let p = norm(file)
  if (!/^([a-z]:)?\//i.test(p)) p = `${root}/${p.replace(/^\.\//, '')}`
  const parts = []
  for (const seg of p.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  p = parts.join('/')
  const win = /^[a-z]:/.test(root)
  const [a, b] = win ? [p.toLowerCase(), root.toLowerCase()] : [p, root]
  if (a === b) return ''
  return a.startsWith(`${b}/`) ? p.slice(root.length + 1) : null
}

// ---------- commands ----------

const COMMAND_RULES = [
  [/(^|[\s'"=/\\(])\.env(?![.\w-]*example)([.\s'")|;&]|$)/i, 'it names the secrets file .env (never read or print it)'],
  [/\bgit\s+(commit|push|pull|fetch|reset|checkout|switch|restore|clean|stash|rebase|merge|tag|cherry-pick|revert|am|apply|rm|mv|worktree|branch\s+-[dDmM]|update-ref|config)\b/, 'only the orchestrator, on the user\'s word, changes git state'],
  [/\bnpm\s+(version|publish|install|i|add|uninstall|remove|update|ci|link|exec|x)\b/, 'packages and versions are not changed by a role (name a needed package under ## Open)'],
  [/\b(npx|pnpm|yarn|bunx?)\s+(?!vitest\b|tsc\b|vite\b)/, 'only `npx vitest`, `npx tsc` and `npx vite` are run through npx'],
  [/\bgh\s+/, 'roles do not talk to GitHub'],
  [/\b(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b/i, 'no network calls from a role (find-log-ids --live is the way to ask Warcraft Logs)'],
  [/\brm\s+(-\w*[rf]\w*\s+)+|\bRemove-Item\b[^|;]*-Recurse|\brmdir\b|\brd\s+\/s\b|\bdel\s+\/[sq]\b/i, 'no recursive or forced deletes'],
  [/\bnpm\s+run\s+update-rules\b/, 'regenerating the Compare rules is the patch-update skill\'s job, with the user'],
  [/\b(docker|podman|ssh|scp)\b/, 'no containers or remote machines from a role'],
]

// Checked with quoted text blanked out, so a search pattern like "cp " does not count.
const WRITE_RULES = [
  [/\bsed\s+(-\w*\s+)*-i|\bperl\s+-\w*i|\b(Set-Content|Add-Content|Out-File|New-Item|Copy-Item|Move-Item|Rename-Item|tee)\b|(^|[\s;&|(])(cp|mv|touch|chmod|ln)\s/i,
    'files change only through Write and Edit, so the guard sees every change'],
]

const SAFE_TARGET = /^(\/dev\/null|\$null|nul|&\d|\$env:TEMP.*|\$TEMP.*|\/tmp\/.*|.*[/\\]Temp[/\\].*)$/i

/** Writing redirections (`> file`, `>> file`) whose target is not a null device or temp folder. */
function writesFile(command) {
  const bare = command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""')
  for (const m of bare.matchAll(/(^|[^0-9&<>=\-])>{1,2}\s*([^\s|;&)]+)/g)) {
    if (!SAFE_TARGET.test(m[2])) return m[2]
  }
  for (const m of bare.matchAll(/\d>{1,2}\s*([^\s&|;)][^\s|;)]*)/g)) {
    if (!SAFE_TARGET.test(m[1])) return m[1]
  }
  return null
}

// The read-only roles read; these are the commands they need.
const READING_COMMANDS = [
  /^git\s+(diff|log|show|status|blame|grep|ls-files|rev-parse|merge-base|cat-file)\b/,
  /^(ls|cat|head|tail|wc|grep|rg|find|sort|uniq|cut|tr|diff|file|stat|pwd|echo|which|type|jq)\b/,
  /^sed\s+-n\b/,
  /^node\s+(\.\/)?\.claude\/skills\/find-log-ids\//,
  /^npm\s+(test|run\s+(typecheck|build|test))\b/,
  /^npx\s+(vitest|tsc)\b/,
  /^(Get-Content|Get-ChildItem|Select-String|Get-Item|Test-Path|Measure-Object|Select-Object|Where-Object|Sort-Object|ForEach-Object|Format-\w+|gci|gc|sls|ls|dir)\b/i,
  /^cd\s/,
]

/** Why `role` may not run `command`, or null when it may. */
export function commandRefusal(role, command) {
  const cmd = String(command ?? '').trim()
  for (const [pattern, why] of COMMAND_RULES) if (pattern.test(cmd)) return why
  const bare = cmd.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""')
  for (const [pattern, why] of WRITE_RULES) if (pattern.test(bare)) return why
  const target = writesFile(cmd)
  if (target) return `it writes to ${target}; ${READ_ONLY.includes(role) ? `the ${role} changes nothing` : 'files change only through Write and Edit'}`
  if (READ_ONLY.includes(role)) {
    const segments = cmd.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""').split(/\|\||&&|[|;\n]/).map((s) => s.trim()).filter(Boolean)
    const bad = segments.find((s) => !READING_COMMANDS.some((r) => r.test(s)))
    if (bad) return `the ${role} runs only reading commands (git diff/log/show, grep, cat, npm test, ...); "${bad.slice(0, 60)}" is not one`
  }
  return null
}
