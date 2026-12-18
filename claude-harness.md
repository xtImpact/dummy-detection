# The role harness

For a change bigger than a quick fix, Claude Code can work as a small team: an orchestrator
that talks to you, an architect and a log analyst who plan, workers who build, a reviewer, a tester,
a UI checker and a clean-room auditor who check, and a docs keeper who updates the docs. Each role is a Claude Code agent
in [.claude/agents/](.claude/agents/). Hooks in [.claude/settings.json](.claude/settings.json) keep
the lines between them: they check every brief and every report, keep each role to its own files,
and file everything on a board that the next role reads.

Start it in a session with **`/orchestrate <what you want>`**, or from a terminal with
`claude --agent orchestrator`. Ordinary sessions work as before: the hooks only act when one of
the harness roles is involved.

## Roles

| Role | Does | May change | Report |
|---|---|---|---|
| [orchestrator](.claude/agents/orchestrator.md) | The main session: talks to you, briefs the others, runs fix rounds, runs the final checks | anything, but leaves feature work to workers | to you |
| [architect](.claude/agents/architect.md) | Decides how the change fits the architecture, writes the spec first, splits the work into tasks with separate files | `docs/` | Approach, Spec changes, Tasks, Open |
| [worker](.claude/agents/worker.md) | One task, test first. A fresh worker for every task and every fix round, at most two at once | the `Files:` of its brief, plus the test file next to each | Done, Changed files, Checks, Open |
| [log-analyst](.claude/agents/log-analyst.md) | Checks the spec's spell, NPC and phase numbers against real logs with find-log-ids, before workers start | nothing; reading commands only | Verdict (CONFIRMED or MISMATCH), Checked, Mismatches, Open |
| [reviewer](.claude/agents/reviewer.md) | Judges the change: security first, then quality, then simplicity | nothing; reading commands only | Verdict (APPROVE or CHANGES), Findings |
| [tester](.claude/agents/tester.md) | Runs typecheck, tests and both builds, adds tests for spec edges, checks the numbers on screen | `*.test.ts(x)`, `fixtures/` | Verdict (PASS or FAIL), Checks, Tests added, Screen check |
| [ui-checker](.claude/agents/ui-checker.md) | Looks at changed panels at two widths, light and dark, empty and full, against `docs/ui.md` | nothing; reading commands only | Verdict (PASS or FAIL), Looked at, Findings |
| [clean-room-auditor](.claude/agents/clean-room-auditor.md) | Checks that code and texts are not copied from the earlier dashboard, and that third-party material is licensed and in `NOTICE.md` | nothing; reading commands only | Verdict (CLEAN or CHANGES), Compared, Findings |
| [docs-keeper](.claude/agents/docs-keeper.md) | After the change passes, brings architecture, README, NOTICE, CLAUDE.md and the skill docs into step | `docs/`, `README.md`, `CLAUDE.md`, `NOTICE.md`, `claude-skills.md`, `claude-harness.md` | Done, Changed files, Open |

The order:

1. The **architect** plans and writes the spec. When the spec has new game numbers, the **log analyst** checks them first.
2. **Workers** build, two at once when their tasks are independent.
3. The checks run together: always the **reviewer** and the **tester**, the **UI checker** when
   something on screen changed, and the **clean-room auditor** for new mechanics, panels, texts or
   anything ported.
4. Any CHANGES or FAIL starts a fix round with fresh workers, up to three rounds.
5. The **docs keeper** updates the docs once everything passes.

A one- or two-file change may skip the architect, but code always goes to the reviewer and the tester.

## Lines between the roles

Every line goes through the orchestrator. The roles never talk to each other or to you: each gets
a brief and answers with one report. The board carries what one role leaves for the next.

```
          you
           │
      orchestrator ── board (.claude/board/tasks/<task>/)
      │    │     │        ▲ every brief and report is filed here
 architect, log-analyst · worker×2 · reviewer, tester, ui-checker, clean-room-auditor · docs-keeper
```

**A brief** starts with these lines. The hook refuses a brief without them and says what is missing:

```
Task: soak-deaths/t1     task id (kebab-case); a part of the task after the slash
Round: 1                 the fix round
Goal: one sentence       (not needed for reviewer, tester, ui-checker, clean-room-auditor)
Files: a.ts, b/          worker only: every file it may change; a folder ends with /
Done when: the check     worker only
```

**A report** has the role's headings from the table above. A role that hands back a report
without them is sent back once to complete it.

## What the hooks do

All of it is in [.claude/harness/](.claude/harness/): `protocol.mjs` (the rules), `hook.mjs` (the
events), `board.mjs` (the board), `harness.test.mjs` (tests, run by `npm test`).

| Event | What happens |
|---|---|
| Briefing a role (`Agent`) | Checks the brief's lines. Refuses briefing the orchestrator as a subagent, a third worker, a worker whose files clash with a running one, and a task that is closed. Files the brief on the board |
| A role starts | Tells it its task and round, the board files to read, its report headings and its limits |
| A role writes a file | Architect only `docs/`, docs keeper only `docs/` and the root docs, tester only tests and `fixtures/`, worker only its brief's files, the four checking roles nothing. No role writes `.env*` (except `.env.example` when listed), `.claude/`, `data/`, `parity/`, `src/compare/rules/data/`, `node_modules/` or `dist*/` |
| A role runs a command | Refuses commands that name `.env`, change git state (commit, push, checkout, stash, ...), install packages, reach the network or GitHub, delete recursively, write files past the guard (`sed -i`, `> file`, `cp`, ...), run `update-rules` or containers. The log analyst, reviewer, UI checker and auditor run only reading commands |
| A role reports | Checks the headings and verdict, files the report on the board |
| Continuing a worker (`SendMessage`) | Refused: a fix round gets a fresh worker with `Round: n+1` |
| You send a message | The orchestrator sees its open tasks |
| A session starts | It sees all open tasks on the board |
| The main session ends a turn | Sent back once when a worker reported after the last reviewer and tester briefs |

Roles also have the `Agent` tool removed, so they can't brief agents of their own.

## The board

`.claude/board/` is git-ignored and local to this computer. Each task gets a folder of numbered
files (`01-brief-architect.md`, `02-architect-r1.md`, `03-brief-worker-t1.md`, ...). It also holds
`log.jsonl` (every brief, start, report and refusal) and `state.json` (who is running).

```powershell
node .claude/harness/board.mjs status
```

```powershell
node .claude/harness/board.mjs show <task>
```

```powershell
node .claude/harness/board.mjs close <task> "why"
```

`reopen <task>` opens a closed task again, and `reset` forgets agents still marked as running
after a crash.

## Limits

- The guards are rules for well-meaning agents, not a sandbox. A role can still change files with
  a script of its own, for instance through `node -e`. The reviewer reads the diff of every task,
  and the orchestrator runs the checks at the end.
- Workers share this checkout, with no worktree of their own, so that they see your uncommitted
  work. That is why their files must not overlap.
- The hooks read Claude Code's subagent transcripts to find a worker's brief and a role's report.
  If a Claude Code update moves them, the hooks fall back to matching each started role with its
  brief in order. Reports that are not found get sent back as incomplete, and `subTranscript` in
  `hook.mjs` then needs the new place.
- Hook changes apply at once. Agent changes apply in the next session.
