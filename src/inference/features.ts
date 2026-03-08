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
  isMonoDecreasing: boolean
  firstRowFullest: boolean
  tailRowSize: number
  tailWindowStart: number
  tailWindowType: TailWindowType
  hasFlexWrapStory: boolean
  defaultFlexDirection: 'row' | 'column'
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
    isMonoDecreasing,
    firstRowFullest,
    tailRowSize,
    tailWindowStart,
    tailWindowType,
    hasFlexWrapStory,
    defaultFlexDirection,
  }
}
