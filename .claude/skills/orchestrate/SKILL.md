---
name: orchestrate
description: Run a Dummy Detector change through the role harness - architect, log analyst, fresh workers, reviewer, tester, UI checker, clean-room auditor, docs keeper - with this session as the orchestrator. Use only when the user asks for it - "/orchestrate", "use the harness", "use the team/roles", "orchestrate this", "have the architect/reviewer/tester ...". Not for ordinary changes the user asks you to make directly.
---

# Orchestrate

This session becomes the **orchestrator** of the role harness for the user's request.

1. Read `.claude/agents/orchestrator.md` and follow it from here on: it is the whole playbook
   (briefs, the order of roles, fix rounds, finishing). `claude-harness.md` explains the hooks behind it.
2. Run `node .claude/harness/board.mjs status` to see open tasks; carry on with one if the request
   belongs to it, or pick a new task id.
3. Start with step 1 of the playbook, "Size the request".

The hooks in `.claude/settings.json` check every brief and report and keep each role to its own
files. When one refuses a brief, its message says what is missing: fix the brief, don't work around it.
