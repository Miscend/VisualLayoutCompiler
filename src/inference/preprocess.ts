import type { Item } from '../types'

export function preprocess(
  items: Item[],
  canvasWidth: number,
  canvasHeight: number,
): { items: Item[]; warnings: string[] } {
  const warnings: string[] = []
  let result: Item[] = []

  // Remove degenerate items
  for (const item of items) {
    if (item.width <= 0 || item.height <= 0) {
      warnings.push(`Item ${item.id} has zero or negative size — skipped`)
      continue
    }
    result.push({ ...item })
  }

  // Clamp to canvas bounds
  result = result.map((item) => {
    const x = Math.max(0, item.x)
    const y = Math.max(0, item.y)
    const right = Math.min(canvasWidth, item.x + item.width)
    const bottom = Math.min(canvasHeight, item.y + item.height)
    return { ...item, x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) }
  })

  // Merge near-duplicates (all four dims within 4px)
  const merged = new Set<string>()
  const deduped: Item[] = []
  for (let i = 0; i < result.length; i++) {
    if (merged.has(result[i].id)) continue
    let merged_item = result[i]
    for (let j = i + 1; j < result.length; j++) {
      if (merged.has(result[j].id)) continue
      const a = merged_item
      const b = result[j]
      if (
        Math.abs(a.x - b.x) < 4 &&
        Math.abs(a.y - b.y) < 4 &&
        Math.abs(a.width - b.width) < 4 &&
        Math.abs(a.height - b.height) < 4
      ) {
        merged_item = {
          ...a,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          width: (a.width + b.width) / 2,
          height: (a.height + b.height) / 2,
        }
        merged.add(b.id)
        warnings.push(`Items ${a.id} and ${b.id} merged as near-duplicates`)
      }
    }
    deduped.push(merged_item)
  }

  // Detect pairwise overlaps (after dedup)
  for (let i = 0; i < deduped.length; i++) {
    for (let j = i + 1; j < deduped.length; j++) {
      const a = deduped[i]
      const b = deduped[j]
      const overlapX = a.x + a.width > b.x && b.x + b.width > a.x
      const overlapY = a.y + a.height > b.y && b.y + b.height > a.y
      if (overlapX && overlapY) {
        warnings.push(`Items ${a.id} and ${b.id} overlap — results may be inaccurate`)
      }
    }
  }

  // Sort: y ascending, then x ascending
  deduped.sort((a, b) => a.y - b.y || a.x - b.x)

  return { items: deduped, warnings }
}
