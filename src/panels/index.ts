/** Generic panels for boss screens: kicks, avoidable hits, damage ranking (spec screens.md 8). */
export { KickPanel, type KickPanelProps } from './KickPanel'
export { AvoidablePanel, type AvoidablePanelProps } from './AvoidablePanel'
export { DamageRanking, type DamageRankingProps } from './DamageRanking'
export { selectKicks, sideLabel, type KickChances, type KickSideSummary, type KickSummary } from './kicks'
export { selectAvoidableRows, totalsOf, type AvoidableLike, type AvoidableRow } from './avoidable'
export { selectDamageRanking, type RankedPull, type RankingRow } from './ranking'
export {
  compareNames,
  countRecords,
  deathLimitText,
  distinctPulls,
  flatten,
  nightsInScope,
  playerKey,
  pullsText,
  splitByGroups,
  type FromNight,
  type GroupedRows,
  type NightRecords,
  type PlayerGroup,
  type PlayerRef,
} from './records'
export { CardColumns, Count, EmptyGroupNote, GroupTitle, PlayerCell, playerColumn, playerSortName } from './common'
