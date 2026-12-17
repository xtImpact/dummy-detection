/** Display formatting for numbers and times. Times are milliseconds, as in the report. */

export const DASH = '–'

type MaybeNumber = number | null | undefined

function missing(value: MaybeNumber): value is null | undefined {
  return value === null || value === undefined || Number.isNaN(value)
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** `mm:ss`, or `h:mm:ss` from one hour. Truncates to whole seconds. */
export function formatDuration(ms: MaybeNumber): string {
  if (missing(ms)) return DASH
  const totalSeconds = Math.trunc(Math.abs(ms) / 1000)
  const sign = ms < 0 && totalSeconds > 0 ? '-' : ''
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${sign}${hours}:${pad2(minutes)}:${pad2(seconds)}`
  return `${sign}${pad2(minutes)}:${pad2(seconds)}`
}

interface DamageUnit {
  size: number
  suffix: string
  /** default decimals; a function of the scaled value for units that vary */
  decimals: (scaled: number) => number
}

const DAMAGE_UNITS: DamageUnit[] = [
  { size: 1e9, suffix: 'B', decimals: () => 1 },
  { size: 1e6, suffix: 'M', decimals: () => 2 },
  { size: 1e3, suffix: 'k', decimals: (scaled) => (scaled < 10 ? 1 : 0) },
]

/** Compact damage/healing amounts: `512`, `4.5k`, `369k`, `1.23M`, `1.2B`. */
export function formatDamage(value: MaybeNumber, options: { decimals?: number } = {}): string {
  if (missing(value)) return DASH
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)

  // Walk from the smallest unit up so that rounding (e.g. 999.7k) carries into the next unit.
  if (Math.round(abs) < 1000) return sign + String(Math.round(abs))
  for (let i = DAMAGE_UNITS.length - 1; i >= 0; i--) {
    const unit = DAMAGE_UNITS[i]
    const scaled = abs / unit.size
    const decimals = options.decimals ?? unit.decimals(scaled)
    const text = scaled.toFixed(decimals)
    const isLast = i === 0
    if (isLast || Number(text) < 1000) {
      // 9.96k rounds to "10.0" at one decimal: re-format with the decimals of the rounded value.
      const rounded = Number(text)
      const finalDecimals = options.decimals ?? unit.decimals(rounded)
      return sign + rounded.toFixed(finalDecimals) + unit.suffix
    }
  }
  return sign + String(Math.round(abs))
}

/** Percent with fixed decimals. Input is 0..100 unless `fraction` is set (0..1). */
export function formatPercent(
  value: MaybeNumber,
  decimals = 1,
  options: { fraction?: boolean } = {},
): string {
  if (missing(value)) return DASH
  const pct = options.fraction ? value * 100 : value
  return `${pct.toFixed(decimals)}%`
}

/** Seconds from ms: `1.2 s`, `0.57 s` with two decimals. */
export function formatSeconds(ms: MaybeNumber, decimals = 1): string {
  if (missing(ms) || !Number.isFinite(ms)) return DASH
  return `${(ms / 1000).toFixed(decimals)} s`
}

/** Signed seconds from ms: `+1.2s`, `−0.8s` (U+2212), `0.0s`. */
export function formatSignedSeconds(ms: MaybeNumber, decimals = 1): string {
  if (missing(ms)) return DASH
  const text = (Math.abs(ms) / 1000).toFixed(decimals)
  if (Number(text) === 0) return `${text}s`
  return `${ms < 0 ? '−' : '+'}${text}s`
}

const intFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** Whole number with thousands separators. */
export function formatInt(value: MaybeNumber): string {
  if (missing(value)) return DASH
  return intFormat.format(Math.round(value))
}
