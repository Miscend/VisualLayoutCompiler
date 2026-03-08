import type { Item, OccupancyGrid, Track } from '../types'
import { median } from './cluster'

/**
 * Build a 2D occupancy matrix by assigning items to content tracks.
 *
 * Items are assigned to the nearest column/row track by their left/top edge.
 * Spans are computed from item size relative to track size + gap.
 */
export function buildOccupancy(
  items: Item[],
  colTracks: Track[],
  rowTracks: Track[],
  warnings: string[],
): OccupancyGrid {
  const numCols = colTracks.length
  const numRows = rowTracks.length

  // Infer gaps between tracks
  const gapX = inferGapFromTracks(colTracks)
  const gapY = inferGapFromTracks(rowTracks)

  // Initialize empty grid
  const cells: (Item | null)[][] = Array.from({ length: numRows }, () =>
    Array(numCols).fill(null),
  )

  const colStarts = colTracks.map((t) => t.start)
  const rowStarts = rowTracks.map((t) => t.start)

  for (const item of items) {
    // Find nearest column track by left edge
    const colIdx = nearestTrackIndex(colStarts, item.x)
    // Find nearest row track by top edge
    const rowIdx = nearestTrackIndex(rowStarts, item.y)

    // Compute column span from item width
    const baseColSize = colTracks[colIdx]?.size || colTracks[0].size
    const spanCols = Math.max(1, Math.round(item.width / (baseColSize + Math.max(0, gapX))))

    // Compute row span from item height
    const baseRowSize = rowTracks[rowIdx]?.size || rowTracks[0].size
    const spanRows = Math.max(1, Math.round(item.height / (baseRowSize + Math.max(0, gapY))))

    // Mark cells
    for (let r = rowIdx; r < Math.min(rowIdx + spanRows, numRows); r++) {
      for (let c = colIdx; c < Math.min(colIdx + spanCols, numCols); c++) {
        if (cells[r][c] !== null) {
          const existing = cells[r][c]!
          const cellCx = colTracks[c].start + colTracks[c].size / 2
          const cellCy = rowTracks[r].start + rowTracks[r].size / 2
          const distExisting = dist(existing, cellCx, cellCy)
          const distNew = dist(item, cellCx, cellCy)
          if (distNew < distExisting) {
            cells[r][c] = item
          } else {
            warnings.push(`Cell [${r},${c}] conflict between items ${existing.id} and ${item.id}`)
          }
        } else {
          cells[r][c] = item
        }
      }
    }
  }

  return {
    cells,
    colTracks,
    rowTracks,
    colLines: colTracks.map((t) => t.start),
    rowLines: rowTracks.map((t) => t.start),
  }
}

function nearestTrackIndex(starts: number[], value: number): number {
  let bestIdx = 0
  let bestDist = Infinity
  for (let i = 0; i < starts.length; i++) {
    const d = Math.abs(starts[i] - value)
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  return bestIdx
}

function dist(item: Item, cx: number, cy: number): number {
  const itemCx = item.x + item.width / 2
  const itemCy = item.y + item.height / 2
  return Math.hypot(itemCx - cx, itemCy - cy)
}

function inferGapFromTracks(tracks: Track[]): number {
  if (tracks.length < 2) return 0
  const gaps: number[] = []
  for (let i = 0; i + 1 < tracks.length; i++) {
    const gap = tracks[i + 1].start - tracks[i].end
    if (gap > 0) gaps.push(gap)
  }
  return gaps.length > 0 ? median(gaps) : 0
}
