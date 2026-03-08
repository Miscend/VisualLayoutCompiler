import type { AlignItems, FlexLayout, Item, JustifyContent, Track } from '../types'
import { cluster1D, mean, median, variance } from './cluster'

/**
 * Infer all flex layout properties from item geometry.
 */
export function inferFlex(
  items: Item[],
  colTracks: Track[],
  rowTracks: Track[],
  canvasWidth: number,
  canvasHeight: number,
): FlexLayout {
  if (items.length === 0) {
    return {
      type: 'flex',
      direction: 'row',
      wrap: 'nowrap',
      justifyContent: 'flex-start',
      alignItems: 'flex-start',
    }
  }

  // ── Direction ────────────────────────────────────────────────────────────────
  const direction: 'row' | 'column' = colTracks.length >= rowTracks.length ? 'row' : 'column'

  // ── Group items into lines ───────────────────────────────────────────────────
  const yThreshold = mean(items.map((i) => i.height)) * 0.4
  const xThreshold = mean(items.map((i) => i.width)) * 0.4

  let lineGroups: Item[][] = []

  if (direction === 'row') {
    const yValues = items.map((i) => i.y)
    const clusters = cluster1D(yValues, yThreshold)
    lineGroups = clusters.map((cluster) =>
      items
        .filter((item) => cluster.members.some((m) => Math.abs(item.y - m) < yThreshold))
        .sort((a, b) => a.x - b.x),
    )
  } else {
    const xValues = items.map((i) => i.x)
    const clusters = cluster1D(xValues, xThreshold)
    lineGroups = clusters.map((cluster) =>
      items
        .filter((item) => cluster.members.some((m) => Math.abs(item.x - m) < xThreshold))
        .sort((a, b) => a.y - b.y),
    )
  }

  // ── Wrap ─────────────────────────────────────────────────────────────────────
  const wrap: 'nowrap' | 'wrap' = lineGroups.length > 1 ? 'wrap' : 'nowrap'

  // ── justify-content ──────────────────────────────────────────────────────────
  const canvasDim = direction === 'row' ? canvasWidth : canvasHeight
  const justifyContent = inferJustifyContent(lineGroups, direction, canvasDim)

  // ── gap ──────────────────────────────────────────────────────────────────────
  const allGaps: number[] = []
  for (const group of lineGroups) {
    const sorted = [...group].sort((a, b) =>
      direction === 'row' ? a.x - b.x : a.y - b.y,
    )
    for (let i = 1; i < sorted.length; i++) {
      const gap =
        direction === 'row'
          ? sorted[i].x - (sorted[i - 1].x + sorted[i - 1].width)
          : sorted[i].y - (sorted[i - 1].y + sorted[i - 1].height)
      if (gap > 0) allGaps.push(gap)
    }
  }
  const gapMain = allGaps.length > 0 ? Math.round(median(allGaps)) : undefined

  // Cross-axis gap (between line groups)
  const crossGaps: number[] = []
  for (let i = 1; i < lineGroups.length; i++) {
    const prevGroup = lineGroups[i - 1]
    const currGroup = lineGroups[i]
    if (prevGroup.length === 0 || currGroup.length === 0) continue
    const gap =
      direction === 'row'
        ? Math.min(...currGroup.map((item) => item.y)) -
          Math.max(...prevGroup.map((item) => item.y + item.height))
        : Math.min(...currGroup.map((item) => item.x)) -
          Math.max(...prevGroup.map((item) => item.x + item.width))
    if (gap > 0) crossGaps.push(gap)
  }
  const gapCross = crossGaps.length > 0 ? Math.round(median(crossGaps)) : undefined

  // ── align-items ──────────────────────────────────────────────────────────────
  const alignItems = inferAlignItems(lineGroups, direction)

  // ── item sizing ──────────────────────────────────────────────────────────────
  const itemWidths = items.map((i) => i.width)
  const itemHeights = items.map((i) => i.height)
  const dimValues = direction === 'row' ? itemWidths : itemHeights
  const allSameSize = dimValues.every((d) => Math.abs(d - dimValues[0]) < 2)

  return {
    type: 'flex',
    direction,
    wrap,
    justifyContent,
    alignItems,
    gapMain: gapMain && gapMain >= 2 ? gapMain : undefined,
    gapCross: gapCross && gapCross >= 2 ? gapCross : undefined,
    itemSizing: allSameSize ? undefined : inferItemSizing(items, direction),
  }
}

function inferJustifyContent(
  lineGroups: Item[][],
  direction: 'row' | 'column',
  canvasDim: number,
): JustifyContent {
  const sparseWrapOverride = inferSparseWrapJustify(lineGroups, direction)
  if (sparseWrapOverride) return sparseWrapOverride

  // Analyze gaps in the first (or most populated) line group
  const primaryGroup = lineGroups.reduce(
    (best, g) => (g.length > best.length ? g : best),
    lineGroups[0] ?? [],
  )

  if (primaryGroup.length === 0) return 'flex-start'

  const sorted = [...primaryGroup].sort((a, b) =>
    direction === 'row' ? a.x - b.x : a.y - b.y,
  )

  const getStart = (item: Item) => (direction === 'row' ? item.x : item.y)
  const getSize = (item: Item) => (direction === 'row' ? item.width : item.height)

  const leftEdge = getStart(sorted[0])
  const rightEdge = getStart(sorted[sorted.length - 1]) + getSize(sorted[sorted.length - 1])
  const totalItemSize = sorted.reduce((sum, item) => sum + getSize(item), 0)

  const leftSpace = leftEdge
  const rightSpace = canvasDim - rightEdge

  const innerGaps: number[] = []
  for (let i = 1; i < sorted.length; i++) {
    innerGaps.push(getStart(sorted[i]) - (getStart(sorted[i - 1]) + getSize(sorted[i - 1])))
  }

  const n = sorted.length
  const gapVar = innerGaps.length > 0 ? variance(innerGaps) : 0
  const allGaps = [leftSpace, ...innerGaps, rightSpace]
  const allGapVar = variance(allGaps)
  const meanInnerGap = innerGaps.length > 0 ? mean(innerGaps) : 0

  // Score each justify-content option
  type Candidate = { name: JustifyContent; error: number }
  const candidates: Candidate[] = []

  // flex-start: left ≈ 0, items packed left with uniform (usually small) gap
  // Penalize when the inferred gap is very large relative to the canvas
  // (large gaps = likely space-between, not flex-start+gap)
  const largeGapPenalty = meanInnerGap > canvasDim * 0.15 ? meanInnerGap * 0.5 : 0
  candidates.push({ name: 'flex-start', error: leftSpace + gapVar + largeGapPenalty })

  // flex-end: right ≈ 0, items packed right with uniform (usually small) gap
  const largeGapPenaltyEnd = meanInnerGap > canvasDim * 0.15 ? meanInnerGap * 0.5 : 0
  candidates.push({ name: 'flex-end', error: rightSpace + gapVar + largeGapPenaltyEnd })

  // center: leftSpace ≈ rightSpace AND items clustered together (small inner gaps)
  // Use meanInnerGap to penalize when items are spread out (not clustered)
  candidates.push({ name: 'center', error: Math.abs(leftSpace - rightSpace) + meanInnerGap })

  // space-between: both edges ≈ 0, inner gaps uniform
  if (n > 1) {
    const expectedGap = (canvasDim - totalItemSize) / (n - 1)
    const sbError = innerGaps.reduce((sum, g) => sum + Math.abs(g - expectedGap), 0) / n
    candidates.push({ name: 'space-between', error: leftSpace + rightSpace + sbError })
  } else {
    candidates.push({ name: 'space-between', error: Infinity })
  }

  // space-evenly: all gaps equal (left, inner, right all the same)
  candidates.push({ name: 'space-evenly', error: allGapVar })

  // space-around: leftSpace ≈ rightSpace ≈ innerGap/2
  if (n > 0 && innerGaps.length > 0) {
    const expectedInner = (canvasDim - totalItemSize) / n
    const saError = innerGaps.reduce((sum, g) => sum + Math.abs(g - expectedInner), 0) / n
    candidates.push({ name: 'space-around', error: Math.abs(leftSpace - expectedInner / 2) + saError })
  } else {
    candidates.push({ name: 'space-around', error: Infinity })
  }

  candidates.sort((a, b) => a.error - b.error)
  return candidates[0].name
}

function inferSparseWrapJustify(
  lineGroups: Item[][],
  direction: 'row' | 'column',
): JustifyContent | undefined {
  const nonEmptyGroups = lineGroups.filter((group) => group.length > 0)
  const totalItems = nonEmptyGroups.reduce((sum, group) => sum + group.length, 0)

  if (totalItems !== 3 || nonEmptyGroups.length !== 2) return undefined

  const baseGroup = nonEmptyGroups.find((group) => group.length === 2)
  const apexGroup = nonEmptyGroups.find((group) => group.length === 1)
  if (!baseGroup || !apexGroup) return undefined

  const summarize = (group: Item[]) => {
    const starts = group.map((item) => (direction === 'row' ? item.x : item.y))
    const ends = group.map((item) =>
      direction === 'row' ? item.x + item.width : item.y + item.height,
    )
    const start = Math.min(...starts)
    const end = Math.max(...ends)
    return {
      start,
      end,
      center: (start + end) / 2,
    }
  }

  const base = summarize(baseGroup)
  const apex = summarize(apexGroup)
  const baseSpan = Math.max(1, base.end - base.start)
  const normalizedOffset = (apex.center - base.center) / baseSpan

  if (Math.abs(normalizedOffset) <= 0.18) return 'center'
  return normalizedOffset < 0 ? 'flex-start' : 'flex-end'
}

function inferAlignItems(lineGroups: Item[][], direction: 'row' | 'column'): AlignItems {
  if (lineGroups.length === 0) return 'flex-start'

  const topVars: number[] = []
  const centerVars: number[] = []
  const bottomVars: number[] = []

  for (const group of lineGroups) {
    if (group.length < 2) continue
    const tops = direction === 'row' ? group.map((i) => i.y) : group.map((i) => i.x)
    const centers =
      direction === 'row'
        ? group.map((i) => i.y + i.height / 2)
        : group.map((i) => i.x + i.width / 2)
    const bottoms =
      direction === 'row'
        ? group.map((i) => i.y + i.height)
        : group.map((i) => i.x + i.width)
    topVars.push(variance(tops))
    centerVars.push(variance(centers))
    bottomVars.push(variance(bottoms))
  }

  if (topVars.length === 0) return 'flex-start'

  const avgTop = mean(topVars)
  const avgCenter = mean(centerVars)
  const avgBottom = mean(bottomVars)
  const minVar = Math.min(avgTop, avgCenter, avgBottom)

  if (minVar === avgTop) return 'flex-start'
  if (minVar === avgCenter) return 'center'
  return 'flex-end'
}

function inferItemSizing(items: Item[], direction: 'row' | 'column') {
  return items.map((item) => ({
    itemId: item.id,
    flexBasis: direction === 'row' ? item.width : item.height,
  }))
}
