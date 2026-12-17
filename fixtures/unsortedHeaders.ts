/**
 * Header cells of rendered tables that have a name but no sort button (tests only): every column
 * that shows a value should sort (docs/ui.md "Sorting").
 */
export function unsortedHeaders(html: string): string[] {
  const out: string[] = []
  for (const match of html.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)) {
    const inner = match[1]
    const text = inner.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, ' ').trim()
    if (text && !inner.includes('data-sort-key=')) out.push(text)
  }
  return [...new Set(out)]
}
