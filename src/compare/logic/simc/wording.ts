/** Plain-English text of rule conditions (spec compare.md 8.8, meaning only). */
import type { Cond, Leaf } from './condition'

const stacks = (n: number) => (n === 1 ? '1 stack' : `${n} stacks`)

/** One leaf as a requirement: "Icicles up", "no Brain Freeze", "Icicles at 3+ stacks". */
export function describeLeaf(l: Leaf, nameOf: (leaf: Leaf) => string): string {
  const name = nameOf(l)
  if (l.max === Infinity) return l.min <= 1 ? `${name} up` : `${name} at ${l.min}+ stacks`
  if (l.max === 0) return `no ${name}`
  if (l.min <= 0) return `${name} at ${stacks(l.max)} or fewer`
  if (l.min === l.max) return `${name} at exactly ${stacks(l.min)}`
  return `${name} at ${l.min} to ${l.max} stacks`
}

function describeIn(c: Cond, nameOf: (leaf: Leaf) => string, nested: boolean): string {
  switch (c.k) {
    case 'true':
      return 'any time'
    case 'false':
      return 'never'
    case 'leaf':
      return describeLeaf(c, nameOf)
    case 'all':
    case 'any': {
      const text = c.parts.map((part) => describeIn(part, nameOf, true)).join(c.k === 'all' ? ' and ' : ' or ')
      return nested && c.parts.length > 1 ? `(${text})` : text
    }
  }
}

/** The whole rule; groups inside groups are put in parentheses. */
export function describe(c: Cond, nameOf: (leaf: Leaf) => string): string {
  return describeIn(c, nameOf, false)
}

/** How a cast stood against a leaf it broke: "without Icicles", "with Brain Freeze up". */
export function describeBroken(l: Leaf, nameOf: (leaf: Leaf) => string): string {
  const name = nameOf(l)
  if (l.max === Infinity) return l.min <= 1 ? `without ${name}` : `with under ${stacks(l.min)} of ${name}`
  if (l.max === 0) return `with ${name} up`
  if (l.min <= 0) return `with over ${stacks(l.max)} of ${name}`
  if (l.min === l.max) return `not at exactly ${stacks(l.min)} of ${name}`
  return `outside ${l.min} to ${l.max} stacks of ${name}`
}
