import { useState } from 'react'
import { Activity, Bug, Egg, Flame, HeartPulse, RefreshCw, Search, Settings, Shield, Skull, Swords, Trash2 } from 'lucide-react'
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ExternalLink,
  IconButton,
  InlineBar,
  Kpi,
  KpiGrid,
  LoadingLine,
  Note,
  Pill,
  PlayerName,
  Segmented,
  Spinner,
  Stepper,
  Switch,
  ToggleChip,
  Tooltip,
  WOW_CLASSES,
  formatDamage,
  formatDuration,
  formatPercent,
  formatSignedSeconds,
  type Column,
} from './index'

/** Demo page for every primitive. Sample data is invented. */

interface DemoPull {
  n: number
  kill: boolean
  bossPct: number
  durationMs: number
  fails: number
  damage: number | null
  reactionMs: number
}

const PULLS: DemoPull[] = Array.from({ length: 12 }, (_, i) => {
  const n = i + 1
  const kill = n === 12
  return {
    n,
    kill,
    bossPct: kill ? 0 : Math.round((95 - ((n * 37) % 30)) * 10) / 10,
    durationMs: 50_000 + ((n * 41_000) % 230_000),
    fails: (n * 7) % 5,
    damage: n % 4 === 1 ? null : 310_000_000 + ((n * 23_000_000) % 120_000_000),
    reactionMs: ((n * 613) % 2400) - 1200,
  }
})

interface DemoPlayer {
  name: string
  playerClass: string
  hits: number
  avg: number
}

const PLAYERS: DemoPlayer[] = [
  { name: 'Brannoc', playerClass: 'Warrior', hits: 9, avg: 362_000 },
  { name: 'Selwyn', playerClass: 'Priest', hits: 7, avg: 441_500 },
  { name: 'Thornquill', playerClass: 'Druid', hits: 6, avg: 251_000 },
  { name: 'Velka', playerClass: 'DemonHunter', hits: 4, avg: 318_000 },
  { name: 'Orrin', playerClass: 'Shaman', hits: 2, avg: 197_400 },
  { name: 'Mirelle', playerClass: 'Mage', hits: 0, avg: 0 },
]

const failTone = (n: number) => (n >= 3 ? 'text-bad' : n > 0 ? 'text-warn' : 'text-ink-faint')

const pullColumns: Column<DemoPull>[] = [
  {
    key: 'pull',
    header: 'Pull',
    sortValue: (p) => p.n,
    sortFirst: 'asc',
    render: (p) => (
      <span className="inline-flex items-center gap-2 font-medium">
        Pull {p.n}
        {p.kill && <Pill tone="good" size="sm">Kill</Pill>}
      </span>
    ),
  },
  { key: 'boss', header: 'Boss %', align: 'right', sortValue: (p) => p.bossPct, sortFirst: 'asc', render: (p) => formatPercent(p.bossPct) },
  { key: 'dur', header: 'Duration', align: 'right', sortValue: (p) => p.durationMs, render: (p) => formatDuration(p.durationMs) },
  {
    key: 'fails',
    header: 'Fails',
    hint: 'Invented sample column',
    align: 'right',
    sortValue: (p) => p.fails,
    render: (p) => <span className={failTone(p.fails)}>{p.fails}</span>,
  },
  { key: 'dmg', header: 'Damage', align: 'right', sortValue: (p) => p.damage, render: (p) => formatDamage(p.damage) },
  {
    key: 'react',
    header: 'Reaction',
    align: 'right',
    sortValue: (p) => p.reactionMs,
    render: (p) => <span className={p.reactionMs > 0 ? 'text-warn' : 'text-good'}>{formatSignedSeconds(p.reactionMs)}</span>,
  },
  {
    key: 'link',
    header: 'Log',
    align: 'right',
    width: 60,
    render: (p) => <ExternalLink href={`https://example.com/pull/${p.n}`} title={`Open pull ${p.n}`} />,
  },
]

const maxHits = Math.max(...PLAYERS.map((p) => p.hits))

const playerColumns: Column<DemoPlayer>[] = [
  { key: 'name', header: 'Player', sortValue: (p) => p.name, sortFirst: 'asc', render: (p) => <PlayerName name={p.name} playerClass={p.playerClass} /> },
  { key: 'hits', header: 'Hits', align: 'right', sortValue: (p) => p.hits, render: (p) => <span className={failTone(p.hits)}>{p.hits}×</span> },
  {
    key: 'share',
    header: 'Share',
    width: 200,
    render: (p) => <InlineBar value={p.hits} max={maxHits} tone={p.hits >= 6 ? 'bad' : 'warn'} label={`${p.hits}/${maxHits}`} />,
  },
  { key: 'avg', header: 'Avg damage', align: 'right', sortValue: (p) => (p.hits ? p.avg : null), render: (p) => (p.hits ? formatDamage(p.avg) : '–') },
]

type Category = 'overview' | 'mechanics' | 'compare'
type Panel = 'pulls' | 'eggs' | 'heart' | 'defensives' | 'healers'
type Phase = 'p1' | 'p2' | 'int' | 'p3'
type Sub = 'all' | 'wave' | 'collision'

export function Showcase() {
  const [category, setCategory] = useState<Category>('overview')
  const [panel, setPanel] = useState<Panel>('pulls')
  const [phase, setPhase] = useState<Phase>('p1')
  const [sub, setSub] = useState<Sub>('all')
  const [chips, setChips] = useState<Set<number>>(new Set([3, 7]))
  const [lastChip, setLastChip] = useState<number | null>(null)
  const [deaths, setDeaths] = useState<number | null>(3)
  const [stopAtWipe, setStopAtWipe] = useState(true)
  const [follow, setFollow] = useState(false)
  const [loading, setLoading] = useState(true)

  const toggleChip = (n: number, shift: boolean) => {
    setChips((prev) => {
      const next = new Set(prev)
      if (shift && lastChip != null) {
        const [a, b] = lastChip < n ? [lastChip, n] : [n, lastChip]
        for (let i = a; i <= b; i++) next.add(i)
      } else if (next.has(n)) next.delete(n)
      else next.add(n)
      return next
    })
    setLastChip(n)
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-6 py-6">
      <LoadingLine active={loading} className="fixed inset-x-0 top-0 z-40" />

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">UI primitives</h1>
        <Pill tone="accent">33 pulls</Pill>
        <Pill tone="good" dot>
          Live
        </Pill>
        <Pill tone="info" icon={RefreshCw}>
          Checking
        </Pill>
        <Pill tone="warn">3 of 33 pulls</Pill>
        <Pill tone="bad" size="sm">
          Error
        </Pill>
        <Pill size="sm">Neutral</Pill>
        <div className="ml-auto flex items-center gap-2">
          <Spinner label="Updating analysis" />
          <Switch size="sm" checked={loading} onChange={setLoading} label="Loading line" />
        </div>
      </header>

      <Card title="Segmented switches" subtitle="Category, panel row and sub-view sizes">
        <div className="flex flex-col items-start gap-4">
          <Segmented<Category>
            size="lg"
            ariaLabel="Category"
            value={category}
            onChange={setCategory}
            options={[
              { value: 'overview', label: 'Overview', icon: Activity },
              { value: 'mechanics', label: 'Mechanics', icon: Swords },
              { value: 'compare', label: 'Compare', icon: Search },
            ]}
          />
          <Segmented<Panel>
            variant="tabs"
            ariaLabel="Panel"
            value={panel}
            onChange={setPanel}
            options={[
              { value: 'pulls', label: 'Pulls' },
              { value: 'eggs', label: 'Egg Damage', icon: Egg },
              { value: 'heart', label: 'Heart', icon: HeartPulse },
              { value: 'defensives', label: 'Defensives', icon: Shield },
              { value: 'healers', label: 'Healers' },
            ]}
          />
          <Segmented<Phase>
            ariaLabel="Phase"
            value={phase}
            onChange={setPhase}
            options={[
              { value: 'p1', label: 'P1' },
              { value: 'p2', label: 'P2' },
              { value: 'int', label: 'Intermission', dimmed: true, title: 'No selected pull reached this phase' },
              { value: 'p3', label: 'P3', dimmed: true },
            ]}
          />
          <Segmented<Sub>
            size="sm"
            ariaLabel="Sub-view"
            value={sub}
            onChange={setSub}
            options={[
              { value: 'all', label: 'All', count: 55 },
              { value: 'wave', label: 'Wave', count: 35 },
              { value: 'collision', label: 'Collision', count: 10 },
            ]}
          />
        </div>
      </Card>

      <KpiGrid>
        <Kpi label="Total fails" value="55" sub="35 wave + 10 collisions" icon={Egg} tone="warn" hint="Tooltip on the label" />
        <Kpi label="Wave hits" value="35" sub="Counted up to 3 deaths" icon={Flame} tone="warn" />
        <Kpi label="Lethal" value="5" sub="Died on the spot" icon={Skull} tone="bad" />
        <Kpi label="Clean pulls" value="7" sub="No fail at all" icon={Shield} tone="good" />
        <Kpi label="Heart damage" value={formatDamage(1_234_567_000)} sub="Over all windows" icon={HeartPulse} />
      </KpiGrid>

      <Card
        title="Pull table"
        subtitle="Sortable, sticky header, tooltip on a header, external links"
        icon={Activity}
        padded={false}
        actions={
          <>
            <Pill tone="accent">{PULLS.length} pulls</Pill>
            <IconButton icon={RefreshCw} label="Check for new pulls" variant="secondary" />
          </>
        }
      >
        <DataTable
          columns={pullColumns}
          rows={PULLS}
          rowKey={(p) => p.n}
          defaultSort={{ key: 'pull', dir: 'asc' }}
          rowTone={(p) => (p.kill ? 'good' : undefined)}
          maxHeight={340}
        />
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <Card title="Players" subtitle="Expandable rows with a detail slot" padded={false}>
          <DataTable
            columns={playerColumns}
            rows={PLAYERS}
            rowKey={(p) => p.name}
            defaultSort={{ key: 'hits', dir: 'desc' }}
            canExpand={(p) => p.hits > 0}
            renderDetail={(p) => (
              <div className="grid gap-1 px-10 py-3 text-sm text-ink-muted">
                {Array.from({ length: Math.min(p.hits, 3) }, (_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="dd-num w-12 text-ink">Pull {i * 3 + 2}</span>
                    <span className="dd-num">{formatDuration(40_000 + i * 52_000)}</span>
                    <span>sample record</span>
                    <ExternalLink href="https://example.com/">Events</ExternalLink>
                  </div>
                ))}
              </div>
            )}
          />
        </Card>

        <div className="space-y-6">
          <Card title="Sidebar controls">
            <div className="space-y-4">
              <div>
                <div className="dd-caps mb-2">Pulls</div>
                <div className="flex flex-wrap gap-1">
                  {Array.from({ length: 18 }, (_, i) => i + 1).map((n) => (
                    <ToggleChip
                      key={n}
                      on={chips.has(n)}
                      onToggle={(e) => toggleChip(n, e.shiftKey)}
                      mark={n === 18 ? 'kill' : n === 14 ? 'best' : n === 9 ? 'flag' : undefined}
                      title={n === 18 ? 'Kill' : n === 14 ? 'Best wipe' : n === 9 ? 'Wipe called' : undefined}
                    >
                      {n}
                    </ToggleChip>
                  ))}
                </div>
                <button type="button" className="mt-2 text-xs text-ink-faint hover:text-accent" onClick={() => setChips(new Set())}>
                  clear
                </button>
              </div>
              <Stepper label="Max deaths" value={deaths} onChange={setDeaths} min={0} max={20} allowAny />
              <Switch checked={stopAtWipe} onChange={setStopAtWipe} label="Stop at called wipe" hint="Leaves out records after the call" />
              <Switch checked={follow} onChange={setFollow} label="Follow latest pull" />
            </div>
          </Card>

          <Card title="Empty" padded={false}>
            <EmptyState icon={Bug} title="No fails in this selection" compact>
              Pick other pulls or raise the death limit.
            </EmptyState>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Note title="How this is counted">A short explanation of what the numbers on this panel mean.</Note>
        <Note tone="warn">Some pulls are still being analysed.</Note>
        <Note tone="bad" title="Could not reach Warcraft Logs">Check the connection and try again.</Note>
        <Note tone="good" icon={null}>
          Everything is up to date.
        </Note>
      </div>

      <Card title="Buttons" actions={<Button size="sm" variant="ghost" icon={Settings}>Settings</Button>}>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={RefreshCw}>
            Check for new pulls
          </Button>
          <Button>Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger" icon={Trash2}>
            Delete
          </Button>
          <Button busy>Busy</Button>
          <Button size="sm">Small</Button>
          <Button disabled>Disabled</Button>
          <IconButton icon={Settings} label="Settings" />
          <IconButton icon={Shield} label="Active" active />
          <IconButton icon={Trash2} label="Delete" size="sm" variant="secondary" />
          <Tooltip content="Tooltips work on any inline content">
            <span className="cursor-help border-b border-dotted border-ink-faint text-ink-muted">Hover me</span>
          </Tooltip>
        </div>
      </Card>

      <Card title="Class colours and bars">
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
          {WOW_CLASSES.map((c, i) => (
            <PlayerName key={c} name={c.replace(/([a-z])([A-Z])/g, '$1 $2')} playerClass={c} suffix={i % 4 === 0 ? 'tank' : undefined} />
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <InlineBar value={34} max={35} tone="warn" label="34× (97%)" />
          <InlineBar value={7} max={10} tone="bad" label="7× (70%)" />
          <InlineBar value={12} max={40} tone="good" label="30%" />
          <InlineBar value={3} max={0} label="no max" />
        </div>
      </Card>
    </div>
  )
}
