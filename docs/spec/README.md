# Behaviour specs

These files describe what Dummy Detector does, in prose and tables, so that the code can be written (and re-written for the next boss) without reading any earlier implementation. They are the contract between the people who know the game mechanics and the people who write the code.

## Rules for writing a spec

- Describe **behaviour**: what triggers a record, which events are looked at, time windows, thresholds, exclusions, tie-breaks, ordering, rounding, inclusive or exclusive bounds, what happens at the edges (no events, player dead, pull ends early, pet sources, absorbed damage).
- Numbers are facts and must be exact: spell and NPC ids, thresholds in ms or %, cooldown lengths, Warcraft Logs field names and query parameters.
- Be precise enough that an independent implementation produces **identical** records: same timestamps, counts and damage sums.
- Use plain words, tables and lists. No code copied from any earlier implementation, no variable, function or field names from it, no UI text copied word for word (say what a label means; the builder writes new wording).
- Use the vocabulary of `docs/architecture.md` where it fits: encounter, attempt (pull), roster, player id, moment (`pull`, `t` = ms since pull start, `deathsBefore`).
- Mark anything you are unsure about as **Open:** with what you checked.

## Files

| File | Covers |
|---|---|
| `wcl.md` | Warcraft Logs queries and streams, live status, stored logs |
| `encounter.md` | Attempt model, tanks, cooldown kits, survival (defensives), healing |
| `ulatek-p1.md` | Eggs and carriers, waves, soaks (P1 and intermission), tank duty |
| `ulatek-rest.md` | Heart windows, P2, P3, egg damage, the generic mechanic builders |
| `screens.md` | Every screen: what it shows and how each number is computed |
| `compare.md` | Compare: data, cast logs, rules and verdicts, SimulationCraft |
