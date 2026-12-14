---
name: patch-update
description: Bring Dummy Detector up to date after a World of Warcraft patch or a SimulationCraft update - move the pinned SimulationCraft commit, regenerate the Compare rules with npm run update-rules, handle new or removed specs, check the class catalog's defensives against the new spell dumps, and update NOTICE.md and the specs. Use this whenever the user mentions a new patch or game build, a SimulationCraft or APL update, outdated or wrong Compare cast verdicts, a new spec or hero talents, or asks to "update the rules" or "check if we're behind simc" — even if they don't name update-rules.
---

# Update for a patch

Compare judges casts against SimulationCraft's action priority lists. `tools/simc` turns them into
`src/compare/rules/data/*.json`. The source is pinned to one commit of SimulationCraft's `midnight`
branch (`SIMC_COMMIT` in `tools/simc/run.ts`, rulings compare 4), so the rules change only when
someone moves the pin. The engine's class catalog (`src/engine/catalog/classes/*.ts`) also took some
defensive ids from the same spell dumps, and those can move with a patch too.

The generated rule files ship with the program and are GPL-3.0 data from SimulationCraft:
`NOTICE.md` names the commit and game version they come from.

## 1. See what changed

```powershell
node .claude/skills/patch-update/scripts/check-simc.mjs
```

It reads GitHub only. It prints:

- the pinned commit and its game version, and the newest commit on the branch and its game version;
- specs in `tools/simc/classes.ts` whose priority list is gone;
- priority lists that are new since the pinned commit;
- specs without an id in `SPEC_IDS`.

Lists that were left out before stay left out: healers have none worth reading (spec compare.md 9).

Pass a commit to check that one instead of the newest. If the user wants a specific game build, find
the commit on GitHub whose dump says that version, rather than taking the newest one blindly.

## 2. Move the pin

Set `SIMC_COMMIT` in `tools/simc/run.ts` to the new full commit hash. Write down the old one: the
catalog check in step 4 needs it. Set the same hash in `SIMC_COMMIT` in `src/compare/rules/index.ts`:
`src/compare/rules/rules.test.ts` checks that every generated file carries that commit.

If the check reported spec changes:

- **New spec with a list** (a new spec, not a hero-talent or PTR variant): add it to
  `tools/simc/classes.ts`, the table in `docs/spec/compare.md` section 9, and `SPEC_IDS` in
  `src/compare/logic/specs.ts`. Take the spec id from a log, the `specID` Warcraft Logs gives the
  player (spec compare.md 3.2). If it tanks or heals, add it to the role sets in the same file.
- **List removed:** remove the spec from `classes.ts` and the spec table. The generator stops with
  an error on a spec whose list has no actions, so it can't be left in.
- **Variant lists** (hero talents, PTR): leave them out unless the user asks. Say that they exist.

## 3. Regenerate the rules

```powershell
npm run update-rules
```

It downloads about 20 MB into `data/simc-cache/<commit>/` (only once per commit) and rewrites
`src/compare/rules/data/`. Per class it prints the number of affected-spell lists, the specs, and the
game version, then the number of damage-reducing auras.

If it fails on a spec (an empty list) or the numbers drop sharply (for example, a class goes from 40
affected-spell lists to 3), SimulationCraft probably changed a file format. Then:

1. Look at the downloaded file in `data/simc-cache/<commit>/`.
2. Fix the parser in `tools/simc/` (`spelldump.ts`, `apl.ts`) with a test for the new format.
3. Update spec compare.md 9 to match.

Don't edit the generated JSON by hand.

Then look at what moved:

```powershell
git diff --stat -- src/compare/rules/data
```

Skim one or two classes the user plays, and `mitigation.json` (auras that reduce damage taken,
used for tank hits). Tell the user what changed in plain words: which classes changed most, and
whether specs were added or removed.

## 4. Check the class catalog

```powershell
node .claude/skills/patch-update/scripts/catalog-check.mjs <old commit>
```

For every spell that a class file lists under "From the dump:" in its header comment, it compares the
ids in the old and the new dump. It tells you which new ids the catalog lacks. The catalog may hold
more ids than the dump (ids seen in logs, pet spells), so only the changes count:

- New id in the dump: add it to that spell's `ids` in the class file, and to the table in
  `docs/spec/encounter.md` section 2.1.
- Id gone from the dump: keep it if logs may still show it (older logs, other ranks). Say so to the user.
- A new or removed defensive, or a changed cooldown, comes from patch notes, not from the dump.
  Ask the user whether to look into it; don't guess.

A catalog change changes the engine fingerprint, so stored logs are analyzed again on open.

## 5. Update the notes

- `NOTICE.md`: the commit and the game version in the SimulationCraft row.
- `docs/spec/compare.md` section 9: "The current data says game version …".
- The class files' header comments name the game version of the dump they used: update them where
  the catalog changed.

## 6. Check it

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run build
```

The `tools/simc` tests use made-up dumps, so they keep passing. If they fail, the parser was changed
in step 3. Then look at Compare in the dev server (`dummy-detector` in `.claude/launch.json`, port
5190): open a stored log, go to Compare → Casts for a player whose class changed, and check that the
verdicts make sense, with no spec missing its rules.

## 7. Commit, and maybe release

Commit with a plain title, for example "Update the Compare rules to SimulationCraft 1b05a81 (game
12.1.7.71423)". Include the commit hash and game version. That title becomes the release note.
Push if the user asks. Hosted servers only get the new rules with a release, so ask whether to make
one (the `release` skill: usually a patch release).
