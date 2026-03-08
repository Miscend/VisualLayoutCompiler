import type { Item, Track } from '../types'
import { groupItemsByRow, mean, median, variance } from './cluster'

export type DecisionResult = {
  winner: 'grid' | 'flex'
  confidence: number
  flexDirection: 'row' | 'column'
  gridScore: number
  flexScore: number
}

function interpolate(value: number, start: number, end: number): number {
  if (start === end) return value >= end ? 1 : 0
  const t = (value - start) / (end - start)
  return Math.min(1, Math.max(0, t))
}

function findRowWindowStart(items: Item[], reference: Item[], threshold: number): number {
  if (items.length === 0 || items.length > reference.length) return -1

  for (let start = 0; start <= reference.length - items.length; start++) {
    let matches = true
    for (let i = 0; i < items.length; i++) {
      if (Math.abs(items[i].x - reference[start + i].x) >= threshold) {
        matches = false
        break
      }
    }
    if (matches) return start
  }

  return -1
}

/**
 * Decide between grid and flex using a weighted additive scoring system.
 *
 * Signals:
 * - Single row/column → flex bias
 * - 2D arrangement → grid bias (proportional to cross-row alignment)
 * - Cross-row column alignment → strong grid signal
 * - Uniform gap pattern → grid signal
 * - Large main-axis gaps relative to item width → grid signal
 * - Row count uniformity → grid if same, flex if ragged
 * - Tail-missing rows → flex-wrap signal
 */
export function decide(
  items: Item[],
  colTracks: Track[],
  rowTracks: Track[],
): DecisionResult {
  const numItems = items.length

  if (numItems === 0) {
    return { winner: 'flex', confidence: 0.5, flexDirection: 'row', gridScore: 0, flexScore: 0 }
  }

  if (numItems === 1) {
    return { winner: 'flex', confidence: 0.5, flexDirection: 'row', gridScore: 0.5, flexScore: 0.5 }
  }

  const numCols = colTracks.length
  const numRows = rowTracks.length

  // ── Single-axis shortcuts ────────────────────────────────────────────────────

  if (numRows === 1) {
    return {
      winner: 'flex',
      confidence: 0.6,
      flexDirection: 'row',
      gridScore: 40,
      flexScore: 80,
    }
  }

  if (numCols === 1) {
    return {
      winner: 'flex',
      confidence: 0.7,
      flexDirection: 'column',
      gridScore: 30,
      flexScore: 70,
    }
  }

  // ── Group items into row lines ────────────────────────────────────────────────

  const rowThreshold = mean(items.map((i) => i.height)) * 0.4
  const colThreshold = mean(items.map((i) => i.width)) * 0.4
  const rowGroups = groupItemsByRow(items, rowThreshold)

  // ── Cross-row column alignment ───────────────────────────────────────────────
  // For each pair of items in DIFFERENT row groups, check if their left edges
  // are close (same column position). High alignment → grid. Low → flex-wrap.

  let crossRowAlignedPairs = 0
  let crossRowTotalPairs = 0

  for (let gi = 0; gi < rowGroups.length; gi++) {
    for (let gj = gi + 1; gj < rowGroups.length; gj++) {
      for (const itemA of rowGroups[gi]) {
        for (const itemB of rowGroups[gj]) {
          crossRowTotalPairs++
          if (Math.abs(itemA.x - itemB.x) < colThreshold * 2) {
            crossRowAlignedPairs++
          }
        }
      }
    }
  }

  const crossRowAlignment =
    crossRowTotalPairs > 0 ? crossRowAlignedPairs / crossRowTotalPairs : 0

  // ── Scoring ──────────────────────────────────────────────────────────────────

  let gridScore = 0
  let flexScore = 0

  // Genuine 2D structure: both axes have multiple content tracks.
  // Single-axis shortcuts above already handled numRows===1 and numCols===1.
  gridScore += 12

  // 2D bonus — split by alignment: high alignment favors grid, low favors flex
  gridScore += 30 * crossRowAlignment
  flexScore += 30 * (1 - crossRowAlignment)

  // Cross-row alignment bonus
  gridScore += crossRowAlignment * 40
  flexScore += (1 - crossRowAlignment) * 30

  // Gap uniformity within rows — uniform gaps in each row favor grid structure
  const allRowGapVars: number[] = []
  const rowGapRatios: number[] = []
  for (const group of rowGroups) {
    if (group.length < 2) continue
    const sorted = [...group].sort((a, b) => a.x - b.x)
    const gaps: number[] = []
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(sorted[i].x - (sorted[i - 1].x + sorted[i - 1].width))
    }
    if (gaps.length > 0) {
      const medGap = median(gaps)
      const normalizedVar = medGap > 0 ? variance(gaps) / (medGap * medGap) : 0
      allRowGapVars.push(normalizedVar)

      const medianItemWidth = median(sorted.map((item) => item.width))
      if (medianItemWidth > 0) {
        rowGapRatios.push(medGap / medianItemWidth)
      }
    }
  }
  const avgGapVar = allRowGapVars.length > 0 ? mean(allRowGapVars) : 0
  if (avgGapVar < 0.2) {
    gridScore += 20
  }

  const gapRatio = rowGapRatios.length > 0 ? median(rowGapRatios) : 0
  const flexGapSignal = 10 * (1 - interpolate(gapRatio, 0.4, 0.7))
  const gridGapSignal = 20 * interpolate(gapRatio, 0.7, 1.0)
  flexScore += flexGapSignal
  gridScore += gridGapSignal

  if (gapRatio > 0) {
    // Slightly damp the low-gap flex bias when rows are visibly sparse.
    flexScore -= 2 * interpolate(gapRatio, 1.0, 1.4)
  }

  // Row count uniformity — all rows same item count → grid, ragged → flex
  const itemsPerRow = rowGroups.map((g) => g.length)
  const allSameCount = itemsPerRow.every((c) => c === itemsPerRow[0])
  if (allSameCount) {
    gridScore += 10
  } else {
    // Scale by misalignment: crossRowAlignment ≥ 0.5 → factor=0 (sparse grids get no penalty)
    // crossRowAlignment = 0 → factor=1 (true flex-wrap gets the full +10)
    flexScore += 10 * Math.max(0, 1 - crossRowAlignment * 2)
  }

  // Sparse shapes like T/L/plus often reuse one or more column tracks across
  // three or more rows even though row counts are ragged. That pattern is a grid
  // signal and does not occur in the 2-row wrap cases we want to preserve.
  if (rowGroups.length >= 3) {
    let maxColumnReuse = 0
    for (const track of colTracks) {
      let reusedRows = 0
      for (const group of rowGroups) {
        const hasAlignedItem = group.some((item) => Math.abs(item.x - track.start) < colThreshold * 2)
        if (hasAlignedItem) reusedRows++
      }
      maxColumnReuse = Math.max(maxColumnReuse, reusedRows)
    }

    if (maxColumnReuse >= 3) {
      gridScore += 16
    }
  }

  // Tail-missing detection: flex-wrap pattern = rows have MONOTONICALLY NON-INCREASING
  // item counts, the first row has the MOST items, and the short tail row reuses a
  // contiguous run of column positions from the first row. This covers flex-start,
  // center, and flex-end wraps without treating interior alignment as a grid signal.
  if (!allSameCount && rowGroups.length >= 2) {
    const maxCount = Math.max(...itemsPerRow)
    const firstGroup = [...rowGroups[0]].sort((a, b) => a.x - b.x)
    const lastGroup = [...rowGroups[rowGroups.length - 1]].sort((a, b) => a.x - b.x)

    // Check monotonically non-increasing
    const isMonoDecreasing = itemsPerRow.every((c, i) => i === 0 || c <= itemsPerRow[i - 1])
    // First row must be the fullest (flex-wrap starts with a full row)
    const firstRowFullest = itemsPerRow[0] === maxCount

    if (isMonoDecreasing && firstRowFullest && lastGroup.length < maxCount) {
      const tailWindowStart =
        lastGroup.length >= 2 ? findRowWindowStart(lastGroup, firstGroup, colThreshold * 2) : -1
      if (tailWindowStart >= 0) {
        const tailFlexStrength = tailWindowStart === 0
          ? 12 * (1 - interpolate(gapRatio, 0.4, 0.7))
          : 12 * (1 - interpolate(gapRatio, 0.7, 1.0))

        flexScore += tailFlexStrength
      }
    }
  }

  // ── Decision ────────────────────────────────────────────────────────────────

  const winner: 'grid' | 'flex' = gridScore >= flexScore ? 'grid' : 'flex'
  const total = gridScore + flexScore
  const confidence = total > 0 ? Math.abs(gridScore - flexScore) / total : 0.5

  const flexDirection: 'row' | 'column' = numCols >= numRows ? 'row' : 'column'

  return {
    winner,
    confidence: Math.min(1, Math.max(0, confidence)),
    flexDirection,
    gridScore,
    flexScore,
  }
}
