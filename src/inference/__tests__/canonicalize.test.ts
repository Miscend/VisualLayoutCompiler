import { describe, expect, it } from 'vitest'
import type { GridLayout, Item } from '../../types'
import { computeRealizedMovementStats, maybeCanonicalizeWeakSparseGrid } from '../canonicalize'
import { classifyPattern, PatternClass } from '../classifier'
import { computeThresholds, detectTracks } from '../cluster'
import { computeFeatures } from '../features'
import { buildOccupancy } from '../occupancy'
import { defaultCanonicalizationPolicy, defaultClassifierConfig } from '../policy'
import { inferSizing } from '../sizing'
import { computeSpans, inferGaps } from '../spans'

function buildLiteralGrid(items: Item[], canvasWidth = 800, canvasHeight = 600) {
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)
  const features = computeFeatures(items, colTracks, rowTracks)
  const patternClass = classifyPattern(features, defaultClassifierConfig)
  const warnings: string[] = []
  const occupancy = buildOccupancy(items, colTracks, rowTracks, warnings)
  const placements = computeSpans(items, occupancy)
  const { gapX, gapY } = inferGaps(occupancy)

  const layout: GridLayout = {
    type: 'grid',
    columns: inferSizing(colTracks, canvasWidth),
    rows: inferSizing(rowTracks, canvasHeight),
    gapX,
    gapY,
    placements,
  }

  return { features, patternClass, occupancy: occupancy.cells, layout }
}

describe('maybeCanonicalizeWeakSparseGrid', () => {
  const hollowDiamond: Item[] = [
    { id: '0', x: 90, y: 0, width: 80, height: 80 },
    { id: '1', x: 0, y: 90, width: 80, height: 80 },
    { id: '2', x: 180, y: 90, width: 80, height: 80 },
    { id: '3', x: 90, y: 180, width: 80, height: 80 },
  ]
  const translatedHollowDiamond: Item[] = hollowDiamond.map((item) => ({
    ...item,
    x: item.x + 300,
    y: item.y + 200,
  }))
  const asymmetricWeakSparse: Item[] = [
    { id: '0', x: 90, y: 0, width: 80, height: 80 },
    { id: '1', x: 0, y: 90, width: 80, height: 80 },
    { id: '2', x: 180, y: 90, width: 80, height: 80 },
    { id: '3', x: 90, y: 180, width: 80, height: 80 },
    { id: '4', x: 360, y: 300, width: 80, height: 80 },
  ]

  it('blocks canonicalization when literal confidence is above threshold', () => {
    const literal = buildLiteralGrid(hollowDiamond)
    expect(literal.patternClass).toBe(PatternClass.WeakSparseGrid)

    const result = maybeCanonicalizeWeakSparseGrid({
      items: hollowDiamond,
      features: literal.features,
      patternClass: literal.patternClass,
      literalLayout: literal.layout,
      literalOccupancy: literal.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.8,
      policy: {
        ...defaultCanonicalizationPolicy,
        maxLiteralPrimaryConfidence: 0.5,
      },
    })

    expect(result.debug.applied).toBe(false)
    expect(result.debug.templateFamily).toBe('literal')
    expect(result.debug.reasons[0]).toContain('above rewrite threshold')
  })

  it('blocks canonicalization when the best candidate exceeds the movement budget', () => {
    const literal = buildLiteralGrid(hollowDiamond)
    expect(literal.patternClass).toBe(PatternClass.WeakSparseGrid)

    const result = maybeCanonicalizeWeakSparseGrid({
      items: hollowDiamond,
      features: literal.features,
      patternClass: literal.patternClass,
      literalLayout: literal.layout,
      literalOccupancy: literal.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.2,
      policy: {
        ...defaultCanonicalizationPolicy,
        maxAverageMovementPx: 20,
      },
    })

    expect(result.debug.applied).toBe(false)
    expect(result.debug.templateFamily).toBe('literal')
    expect(result.debug.reasons[0]).toContain('movement')
    expect(result.layout.columns.length).toBe(3)
    expect(result.layout.rows.length).toBe(3)
  })

  it('blocks canonicalization when a single item exceeds the pixel movement cap', () => {
    const literal = buildLiteralGrid(asymmetricWeakSparse)
    expect(literal.patternClass).toBe(PatternClass.WeakSparseGrid)

    const result = maybeCanonicalizeWeakSparseGrid({
      items: asymmetricWeakSparse,
      features: literal.features,
      patternClass: literal.patternClass,
      literalLayout: literal.layout,
      literalOccupancy: literal.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.2,
      policy: {
        ...defaultCanonicalizationPolicy,
        maxAverageMovementPx: 200,
        maxSingleItemMovementPx: 90,
      },
    })

    expect(result.debug.applied).toBe(false)
    expect(result.debug.templateFamily).toBe('literal')
    expect(result.debug.reasons[0]).toContain('max')
  })

  it('measures pixel movement from the realized canonical layout', () => {
    const literal = buildLiteralGrid(hollowDiamond)
    const result = maybeCanonicalizeWeakSparseGrid({
      items: hollowDiamond,
      features: literal.features,
      patternClass: literal.patternClass,
      literalLayout: literal.layout,
      literalOccupancy: literal.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.2,
      policy: defaultCanonicalizationPolicy,
    })

    expect(result.debug.applied).toBe(true)

    const movement = computeRealizedMovementStats(result.layout, hollowDiamond)
    const reasons = result.debug.reasons.join(' ')

    expect(reasons).toContain(`avg movement ${Math.round(movement.averageMovementPx)}px`)
    expect(reasons).toContain(`max movement ${Math.round(movement.maxMovementPx)}px`)
  })

  it('keeps realized movement translation-invariant for the same weak sparse shape', () => {
    const baseLiteral = buildLiteralGrid(hollowDiamond)
    const translatedLiteral = buildLiteralGrid(translatedHollowDiamond)

    const base = maybeCanonicalizeWeakSparseGrid({
      items: hollowDiamond,
      features: baseLiteral.features,
      patternClass: baseLiteral.patternClass,
      literalLayout: baseLiteral.layout,
      literalOccupancy: baseLiteral.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.2,
      policy: defaultCanonicalizationPolicy,
    })
    const translated = maybeCanonicalizeWeakSparseGrid({
      items: translatedHollowDiamond,
      features: translatedLiteral.features,
      patternClass: translatedLiteral.patternClass,
      literalLayout: translatedLiteral.layout,
      literalOccupancy: translatedLiteral.occupancy,
      canvasWidth: 800,
      canvasHeight: 600,
      mode: 'auto',
      literalPrimaryConfidence: 0.2,
      policy: defaultCanonicalizationPolicy,
    })

    expect(base.debug.applied).toBe(true)
    expect(translated.debug.applied).toBe(true)

    const baseMovement = computeRealizedMovementStats(base.layout, hollowDiamond)
    const translatedMovement = computeRealizedMovementStats(translated.layout, translatedHollowDiamond)

    expect(translated.debug.templateFamily).toBe(base.debug.templateFamily)
    expect(translatedMovement.averageMovementPx).toBeCloseTo(baseMovement.averageMovementPx, 5)
    expect(translatedMovement.maxMovementPx).toBeCloseTo(baseMovement.maxMovementPx, 5)
  })
})
