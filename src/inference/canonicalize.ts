import type {
  CanonicalTemplateFamily,
  CanonicalizationDebug,
  CanonicalizationMode,
  GridLayout,
  Item,
  ItemPlacement,
  TrackDef,
} from '../types'
import type { InferenceFeatures } from './features'
import { PatternClass } from './classifier'
import { mean, median, variance } from './cluster'
import { defaultCanonicalizationPolicy, type CanonicalizationPolicy } from './policy'

type GridCandidateScore = {
  family: CanonicalTemplateFamily
  layout: GridLayout
  occupancy: (Item | null)[][]
  score: number
  shapeMismatch: number
  averageMovementPx: number
  maxMovementPx: number
  reasons: string[]
}

type CanonicalizationArgs = {
  items: Item[]
  features: InferenceFeatures
  patternClass: PatternClass
  literalLayout: GridLayout
  literalOccupancy: (Item | null)[][]
  canvasWidth: number
  canvasHeight: number
  mode: CanonicalizationMode
  literalPrimaryConfidence: number
  policy?: CanonicalizationPolicy
}

export type CanonicalizationResult = {
  layout: GridLayout
  occupancy: (Item | null)[][]
  debug: CanonicalizationDebug
}

type TemplateSlot = {
  colStart: number
  colEnd: number
  rowStart: number
  rowEnd: number
  normX: number
  normY: number
  areaWeight: number
}

type NormalizedItem = {
  item: Item
  normX: number
  normY: number
  areaWeight: number
}

type AssignmentMetrics = {
  placements: ItemPlacement[]
  shapeMismatch: number
}

export type RealizedMovementStats = {
  averageMovementPx: number
  maxMovementPx: number
  perItemMovementPx: Record<string, number>
}

export function maybeCanonicalizeWeakSparseGrid({
  items,
  features,
  patternClass,
  literalLayout,
  literalOccupancy,
  canvasWidth,
  canvasHeight,
  mode,
  literalPrimaryConfidence,
  policy = defaultCanonicalizationPolicy,
}: CanonicalizationArgs): CanonicalizationResult {
  const literalCandidate = scoreGridCandidate(
    'literal',
    literalLayout,
    literalOccupancy,
    items,
    features,
    canvasWidth,
    canvasHeight,
    0,
    0,
    0,
  )

  if (mode === 'literal' || patternClass !== PatternClass.WeakSparseGrid) {
    return {
      layout: literalLayout,
      occupancy: literalOccupancy,
      debug: {
        applied: false,
        mode,
        weakSparse: patternClass === PatternClass.WeakSparseGrid,
        templateFamily: 'literal',
        literalScore: literalCandidate.score,
        selectedScore: literalCandidate.score,
        reasons: literalCandidate.reasons,
      },
    }
  }

  if (literalPrimaryConfidence > policy.maxLiteralPrimaryConfidence) {
    return {
      layout: literalLayout,
      occupancy: literalOccupancy,
      debug: {
        applied: false,
        mode,
        weakSparse: true,
        templateFamily: 'literal',
        literalScore: literalCandidate.score,
        selectedScore: literalCandidate.score,
        reasons: [
          `literal confidence ${literalPrimaryConfidence.toFixed(2)} is above rewrite threshold ${policy.maxLiteralPrimaryConfidence.toFixed(2)}`,
          ...literalCandidate.reasons,
        ],
      },
    }
  }

  const canonicalCandidates = buildCanonicalCandidates(
    items,
    literalLayout,
    features,
    canvasWidth,
  ).map((candidate) =>
    scoreGridCandidate(
      candidate.family,
      candidate.layout,
      candidate.occupancy,
      items,
      features,
      canvasWidth,
      canvasHeight,
      candidate.shapeMismatch,
      candidate.averageMovementPx,
      candidate.maxMovementPx,
    ),
  )

  const movementQualified = canonicalCandidates.filter(
    (candidate) =>
      candidate.averageMovementPx <= policy.maxAverageMovementPx &&
      candidate.maxMovementPx <= policy.maxSingleItemMovementPx,
  )

  if (movementQualified.length === 0) {
    const leastMovement = canonicalCandidates.reduce<GridCandidateScore | null>(
      (best, candidate) => {
        if (
          !best ||
          candidate.averageMovementPx < best.averageMovementPx ||
          (
            candidate.averageMovementPx === best.averageMovementPx &&
            candidate.maxMovementPx < best.maxMovementPx
          )
        ) return candidate
        return best
      },
      null,
    )
    return {
      layout: literalLayout,
      occupancy: literalOccupancy,
      debug: {
        applied: false,
        mode,
        weakSparse: true,
        templateFamily: 'literal',
        literalScore: literalCandidate.score,
        selectedScore: literalCandidate.score,
        reasons: [
          leastMovement
            ? `canonical avg movement ${Math.round(leastMovement.averageMovementPx)}px / max ${Math.round(leastMovement.maxMovementPx)}px exceeds budgets ${Math.round(policy.maxAverageMovementPx)}px / ${Math.round(policy.maxSingleItemMovementPx)}px`
            : 'no canonical candidate satisfied the movement budget',
          ...literalCandidate.reasons,
        ],
      },
    }
  }

  const bestCanonical = movementQualified.reduce<GridCandidateScore | null>(
    (best, candidate) => {
      if (!best || candidate.score > best.score) return candidate
      return best
    },
    null,
  )

  const winner = bestCanonical && bestCanonical.score >= literalCandidate.score + policy.minScoreGain
    ? bestCanonical
    : literalCandidate

  const applied = winner.family !== 'literal'
  const reasons = applied
    ? [
        `canonical ${winner.family} beat literal by ${Math.round(winner.score - literalCandidate.score)} points`,
        ...winner.reasons,
      ]
    : bestCanonical
      ? [
          `best canonical gain ${Math.round(bestCanonical.score - literalCandidate.score)} did not clear threshold ${policy.minScoreGain}`,
          ...literalCandidate.reasons,
        ]
      : literalCandidate.reasons

  return {
    layout: winner.layout,
    occupancy: winner.occupancy,
    debug: {
      applied,
      mode,
      weakSparse: true,
      templateFamily: winner.family,
      literalScore: literalCandidate.score,
      selectedScore: winner.score,
      reasons,
    },
  }
}

function buildCanonicalCandidates(
  items: Item[],
  literalLayout: GridLayout,
  features: InferenceFeatures,
  canvasWidth: number,
): Array<{
  family: CanonicalTemplateFamily
  layout: GridLayout
  occupancy: (Item | null)[][]
  shapeMismatch: number
  averageMovementPx: number
  maxMovementPx: number
}> {
  const candidates: Array<{
    family: CanonicalTemplateFamily
    layout: GridLayout
    occupancy: (Item | null)[][]
    shapeMismatch: number
    averageMovementPx: number
    maxMovementPx: number
  }> = []
  const balanced = buildBalancedGridLayout(items, literalLayout, canvasWidth)
  const balancedMovement = computeRealizedMovementStats(balanced.layout, items)
  candidates.push({
    family: 'balanced-grid',
    layout: balanced.layout,
    occupancy: occupancyFromLayout(balanced.layout, items),
    shapeMismatch: balanced.shapeMismatch,
    averageMovementPx: balancedMovement.averageMovementPx,
    maxMovementPx: balancedMovement.maxMovementPx,
  })

  const anchored = buildAnchoredThreeColumnLayout(items, literalLayout, canvasWidth)
  if (anchored) {
    const anchoredMovement = computeRealizedMovementStats(anchored.layout, items)
    candidates.push({
      family: 'anchored-3col',
      layout: anchored.layout,
      occupancy: occupancyFromLayout(anchored.layout, items),
      shapeMismatch: anchored.shapeMismatch,
      averageMovementPx: anchoredMovement.averageMovementPx,
      maxMovementPx: anchoredMovement.maxMovementPx,
    })
  }

  const hero = buildHeroLayout(items, literalLayout, features, canvasWidth)
  if (hero) {
    const heroMovement = computeRealizedMovementStats(hero.layout, items)
    candidates.push({
      family: 'hero-with-supporting-items',
      layout: hero.layout,
      occupancy: occupancyFromLayout(hero.layout, items),
      shapeMismatch: hero.shapeMismatch,
      averageMovementPx: heroMovement.averageMovementPx,
      maxMovementPx: heroMovement.maxMovementPx,
    })
  }

  return candidates
}

function buildBalancedGridLayout(
  items: Item[],
  literalLayout: GridLayout,
  canvasWidth: number,
): { layout: GridLayout; shapeMismatch: number } {
  const cols = preferredBalancedColumnCount(items.length, canvasWidth)
  const rows = Math.max(1, Math.ceil(items.length / cols))
  const slots = Array.from({ length: items.length }, (_, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    return {
      colStart: col + 1,
      colEnd: col + 2,
      rowStart: row + 1,
      rowEnd: row + 2,
      normX: cols === 1 ? 0 : (col / (cols - 1)) * 2 - 1,
      normY: rows === 1 ? 0 : (row / (rows - 1)) * 2 - 1,
      areaWeight: 1,
    }
  })
  const assignment = assignItemsToSlots(items, slots)
  return {
    layout: {
      type: 'grid',
      columns: repeatTrack(cols, { size: 1, unit: 'fr' }),
      rows: repeatTrack(rows, { size: 1, unit: 'fr' }),
      gapX: literalLayout.gapX,
      gapY: literalLayout.gapY,
      placements: assignment.placements,
    },
    shapeMismatch: assignment.shapeMismatch,
  }
}

function buildAnchoredThreeColumnLayout(
  items: Item[],
  literalLayout: GridLayout,
  canvasWidth: number,
): { layout: GridLayout; shapeMismatch: number } | null {
  if (canvasWidth < 480 || items.length < 4 || items.length > 5) return null

  const slots = items.length === 4
    ? [
        { colStart: 2, colEnd: 3, rowStart: 1, rowEnd: 2, normX: 0, normY: -1, areaWeight: 1 },
        { colStart: 1, colEnd: 2, rowStart: 2, rowEnd: 3, normX: -1, normY: 1, areaWeight: 1 },
        { colStart: 2, colEnd: 3, rowStart: 2, rowEnd: 3, normX: 0, normY: 1, areaWeight: 1 },
        { colStart: 3, colEnd: 4, rowStart: 2, rowEnd: 3, normX: 1, normY: 1, areaWeight: 1 },
      ]
    : [
        { colStart: 2, colEnd: 3, rowStart: 1, rowEnd: 2, normX: 0, normY: -1, areaWeight: 1 },
        { colStart: 1, colEnd: 2, rowStart: 2, rowEnd: 3, normX: -1, normY: 0, areaWeight: 1 },
        { colStart: 2, colEnd: 3, rowStart: 2, rowEnd: 3, normX: 0, normY: 0, areaWeight: 1 },
        { colStart: 3, colEnd: 4, rowStart: 2, rowEnd: 3, normX: 1, normY: 0, areaWeight: 1 },
        { colStart: 2, colEnd: 3, rowStart: 3, rowEnd: 4, normX: 0, normY: 1, areaWeight: 1 },
      ]

  const assignment = assignItemsToSlots(items, slots)
  return {
    layout: {
      type: 'grid',
      columns: repeatTrack(3, { size: 1, unit: 'fr' }),
      rows: repeatTrack(items.length === 4 ? 2 : 3, { size: 1, unit: 'fr' }),
      gapX: literalLayout.gapX,
      gapY: literalLayout.gapY,
      placements: assignment.placements,
    },
    shapeMismatch: assignment.shapeMismatch,
  }
}

function buildHeroLayout(
  items: Item[],
  literalLayout: GridLayout,
  features: InferenceFeatures,
  canvasWidth: number,
): { layout: GridLayout; shapeMismatch: number } | null {
  if (items.length < 4 || items.length > 8) return null

  const cols = canvasWidth >= 560 ? 3 : 2
  const rest = items.length - 1
  const rows = 1 + Math.ceil(rest / cols)
  const slots: TemplateSlot[] = [{
    colStart: 1,
    colEnd: cols + 1,
    rowStart: 1,
    rowEnd: 2,
    normX: 0,
    normY: -1,
    areaWeight: cols,
  }]

  for (let index = 1; index < items.length; index++) {
    const relative = index - 1
    slots.push({
      colStart: (relative % cols) + 1,
      colEnd: (relative % cols) + 2,
      rowStart: Math.floor(relative / cols) + 2,
      rowEnd: Math.floor(relative / cols) + 3,
      normX: ((relative % cols) / Math.max(1, cols - 1)) * 2 - 1,
      normY: rows === 1 ? 0 : (Math.floor(relative / cols) / Math.max(1, rows - 2)) * 2 - 0.2,
      areaWeight: 1,
    })
  }

  const baseGapY = literalLayout.gapY > 0 ? literalLayout.gapY : estimatePrimaryGap(items.map((item) => item.y))
  const assignment = assignItemsToSlots(items, slots)
  return {
    layout: {
      type: 'grid',
      columns: repeatTrack(cols, { size: 1, unit: 'fr' }),
      rows: repeatTrack(rows, { size: 1, unit: 'fr' }),
      gapX: literalLayout.gapX,
      gapY: Math.max(literalLayout.gapY, baseGapY, Math.round(features.rowThreshold)),
      placements: assignment.placements,
    },
    shapeMismatch: assignment.shapeMismatch,
  }
}

function scoreGridCandidate(
  family: CanonicalTemplateFamily,
  layout: GridLayout,
  occupancy: (Item | null)[][],
  items: Item[],
  features: InferenceFeatures,
  canvasWidth: number,
  canvasHeight: number,
  shapeMismatch: number,
  averageMovementPx: number,
  maxMovementPx: number,
): GridCandidateScore {
  const numRows = layout.rows.length
  const numCols = layout.columns.length
  const rowCounts = occupancy.map((row) => row.filter(Boolean).length)
  const colCounts = Array.from({ length: numCols }, (_, colIndex) =>
    occupancy.reduce((count, row) => count + (row[colIndex] ? 1 : 0), 0),
  )
  const totalCells = Math.max(1, numRows * numCols)
  const emptyRatio = occupancy.flat().filter((cell) => !cell).length / totalCells
  const occupiedRowCounts = rowCounts.filter((count) => count > 0)
  const occupiedColCounts = colCounts.filter((count) => count > 0)
  const dominantAxis = Math.max(
    numCols > 0 ? (Math.max(...rowCounts, 0) / numCols) : 0,
    numRows > 0 ? (Math.max(...colCounts, 0) / numRows) : 0,
  )
  const reusedCols = colCounts.filter((count) => count > 1).length / Math.max(1, numCols)
  const reusedRows = rowCounts.filter((count) => count > 1).length / Math.max(1, numRows)
  const alignmentScore = (reusedCols + reusedRows + features.crossRowAlignment) / 3
  const balanceScore = 1 / (
    1 +
    variance(occupiedRowCounts.length > 1 ? occupiedRowCounts : [1]) +
    variance(occupiedColCounts.length > 1 ? occupiedColCounts : [1])
  )
  const readingOrderPenalty = computeReadingOrderPenalty(layout.placements, items)
  const densityBonus = 1 - emptyRatio
  const sizeUniformity = sizeUniformityScore(items)
  const widthSuitability = templateWidthSuitability(family, canvasWidth, canvasHeight, layout)
  const familyAdjustment = family === 'hero-with-supporting-items'
    ? (sizeUniformity < 0.08 ? -12 : 6)
    : family === 'balanced-grid'
      ? 8
      : 4

  const score = (
    alignmentScore * 34 +
    dominantAxis * 28 +
    balanceScore * 18 +
    densityBonus * 20 +
    widthSuitability +
    familyAdjustment -
    shapeMismatch * 10 -
    readingOrderPenalty * 22 -
    emptyRatio * 36
  )

  const reasons = [
    `alignment ${alignmentScore.toFixed(2)}`,
    `continuity ${dominantAxis.toFixed(2)}`,
    `empty ratio ${emptyRatio.toFixed(2)}`,
    `shape mismatch ${shapeMismatch.toFixed(2)}`,
    `avg movement ${Math.round(averageMovementPx)}px`,
    `max movement ${Math.round(maxMovementPx)}px`,
    `reading-order penalty ${readingOrderPenalty.toFixed(2)}`,
  ]

  return {
    family,
    layout,
    occupancy,
    score,
    shapeMismatch,
    averageMovementPx,
    maxMovementPx,
    reasons,
  }
}

type MaterializationOrigin = {
  x: number
  y: number
}

function sourceFrameOrigin(items: Item[]): MaterializationOrigin {
  if (items.length === 0) return { x: 0, y: 0 }
  return {
    x: Math.min(...items.map((item) => item.x)),
    y: Math.min(...items.map((item) => item.y)),
  }
}

export function materializeGridLayoutItems(
  layout: GridLayout,
  items: Item[],
  origin: MaterializationOrigin = sourceFrameOrigin(items),
): Item[] {
  const itemMap = new Map(items.map((item) => [item.id, item]))
  const colWidth = 100
  const rowHeight = 80
  const gapX = layout.gapX
  const gapY = layout.gapY

  return [...layout.placements]
    .sort((left, right) => (left.rowStart - right.rowStart) || (left.colStart - right.colStart))
    .map((placement) => {
      const original = itemMap.get(placement.itemId)
      const colSpan = placement.colEnd - placement.colStart
      const rowSpan = placement.rowEnd - placement.rowStart
      const x = origin.x + (placement.colStart - 1) * (colWidth + gapX)
      const y = origin.y + (placement.rowStart - 1) * (rowHeight + gapY)
      const width = colSpan * colWidth + Math.max(0, colSpan - 1) * gapX
      const height = rowSpan * rowHeight + Math.max(0, rowSpan - 1) * gapY
      return {
        id: placement.itemId,
        x,
        y,
        width: original?.width ?? width,
        height: original?.height ?? height,
      }
    })
}

function preferredBalancedColumnCount(numItems: number, canvasWidth: number): number {
  if (canvasWidth < 420) return 1
  if (numItems <= 4) return 2
  return canvasWidth >= 720 ? 3 : 2
}

function occupancyFromLayout(layout: GridLayout, items: Item[]): (Item | null)[][] {
  const numRows = layout.rows.length
  const numCols = layout.columns.length
  const cells: (Item | null)[][] = Array.from({ length: numRows }, () => Array(numCols).fill(null))
  const itemMap = new Map(items.map((item) => [item.id, item]))

  for (const placement of layout.placements) {
    const item = itemMap.get(placement.itemId)
    if (!item) continue
    for (let row = placement.rowStart - 1; row < placement.rowEnd - 1; row++) {
      for (let col = placement.colStart - 1; col < placement.colEnd - 1; col++) {
        if (cells[row]?.[col] === null) {
          cells[row][col] = item
        }
      }
    }
  }

  return cells
}

function computeReadingOrderPenalty(placements: ItemPlacement[], items: Item[]): number {
  if (placements.length < 2) return 0

  const originalOrder = buildGeometricReadingOrder(items)
  const visualOrder = [...placements]
    .sort((a, b) => (a.rowStart - b.rowStart) || (a.colStart - b.colStart))
    .map((placement) => originalOrder.get(placement.itemId) ?? 0)

  let inversions = 0
  for (let left = 0; left < visualOrder.length; left++) {
    for (let right = left + 1; right < visualOrder.length; right++) {
      if (visualOrder[left] > visualOrder[right]) inversions++
    }
  }

  const maxInversions = (visualOrder.length * (visualOrder.length - 1)) / 2
  return maxInversions > 0 ? inversions / maxInversions : 0
}

function sizeUniformityScore(items: Item[]): number {
  if (items.length < 2) return 0
  const areas = items.map((item) => item.width * item.height)
  const baseline = Math.max(1, mean(areas))
  return variance(areas) / (baseline * baseline)
}

function templateWidthSuitability(
  family: CanonicalTemplateFamily,
  canvasWidth: number,
  canvasHeight: number,
  layout: GridLayout,
): number {
  const aspect = canvasHeight > 0 ? canvasWidth / canvasHeight : 1
  if (family === 'balanced-grid') {
    if (layout.columns.length === 1) return 12
    if (layout.columns.length === 2) return aspect >= 0.8 && aspect <= 1.8 ? 10 : 6
    return aspect > 1.4 ? 8 : 2
  }

  if (family === 'anchored-3col') {
    return canvasWidth >= 560 ? 10 : -6
  }

  if (family === 'hero-with-supporting-items') {
    return canvasWidth >= 520 ? 6 : 2
  }

  return 0
}

function repeatTrack(count: number, track: TrackDef): TrackDef[] {
  return Array.from({ length: count }, () => ({ ...track }))
}

function assignItemsToSlots(items: Item[], slots: TemplateSlot[]): AssignmentMetrics {
  const normalizedItems = normalizeItems(items)
  const assignment = bestSlotAssignment(normalizedItems, slots)
  return {
    placements: assignment.itemIndexes.map((itemIndex, slotIndex) => ({
      itemId: normalizedItems[itemIndex].item.id,
      colStart: slots[slotIndex].colStart,
      colEnd: slots[slotIndex].colEnd,
      rowStart: slots[slotIndex].rowStart,
      rowEnd: slots[slotIndex].rowEnd,
    })),
    shapeMismatch: assignment.shapeMismatch,
  }
}

function normalizeItems(items: Item[]): NormalizedItem[] {
  const centers = items.map((item) => ({
    item,
    x: item.x + item.width / 2,
    y: item.y + item.height / 2,
    area: item.width * item.height,
  }))
  const minX = Math.min(...centers.map((center) => center.x))
  const maxX = Math.max(...centers.map((center) => center.x))
  const minY = Math.min(...centers.map((center) => center.y))
  const maxY = Math.max(...centers.map((center) => center.y))
  const xSpan = Math.max(1, maxX - minX)
  const ySpan = Math.max(1, maxY - minY)
  const meanArea = Math.max(1, mean(centers.map((center) => center.area)))

  return centers.map((center) => ({
    item: center.item,
    normX: ((center.x - minX) / xSpan) * 2 - 1,
    normY: ((center.y - minY) / ySpan) * 2 - 1,
    areaWeight: center.area / meanArea,
  }))
}

function bestSlotAssignment(
  items: NormalizedItem[],
  slots: TemplateSlot[],
): { itemIndexes: number[]; shapeMismatch: number } {
  const used = Array(items.length).fill(false)
  const current = Array(slots.length).fill(-1)
  const best = {
    shapeScore: Number.POSITIVE_INFINITY,
    assignment: Array(slots.length).fill(0),
  }

  const costMatrix = slots.map((slot) =>
    items.map((item) => {
      const distance = Math.hypot(item.normX - slot.normX, item.normY - slot.normY)
      const areaPenalty = Math.abs(item.areaWeight - slot.areaWeight) * 0.35
      return distance + areaPenalty
    }),
  )

  function search(slotIndex: number, score: number) {
    if (slotIndex === slots.length) {
      if (score < best.shapeScore) {
        best.shapeScore = score
        best.assignment = [...current]
      }
      return
    }

    if (score >= best.shapeScore) return

    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      if (used[itemIndex]) continue
      used[itemIndex] = true
      current[slotIndex] = itemIndex
      search(slotIndex + 1, score + costMatrix[slotIndex][itemIndex])
      used[itemIndex] = false
    }
  }

  search(0, 0)
  return {
    itemIndexes: best.assignment,
    shapeMismatch: slots.length > 0 ? best.shapeScore / slots.length : 0,
  }
}

export function computeRealizedMovementStats(layout: GridLayout, items: Item[]): RealizedMovementStats {
  const realizedItems = materializeGridLayoutItems(layout, items)
  const originalById = new Map(items.map((item) => [item.id, item]))
  const movementEntries = realizedItems.map((realizedItem) => {
    const originalItem = originalById.get(realizedItem.id)
    if (!originalItem) return [realizedItem.id, 0] as const
    const originalCenterX = originalItem.x + originalItem.width / 2
    const originalCenterY = originalItem.y + originalItem.height / 2
    const realizedCenterX = realizedItem.x + realizedItem.width / 2
    const realizedCenterY = realizedItem.y + realizedItem.height / 2
    return [
      realizedItem.id,
      Math.hypot(originalCenterX - realizedCenterX, originalCenterY - realizedCenterY),
    ] as const
  })
  const movementValues = movementEntries.map(([, movement]) => movement)

  return {
    averageMovementPx: movementValues.length > 0 ? mean(movementValues) : 0,
    maxMovementPx: movementValues.length > 0 ? Math.max(...movementValues) : 0,
    perItemMovementPx: Object.fromEntries(movementEntries),
  }
}

function buildGeometricReadingOrder(items: Item[]): Map<string, number> {
  return new Map(
    [...items]
      .sort((left, right) => {
        const yDelta = left.y - right.y
        if (Math.abs(yDelta) > Math.min(left.height, right.height) * 0.4) return yDelta
        return left.x - right.x
      })
      .map((item, index) => [item.id, index]),
  )
}

function estimatePrimaryGap(values: number[]): number {
  if (values.length < 2) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const gaps: number[] = []
  for (let index = 1; index < sorted.length; index++) {
    const gap = sorted[index] - sorted[index - 1]
    if (gap > 0) gaps.push(gap)
  }
  return gaps.length > 0 ? Math.round(median(gaps)) : 0
}
