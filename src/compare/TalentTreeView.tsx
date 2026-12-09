/** The talent tree drawing of the Talents view (spec compare.md 11.2). */
import type { TalentTree } from '../contracts/api'
import { Tooltip, cx } from '../ui'
import { percent, spellLink } from './logic/format'
import { nodeViews, partNodes, treeLayout, type NodeView, type TreePart } from './logic/talentView'
import type { NodeVerdict, TalentRow } from './logic/talents'
import { GameIcon } from './pieces'

const NODE = 34
const PAD = 10
const BELOW = 14

const VERDICT_BORDER: Record<NodeVerdict, string> = {
  match: 'border-good',
  missing: 'border-bad border-dashed',
  unusual: 'border-warn',
  points: 'border-info',
  neither: 'border-line',
}

export const VERDICT_TEXT: Record<NodeVerdict, string> = {
  match: 'Same as most',
  missing: 'Most take it, you do not',
  unusual: 'You take it, most do not',
  points: 'Different number of points',
  neither: 'Neither you nor most take it',
}

export interface TreeViewProps {
  tree: TalentTree
  rows: readonly TalentRow[]
  myHero: string | null
  /** list = the top list (pick rates shown); mate = one raid member */
  mode: 'list' | 'mate'
  mateName?: string
}

function NodeTip({ view, mode, mateName }: { view: NodeView; mode: TreeViewProps['mode']; mateName?: string }) {
  const row = view.shown
  return (
    <div className="flex max-w-64 flex-col gap-1 text-xs">
      <span className="font-medium text-ink">{row.entry.name}</span>
      <span className="text-ink-muted">
        {view.taken ? 'You took it' : 'You did not take it'}
        {view.taken && row.maxPoints > 1 ? ` (${row.mine} of ${row.maxPoints} points)` : ''}
      </span>
      <span className="text-ink-muted">
        {mode === 'list'
          ? `${percent(row.pickRate)} of the list took it`
          : row.pickRate > 0
            ? `${mateName ?? 'They'} took it${row.maxPoints > 1 ? ` (${row.average} of ${row.maxPoints})` : ''}`
            : `${mateName ?? 'They'} did not take it`}
      </span>
      {view.others.length > 0 && <span className="text-ink-faint">Other option: {view.others.map((o) => o.entry.name).join(', ')}</span>}
      <span className="text-ink-faint">{VERDICT_TEXT[view.verdict]}</span>
    </div>
  )
}

function Part({ tree, views, part, myHero, mode, mateName, title }: { views: Map<number, NodeView>; part: TreePart; title: string } & TreeViewProps) {
  const nodes = partNodes(tree, part, myHero).filter((node) => views.has(node.id))
  if (!nodes.length) return null
  const layout = treeLayout(nodes)
  const width = layout.width + NODE + PAD * 2
  const height = layout.height + NODE + BELOW + PAD * 2
  const center = (id: number) => {
    const at = layout.at.get(id)!
    return { x: at.x + PAD + NODE / 2, y: at.y + PAD + NODE / 2 }
  }
  const ids = new Set(nodes.map((n) => n.id))
  return (
    <div className="flex flex-col gap-2">
      <span className="dd-caps text-ink-faint">{title}</span>
      <div className="relative overflow-x-auto">
        <div className="relative" style={{ width, height }}>
          <svg className="absolute inset-0" width={width} height={height} aria-hidden>
            {nodes.flatMap((node) =>
              node.next
                .filter((id) => ids.has(id))
                .map((id) => {
                  const a = center(node.id)
                  const b = center(id)
                  return <line key={`${node.id}-${id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-line-strong)" strokeWidth={1.5} />
                }),
            )}
          </svg>
          {nodes.map((node) => {
            const view = views.get(node.id)!
            const at = layout.at.get(node.id)!
            const href = spellLink(view.shown.entry.spellId)
            const icon = <GameIcon icon={view.shown.entry.icon} size={NODE - 6} grey={!view.taken} />
            return (
              <div key={node.id} className="absolute flex flex-col items-center" style={{ left: at.x + PAD, top: at.y + PAD, width: NODE }}>
                <Tooltip content={<NodeTip view={view} mode={mode} mateName={mateName} />}>
                  <span
                    className={cx(
                      'relative flex items-center justify-center border-2 bg-sunken',
                      node.choice ? 'rounded-md' : 'rounded-full',
                      VERDICT_BORDER[view.verdict],
                    )}
                    style={{ width: NODE, height: NODE }}
                  >
                    {href ? (
                      <a href={href} target="_blank" rel="noreferrer" className={cx('flex', node.choice ? 'rounded-sm' : 'overflow-hidden rounded-full')}>
                        {icon}
                      </a>
                    ) : (
                      icon
                    )}
                    {view.others.length > 0 && (
                      <span className="absolute -right-2 -top-2 flex gap-0.5">
                        {view.others.map((other) => (
                          <GameIcon key={other.key} icon={other.entry.icon} size={12} grey />
                        ))}
                      </span>
                    )}
                  </span>
                </Tooltip>
                {mode === 'list' && <span className="mt-0.5 text-[10px] tabular-nums text-ink-faint">{percent(view.shown.pickRate)}</span>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function TalentTreeView(props: TreeViewProps) {
  const views = nodeViews(props.rows)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-8">
        <Part {...props} views={views} part="class" title="Class tree" />
        {props.myHero && <Part {...props} views={views} part="hero" title={props.myHero} />}
        <Part {...props} views={views} part="spec" title="Spec tree" />
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
        {(['match', 'missing', 'unusual', 'points'] as NodeVerdict[]).map((verdict) => (
          <span key={verdict} className="flex items-center gap-1.5">
            <span className={cx('inline-block size-3 rounded-full border-2', VERDICT_BORDER[verdict])} />
            {VERDICT_TEXT[verdict]}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-full border-2 border-line bg-raised opacity-50" />
          Greyed: you did not take it
        </span>
      </div>
    </div>
  )
}
