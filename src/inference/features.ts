import type { Item, Track } from '../types'
import { groupItemsByColumn, groupItemsByRow, mean, median, variance } from './cluster'

export type TailWindowType = 'none' | 'leading' | 'interior' | 'trailing'

export type ColumnReuseSummary = {
  reuseByColumn: number[]
  reusedColumnCount: number
  maxColumnReuse: number
}

export type InferenceFeatures = {
  numItems: number
  numCols: number
  numRows: number
  numRowGroups: number
  numColGroups: number
  rowThreshold: number
  colThreshold: number
  rowGroups: Item[][]
  columnGroups: Item[][]
  isEmpty: boolean
  isSingleItem: boolean
  isSingleRow: boolean
  isSingleColumn: boolean
  crossRowAlignment: number
  crossRowAlignedPairs: number
  crossRowTotalPairs: number
  pairwiseAlignmentDensity: number
  rowGapVariances: number[]
  avgGapVariance: number
  rowGapRatios: number[]
  gapRatio: number
  itemsPerRow: number[]
  itemsPerCol: number[]
  allSameCount: boolean
  columnReuse: ColumnReuseSummary
  maxColumnReuse: number
  maxItemsPerRow: number
  maxItemsPerCol: number
  hasDominantRow: boolean
  hasDominantColumn: boolean
  dominantRowParticipation: number
  dominantColumnParticipation: number
  axisDominanceGap: number
  rowContinuity: number
  columnContinuity: number
  plausibleWrapScore: number
  holeToItemRatio: number
  centroidDispersion: number
  singleItemEnvelopeExpansion: number
  nearSymmetryWithoutAnchor: number
  alignmentWeakness: number
  compactnessWeakness: number
  narrativeWeakness: number
  stabilityWeakness: number
  totalWeakness: number
  isMonoDecreasing: boolean
  firstRowFullest: boolean
  tailRowSize: number
  tailWindowStart: number
  tailWindowType: TailWindowType
  hasFlexWrapStory: boolean
  defaultFlexDirection: 'row' | 'column'
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function findRowWindowStart(items: Item[], reference: Item[], threshold: number): number {
  if (items.length === 0 || items.length > reference.length) return -1

  for (let start = 0; start <= reference.length - items.length; start++) {
    let matches = true
    for (let index = 0; index < items.length; index++) {
      if (Math.abs(items[index].x - reference[start + index].x) >= threshold) {
        matches = false
        break
      }
    }
    if (matches) return start
  }

  return -1
}

function classifyTailWindowType(tailWindowStart: number, tailRowSize: number, firstRowSize: number): TailWindowType {
  if (tailWindowStart < 0 || tailRowSize === 0 || firstRowSize === 0) return 'none'
  if (tailWindowStart === 0) return 'leading'
  if (tailWindowStart + tailRowSize >= firstRowSize) return 'trailing'
  return 'interior'
}

function summarizeColumnReuse(
  rowGroups: Item[][],
  colTracks: Track[],
  colThreshold: number,
): ColumnReuseSummary {
  const reuseByColumn = colTracks.map((track) => {
    let reusedRows = 0
    for (const group of rowGroups) {
      const hasAlignedItem = group.some((item) => Math.abs(item.x - track.start) < colThreshold * 2)
      if (hasAlignedItem) reusedRows++
    }
    return reusedRows
  })

  return {
    reuseByColumn,
    reusedColumnCount: reuseByColumn.filter((reuse) => reuse > 1).length,
    maxColumnReuse: reuseByColumn.length > 0 ? Math.max(...reuseByColumn) : 0,
  }
}

function spanOverlap(startA: number, endA: number, startB: number, endB: number): number {
  const overlap = Math.max(0, Math.min(endA, endB) - Math.max(startA, startB))
  const union = Math.max(endA, endB) - Math.min(startA, startB)
  return union > 0 ? overlap / union : 0
}

function averageAdjacentOverlap(
  groups: Item[][],
  start: (item: Item) => number,
  end: (item: Item) => number,
): number {
  if (groups.length < 2) return 1
  const overlaps: number[] = []
  for (let index = 1; index < groups.length; index++) {
    const previous = groups[index - 1]
    const current = groups[index]
    if (previous.length === 0 || current.length === 0) continue
    overlaps.push(
      spanOverlap(
        Math.min(...previous.map(start)),
        Math.max(...previous.map(end)),
        Math.min(...current.map(start)),
        Math.max(...current.map(end)),
      ),
    )
  }
  return overlaps.length > 0 ? mean(overlaps) : 1
}

function computePlausibleWrapScore(
  itemsPerRow: number[],
  hasFlexWrapStory: boolean,
  numItems: number,
): number {
  if (itemsPerRow.length <= 1) return 1
  if (hasFlexWrapStory) return 1

  const max = Math.max(...itemsPerRow)
  const min = Math.min(...itemsPerRow)
  const isNonIncreasing = itemsPerRow.every((count, index) => index === 0 || count <= itemsPerRow[index - 1])
  const isNonDecreasing = itemsPerRow.every((count, index) => index === 0 || count >= itemsPerRow[index - 1])
  const balanced = max - min <= 1
  const majorityRow = max > numItems / 2

  if ((isNonIncreasing || isNonDecreasing) && balanced) return 0.7
  if ((isNonIncreasing || isNonDecreasing) && majorityRow) return 0.6
  if (balanced && itemsPerRow.length === 2) return 0.45
  return 0.1
}

function computeCentroidDispersion(items: Item[]): number {
  if (items.length === 0) return 0
  const centers = items.map((item) => ({
    x: item.x + item.width / 2,
    y: item.y + item.height / 2,
  }))
  const centroidX = mean(centers.map((center) => center.x))
  const centroidY = mean(centers.map((center) => center.y))
  const minX = Math.min(...centers.map((center) => center.x))
  const maxX = Math.max(...centers.map((center) => center.x))
  const minY = Math.min(...centers.map((center) => center.y))
  const maxY = Math.max(...centers.map((center) => center.y))
  const xSpan = Math.max(1, maxX - minX)
  const ySpan = Math.max(1, maxY - minY)
  const normalized = centers.map((center) =>
    ((Math.abs(center.x - centroidX) / xSpan) + (Math.abs(center.y - centroidY) / ySpan)) / 2,
  )
  return mean(normalized)
}

function computeEnvelopeRatio(items: Item[]): number {
  if (items.length === 0) return 0
  const minX = Math.min(...items.map((item) => item.x))
  const minY = Math.min(...items.map((item) => item.y))
  const maxX = Math.max(...items.map((item) => item.x + item.width))
  const maxY = Math.max(...items.map((item) => item.y + item.height))
  const bboxArea = Math.max(1, (maxX - minX) * (maxY - minY))
  const totalArea = Math.max(1, items.reduce((sum, item) => sum + item.width * item.height, 0))
  return bboxArea / totalArea
}

function computeSingleItemEnvelopeExpansion(items: Item[]): number {
  if (items.length <= 2) return 0
  const baseRatio = computeEnvelopeRatio(items)
  const bestWithoutOne = Math.min(
    ...items.map((_, index) => computeEnvelopeRatio(items.filter((__, candidateIndex) => candidateIndex !== index))),
  )
  return baseRatio > 0 ? clamp01((baseRatio - bestWithoutOne) / baseRatio) : 0
}

function computeNearSymmetryWithoutAnchor(
  items: Item[],
  colThreshold: number,
  rowThreshold: number,
): number {
  if (items.length < 3) return 0

  const centers = items.map((item) => ({
    x: item.x + item.width / 2,
    y: item.y + item.height / 2,
  }))
  const centerX = (Math.min(...centers.map((center) => center.x)) + Math.max(...centers.map((center) => center.x))) / 2
  const centerY = (Math.min(...centers.map((center) => center.y)) + Math.max(...centers.map((center) => center.y))) / 2

  const leftCount = centers.filter((center) => center.x < centerX - colThreshold).length
  const rightCount = centers.filter((center) => center.x > centerX + colThreshold).length
  const topCount = centers.filter((center) => center.y < centerY - rowThreshold).length
  const bottomCount = centers.filter((center) => center.y > centerY + rowThreshold).length
  const centerlineXParticipation = centers.filter((center) => Math.abs(center.x - centerX) <= colThreshold).length / items.length
  const centerlineYParticipation = centers.filter((center) => Math.abs(center.y - centerY) <= rowThreshold).length / items.length

  const balanceX = 1 - Math.abs(leftCount - rightCount) / items.length
  const balanceY = 1 - Math.abs(topCount - bottomCount) / items.length

  return clamp01(Math.max(
    balanceX * (1 - centerlineXParticipation),
    balanceY * (1 - centerlineYParticipation),
  ))
}

export function computeFeatures(
  items: Item[],
  colTracks: Track[],
  rowTracks: Track[],
): InferenceFeatures {
  const numItems = items.length
  const numCols = colTracks.length
  const numRows = rowTracks.length
  const rowThreshold = mean(items.map((item) => item.height)) * 0.4
  const colThreshold = mean(items.map((item) => item.width)) * 0.4
  const rowGroups = groupItemsByRow(items, rowThreshold)
  const columnGroups = groupItemsByColumn(items, colThreshold)
  const numRowGroups = rowGroups.length
  const numColGroups = columnGroups.length

  let crossRowAlignedPairs = 0
  let crossRowTotalPairs = 0
  let pairwiseAxisAlignedPairs = 0
  let pairwiseTotalPairs = 0

  for (let firstIndex = 0; firstIndex < rowGroups.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < rowGroups.length; secondIndex++) {
      for (const firstItem of rowGroups[firstIndex]) {
        for (const secondItem of rowGroups[secondIndex]) {
          crossRowTotalPairs++
          if (Math.abs(firstItem.x - secondItem.x) < colThreshold * 2) {
            crossRowAlignedPairs++
          }
        }
      }
    }
  }

  const crossRowAlignment =
    crossRowTotalPairs > 0 ? crossRowAlignedPairs / crossRowTotalPairs : 0

  for (let firstIndex = 0; firstIndex < items.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < items.length; secondIndex++) {
      const first = items[firstIndex]
      const second = items[secondIndex]
      const xAnchorsFirst = [first.x, first.x + first.width / 2, first.x + first.width]
      const xAnchorsSecond = [second.x, second.x + second.width / 2, second.x + second.width]
      const yAnchorsFirst = [first.y, first.y + first.height / 2, first.y + first.height]
      const yAnchorsSecond = [second.y, second.y + second.height / 2, second.y + second.height]

      pairwiseTotalPairs++
      const sharesX = xAnchorsFirst.some((anchor, anchorIndex) =>
        Math.abs(anchor - xAnchorsSecond[anchorIndex]) < colThreshold,
      )
      const sharesY = yAnchorsFirst.some((anchor, anchorIndex) =>
        Math.abs(anchor - yAnchorsSecond[anchorIndex]) < rowThreshold,
      )
      if (sharesX || sharesY) pairwiseAxisAlignedPairs++
    }
  }

  const pairwiseAlignmentDensity =
    pairwiseTotalPairs > 0 ? pairwiseAxisAlignedPairs / pairwiseTotalPairs : 0

  const rowGapVariances: number[] = []
  const rowGapRatios: number[] = []

  for (const group of rowGroups) {
    if (group.length < 2) continue

    const sorted = [...group].sort((a, b) => a.x - b.x)
    const gaps: number[] = []

    for (let index = 1; index < sorted.length; index++) {
      gaps.push(sorted[index].x - (sorted[index - 1].x + sorted[index - 1].width))
    }

    if (gaps.length === 0) continue

    const medianGap = median(gaps)
    const normalizedVariance = medianGap > 0 ? variance(gaps) / (medianGap * medianGap) : 0
    rowGapVariances.push(normalizedVariance)

    const medianItemWidth = median(sorted.map((item) => item.width))
    if (medianItemWidth > 0) {
      rowGapRatios.push(medianGap / medianItemWidth)
    }
  }

  const avgGapVariance = rowGapVariances.length > 0 ? mean(rowGapVariances) : 0
  const gapRatio = rowGapRatios.length > 0 ? median(rowGapRatios) : 0
  const itemsPerRow = rowGroups.map((group) => group.length)
  const itemsPerCol = columnGroups.map((group) => group.length)
  const allSameCount = itemsPerRow.length > 0
    ? itemsPerRow.every((count) => count === itemsPerRow[0])
    : false

  const columnReuse = summarizeColumnReuse(rowGroups, colTracks, colThreshold)
  const maxCount = itemsPerRow.length > 0 ? Math.max(...itemsPerRow) : 0
  const maxItemsPerCol = itemsPerCol.length > 0 ? Math.max(...itemsPerCol) : 0
  const dominantRowParticipation = numItems > 0 ? maxCount / numItems : 0
  const dominantColumnParticipation = numItems > 0 ? maxItemsPerCol / numItems : 0
  const axisDominanceGap = Math.abs(dominantRowParticipation - dominantColumnParticipation)
  const firstGroup = rowGroups[0] ?? []
  const lastGroup = rowGroups[rowGroups.length - 1] ?? []
  const isMonoDecreasing = itemsPerRow.every((count, index) => index === 0 || count <= itemsPerRow[index - 1])
  const firstRowFullest = itemsPerRow.length > 0 && itemsPerRow[0] === maxCount

  let tailWindowStart = -1
  if (!allSameCount && rowGroups.length >= 2 && lastGroup.length < maxCount && lastGroup.length >= 2) {
    tailWindowStart = findRowWindowStart(lastGroup, firstGroup, colThreshold * 2)
  }

  const tailRowSize = lastGroup.length
  const tailWindowType = classifyTailWindowType(tailWindowStart, tailRowSize, firstGroup.length)
  const hasFlexWrapStory = isMonoDecreasing && firstRowFullest && tailWindowStart >= 0
  const rowContinuity = averageAdjacentOverlap(
    rowGroups,
    (item) => item.x,
    (item) => item.x + item.width,
  )
  const columnContinuity = averageAdjacentOverlap(
    columnGroups,
    (item) => item.y,
    (item) => item.y + item.height,
  )
  const plausibleWrapScore = computePlausibleWrapScore(itemsPerRow, hasFlexWrapStory, numItems)
  const holeToItemRatio = numItems > 0 ? Math.max(0, (numRows * numCols - numItems) / numItems) : 0
  const centroidDispersion = computeCentroidDispersion(items)
  const singleItemEnvelopeExpansion = computeSingleItemEnvelopeExpansion(items)
  const nearSymmetryWithoutAnchor = computeNearSymmetryWithoutAnchor(items, colThreshold, rowThreshold)
  const alignmentWeakness = clamp01(mean([
    1 - dominantRowParticipation,
    1 - dominantColumnParticipation,
    1 - pairwiseAlignmentDensity,
    1 - crossRowAlignment,
    1 - Math.max(rowContinuity, columnContinuity),
    axisDominanceGap < 0.18 ? 0.8 : 0.2,
  ]))
  const compactnessWeakness = clamp01(mean([
    clamp01(holeToItemRatio / 2),
    centroidDispersion,
    singleItemEnvelopeExpansion,
  ]))
  const narrativeWeakness = clamp01(mean([
    1 - plausibleWrapScore,
    1 - rowContinuity,
    1 - columnContinuity,
    hasFlexWrapStory ? 0 : 0.9,
  ]))
  const stabilityWeakness = clamp01(mean([
    singleItemEnvelopeExpansion,
    nearSymmetryWithoutAnchor,
    axisDominanceGap < 0.18 ? 0.75 : 0.2,
  ]))
  const weaknesses = [
    alignmentWeakness,
    compactnessWeakness,
    narrativeWeakness,
    stabilityWeakness,
  ]
  const totalWeakness = weaknesses.reduce((sum, value) => sum + value, 0)
  const defaultFlexDirection: 'row' | 'column' = numCols >= numRows ? 'row' : 'column'

  return {
    numItems,
    numCols,
    numRows,
    numRowGroups,
    numColGroups,
    rowThreshold,
    colThreshold,
    rowGroups,
    columnGroups,
    isEmpty: numItems === 0,
    isSingleItem: numItems === 1,
    isSingleRow: numRows === 1,
    isSingleColumn: numCols === 1,
    crossRowAlignment,
    crossRowAlignedPairs,
    crossRowTotalPairs,
    pairwiseAlignmentDensity,
    rowGapVariances,
    avgGapVariance,
    rowGapRatios,
    gapRatio,
    itemsPerRow,
    itemsPerCol,
    allSameCount,
    columnReuse,
    maxColumnReuse: columnReuse.maxColumnReuse,
    maxItemsPerRow: maxCount,
    maxItemsPerCol,
    hasDominantRow: maxCount >= 3,
    hasDominantColumn: maxItemsPerCol >= 3,
    dominantRowParticipation,
    dominantColumnParticipation,
    axisDominanceGap,
    rowContinuity,
    columnContinuity,
    plausibleWrapScore,
    holeToItemRatio,
    centroidDispersion,
    singleItemEnvelopeExpansion,
    nearSymmetryWithoutAnchor,
    alignmentWeakness,
    compactnessWeakness,
    narrativeWeakness,
    stabilityWeakness,
    totalWeakness,
    isMonoDecreasing,
    firstRowFullest,
    tailRowSize,
    tailWindowStart,
    tailWindowType,
    hasFlexWrapStory,
    defaultFlexDirection,
  }
}
