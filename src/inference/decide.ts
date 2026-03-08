import type { Item, Track } from '../types'
import { groupItemsByRow, mean, median, variance } from './cluster'

export type DecisionResult = {
  winner: 'grid' | 'flex'
  confidence: number
  flexDirection: 'row' | 'column'
  gridScore: number
  flexScore: number
}

/**
 * Decide between grid and flex using a weighted additive scoring system.
 *
 * Signals:
 * - Single row/column → flex bias
 * - 2D arrangement → grid bias (proportional to cross-row alignment)
 * - Cross-row column alignment → strong grid signal
 * - Uniform gap pattern → grid signal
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
  gridScore += 8

  // 2D bonus — split by alignment: high alignment favors grid, low favors flex
  gridScore += 30 * crossRowAlignment
  flexScore += 30 * (1 - crossRowAlignment)

  // Cross-row alignment bonus
  gridScore += crossRowAlignment * 40
  flexScore += (1 - crossRowAlignment) * 30

  // Gap uniformity within rows — uniform gaps in each row favor grid structure
  const allRowGapVars: number[] = []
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
    }
  }
  const avgGapVar = allRowGapVars.length > 0 ? mean(allRowGapVars) : 0
  if (avgGapVar < 0.1) {
    gridScore += 20  // was 15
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

  // Tail-missing detection: flex-wrap pattern = rows have MONOTONICALLY NON-INCREASING
  // item counts, the first row has the MOST items, and last row items align to
  // the same left positions as the first row (packed from left).
  // This avoids false-positives on symmetric sparse grids like plus/diamond shapes.
  if (!allSameCount && rowGroups.length >= 2) {
    const maxCount = Math.max(...itemsPerRow)
    const firstGroup = rowGroups[0]
    const lastGroup = rowGroups[rowGroups.length - 1]

    // Check monotonically non-increasing
    const isMonoDecreasing = itemsPerRow.every((c, i) => i === 0 || c <= itemsPerRow[i - 1])
    // First row must be the fullest (flex-wrap starts with a full row)
    const firstRowFullest = itemsPerRow[0] === maxCount

    if (isMonoDecreasing && firstRowFullest && lastGroup.length < maxCount) {
      // Check if last row items align with the leftmost items of the first row
      let packedFromLeft = true
      for (let i = 0; i < lastGroup.length && i < firstGroup.length; i++) {
        if (Math.abs(lastGroup[i].x - firstGroup[i].x) >= colThreshold * 2) {
          packedFromLeft = false
          break
        }
      }
      if (packedFromLeft) {
        flexScore += 20
      } else {
        // Short row sits in interior columns (NOT packed from left).
        // Only award the sparse-grid bonus when there is actual cross-row column alignment:
        // items must demonstrably reuse column tracks from the full row.
        // Without this guard, a right-aligned or centered flex-wrap row whose items
        // happen to land near a column position would be misclassified as grid.
        if (crossRowAlignment > 0.25) {
          gridScore += 30
        }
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
