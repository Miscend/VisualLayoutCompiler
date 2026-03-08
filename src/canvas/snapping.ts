import type { Item } from '../types'

export type SnapGuide =
  | {
      kind: 'line'
      axis: 'x' | 'y'
      position: number
      source: 'edge' | 'center' | 'grid'
      label: string
    }
  | {
      kind: 'gap'
      axis: 'x' | 'y'
      start: number
      end: number
      crossPosition: number
      label: string
    }

export type SnapSuggestion = {
  kind: 'grid' | 'flex-row' | 'flex-column'
  label: string
}

export type SnapResult = {
  x: number
  y: number
  guides: SnapGuide[]
  suggestion?: SnapSuggestion
}

type Rect = Pick<Item, 'x' | 'y' | 'width' | 'height'>

type SnapOptions = {
  snapTolerance?: number
  rowMatchTolerance?: number
  columnMatchTolerance?: number
  gridSize?: number
  enableCoarseGrid?: boolean
}

type AnchorKind = 'start' | 'center' | 'end'

type LineTarget = {
  axis: 'x' | 'y'
  anchor: AnchorKind
  position: number
  count: number
}

type AxisCandidate = {
  sourcePriority: number
  distance: number
  reuseWeight: number
  snappedPosition: number
  guides: SnapGuide[]
  structureScore: number
  suggestion?: SnapSuggestion
}

const DEFAULT_OPTIONS: Required<SnapOptions> = {
  snapTolerance: 8,
  rowMatchTolerance: 24,
  columnMatchTolerance: 24,
  gridSize: 20,
  enableCoarseGrid: true,
}

function mergeTargets(targets: LineTarget[], tolerance: number): LineTarget[] {
  const sorted = [...targets].sort((a, b) => a.position - b.position)
  const groups: Array<LineTarget & { total: number }> = []

  for (const target of sorted) {
    const last = groups[groups.length - 1]
    if (
      last &&
      last.axis === target.axis &&
      last.anchor === target.anchor &&
      Math.abs(last.position - target.position) <= tolerance
    ) {
      last.position = (last.position * last.total + target.position) / (last.total + 1)
      last.count += target.count
      last.total += 1
    } else {
      groups.push({ ...target, total: 1 })
    }
  }

  return groups.map((group) => ({
    axis: group.axis,
    anchor: group.anchor,
    position: group.position,
    count: group.count,
  }))
}

function buildLineTargets(items: Item[], tolerance: number): LineTarget[] {
  const rawTargets: LineTarget[] = []

  for (const item of items) {
    rawTargets.push(
      { axis: 'x', anchor: 'start', position: item.x, count: 1 },
      { axis: 'x', anchor: 'center', position: item.x + item.width / 2, count: 1 },
      { axis: 'x', anchor: 'end', position: item.x + item.width, count: 1 },
      { axis: 'y', anchor: 'start', position: item.y, count: 1 },
      { axis: 'y', anchor: 'center', position: item.y + item.height / 2, count: 1 },
      { axis: 'y', anchor: 'end', position: item.y + item.height, count: 1 },
    )
  }

  return mergeTargets(rawTargets, tolerance * 0.75)
}

function anchorPosition(axis: 'x' | 'y', anchor: AnchorKind, rect: Rect): number {
  const start = axis === 'x' ? rect.x : rect.y
  const size = axis === 'x' ? rect.width : rect.height
  if (anchor === 'center') return start + size / 2
  if (anchor === 'end') return start + size
  return start
}

function lineLabel(axis: 'x' | 'y', anchor: AnchorKind, count: number): string {
  const dimension = axis === 'x'
    ? (anchor === 'start' ? 'left' : anchor === 'center' ? 'center' : 'right')
    : (anchor === 'start' ? 'top' : anchor === 'center' ? 'middle' : 'bottom')
  return count > 1 ? `${dimension} x${count}` : dimension
}

function buildLineCandidate(
  axis: 'x' | 'y',
  rect: Rect,
  targets: LineTarget[],
  tolerance: number,
): AxisCandidate[] {
  const candidates: AxisCandidate[] = []

  for (const target of targets) {
    if (target.axis !== axis) continue

    const currentAnchor = anchorPosition(axis, target.anchor, rect)
    const delta = target.position - currentAnchor
    const distance = Math.abs(delta)
    if (distance > tolerance) continue

    const snappedPosition = (axis === 'x' ? rect.x : rect.y) + delta
    const candidate: AxisCandidate = {
      sourcePriority: 0,
      distance,
      reuseWeight: target.count,
      snappedPosition,
      guides: [{
        kind: 'line',
        axis,
        position: target.position,
        source: target.anchor === 'center' ? 'center' : 'edge',
        label: lineLabel(axis, target.anchor, target.count),
      }],
      structureScore: 0,
    }

    candidates.push(candidate)
  }

  return candidates
}

function sameRow(a: Rect, b: Rect, tolerance: number): boolean {
  const centerA = a.y + a.height / 2
  const centerB = b.y + b.height / 2
  return Math.abs(centerA - centerB) <= tolerance
}

function sameColumn(a: Rect, b: Rect, tolerance: number): boolean {
  const centerA = a.x + a.width / 2
  const centerB = b.x + b.width / 2
  return Math.abs(centerA - centerB) <= tolerance
}

function gapGuideCrossPosition(axis: 'x' | 'y', rect: Rect, reference: Rect): number {
  return axis === 'x'
    ? Math.max(rect.y + rect.height / 2, reference.y + reference.height / 2)
    : Math.max(rect.x + rect.width / 2, reference.x + reference.width / 2)
}

function buildGapCandidate(
  axis: 'x' | 'y',
  rect: Rect,
  items: Item[],
  tolerance: number,
  relationTolerance: number,
): AxisCandidate[] {
  const comparableItems = items
    .filter((item) => axis === 'x' ? sameRow(item, rect, relationTolerance) : sameColumn(item, rect, relationTolerance))
    .sort((a, b) => axis === 'x' ? a.x - b.x : a.y - b.y)

  const candidates: AxisCandidate[] = []

  for (let index = 1; index < comparableItems.length; index++) {
    const previous = comparableItems[index - 1]
    const current = comparableItems[index]
    const gap = axis === 'x'
      ? current.x - (previous.x + previous.width)
      : current.y - (previous.y + previous.height)

    if (gap <= 0) continue

    const forwardPosition = axis === 'x'
      ? current.x + current.width + gap
      : current.y + current.height + gap
    const backwardPosition = axis === 'x'
      ? previous.x - gap - rect.width
      : previous.y - gap - rect.height

    const gapPositions: Array<{ snappedPosition: number; reference: Rect; start: number; end: number }> = axis === 'x'
      ? [
          {
            snappedPosition: forwardPosition,
            reference: current,
            start: current.x + current.width,
            end: forwardPosition,
          },
          {
            snappedPosition: backwardPosition,
            reference: previous,
            start: backwardPosition + rect.width,
            end: previous.x,
          },
        ]
      : [
          {
            snappedPosition: forwardPosition,
            reference: current,
            start: current.y + current.height,
            end: forwardPosition,
          },
          {
            snappedPosition: backwardPosition,
            reference: previous,
            start: backwardPosition + rect.height,
            end: previous.y,
          },
        ]

    for (const candidatePosition of gapPositions) {
      const currentPosition = axis === 'x' ? rect.x : rect.y
      const distance = Math.abs(candidatePosition.snappedPosition - currentPosition)
      if (distance > tolerance) continue

      const candidate: AxisCandidate = {
        sourcePriority: 1,
        distance,
        reuseWeight: 1,
        snappedPosition: candidatePosition.snappedPosition,
        guides: [{
          kind: 'gap',
          axis,
          start: candidatePosition.start,
          end: candidatePosition.end,
          crossPosition: gapGuideCrossPosition(axis, rect, candidatePosition.reference),
          label: `gap ${Math.round(gap)}`,
        }],
        structureScore: 0,
      }

      candidates.push(candidate)
    }
  }

  return candidates
}

function buildGridCandidate(
  axis: 'x' | 'y',
  rect: Rect,
  gridSize: number,
  tolerance: number,
): AxisCandidate | null {
  const currentPosition = axis === 'x' ? rect.x : rect.y
  const snappedPosition = Math.round(currentPosition / gridSize) * gridSize
  const distance = Math.abs(snappedPosition - currentPosition)
  if (distance > tolerance) return null

  return {
    sourcePriority: 2,
    distance,
    reuseWeight: 0,
    snappedPosition,
    guides: [{
      kind: 'line',
      axis,
      position: snappedPosition,
      source: 'grid',
      label: `grid ${Math.round(snappedPosition)}`,
    }],
    structureScore: 0,
  }
}

function pickAxisCandidate(candidates: Array<AxisCandidate | null>): AxisCandidate | null {
  const available = candidates.filter((candidate): candidate is AxisCandidate => candidate !== null)
  if (available.length === 0) return null

  available.sort((a, b) => {
    if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority
    if (a.distance !== b.distance) return a.distance - b.distance
    return b.reuseWeight - a.reuseWeight
  })

  const bestGeometry = available[0]
  const nearby = available.filter((candidate) =>
    candidate.sourcePriority === bestGeometry.sourcePriority &&
    candidate.distance <= bestGeometry.distance + 2,
  )

  if (nearby.length === 1) return nearby[0]

  nearby.sort((a, b) => {
    if (a.structureScore !== b.structureScore) return b.structureScore - a.structureScore
    if (a.reuseWeight !== b.reuseWeight) return b.reuseWeight - a.reuseWeight
    return a.distance - b.distance
  })

  return nearby[0]
}

function gapValuesAlongAxis(items: Rect[], axis: 'x' | 'y'): number[] {
  const sorted = [...items].sort((a, b) => axis === 'x' ? a.x - b.x : a.y - b.y)
  const gaps: number[] = []

  for (let index = 1; index < sorted.length; index++) {
    const start = axis === 'x' ? sorted[index].x : sorted[index].y
    const previousEnd = axis === 'x'
      ? sorted[index - 1].x + sorted[index - 1].width
      : sorted[index - 1].y + sorted[index - 1].height
    const gap = start - previousEnd
    if (gap > 0) gaps.push(gap)
  }

  return gaps
}

function gapMatchScore(
  axis: 'x' | 'y',
  proposed: Rect,
  peers: Item[],
  tolerance: number,
): number {
  if (peers.length < 2) return 0

  const peerGaps = gapValuesAlongAxis(peers, axis)
  if (peerGaps.length === 0) return 0

  const combined = [...peers, { ...proposed, id: '__drag__' }]
    .sort((a, b) => axis === 'x' ? a.x - b.x : a.y - b.y)
  const draggedIndex = combined.findIndex((item) => item.id === '__drag__')
  const matches: number[] = []

  if (draggedIndex > 0) {
    const previous = combined[draggedIndex - 1]
    const gap = axis === 'x'
      ? proposed.x - (previous.x + previous.width)
      : proposed.y - (previous.y + previous.height)
    if (gap > 0) matches.push(gap)
  }

  if (draggedIndex < combined.length - 1) {
    const next = combined[draggedIndex + 1]
    const gap = axis === 'x'
      ? next.x - (proposed.x + proposed.width)
      : next.y - (proposed.y + proposed.height)
    if (gap > 0) matches.push(gap)
  }

  let score = 0
  for (const candidateGap of matches) {
    if (peerGaps.some((gap) => Math.abs(gap - candidateGap) <= tolerance)) {
      score++
    }
  }

  return score
}

function countAlignments(values: number[], position: number, tolerance: number): number {
  return values.filter((value) => Math.abs(value - position) <= tolerance).length
}

function rankStructure(
  proposed: Rect,
  items: Item[],
  options: Required<SnapOptions>,
): { score: number; suggestion?: SnapSuggestion } {
  const lefts = items.map((item) => item.x)
  const centersX = items.map((item) => item.x + item.width / 2)
  const rights = items.map((item) => item.x + item.width)
  const tops = items.map((item) => item.y)
  const centersY = items.map((item) => item.y + item.height / 2)
  const bottoms = items.map((item) => item.y + item.height)

  const maxXReuse = Math.max(
    countAlignments(lefts, proposed.x, options.snapTolerance),
    countAlignments(centersX, proposed.x + proposed.width / 2, options.snapTolerance),
    countAlignments(rights, proposed.x + proposed.width, options.snapTolerance),
  )
  const maxYReuse = Math.max(
    countAlignments(tops, proposed.y, options.snapTolerance),
    countAlignments(centersY, proposed.y + proposed.height / 2, options.snapTolerance),
    countAlignments(bottoms, proposed.y + proposed.height, options.snapTolerance),
  )

  const rowPeers = items.filter((item) => sameRow(item, proposed, options.rowMatchTolerance))
  const colPeers = items.filter((item) => sameColumn(item, proposed, options.columnMatchTolerance))
  const rowGapMatches = gapMatchScore('x', proposed, rowPeers, options.snapTolerance)
  const colGapMatches = gapMatchScore('y', proposed, colPeers, options.snapTolerance)

  const gridSignal =
    maxXReuse * 3 +
    maxYReuse * 3 +
    (maxXReuse > 0 && maxYReuse > 0 ? 4 : 0) +
    rowGapMatches * 2 +
    colGapMatches * 2
  const flexRowSignal =
    maxYReuse * 4 +
    rowPeers.length * 2 +
    rowGapMatches * 3
  const flexColumnSignal =
    maxXReuse * 4 +
    colPeers.length * 2 +
    colGapMatches * 3

  if (gridSignal >= flexRowSignal && gridSignal >= flexColumnSignal && maxXReuse > 0 && maxYReuse > 0) {
    return {
      score: gridSignal,
      suggestion: { kind: 'grid', label: 'strengthens grid structure' },
    }
  }

  if (flexRowSignal >= flexColumnSignal && flexRowSignal > 0 && maxYReuse > 0) {
    return {
      score: flexRowSignal,
      suggestion: { kind: 'flex-row', label: 'aligns into a flex row' },
    }
  }

  if (flexColumnSignal > 0 && maxXReuse > 0) {
    return {
      score: flexColumnSignal,
      suggestion: { kind: 'flex-column', label: 'aligns into a flex column' },
    }
  }

  return { score: 0 }
}

function evaluateAxisCandidate(
  axis: 'x' | 'y',
  candidate: AxisCandidate,
  rect: Rect,
  items: Item[],
  options: Required<SnapOptions>,
): AxisCandidate {
  const proposed = axis === 'x'
    ? { ...rect, x: candidate.snappedPosition }
    : { ...rect, y: candidate.snappedPosition }
  const structure = rankStructure(proposed, items, options)

  return {
    ...candidate,
    structureScore: structure.score,
    suggestion: structure.suggestion,
  }
}

export function applySoftSnap(
  rect: Rect,
  items: Item[],
  options?: SnapOptions,
): SnapResult {
  const resolved = { ...DEFAULT_OPTIONS, ...options }
  const lineTargets = buildLineTargets(items, resolved.snapTolerance)

  const xGridCandidate = resolved.enableCoarseGrid
    ? buildGridCandidate('x', rect, resolved.gridSize, resolved.snapTolerance)
    : null
  const yGridCandidate = resolved.enableCoarseGrid
    ? buildGridCandidate('y', rect, resolved.gridSize, resolved.snapTolerance)
    : null

  const xCandidate = pickAxisCandidate([
    ...buildLineCandidate('x', rect, lineTargets, resolved.snapTolerance).map((candidate) =>
      evaluateAxisCandidate('x', candidate, rect, items, resolved),
    ),
    ...buildGapCandidate('x', rect, items, resolved.snapTolerance, resolved.rowMatchTolerance).map((candidate) =>
      evaluateAxisCandidate('x', candidate, rect, items, resolved),
    ),
    xGridCandidate ? evaluateAxisCandidate('x', xGridCandidate, rect, items, resolved) : null,
  ])

  const yCandidate = pickAxisCandidate([
    ...buildLineCandidate('y', rect, lineTargets, resolved.snapTolerance).map((candidate) =>
      evaluateAxisCandidate('y', candidate, rect, items, resolved),
    ),
    ...buildGapCandidate('y', rect, items, resolved.snapTolerance, resolved.columnMatchTolerance).map((candidate) =>
      evaluateAxisCandidate('y', candidate, rect, items, resolved),
    ),
    yGridCandidate ? evaluateAxisCandidate('y', yGridCandidate, rect, items, resolved) : null,
  ])

  const suggestion = [xCandidate?.suggestion, yCandidate?.suggestion]
    .filter((candidate): candidate is SnapSuggestion => candidate !== undefined)
    .sort((a, b) => {
      const rank = { grid: 3, 'flex-row': 2, 'flex-column': 2 } as const
      return rank[b.kind] - rank[a.kind]
    })[0]

  return {
    x: xCandidate?.snappedPosition ?? rect.x,
    y: yCandidate?.snappedPosition ?? rect.y,
    guides: [...(xCandidate?.guides ?? []), ...(yCandidate?.guides ?? [])],
    suggestion,
  }
}
