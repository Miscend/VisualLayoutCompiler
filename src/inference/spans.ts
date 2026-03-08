import type { Item, ItemPlacement, OccupancyGrid } from '../types'
import { median } from './cluster'

/**
 * Compute 1-based CSS grid placements for all items from the occupancy matrix.
 */
export function computeSpans(items: Item[], occupancy: OccupancyGrid): ItemPlacement[] {
  const { cells, colTracks, rowTracks } = occupancy
  const numCols = colTracks.length
  const numRows = rowTracks.length

  const placements: ItemPlacement[] = []

  for (const item of items) {
    let cStart = numCols
    let cEnd = 0
    let rStart = numRows
    let rEnd = 0

    for (let r = 0; r < numRows; r++) {
      for (let c = 0; c < numCols; c++) {
        if (cells[r][c]?.id === item.id) {
          if (c < cStart) cStart = c
          if (c + 1 > cEnd) cEnd = c + 1
          if (r < rStart) rStart = r
          if (r + 1 > rEnd) rEnd = r + 1
        }
      }
    }

    if (cStart > cEnd || rStart > rEnd) {
      placements.push({ itemId: item.id, colStart: 1, colEnd: 2, rowStart: 1, rowEnd: 2 })
      continue
    }

    placements.push({
      itemId: item.id,
      colStart: cStart + 1,
      colEnd: cEnd + 1,
      rowStart: rStart + 1,
      rowEnd: rEnd + 1,
    })
  }

  return placements
}

/**
 * Infer the gap size between tracks from track positions.
 */
export function inferGaps(occupancy: OccupancyGrid): { gapX: number; gapY: number } {
  const { colTracks, rowTracks } = occupancy

  const colGaps: number[] = []
  for (let i = 0; i + 1 < colTracks.length; i++) {
    const gap = colTracks[i + 1].start - colTracks[i].end
    if (gap > 0) colGaps.push(gap)
  }

  const rowGaps: number[] = []
  for (let i = 0; i + 1 < rowTracks.length; i++) {
    const gap = rowTracks[i + 1].start - rowTracks[i].end
    if (gap > 0) rowGaps.push(gap)
  }

  const gapX = Math.round(colGaps.length > 0 ? median(colGaps) : 0)
  const gapY = Math.round(rowGaps.length > 0 ? median(rowGaps) : 0)

  return {
    gapX: gapX < 2 ? 0 : gapX,
    gapY: gapY < 2 ? 0 : gapY,
  }
}
