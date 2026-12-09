/** Cast strip and stack bars of an ability drill-down (spec compare.md 11.4). */
import type { Alignment, Segment } from './logic/align'
import type { AuraComparison } from './logic/auraCompare'
import { gridStep, minSec } from './logic/format'
import type { WeightedMoment } from './logic/rows'
import type { Identity, Moment, Side } from './logic/side'
import { clip } from './logic/stats'
import { SIDE } from './pieces'

const WIDTH = 1000
const LABEL = 116
const PLOT = 876
const LANE = 26

export interface StripProps {
  alignment: Alignment
  mine: Side
  theirs: Side
  /** pull label of a side's pull */
  pullName: (who: 'mine' | 'theirs', pull: number) => string
  theirName: string
  moments: { mine: readonly WeightedMoment[]; theirs: readonly WeightedMoment[] }
  identity: Identity | null
  lowMark: number | null
  /** condition aura: colour by the rule instead of stacks */
  broken: ReadonlySet<Moment> | null
  hits: boolean
}

interface Lane {
  who: 'mine' | 'theirs'
  pull: number
  start: number
  length: number
  window: number | null
  label: string
}

function lanes(props: StripProps): Lane[] {
  const several = new Set(props.alignment.segments.map((s) => s.window)).size > 1
  const label = (who: 'mine' | 'theirs', s: Segment) => {
    const base = who === 'mine' ? props.pullName('mine', s.myPull) : `${props.theirName.slice(0, 8)} ${props.pullName('theirs', s.theirPull)}`
    return several && s.window !== null ? `${base} · ${s.window}` : base
  }
  const out: Lane[] = props.alignment.segments.map((s) => ({ who: 'mine', pull: s.myPull, start: s.myStart, length: s.length, window: s.window, label: label('mine', s) }))
  const seen = new Set<string>()
  for (const s of props.alignment.segments) {
    const key = `${s.theirPull}:${s.theirStart}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ who: 'theirs', pull: s.theirPull, start: s.theirStart, length: s.length, window: s.window, label: label('theirs', s) })
  }
  return out
}

export function CastStrip(props: StripProps) {
  const end = Math.max(props.alignment.window, 1000)
  const x = (t: number) => LABEL + (Math.min(Math.max(t, 0), end) / end) * PLOT
  const all = lanes(props)
  const height = all.length * LANE + 18
  const step = gridStep(end)
  const grid: number[] = []
  for (let t = step; t < end; t += step) grid.push(t)

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} className="w-full" role="img" aria-label="When each side cast it">
      {grid.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={0} y2={height - 14} stroke="currentColor" className="text-line" strokeWidth={1} />
          <text x={x(t)} y={height - 3} textAnchor="middle" className="fill-ink-faint" fontSize={10}>
            {minSec(t)}
          </text>
        </g>
      ))}
      {all.map((lane, index) => {
        const side = lane.who === 'mine' ? props.mine : props.theirs
        const pull = side.pulls[lane.pull]
        if (!pull) return null
        const y = index * LANE + LANE / 2
        const spanEnd = lane.window === null ? lane.start + end : lane.start + lane.length
        const span = { start: lane.start, end: spanEnd }
        const lineEnd = Math.min(pull.alive, spanEnd) - lane.start
        const colour = SIDE[lane.who]
        const moments = (lane.who === 'mine' ? props.moments.mine : props.moments.theirs).filter(
          (wm) => wm.m.pull === lane.pull && wm.m.t >= span.start && wm.m.t < span.end,
        )
        const died = pull.alive < pull.log.durationMs && pull.alive >= span.start && pull.alive < span.end
        return (
          <g key={`${lane.who}-${lane.pull}-${lane.start}`}>
            <text x={4} y={y + 4} fontSize={11} fill={colour}>
              {lane.label}
            </text>
            {clip(pull.bloodlust, span).map((b) => (
              <rect key={b.start} x={x(b.start - lane.start)} width={Math.max(1, x(b.end - lane.start) - x(b.start - lane.start))} y={y - 10} height={20} fill={SIDE.bloodlust}>
                <title>Bloodlust</title>
              </rect>
            ))}
            <line x1={x(0)} x2={x(lineEnd)} y1={y} y2={y} stroke={colour} strokeOpacity={0.45} strokeWidth={2} />
            {pull.log.phases
              .filter((p) => p.t > span.start && p.t < span.end)
              .map((p) => (
                <line key={p.t} x1={x(p.t - lane.start)} x2={x(p.t - lane.start)} y1={y - 11} y2={y + 11} stroke="currentColor" className="text-ink-faint" strokeDasharray="2 2">
                  <title>Phase change at {minSec(p.t)}</title>
                </line>
              ))}
            {died && (
              <text x={x(pull.alive - lane.start)} y={y + 4} textAnchor="middle" fontSize={12} fill={SIDE.wrong}>
                ✕<title>Died at {minSec(pull.alive)}</title>
              </text>
            )}
            {moments.map(({ m, w }) => {
              const stacks = props.identity ? (m.before[props.identity] ?? 0) : null
              let fill: string = colour
              let wrong = false
              if (props.broken && props.broken.has(m)) {
                fill = SIDE.wrong
                wrong = true
              } else if (!props.broken && stacks !== null) {
                if (stacks === 0) fill = SIDE.wrong
                else if (props.lowMark !== null && stacks < props.lowMark) fill = SIDE.weak
              }
              const tip = [
                minSec(m.t),
                stacks !== null ? (stacks > 0 ? `${stacks} stack${stacks === 1 ? '' : 's'}` : 'aura not up') : null,
                wrong ? 'against the list' : null,
                w <= 0 ? 'not compared' : null,
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <rect key={`${m.t}-${m.abilityId}`} x={x(m.t - lane.start) - 1} y={y - 8} width={2.5} height={16} fill={fill} opacity={w > 0 ? 1 : 0.3}>
                  <title>{tip}</title>
                </rect>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}

/** Stack distribution: mine upwards, theirs downwards (spec 11.4). */
export function StackBars({ comparison }: { comparison: AuraComparison }) {
  const bins = comparison.bins
  if (!bins.length) return null
  const largest = Math.max(0.01, ...bins.map((b) => Math.max(comparison.mine.histogram.get(b) ?? 0, comparison.theirs.histogram.get(b) ?? 0)))
  const barW = 12
  const gap = 4
  const half = 22
  const width = bins.length * (barW + gap)
  const grouped = comparison.maxStacks > 7
  return (
    <svg width={width} height={half * 2 + 12} role="img" aria-label="Stacks at each moment">
      <line x1={0} x2={width} y1={half} y2={half} stroke="currentColor" className="text-line" />
      {bins.map((bin, i) => {
        const a = comparison.mine.histogram.get(bin) ?? 0
        const b = comparison.theirs.histogram.get(bin) ?? 0
        const hA = (a / largest) * (half - 2)
        const hB = (b / largest) * (half - 2)
        const x = i * (barW + gap)
        const what = grouped && bin > 0 && bin < comparison.maxStacks ? `from ${bin} stacks` : `${bin} stacks`
        return (
          <g key={bin}>
            <title>{`${what}: you ${Math.round(a * 100)}%, reference ${Math.round(b * 100)}%`}</title>
            <rect x={x} y={half - hA} width={barW} height={hA} fill={SIDE.mine} />
            <rect x={x} y={half} width={barW} height={hB} fill={SIDE.theirs} />
            {(i === 0 || i === bins.length - 1) && (
              <text x={x + barW / 2} y={half * 2 + 10} textAnchor="middle" fontSize={9} className="fill-ink-faint">
                {bin}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
