import type { ComponentType } from 'react'

export type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent'

/** Any icon component with lucide-compatible props. Pass the component, not an element. */
export type Icon = ComponentType<{ size?: number | string; className?: string; strokeWidth?: number }>

/** Text colour class per tone. */
export const toneText: Record<Tone, string> = {
  neutral: 'text-ink',
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  accent: 'text-accent',
}

/** Soft badge look per tone: tinted background, coloured text, faint border. */
export const toneSoft: Record<Tone, string> = {
  neutral: 'bg-raised text-ink-muted border-line',
  good: 'bg-good/12 text-good border-good/25',
  warn: 'bg-warn/12 text-warn border-warn/25',
  bad: 'bg-bad/12 text-bad border-bad/25',
  info: 'bg-info/12 text-info border-info/25',
  accent: 'bg-accent/14 text-accent border-accent/30',
}

/** Solid fill per tone (bars, dots). */
export const toneFill: Record<Tone, string> = {
  neutral: 'bg-ink-faint',
  good: 'bg-good',
  warn: 'bg-warn',
  bad: 'bg-bad',
  info: 'bg-info',
  accent: 'bg-accent',
}

/** Left-edge border colour per tone. */
export const toneEdge: Record<Tone, string> = {
  neutral: 'border-l-line-strong',
  good: 'border-l-good',
  warn: 'border-l-warn',
  bad: 'border-l-bad',
  info: 'border-l-info',
  accent: 'border-l-accent',
}

/** Joins class names, skipping falsy parts. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}
