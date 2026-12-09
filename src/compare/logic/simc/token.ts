/**
 * SimulationCraft token of a spell or aura name (spec compare.md 8.1):
 * "Arcane Missiles" → "arcane_missiles". Self-contained: the rule generator in tools/simc
 * runs it under plain Node.
 */
export function token(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 _-]/g, '')
    .trim()
    .replace(/[ -]+/g, '_')
}
