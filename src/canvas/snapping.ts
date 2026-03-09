import type { Item } from '../types'

export type CompositionPattern = 'plus' | 't' | 'l' | 'grid'

export type SnapGuide =
  | {
      kind: 'line'
      axis: 'x' | 'y'
      position: number
      source: 'edge' | 'center' | 'grid' | 'ghost'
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
  | {
      kind: 'target'
      x: number
      y: number
      width: number
      height: number
      label: string
    }

export type SnapAction =
  | {
      type: 'move-item'
      itemId?: string
      x: number
      y: number
    }

export type SnapSuggestion = {
  kind: 'grid' | 'flex-row' | 'flex-column' | 'promote-grid'
  label: string
  pattern?: CompositionPattern
  action?: SnapAction
}

export type SnapResult = {
  x: number
  y: number
  guides: SnapGuide[]
  suggestion?: SnapSuggestion
}

type Rect = Pick<Item, 'x' | 'y' | 'width' | 'height'> & Partial<Pick<Item, 'id'>>

type SnapOptions = {
  snapTolerance?: number
  rowMatchTolerance?: number
  columnMatchTolerance?: number
  gridSize?: number
  enableCoarseGrid?: boolean
  compositionDistanceWindow?: number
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
  isVirtual?: boolean
}

type OccupancyAnalysis = {
  matrix: boolean[][]
  rowCounts: number[]
  colCounts: number[]
  dragRow: number
  dragCol: number
}

type PromoteTarget = {
  x: number
  y: number
  colStarts: number[]
  rowStarts: number[]
  distance: number
}

type CompositionAnalysis = {
  score: number
  guides: SnapGuide[]
  suggestion?: SnapSuggestion
}

type CombinedCandidate = {
  x: number
  y: number
  guides: SnapGuide[]
  totalDistance: number
  sourcePriority: number
  sourcePriorityTotal: number
  realAxisCount: number
  reuseWeight: number
  structureScore: number
  compositionScore: number
  suggestion?: SnapSuggestion
  compositionGuides: SnapGuide[]
}

const DEFAULT_OPTIONS: Required<SnapOptions> = {
  snapTolerance: 8,
  rowMatchTolerance: 24,
  columnMatchTolerance: 24,
  gridSize: 20,
  enableCoarseGrid: true,
  compositionDistanceWindow: 4,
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

  return groups.map(({ total: _total, ...target }) => target)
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
    candidates.push({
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
    })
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

      candidates.push({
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
      })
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

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

function clusterPositions(values: number[], tolerance: number): number[] {
  if (values.length === 0) return []

  const sorted = [...values].sort((a, b) => a - b)
  const groups: Array<{ values: number[] }> = []

  for (const value of sorted) {
    const last = groups[groups.length - 1]
    const lastCenter = last ? last.values.reduce((sum, current) => sum + current, 0) / last.values.length : 0
    if (last && Math.abs(lastCenter - value) <= tolerance) {
      last.values.push(value)
    } else {
      groups.push({ values: [value] })
    }
  }

  return groups.map((group) => group.values.reduce((sum, value) => sum + value, 0) / group.values.length)
}

function nearestTrackIndex(starts: number[], value: number): number {
  let bestIndex = 0
  let bestDistance = Number.POSITIVE_INFINITY

  for (let index = 0; index < starts.length; index++) {
    const distance = Math.abs(starts[index] - value)
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = index
    }
  }

  return bestIndex
}

function analyzeOccupancy(items: Rect[], colStarts: number[], rowStarts: number[], dragId: string): OccupancyAnalysis {
  const matrix = rowStarts.map(() => colStarts.map(() => false))

  let dragRow = 0
  let dragCol = 0

  for (const item of items) {
    const col = nearestTrackIndex(colStarts, item.x)
    const row = nearestTrackIndex(rowStarts, item.y)
    matrix[row][col] = true

    if (item.id === dragId) {
      dragRow = row
      dragCol = col
    }
  }

  const rowCounts = matrix.map((row) => row.filter(Boolean).length)
  const colCounts = colStarts.map((_, colIndex) => matrix.reduce((count, row) => count + (row[colIndex] ? 1 : 0), 0))

  return { matrix, rowCounts, colCounts, dragRow, dragCol }
}

function gapUniformityScore(trackStarts: number[]): number {
  if (trackStarts.length < 3) return 0

  const gaps: number[] = []
  for (let index = 1; index < trackStarts.length; index++) {
    const gap = trackStarts[index] - trackStarts[index - 1]
    if (gap > 0) gaps.push(gap)
  }

  if (gaps.length < 2) return 0

  const baseline = median(gaps)
  if (baseline <= 0) return 0

  const averageDeviation = gaps.reduce((sum, gap) => sum + Math.abs(gap - baseline), 0) / gaps.length
  return Math.max(0, 1 - averageDeviation / baseline)
}

function detectPattern(matrix: boolean[][]): CompositionPattern | null {
  const rows = matrix.length
  const cols = matrix[0]?.length ?? 0

  if (rows < 2 || cols < 2) return null

  if (rows === 3 && cols === 3) {
    const plus =
      matrix[0][1] &&
      matrix[1][0] &&
      matrix[1][1] &&
      matrix[1][2] &&
      matrix[2][1]
    if (plus) return 'plus'

    const t =
      (matrix[0].every(Boolean) && matrix[0][1] && matrix[1][1] && matrix[2][1]) ||
      (matrix[2].every(Boolean) && matrix[0][1] && matrix[1][1] && matrix[2][1]) ||
      (matrix.every((row) => row[0]) && matrix[1][0] && matrix[1][1] && matrix[1][2]) ||
      (matrix.every((row) => row[2]) && matrix[1][0] && matrix[1][1] && matrix[1][2])
    if (t) return 't'

    const l =
      (matrix[0].every(Boolean) && matrix.every((row) => row[0])) ||
      (matrix[0].every(Boolean) && matrix.every((row) => row[2])) ||
      (matrix[2].every(Boolean) && matrix.every((row) => row[0])) ||
      (matrix[2].every(Boolean) && matrix.every((row) => row[2]))
    if (l) return 'l'
  }

  const filled = matrix.flat().filter(Boolean).length
  const capacity = rows * cols
  const fullRows = matrix.filter((row) => row.every(Boolean)).length
  const fullCols = matrix[0].filter((_, colIndex) => matrix.every((row) => row[colIndex])).length

  if (capacity >= 4 && filled >= 4 && (filled === capacity || fullRows > 0 || fullCols > 0 || filled / capacity >= 0.66)) {
    return 'grid'
  }

  return null
}

function patternLabel(pattern: CompositionPattern): string {
  if (pattern === 'plus') return 'plus'
  if (pattern === 't') return 'T'
  if (pattern === 'l') return 'L'
  return 'grid'
}

function buildGhostGuides(colStarts: number[], rowStarts: number[]): SnapGuide[] {
  return [
    ...colStarts.map((position) => ({
      kind: 'line' as const,
      axis: 'x' as const,
      position,
      source: 'ghost' as const,
      label: 'ghost column',
    })),
    ...rowStarts.map((position) => ({
      kind: 'line' as const,
      axis: 'y' as const,
      position,
      source: 'ghost' as const,
      label: 'ghost row',
    })),
  ]
}

function detectPromoteToGrid(
  proposed: Rect,
  items: Item[],
  options: Required<SnapOptions>,
): PromoteTarget | null {
  if (items.length < 3) return null

  const colStarts = clusterPositions(items.map((item) => item.x), options.columnMatchTolerance * 0.8)
  const rowStarts = clusterPositions(items.map((item) => item.y), options.rowMatchTolerance * 0.8)
  if (colStarts.length < 2 || rowStarts.length < 2) return null

  const occupancy = analyzeOccupancy(items, colStarts, rowStarts, '__peer__')
  const missing: Array<{ row: number; col: number }> = []

  for (let row = 0; row < rowStarts.length; row++) {
    for (let col = 0; col < colStarts.length; col++) {
      if (!occupancy.matrix[row][col]) missing.push({ row, col })
    }
  }

  if (missing.length !== 1) return null

  const cell = missing[0]
  const x = colStarts[cell.col]
  const y = rowStarts[cell.row]
  const distance = Math.abs(x - proposed.x) + Math.abs(y - proposed.y)
  const maxDistance = options.snapTolerance * 4
  if (distance > maxDistance) return null

  return { x, y, colStarts, rowStarts, distance }
}

function analyzeComposition(
  proposed: Rect,
  items: Item[],
  options: Required<SnapOptions>,
): CompositionAnalysis {
  const dragId = proposed.id ?? '__drag__'
  const combined: Rect[] = [...items, { ...proposed, id: dragId }]
  const colStarts = clusterPositions(combined.map((item) => item.x), options.columnMatchTolerance * 0.8)
  const rowStarts = clusterPositions(combined.map((item) => item.y), options.rowMatchTolerance * 0.8)
  const promote = detectPromoteToGrid(proposed, items, options)

  if (colStarts.length < 2 || rowStarts.length < 2) {
    if (!promote) return { score: 0, guides: [] }
  }

  const occupancy = colStarts.length >= 2 && rowStarts.length >= 2
    ? analyzeOccupancy(combined, colStarts, rowStarts, dragId)
    : null
  const pattern = occupancy ? detectPattern(occupancy.matrix) : null
  const fullRows = occupancy ? occupancy.rowCounts.filter((count) => count === colStarts.length).length : 0
  const fullCols = occupancy ? occupancy.colCounts.filter((count) => count === rowStarts.length).length : 0
  const ghostGuides = buildGhostGuides(promote ? promote.colStarts : colStarts, promote ? promote.rowStarts : rowStarts)

  let score = 0
  let suggestion: SnapSuggestion | undefined
  const guides: SnapGuide[] = []

  if (pattern) {
    const uniformity =
      gapUniformityScore(colStarts) +
      gapUniformityScore(rowStarts)

    score += pattern === 'plus' ? 28 : pattern === 't' ? 26 : pattern === 'l' ? 24 : 20
    score += fullRows * 5 + fullCols * 5
    score += Math.round(uniformity * 6)

    if (occupancy) {
      score += occupancy.rowCounts[occupancy.dragRow] >= 2 ? 4 : 0
      score += occupancy.colCounts[occupancy.dragCol] >= 2 ? 4 : 0
    }

    guides.push(...ghostGuides)
    suggestion = {
      kind: 'grid',
      label: pattern === 'grid'
        ? 'completes grid pattern'
        : `completes ${patternLabel(pattern)} pattern`,
      pattern,
    }
  }

  if (promote) {
    score += promote.distance <= options.snapTolerance * 2 ? 18 : 12
    guides.push(...buildGhostGuides(promote.colStarts, promote.rowStarts))
    guides.push({
      kind: 'target',
      x: promote.x,
      y: promote.y,
      width: proposed.width,
      height: proposed.height,
      label: 'missing grid cell',
    })
    suggestion = {
      kind: 'promote-grid',
      label: 'Promote to grid',
      pattern: 'grid',
      action: {
        type: 'move-item',
        itemId: proposed.id,
        x: promote.x,
        y: promote.y,
      },
    }
  }

  return {
    score,
    guides,
    suggestion,
  }
}

function makeVirtualAxisCandidate(position: number): AxisCandidate {
  return {
    sourcePriority: 0,
    distance: 0,
    reuseWeight: 0,
    snappedPosition: position,
    guides: [],
    structureScore: 0,
    isVirtual: true,
  }
}

function dedupeAxisCandidates(candidates: AxisCandidate[]): AxisCandidate[] {
  const sorted = [...candidates].sort((a, b) => {
    if (a.snappedPosition !== b.snappedPosition) return a.snappedPosition - b.snappedPosition
    if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority
    if (a.distance !== b.distance) return a.distance - b.distance
    return b.reuseWeight - a.reuseWeight
  })

  const deduped: AxisCandidate[] = []
  for (const candidate of sorted) {
    const last = deduped[deduped.length - 1]
    if (last && Math.abs(last.snappedPosition - candidate.snappedPosition) <= 0.5) {
      const shouldReplace =
        candidate.sourcePriority < last.sourcePriority ||
        (candidate.sourcePriority === last.sourcePriority && candidate.distance < last.distance) ||
        (
          candidate.sourcePriority === last.sourcePriority &&
          candidate.distance === last.distance &&
          candidate.structureScore > last.structureScore
        )
      if (shouldReplace) deduped[deduped.length - 1] = candidate
    } else {
      deduped.push(candidate)
    }
  }

  return deduped
}

function dedupeGuides(guides: SnapGuide[]): SnapGuide[] {
  const seen = new Set<string>()
  return guides.filter((guide) => {
    const key = guide.kind === 'line'
      ? `${guide.kind}:${guide.axis}:${guide.source}:${Math.round(guide.position)}`
      : guide.kind === 'gap'
        ? `${guide.kind}:${guide.axis}:${Math.round(guide.start)}:${Math.round(guide.end)}:${Math.round(guide.crossPosition)}`
        : `${guide.kind}:${Math.round(guide.x)}:${Math.round(guide.y)}:${guide.width}:${guide.height}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function buildCombinedCandidate(
  rect: Rect,
  items: Item[],
  xCandidate: AxisCandidate,
  yCandidate: AxisCandidate,
  options: Required<SnapOptions>,
): CombinedCandidate {
  const proposed = {
    ...rect,
    x: xCandidate.snappedPosition,
    y: yCandidate.snappedPosition,
  }
  const structure = rankStructure(proposed, items, options)
  const composition = analyzeComposition(proposed, items, options)
  const realAxes = [xCandidate, yCandidate].filter((candidate) => !candidate.isVirtual)

  return {
    x: proposed.x,
    y: proposed.y,
    guides: dedupeGuides([
      ...xCandidate.guides,
      ...yCandidate.guides,
      ...composition.guides,
    ]),
    totalDistance: xCandidate.distance + yCandidate.distance,
    sourcePriority: realAxes.length > 0 ? Math.max(...realAxes.map((candidate) => candidate.sourcePriority)) : 99,
    sourcePriorityTotal: realAxes.reduce((sum, candidate) => sum + candidate.sourcePriority, 0),
    realAxisCount: realAxes.length,
    reuseWeight: xCandidate.reuseWeight + yCandidate.reuseWeight,
    structureScore: structure.score,
    compositionScore: composition.score,
    suggestion: composition.suggestion ?? structure.suggestion,
    compositionGuides: composition.guides,
  }
}

function pickCombinedCandidate(
  candidates: CombinedCandidate[],
  options: Required<SnapOptions>,
): CombinedCandidate | null {
  if (candidates.length === 0) return null

  const geometrySorted = [...candidates].sort((a, b) => {
    if (a.realAxisCount !== b.realAxisCount) return b.realAxisCount - a.realAxisCount
    if (a.sourcePriorityTotal !== b.sourcePriorityTotal) return a.sourcePriorityTotal - b.sourcePriorityTotal
    if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority
    if (a.totalDistance !== b.totalDistance) return a.totalDistance - b.totalDistance
    return 0
  })

  const bestGeometry = geometrySorted[0]
  const nearby = geometrySorted.filter((candidate) =>
    candidate.realAxisCount === bestGeometry.realAxisCount &&
    candidate.sourcePriorityTotal === bestGeometry.sourcePriorityTotal &&
    candidate.totalDistance <= bestGeometry.totalDistance + options.compositionDistanceWindow,
  )

  nearby.sort((a, b) => {
    if (a.compositionScore !== b.compositionScore) return b.compositionScore - a.compositionScore
    if (a.structureScore !== b.structureScore) return b.structureScore - a.structureScore
    if (a.reuseWeight !== b.reuseWeight) return b.reuseWeight - a.reuseWeight
    if (a.realAxisCount !== b.realAxisCount) return b.realAxisCount - a.realAxisCount
    return a.totalDistance - b.totalDistance
  })

  return nearby[0]
}

function pickPromoteSuggestion(candidates: CombinedCandidate[]): CombinedCandidate | null {
  const promoteCandidates = candidates.filter((candidate) => candidate.suggestion?.kind === 'promote-grid')
  if (promoteCandidates.length === 0) return null

  promoteCandidates.sort((a, b) => {
    if (a.compositionScore !== b.compositionScore) return b.compositionScore - a.compositionScore
    if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority
    return a.totalDistance - b.totalDistance
  })

  return promoteCandidates[0]
}

export function applySoftSnap(
  rect: Rect,
  items: Item[],
  options?: SnapOptions,
): SnapResult {
  const resolved = { ...DEFAULT_OPTIONS, ...options }
  const lineTargets = buildLineTargets(items, resolved.snapTolerance)

  const xCandidates = dedupeAxisCandidates([
    ...buildLineCandidate('x', rect, lineTargets, resolved.snapTolerance).map((candidate) =>
      evaluateAxisCandidate('x', candidate, rect, items, resolved),
    ),
    ...buildGapCandidate('x', rect, items, resolved.snapTolerance, resolved.rowMatchTolerance).map((candidate) =>
      evaluateAxisCandidate('x', candidate, rect, items, resolved),
    ),
    ...(resolved.enableCoarseGrid
      ? (() => {
          const candidate = buildGridCandidate('x', rect, resolved.gridSize, resolved.snapTolerance)
          return candidate ? [evaluateAxisCandidate('x', candidate, rect, items, resolved)] : []
        })()
      : []),
    makeVirtualAxisCandidate(rect.x),
  ]).slice(0, 8)

  const yCandidates = dedupeAxisCandidates([
    ...buildLineCandidate('y', rect, lineTargets, resolved.snapTolerance).map((candidate) =>
      evaluateAxisCandidate('y', candidate, rect, items, resolved),
    ),
    ...buildGapCandidate('y', rect, items, resolved.snapTolerance, resolved.columnMatchTolerance).map((candidate) =>
      evaluateAxisCandidate('y', candidate, rect, items, resolved),
    ),
    ...(resolved.enableCoarseGrid
      ? (() => {
          const candidate = buildGridCandidate('y', rect, resolved.gridSize, resolved.snapTolerance)
          return candidate ? [evaluateAxisCandidate('y', candidate, rect, items, resolved)] : []
        })()
      : []),
    makeVirtualAxisCandidate(rect.y),
  ]).slice(0, 8)

  const combined: CombinedCandidate[] = []
  for (const xCandidate of xCandidates) {
    for (const yCandidate of yCandidates) {
      combined.push(buildCombinedCandidate(rect, items, xCandidate, yCandidate, resolved))
    }
  }

  const chosen = pickCombinedCandidate(combined, resolved)
  const promote = pickPromoteSuggestion(combined)

  const guides = dedupeGuides([
    ...(chosen?.guides ?? []),
    ...(promote && promote !== chosen ? promote.compositionGuides : []),
  ])

  return {
    x: chosen?.x ?? rect.x,
    y: chosen?.y ?? rect.y,
    guides,
    suggestion: promote?.suggestion ?? chosen?.suggestion,
  }
}
