/**
 * A small hand-made report for UI work: 3 pulls, 8 players, a few survival and healing
 * records. Not real data. `mechanics` is empty here; each slice adds
 * `fixtures/mechanics/<mechanic id>.ts` (default export = that mechanic's result) and
 * `fixtures/index.ts` merges them into `fixtureReport`.
 *
 * Pull 1: P1 wipe. Pull 2: wipe called at t = 250 000, P2 began at t = 215 000. Pull 3: reached
 * P2 at t = 212 000, player 8 absent, the tanks swapped rank.
 */
import { REPORT_SCHEMA, type Report } from '../src/contracts/report'

export const PLAYER = {
  brakka: 1, // Warrior, tank
  ysolde: 2, // Death Knight, tank
  mirelle: 3, // Priest, healer (Holy)
  tavish: 4, // Shaman, healer (Restoration)
  quillon: 5, // Mage
  severine: 6, // Rogue
  oduya: 7, // Hunter
  kestrel: 8, // Evoker
} as const

export const sampleReport: Report = {
  schema: REPORT_SCHEMA,
  engine: 'fixture',
  log: {
    code: 'FixtureLog000001',
    title: 'Fixture raid night',
    startedAt: Date.UTC(2026, 11, 8, 19, 0, 0),
    lastPullEndedAt: Date.UTC(2026, 11, 8, 19, 0, 0) + 900_000,
    analyzedAt: '2026-12-08T21:30:00Z',
  },
  boss: { id: 'ulatek', name: "Ula'tek", encounterId: 3492, difficulty: 5 },
  roster: [
    { id: 1, name: 'Brakka', class: 'Warrior', role: 'tank', healerSpec: null, pulls: 3 },
    { id: 8, name: 'Kestrel', class: 'Evoker', role: 'dps', healerSpec: null, pulls: 2 },
    { id: 3, name: 'Mirelle', class: 'Priest', role: 'healer', healerSpec: 'Holy', pulls: 3 },
    { id: 7, name: 'Oduya', class: 'Hunter', role: 'dps', healerSpec: null, pulls: 3 },
    { id: 5, name: 'Quillon', class: 'Mage', role: 'dps', healerSpec: null, pulls: 3 },
    { id: 6, name: 'Sèverine', class: 'Rogue', role: 'dps', healerSpec: null, pulls: 3 },
    { id: 4, name: 'Tavish', class: 'Shaman', role: 'healer', healerSpec: 'Restoration', pulls: 3 },
    { id: 2, name: 'Ysolde', class: 'DeathKnight', role: 'tank', healerSpec: null, pulls: 3 },
  ],
  tanks: [1, 2],
  healers: [
    { id: 3, spec: 'Holy', pulls: 3 },
    { id: 4, spec: 'Restoration', pulls: 3 },
  ],
  pulls: [
    {
      n: 1,
      fightId: 4,
      kill: false,
      bossPct: 94.2,
      startMs: 60_000,
      endMs: 132_000,
      deaths: 8,
      wipeCalledT: null,
      playerIds: [1, 2, 3, 4, 5, 6, 7, 8],
      tankIds: [1, 2],
      phases: [{ key: 'p1', startMs: 60_000, bossPct: null }],
    },
    {
      n: 2,
      fightId: 5,
      kill: false,
      bossPct: 68.3,
      startMs: 200_000,
      endMs: 466_000,
      deaths: 8,
      wipeCalledT: 250_000,
      playerIds: [1, 2, 3, 4, 5, 6, 7, 8],
      tankIds: [1, 2],
      phases: [
        { key: 'p1', startMs: 200_000, bossPct: null },
        { key: 'p2', startMs: 415_000, bossPct: 70 },
      ],
    },
    {
      n: 3,
      fightId: 7,
      kill: false,
      bossPct: 52.4,
      startMs: 600_000,
      endMs: 900_000,
      deaths: 7,
      wipeCalledT: null,
      playerIds: [1, 2, 3, 4, 5, 6, 7],
      tankIds: [2, 1],
      phases: [
        { key: 'p1', startMs: 600_000, bossPct: null },
        { key: 'p2', startMs: 812_000, bossPct: 70.1 },
      ],
    },
  ],
  survival: {
    checks: [
      // pull 1: a drop answered with a defensive
      {
        pull: 1, t: 21_400, deathsBefore: 0, player: 5, kind: 'drop', abilityId: 1296301, healthPct: 28.4,
        activeDefensives: ['Alter Time'], potionHere: false, healthstoneHere: false,
        readyDefensives: ['Greater Invisibility'], potionReady: true, healthstoneReady: true,
        potionUsedSoFar: false, healthstoneUsedSoFar: false,
      },
      // pull 1: a drop with nothing used although things were ready (missed)
      {
        pull: 1, t: 21_400, deathsBefore: 0, player: 6, kind: 'drop', abilityId: 1296301, healthPct: 17.9,
        activeDefensives: [], potionHere: false, healthstoneHere: false,
        readyDefensives: ['Cloak of Shadows', 'Evasion'], potionReady: true, healthstoneReady: true,
        potionUsedSoFar: false, healthstoneUsedSoFar: false,
      },
      // pull 1: a death after two earlier deaths, everything on cooldown
      {
        pull: 1, t: 64_050, deathsBefore: 2, player: 7, kind: 'death', abilityId: 1287265, healthPct: 0,
        activeDefensives: [], potionHere: false, healthstoneHere: false,
        readyDefensives: [], potionReady: false, healthstoneReady: false,
        potionUsedSoFar: true, healthstoneUsedSoFar: true,
      },
      // pull 2: a drop answered with a potion
      {
        pull: 2, t: 96_300, deathsBefore: 0, player: 8, kind: 'drop', abilityId: 1287265, healthPct: 31.2,
        activeDefensives: [], potionHere: true, healthstoneHere: false,
        readyDefensives: ['Obsidian Scales'], potionReady: false, healthstoneReady: true,
        potionUsedSoFar: true, healthstoneUsedSoFar: false,
      },
      // pull 2: a death in P2 after the called wipe (left out while the switch is on)
      {
        pull: 2, t: 258_700, deathsBefore: 5, player: 5, kind: 'death', abilityId: 1317955, healthPct: 0,
        activeDefensives: [], potionHere: false, healthstoneHere: false,
        readyDefensives: ['Alter Time'], potionReady: true, healthstoneReady: false,
        potionUsedSoFar: false, healthstoneUsedSoFar: true,
      },
      // pull 3: a P2 drop of a tank with a Healthstone
      {
        pull: 3, t: 231_900, deathsBefore: 1, player: 2, kind: 'drop', abilityId: 1317955, healthPct: 22.6,
        activeDefensives: ['Icebound Fortitude'], potionHere: false, healthstoneHere: true,
        readyDefensives: [], potionReady: true, healthstoneReady: false,
        potionUsedSoFar: false, healthstoneUsedSoFar: true,
      },
    ],
    consumables: [
      { pull: 1, player: 5, potions: 0, healthstones: 0, defensives: 2 },
      { pull: 1, player: 6, potions: 0, healthstones: 0, defensives: 0 },
      { pull: 1, player: 7, potions: 1, healthstones: 1, defensives: 1 },
      { pull: 2, player: 5, potions: 0, healthstones: 1, defensives: 3 },
      { pull: 2, player: 8, potions: 1, healthstones: 0, defensives: 1 },
      { pull: 3, player: 2, potions: 0, healthstones: 1, defensives: 6 },
    ],
  },
  healing: {
    emergencies: [
      // an instant heal and a covered no-heal
      {
        pull: 1, t: 33_800, deathsBefore: 0, victim: 6, abilityId: 1292403, healthPct: 24.1,
        concurrentLow: 1, died: false, timeToDeathMs: null, fastestMs: 640, fastestHealer: 3,
        reactions: [
          { healer: 3, status: 'instant', reactionMs: 640, spell: 'Holy Word: Serenity', external: false, readyButtons: ['Holy Word: Serenity'], coveredByOther: false },
          { healer: 4, status: 'none', reactionMs: null, spell: null, external: false, readyButtons: ['Riptide'], coveredByOther: true },
        ],
      },
      // the victim died; one healer cast, one did nothing with a button ready
      {
        pull: 2, t: 121_250, deathsBefore: 1, victim: 7, abilityId: 1307635, healthPct: 12.7,
        concurrentLow: 2, died: true, timeToDeathMs: 2300, fastestMs: 1850, fastestHealer: 4,
        reactions: [
          { healer: 3, status: 'none', reactionMs: null, spell: null, external: false, readyButtons: ['Guardian Spirit'], coveredByOther: false },
          { healer: 4, status: 'cast', reactionMs: 1850, spell: 'Healing Surge', external: false, readyButtons: [], coveredByOther: false },
        ],
      },
      // an instant death (hidden by the default 0.5 s limit)
      {
        pull: 3, t: 48_000, deathsBefore: 0, victim: 5, abilityId: null, healthPct: 3.2,
        concurrentLow: 1, died: true, timeToDeathMs: 180, fastestMs: null, fastestHealer: null,
        reactions: [
          { healer: 3, status: 'none', reactionMs: null, spell: null, external: false, readyButtons: [], coveredByOther: false },
          { healer: 4, status: 'none', reactionMs: null, spell: null, external: false, readyButtons: ['Riptide'], coveredByOther: false },
        ],
      },
    ],
    tankHits: [
      {
        pull: 1, t: 15_200, deathsBefore: 0, tank: 1, stacks: 2, durationMs: 6400, lowestHealthPct: 41.5,
        tankDied: false, fastestMs: 300, fastestHealer: 4,
        reactions: [
          { healer: 3, healed: true, reactionMs: 900, heals: 2, external: false, spells: ['Flash Heal', 'Holy Word: Serenity'] },
          { healer: 4, healed: true, reactionMs: 300, heals: 1, external: false, spells: ['Riptide'] },
        ],
      },
      {
        pull: 2, t: 142_000, deathsBefore: 2, tank: 2, stacks: 4, durationMs: 9100, lowestHealthPct: 18.3,
        tankDied: true, fastestMs: 1200, fastestHealer: 3,
        reactions: [
          { healer: 3, healed: true, reactionMs: 1200, heals: 1, external: true, spells: ['Guardian Spirit'] },
          { healer: 4, healed: false, reactionMs: null, heals: 0, external: false, spells: [] },
        ],
      },
    ],
  },
  mechanics: {},
  abilities: {
    1287265: 'Spectral Coils',
    1292403: 'Caustic Waves',
    1296301: 'Mephitic Thrash',
    1307635: 'Noxious Splash',
    1317955: 'Blight Vein',
  },
}
