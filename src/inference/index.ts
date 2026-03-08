import type {
  GridLayout,
  InferenceResult,
  Item,
  LayoutCandidate,
  UserConstraints,
} from '../types'
import { computeThresholds, detectTracks } from './cluster'
import { decide } from './decide'
import { emitCSS } from './emit'
import { inferFlex } from './flex'
import { buildOccupancy } from './occupancy'
import { preprocess } from './preprocess'
import { inferSizing } from './sizing'
import { computeSpans, inferGaps } from './spans'

/**
 * Main inference pipeline. Pure function — no side effects.
 *
 * Stages:
 * 1. Preprocess  — normalize, dedup, overlap detection
 * 2. Cluster     — detect column and row content tracks from left/top edges
 * 3. Decide      — grid vs flex via weighted scoring
 * 4. Occupancy   — build 2D item→cell matrix using track proximity
 * 5. Spans       — compute CSS grid placements
 * 6. Sizing      — fr vs px for tracks
 * 7. Flex        — infer flex properties
 * 8. Emit        — Layout AST → CSS string
 * 9. Candidates  — return primary + alternate with confidence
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

  // ── Stage 2: Cluster ────────────────────────────────────────────────────────
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)

  // ── Stage 3: Decide ─────────────────────────────────────────────────────────
  const decision = constraints?.forceType
    ? {
        winner: constraints.forceType as 'grid' | 'flex',
        confidence: 1.0,
        flexDirection: 'row' as const,
        gridScore: constraints.forceType === 'grid' ? 1 : 0,
        flexScore: constraints.forceType === 'flex' ? 1 : 0,
      }
    : decide(items, colTracks, rowTracks)

  // ── Stage 4: Occupancy ──────────────────────────────────────────────────────
  const occupancy = buildOccupancy(items, colTracks, rowTracks, warnings)

  // ── Helper: build grid layout ───────────────────────────────────────────────
  const buildGrid = (): GridLayout => {
    const placements = computeSpans(items, occupancy)

    // Stage 10a: span overrides
    if (constraints?.spans) {
      for (const p of placements) {
        const ov = constraints.spans[p.itemId]
        if (ov) {
          p.colEnd = p.colStart + Math.max(1, ov.cols)
          p.rowEnd = p.rowStart + Math.max(1, ov.rows)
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

    return { type: 'grid', columns, rows, gapX, gapY, placements }
  }

  // ── Helper: build flex layout ───────────────────────────────────────────────
  const buildFlex = () => {
    const layout = inferFlex(items, colTracks, rowTracks, canvasWidth, canvasHeight)
    // Stage 10c: justify-content pin
    if (constraints?.justifyContent) layout.justifyContent = constraints.justifyContent
    return layout
  }

  // ── Stage 9: Build candidates ───────────────────────────────────────────────
  let primary: LayoutCandidate
  let alternate: LayoutCandidate | undefined

  if (decision.winner === 'grid') {
    const gridLayout = buildGrid()
    primary = {
      type: 'grid',
      layout: gridLayout,
      css: emitCSS(gridLayout),
      confidence: decision.confidence,
    }
    const flexLayout = buildFlex()
    alternate = {
      type: 'flex',
      layout: flexLayout,
      css: emitCSS(flexLayout),
      confidence: 1 - decision.confidence,
    }
  } else {
    const flexLayout = buildFlex()
    primary = {
      type: 'flex',
      layout: flexLayout,
      css: emitCSS(flexLayout),
      confidence: decision.confidence,
    }
    const gridLayout = buildGrid()
    alternate = {
      type: 'grid',
      layout: gridLayout,
      css: emitCSS(gridLayout),
      confidence: 1 - decision.confidence,
    }
  }

  return {
    primary,
    alternate,
    occupancy: occupancy.cells,
    warnings,
  }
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
