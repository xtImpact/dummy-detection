/** Mechanics / P3 (spec screens.md 7): summary strip, Burn, Echo Kicks, Avoidables. */
import { Flame, ShieldAlert, Swords, Zap } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { AvoidablePanel, DamageRanking, KickPanel, countRecords, deathLimitText } from '../../../panels'
import { Card, EmptyState, Kpi, KpiGrid, formatDamage } from '../../../ui'
import { burnInScope, echoesInScope, p3AvoidableInScope, p3Strip, wentOffBeyondLimit } from './restSelect'
import { VIPER_LIMIT } from './vipers'

export function P3Summary() {
  const { reports } = useReports()
  const scope = useScope()
  const strip = p3Strip(reports, scope)
  return (
    <KpiGrid>
      <Kpi label="P3 pulls" icon={Swords} value={strip.burnPulls} sub={`${deathLimitText(scope, VIPER_LIMIT)} at P3 start`} />
      <Kpi
        label="Vicious Echoes"
        icon={Zap}
        tone={strip.echoWentOff > 0 ? 'bad' : 'good'}
        value={`${strip.echoKicks} / ${strip.echoWentOff}`}
        sub="kicked / went off as a raid stun"
      />
      <Kpi
        label="P3 avoidable hits"
        icon={ShieldAlert}
        tone={strip.avoidableHits > 0 ? 'warn' : 'good'}
        value={strip.avoidableHits}
        sub="Serpent's Bite and Volatile Purge"
      />
      <Kpi label="P3 boss damage" icon={Flame} value={formatDamage(strip.bossDamage)} sub="to Ula'tek from the start of Phase 3" />
    </KpiGrid>
  )
}

export function BurnPanel() {
  const { reports } = useReports()
  const scope = useScope()
  const nights = burnInScope(reports, scope)
  if (countRecords(nights) === 0) {
    return (
      <Card>
        <EmptyState icon={Flame} title="No pull in scope reached Phase 3">
          Once a pull gets there, its damage to Ula'tek, the Vicious Echoes kicks and the avoidable hits show up here.
        </EmptyState>
      </Card>
    )
  }
  return <DamageRanking nights={nights} title="P3 boss damage" pullsHeader="P3 pulls" />
}

export function EchoKicksPanel() {
  const { reports } = useReports()
  const scope = useScope()
  return (
    <KickPanel
      abilityName="Vicious Echoes"
      wentOffNoun="Raid stun"
      nights={echoesInScope(reports, scope)}
      wentOffBeyondLimit={wentOffBeyondLimit(echoesInScope, reports, scope)}
      damageAbilityId={null}
    />
  )
}

export function P3AvoidablesPanel() {
  const { reports } = useReports()
  const scope = useScope()
  return (
    <AvoidablePanel
      nights={p3AvoidableInScope(reports, scope)}
      title="Whole raid · Phase 3"
      emptyTitle="No avoidable Phase 3 hit in scope"
      emptyText="Nobody was hit by Serpent's Bite or Volatile Purge in the chosen pulls within the death and Viper limits, or no pull reached Phase 3."
    />
  )
}
