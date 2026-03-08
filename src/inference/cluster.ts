import type { ClusterResult, Item, Track } from '../types'

// ─── Math helpers ─────────────────────────────────────────────────────────────

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

export function variance(values: number[]): number {
  if (values.length < 2) return 0
  const m = mean(values)
  return mean(values.map((v) => (v - m) ** 2))
}

// ─── Core clustering ──────────────────────────────────────────────────────────

/**
 * Cluster 1D values into groups where consecutive (sorted) values are
 * within `threshold` of the current cluster's running max.
 */
export function cluster1D(values: number[], threshold: number): ClusterResult[] {
  if (values.length === 0) return []

  const sorted = [...values].sort((a, b) => a - b)
  const clusters: { members: number[]; max: number }[] = [
    { members: [sorted[0]], max: sorted[0] },
  ]

  for (let i = 1; i < sorted.length; i++) {
    const v = sorted[i]
    const last = clusters[clusters.length - 1]
    if (v - last.max < threshold) {
      last.members.push(v)
      last.max = v
    } else {
      clusters.push({ members: [v], max: v })
    }
  }

  return clusters.map((c) => ({
    representative: mean(c.members),
    members: c.members,
  }))
}

// ─── Track detection ──────────────────────────────────────────────────────────

export type TrackDetectionResult = {
  colTracks: Track[]
  rowTracks: Track[]
}

/**
 * Detect column and row CONTENT tracks from item geometry.
 *
 * Uses LEFT edges only for columns, TOP edges only for rows.
 * Each cluster of left/top edges = one logical column/row track.
 * Track size = median item dimension at that cluster.
 *
 * This avoids creating phantom gap-tracks that would arise from combining
 * left+right edges.
 */
export function detectTracks(
  items: Item[],
  colThreshold: number,
  rowThreshold: number,
): TrackDetectionResult {
  if (items.length === 0) {
    return { colTracks: [], rowTracks: [] }
  }

  // Column tracks: cluster LEFT edges
  const leftEdges = items.map((i) => i.x)
  const colClusters = cluster1D(leftEdges, colThreshold)
  const colTracks = colClusters.map((cluster) => {
    const clusterItems = items.filter((item) =>
      cluster.members.some((m) => Math.abs(item.x - m) < colThreshold * 2),
    )
    const w = clusterItems.length > 0 ? median(clusterItems.map((i) => i.width)) : median(items.map((i) => i.width))
    const start = cluster.representative
    return { start, end: start + w, size: w }
  })

  // Row tracks: cluster TOP edges
  const topEdges = items.map((i) => i.y)
  const rowClusters = cluster1D(topEdges, rowThreshold)
  const rowTracks = rowClusters.map((cluster) => {
    const clusterItems = items.filter((item) =>
      cluster.members.some((m) => Math.abs(item.y - m) < rowThreshold * 2),
    )
    const h = clusterItems.length > 0 ? median(clusterItems.map((i) => i.height)) : median(items.map((i) => i.height))
    const start = cluster.representative
    return { start, end: start + h, size: h }
  })

  return { colTracks, rowTracks }
}

/**
 * Compute thresholds for column and row clustering based on item sizes.
 * Uses min(median, min) * 0.4 to handle mixed-size items safely.
 */
export function computeThresholds(items: Item[]): { colThreshold: number; rowThreshold: number } {
  const widths = items.map((i) => i.width)
  const heights = items.map((i) => i.height)
  const minW = Math.min(...widths)
  const minH = Math.min(...heights)
  const medW = median(widths)
  const medH = median(heights)
  return {
    colThreshold: Math.min(medW, minW) * 0.4,
    rowThreshold: Math.min(medH, minH) * 0.4,
  }
}

/**
 * Nearest index in a sorted array of positions to a given value.
 */
export function nearestIndex(positions: number[], value: number): number {
  let bestIdx = 0
  let bestDist = Infinity
  for (let i = 0; i < positions.length; i++) {
    const d = Math.abs(positions[i] - value)
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  return bestIdx
}

/**
 * Group items by row based on clustering their top edges.
 */
export function groupItemsByRow(items: Item[], rowThreshold: number): Item[][] {
  if (items.length === 0) return []
  const topEdges = items.map((i) => i.y)
  const clusters = cluster1D(topEdges, rowThreshold)
  return clusters.map((cluster) =>
    items
      .filter((item) => cluster.members.some((m) => Math.abs(item.y - m) < rowThreshold * 2))
      .sort((a, b) => a.x - b.x),
  )
}

/**
 * Group items by column based on clustering their left edges.
 */
export function groupItemsByColumn(items: Item[], colThreshold: number): Item[][] {
  if (items.length === 0) return []
  const leftEdges = items.map((i) => i.x)
  const clusters = cluster1D(leftEdges, colThreshold)
  return clusters.map((cluster) =>
    items
      .filter((item) => cluster.members.some((m) => Math.abs(item.x - m) < colThreshold * 2))
      .sort((a, b) => a.y - b.y),
  )
}
