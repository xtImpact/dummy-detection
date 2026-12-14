---
name: find-log-ids
description: Look up the spell/ability IDs, NPC game IDs and Warcraft Logs phase numbers of a raid log for Dummy Detector. Use this whenever a boss mechanic, add, debuff, cast or NPC has to be found in a log, whenever a number is needed for SPELL, NPC or PHASES in src/bosses/<boss>/definition.ts or for a spec in docs/spec, when a mechanic finds nothing and the ID might be wrong (several abilities share a name), or when the user asks "what's the ID of X", "which spell is the damage of Y", or "is Z in this log" — even if they don't say "ID". Step 1 of the add-mechanic skill.
---

# Find IDs in a log

Warcraft Logs gives one name to several abilities: the cast, its debuff and its damage are usually
separate numbers (Mother's Wrath `1298367` is the cast and debuff, `1298369` the damage). NPCs have
two numbers too: the actor id of this report, and the game id that `NPC` in `definition.ts` wants.
Numbers from memory or Wowhead are how a mechanic ends up matching nothing, so read them off a real log.

## Run the script

From the repository root:

```powershell
node .claude/skills/find-log-ids/scripts/find-log-ids.mjs <code or link> [words...] [--live] [--all]
```

- `<code or link>`: the 16-character report code, or any Warcraft Logs report link.
- `words`: any number of name parts or IDs, case ignored. Quote names with spaces: `"stone venom"`.
- Without words it lists the enemy abilities and NPCs that turn up in the stored pulls, the most common first.
- `--all`: also player spells, and NPCs of the report that never show up in these pulls (trash, other bosses).
- `--live`: ask Warcraft Logs for the events of the matching abilities (up to 50), with the key in `.env`.
- `--data <dir>`: another data folder (default `data/`, or `DATA_DIR` as on a hosted server).

It reads `data/logs/<code>/wcl/`, where the app keeps every Warcraft Logs answer of a log it opened
(`index.json` says which file holds which request). `ls data/logs` shows the stored logs. Offline it
needs no network.

### Offline or `--live`

The stored answers have the names of **every** ability and NPC in the report, but **only the events
the analysis already asks for**. So:

- An ability that a mechanic already uses shows full counts offline.
- A new ability shows `none stored`. Its ID is still right. To see whether it is the damage, the
  debuff or the cast, and in which phase, run again with `--live` and a few words.
- A log that was never opened has no folder: `--live` downloads its names and Mythic pulls first.
  Or open it in the app (Connect a log) and run offline.

`--live` sends the report code to Warcraft Logs with the user's own key, the same thing the app does.
Never print or open `.env`: the script reads the two keys itself.

## Read the output

```
The Venomous Abyss (HTdZgcaDzBPXJjGM): 33 pulls of Ula'tek, 0 kills
Warcraft Logs phase numbers reached: 1, 2

id        name              school  pulls phases from        events
1298367   Mother's Wrath    Nature     33 1      Ula'tek     begincast 64, cast 64, applydebuff 64, removedebuff 63
1298369   Mother's Wrath    Nature     33 1      Ula'tek     damage 558 (hit players 558x)

NPCS — the first number is the game id that NPC in definition.ts uses
264045    Doomscale Warden         in 9 pulls of the counted events
```

- **events** says what the number is: `damage … (hit players)` is the hit to judge or count;
  `begincast`/`cast` is the cast to kick or time; `applydebuff`/`removedebuff` marks who has it and
  for how long; `applybuff` on an NPC is often a shield or an enrage.
- **phases** are Warcraft Logs' phase numbers: the `wclId` of a `PhaseDef` in `PHASES`. Ula'tek: P1 1,
  P2 2, intermission 3, P3 4. The first phase counts from the pull start even when the log doesn't
  list it. A log that never got far only shows the early phases.
- **from**: who cast it. `Environment` means no source (ground effects, pools).
- **NPCs**: one name can have several game ids, one per stage of the boss (Ula'tek has three).
  Use the one seen in the phase the mechanic is about.
- **school** matters for defensives that only work against magic or physical damage.

## Put the numbers where they belong

- Code: `SPELL`, `NPC`, `NPC_NAME` or `SPELL_NAME_PART` in `src/bosses/<boss>/definition.ts`, in the
  style of the entries there, with a comment when the log disagrees with Wowhead or the journal.
  An ability with no stable number in logs goes in `SPELL_NAME_PART` as a lower-case name part and
  is matched with `nameContains`.
- Spec: the mechanic's section in `docs/spec/` lists the same numbers. Specs must be exact about them.

Then tell the user which number is which (cast, debuff, damage) and how often it showed up, so they
can check it against what they remember from the fight.
