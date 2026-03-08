import type {
  GridLayout,
  InferenceResult,
  Item,
  LayoutCandidate,
  UserConstraints,
} from '../types'
import {
  calibrateCandidateConfidences,
  calibrateConfidence,
  defaultConfidenceCalibrationConfig,
} from './calibration'
import { materializeGridLayoutItems, maybeCanonicalizeWeakSparseGrid } from './canonicalize'
import { classifyPattern } from './classifier'
import { computeThresholds, detectTracks } from './cluster'
import { decide, type DecisionEvidence } from './decide'
import { emitCSS } from './emit'
import { computeFeatures } from './features'
import { inferFlex } from './flex'
import { buildOccupancy } from './occupancy'
import {
  defaultCanonicalizationPolicy,
  defaultClassifierConfig,
  defaultInferencePolicy,
} from './policy'
import { applyPinnedAxisConstraints } from './constraints'
import { preprocess } from './preprocess'
import { inferSizing } from './sizing'
import { computeSpans, inferGaps } from './spans'

/**
 * Main inference pipeline. Pure function — no side effects.
 *
 * Stages:
 * 1. Preprocess  — normalize, dedup, overlap detection
 * 2. Cluster     — detect column and row content tracks from left/top edges
 * 3. Features    — compute geometry-only structural facts
 * 4. Classify    — interpret structure into a shared pattern class
 * 5. Decide      — apply scoring policy to choose winner
 * 6. Calibrate   — map score evidence to reliability-oriented confidence
 * 7. Occupancy   — build 2D item→cell matrix using track proximity
 * 8. Spans       — compute CSS grid placements
 * 9. Sizing      — fr vs px for tracks
 * 10. Flex       — infer flex properties
 * 11. Emit       — Layout AST → CSS string
 * 12. Candidates — return primary + alternate with confidence
 */
export function inferLayout(
  rawItems: Item[],
  canvasWidth: number,
  canvasHeight: number,
  constraints?: UserConstraints,
): InferenceResult {
  // ── Stage 1: Preprocess ─────────────────────────────────────────────────────
  const { items, warnings } = preprocess(rawItems, canvasWidth, canvasHeight)

  if (items.length === 0) {
    return emptyResult(warnings)
  }

  const constrainedItems = applyPinnedAxisConstraints(items, constraints)

  // ── Stage 2: Cluster ────────────────────────────────────────────────────────
  const { colThreshold, rowThreshold } = computeThresholds(constrainedItems)
  const { colTracks, rowTracks } = detectTracks(constrainedItems, colThreshold, rowThreshold)

  // ── Stage 3: Features / classify ───────────────────────────────────────────
  const features = computeFeatures(constrainedItems, colTracks, rowTracks)
  const patternClass = classifyPattern(features, defaultClassifierConfig)
  const baseLiteralDecision = decide(features, patternClass, defaultInferencePolicy)
  const baseLiteralConfidence = calibrateConfidence(
    baseLiteralDecision,
    features,
    patternClass,
    defaultConfidenceCalibrationConfig,
  )

  // ── Stage 4: Occupancy ──────────────────────────────────────────────────────
  const occupancy = buildOccupancy(constrainedItems, colTracks, rowTracks, warnings)

  const literalPlacements = computeSpans(constrainedItems, occupancy)

  // Stage 10a: span overrides
  if (constraints?.spans) {
    for (const placement of literalPlacements) {
      const override = constraints.spans[placement.itemId]
      if (override) {
        placement.colEnd = placement.colStart + Math.max(1, override.cols)
        placement.rowEnd = placement.rowStart + Math.max(1, override.rows)
      }
    }
  }

  const { gapX, gapY } = inferGaps(occupancy)
  const columns = inferSizing(colTracks, canvasWidth)
  const rows = inferSizing(rowTracks, canvasHeight)

  // Stage 10b: column sizing pins
  if (constraints?.sizing) {
    for (const [idxStr, pin] of Object.entries(constraints.sizing)) {
      const idx = Number(idxStr)
      if (columns[idx]) columns[idx] = pin
    }
  }

  const literalGridLayout: GridLayout = {
    type: 'grid',
    columns,
    rows,
    gapX,
    gapY,
    placements: literalPlacements,
  }

  const canonicalizedGrid = maybeCanonicalizeWeakSparseGrid({
    items: constrainedItems,
    features,
    patternClass,
    literalLayout: literalGridLayout,
    literalOccupancy: occupancy.cells,
    canvasWidth,
    canvasHeight,
    mode: constraints?.canonicalization ?? 'auto',
    literalPrimaryConfidence: baseLiteralConfidence.primary,
    policy: defaultCanonicalizationPolicy,
  })

  let effectiveGridFeatures = features
  let effectiveGridPatternClass = patternClass
  let gridDecision = baseLiteralDecision

  if (canonicalizedGrid.debug.applied) {
    const canonicalItems = materializeGridLayoutItems(canonicalizedGrid.layout, items)
    const canonicalThresholds = computeThresholds(canonicalItems)
    const canonicalTracks = detectTracks(
      canonicalItems,
      canonicalThresholds.colThreshold,
      canonicalThresholds.rowThreshold,
    )
    effectiveGridFeatures = computeFeatures(
      canonicalItems,
      canonicalTracks.colTracks,
      canonicalTracks.rowTracks,
    )
    effectiveGridPatternClass = classifyPattern(effectiveGridFeatures, defaultClassifierConfig)
    gridDecision = decide(effectiveGridFeatures, effectiveGridPatternClass, defaultInferencePolicy)
  }

  const literalDecision = constraints?.forceType
    ? {
        winner: constraints.forceType as 'grid' | 'flex',
        flexDirection: features.defaultFlexDirection,
        gridScore: constraints.forceType === 'grid' ? 1 : 0,
        flexScore: constraints.forceType === 'flex' ? 1 : 0,
        contributions: [],
        patternClass,
      }
    : baseLiteralDecision

  const gridCandidateDecision = canonicalizedGrid.debug.applied ? gridDecision : literalDecision

  const decision = constraints?.forceType
    ? literalDecision
    : mergeCanonicalizedDecision(
        literalDecision,
        gridCandidateDecision,
        canonicalizedGrid.debug.applied,
        effectiveGridPatternClass,
      )

  const confidence = constraints?.forceType
    ? { primary: 1, alternate: 0 }
    : calibrateCandidateConfidences(
        decision.winner === 'grid'
          ? {
              decision: gridCandidateDecision,
              features: effectiveGridFeatures,
              patternClass: effectiveGridPatternClass,
            }
          : {
              decision: literalDecision,
              features,
              patternClass,
            },
        decision.winner === 'grid'
          ? {
              decision: literalDecision,
              features,
              patternClass,
            }
          : {
              decision: gridCandidateDecision,
              features: effectiveGridFeatures,
              patternClass: effectiveGridPatternClass,
            },
        defaultConfidenceCalibrationConfig,
      )

  // ── Helper: build grid layout ───────────────────────────────────────────────
  const buildGrid = (): {
    layout: GridLayout
    occupancy: (Item | null)[][]
    debug?: LayoutCandidate['debug']
  } => {
    return {
      layout: canonicalizedGrid.layout,
      occupancy: canonicalizedGrid.occupancy,
      debug: { canonicalization: canonicalizedGrid.debug },
    }
  }

  // ── Helper: build flex layout ───────────────────────────────────────────────
  const buildFlex = () => {
    const layout = inferFlex(constrainedItems, colTracks, rowTracks, canvasWidth, canvasHeight)
    // Stage 10c: justify-content pin
    if (constraints?.justifyContent) layout.justifyContent = constraints.justifyContent
    return layout
  }

  // ── Stage 9: Build candidates ───────────────────────────────────────────────
  let primary: LayoutCandidate
  let alternate: LayoutCandidate | undefined

  if (decision.winner === 'grid') {
    const grid = buildGrid()
    primary = {
      type: 'grid',
      layout: grid.layout,
      css: emitCSS(grid.layout),
      confidence: confidence.primary,
      debug: grid.debug,
    }
    const flexLayout = buildFlex()
    alternate = {
      type: 'flex',
      layout: flexLayout,
      css: emitCSS(flexLayout),
      confidence: confidence.alternate,
    }
  } else {
    const flexLayout = buildFlex()
    primary = {
      type: 'flex',
      layout: flexLayout,
      css: emitCSS(flexLayout),
      confidence: confidence.primary,
    }
    const grid = buildGrid()
    alternate = {
      type: 'grid',
      layout: grid.layout,
      css: emitCSS(grid.layout),
      confidence: confidence.alternate,
      debug: grid.debug,
    }
  }

  const resolvedOccupancy =
    primary.type === 'grid' && primary.layout.type === 'grid'
      ? occupancyFromPlacements(primary.layout, items)
      : occupancy.cells

  return {
    primary,
    alternate,
    occupancy: resolvedOccupancy,
    warnings,
  }
}

function occupancyFromPlacements(layout: GridLayout, items: Item[]): (Item | null)[][] {
  const cells: (Item | null)[][] = Array.from(
    { length: layout.rows.length },
    () => Array(layout.columns.length).fill(null),
  )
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

function emptyResult(warnings: string[]): InferenceResult {
  const flexLayout = {
    type: 'flex' as const,
    direction: 'row' as const,
    wrap: 'nowrap' as const,
    justifyContent: 'flex-start' as const,
    alignItems: 'flex-start' as const,
  }
  return {
    primary: {
      type: 'flex',
      layout: flexLayout,
      css: emitCSS(flexLayout),
      confidence: 0,
    },
    occupancy: [],
    warnings,
  }
}

export function mergeCanonicalizedDecision(
  literalDecision: DecisionEvidence,
  canonicalGridDecision: DecisionEvidence,
  canonicalApplied: boolean,
  effectiveGridPatternClass: DecisionEvidence['patternClass'],
): DecisionEvidence {
  if (
    !canonicalApplied ||
    canonicalGridDecision.gridScore <= literalDecision.gridScore ||
    canonicalGridDecision.winner !== 'grid'
  ) {
    return literalDecision
  }

  const gridDelta = canonicalGridDecision.gridScore - literalDecision.gridScore
  return {
    winner: canonicalGridDecision.winner,
    flexDirection: canonicalGridDecision.flexDirection,
    gridScore: canonicalGridDecision.gridScore,
    flexScore: canonicalGridDecision.flexScore,
    contributions: [
      ...canonicalGridDecision.contributions,
      {
        name: 'canonical-weak-sparse-grid-bonus',
        gridDelta,
        flexDelta: 0,
      },
    ],
    patternClass: effectiveGridPatternClass,
  }
}
