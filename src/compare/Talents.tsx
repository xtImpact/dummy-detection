/** Compare / Talents: my talents against the top list or a raid member (spec compare.md 4, 11.2). */
import { useEffect } from 'react'
import { GitCompare, ListTree, Sparkles } from 'lucide-react'
import { Card, DataTable, EmptyState, Kpi, KpiGrid, LoadingLine, Note, Pill, type Column, type Tone } from '../ui'
import { percent, spellLink } from './logic/format'
import { talentSummary, treeLabel } from './logic/talentView'
import { heroTreeOf, picksOf, type DifferenceKind, type TalentDifference } from './logic/talents'
import { spaced } from './logic/specs'
import { GameIcon } from './pieces'
import { Picker } from './Picker'
import { useCompareSetup } from './setup'
import { TalentsFolio } from './Folio'
import { TalentTreeView } from './TalentTreeView'

declare global {
  interface Window {
    whTooltips?: { colorLinks: boolean; iconizeLinks: boolean; renameLinks: boolean }
  }
}

const TOOLTIP_SCRIPT = 'https://wow.zamimg.com/js/tooltips.js'

/** Loads Wowhead's tooltip script once, with link colouring, icons and renaming off. */
export function useWowheadTooltips(): void {
  useEffect(() => {
    if (typeof document === 'undefined' || document.querySelector(`script[src="${TOOLTIP_SCRIPT}"]`)) return
    window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false }
    const script = document.createElement('script')
    script.src = TOOLTIP_SCRIPT
    script.async = true
    document.head.appendChild(script)
  }, [])
}

const KIND: Record<DifferenceKind, { label: string; tone: Tone }> = {
  missing: { label: 'Most take it', tone: 'bad' },
  unusual: { label: 'Few take it', tone: 'warn' },
  points: { label: 'Other points', tone: 'info' },
}

export function TalentsView() {
  useWowheadTooltips()
  const setup = useCompareSetup(false)
  const { me, reference, topList, otherSpec } = setup
  return (
    <div className="flex flex-col gap-4">
      <Picker setup={setup} />
      {me && otherSpec && reference?.kind === 'mate' && (
        <Note tone="info" title="Talents compare only within one spec">
          {reference.player.name} plays {spaced(reference.player.spec)} {spaced(reference.player.class)}, you play {spaced(me.spec)}{' '}
          {spaced(me.class)}. Pick a raid member of your own spec, or the top list, to see talent differences.
        </Note>
      )}
      {me && !otherSpec && <TalentsBody setup={setup} />}
      {me && !otherSpec && topList.loading && <LoadingLine />}
      {me && <TalentsFolio setup={setup} />}
    </div>
  )
}

function TalentsBody({ setup }: { setup: ReturnType<typeof useCompareSetup> }) {
  const { me, reference, topList } = setup
  if (!me || !topList.data) return null
  const tree = topList.data.tree
  if (!tree)
    return (
      <Card>
        <EmptyState icon={ListTree} title="The talent tree is not known">
          The talent data could not be loaded from Raidbots. Load the top list again later.
        </EmptyState>
      </Card>
    )
  if (!me.talents.length)
    return (
      <Card>
        <EmptyState icon={ListTree} title="No talents for you in this pull">
          This log has no talent record of {me.name} in this pull. Try another pull.
        </EmptyState>
      </Card>
    )
  const mate = reference?.kind === 'mate' ? reference.player : null
  if (mate && !mate.talents.length)
    return (
      <Card>
        <EmptyState icon={ListTree} title={`No talents for ${mate.name} in this pull`}>
          This log has no talent record of them in this pull. Try another pull.
        </EmptyState>
      </Card>
    )

  const mine = picksOf(me.talents)
  const others = mate ? [picksOf(mate.talents)] : topList.data.entries.map((entry) => picksOf(entry.talents))
  const summary = talentSummary(tree, mine, others)
  const mode = mate ? 'mate' : 'list'
  const theirHero = mate ? heroTreeOf(tree, others[0]) : null

  const heroTone: Tone = mate
    ? theirHero === summary.myHero
      ? 'good'
      : 'warn'
    : summary.listSize > 0 && summary.heroShared >= summary.listSize / 2
      ? 'good'
      : 'warn'
  const heroSub = mate
    ? `${mate.name}: ${theirHero ?? 'no hero tree'}`
    : `${summary.heroShared} of ${summary.listSize} play it` +
      (summary.otherHeroes.length ? ` · ${summary.otherHeroes.map((h) => `${h.name} ${h.count}`).join(', ')}` : '')

  const columns: Column<TalentDifference>[] = [
    {
      key: 'talent',
      header: 'Talent',
      render: (d) => {
        const href = spellLink(d.row.entry.spellId)
        const content = (
          <span className="flex items-center gap-2">
            <GameIcon icon={d.row.entry.icon} />
            <span className="text-ink">{d.row.entry.name}</span>
          </span>
        )
        return href ? (
          <a href={href} target="_blank" rel="noreferrer" className="hover:underline">
            {content}
          </a>
        ) : (
          content
        )
      },
      sortValue: (d) => d.row.entry.name,
      sortFirst: 'asc',
    },
    { key: 'tree', header: 'Tree', render: (d) => <span className="text-ink-muted">{treeLabel(d.row.node)}</span>, sortValue: (d) => treeLabel(d.row.node), sortFirst: 'asc' },
    {
      key: 'kind',
      header: 'Difference',
      // most take it, few take it, other points
      sortValue: (d) => Object.keys(KIND).indexOf(d.kind),
      sortFirst: 'asc',
      render: (d) => (
        <Pill size="sm" tone={KIND[d.kind].tone}>
          {mate ? (d.kind === 'missing' ? `${mate.name} takes it` : d.kind === 'unusual' ? `${mate.name} does not` : 'Other points') : KIND[d.kind].label}
        </Pill>
      ),
    },
    { key: 'mine', header: 'You', align: 'right', render: (d) => `${d.row.mine} / ${d.row.maxPoints}`, sortValue: (d) => d.row.mine },
    {
      key: 'theirs',
      header: mate ? mate.name : 'List average',
      align: 'right',
      render: (d) => `${mate ? d.row.average : d.row.average.toFixed(1)} / ${d.row.maxPoints}`,
      sortValue: (d) => d.row.average,
    },
  ]
  if (!mate)
    columns.push({ key: 'rate', header: 'Picked by', align: 'right', render: (d) => percent(d.row.pickRate), sortValue: (d) => d.row.pickRate })

  return (
    <>
      <KpiGrid min={220}>
        <Kpi label="Your hero tree" icon={Sparkles} value={summary.myHero ?? '–'} sub={heroSub} tone={summary.myHero ? heroTone : 'neutral'} />
        <Kpi
          label="Same build"
          icon={GitCompare}
          value={mate ? (summary.sameBuild > 0 ? 'Yes' : 'No') : summary.sameBuild}
          sub={mate ? `Spec and hero talents identical to ${mate.name}` : `of ${summary.listSize} have exactly your spec and hero talents`}
          tone={summary.sameBuild > 0 ? 'good' : 'neutral'}
        />
        <Kpi
          label="Differences"
          icon={ListTree}
          value={summary.differences.length}
          sub={`${summary.specHeroDifferences} in spec and hero trees, ${summary.classDifferences} in the class tree`}
          tone={summary.differences.length ? 'warn' : 'good'}
        />
      </KpiGrid>
      <Card title="Where your talents differ" subtitle={mate ? `Compared with ${mate.name}` : 'Compared with the players of the top list'} padded={false}>
        <DataTable
          columns={columns}
          rows={summary.differences}
          rowKey={(d) => `${d.kind}:${d.row.key}`}
          dense
          empty={mate ? `Your talents match ${mate.name}.` : 'Your talents match what most of the list takes.'}
        />
      </Card>
      <Card title="Talent tree" subtitle={mate ? `Borders compare you with ${mate.name}` : 'Numbers under the nodes: share of the list that took it'}>
        <TalentTreeView tree={tree} rows={summary.rows} myHero={summary.myHero} mode={mode} mateName={mate?.name} />
      </Card>
    </>
  )
}
