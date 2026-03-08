import { describe, expect, it } from 'vitest'
import { calibrateConfidence, defaultConfidenceCalibrationConfig } from '../calibration'
import { PatternClass } from '../classifier'
import type { DecisionEvidence } from '../decide'
import { makeFeatureStub } from './helpers'

function makeDecisionEvidence(gridScore: number, flexScore: number, winner: 'grid' | 'flex'): DecisionEvidence {
  return {
    winner,
    flexDirection: 'row',
    gridScore,
    flexScore,
    contributions: [],
    patternClass: PatternClass.Ambiguous,
  }
}

describe('calibrateConfidence', () => {
  it('gives structured sparse grids a strong primary confidence at modest margins', () => {
    const features = makeFeatureStub({
      numItems: 5,
      numRows: 3,
      numRowGroups: 3,
      allSameCount: false,
      crossRowAlignment: 4 / 7,
      maxColumnReuse: 3,
      isSingleRow: false,
      isSingleColumn: false,
    })
    const confidence = calibrateConfidence(
      makeDecisionEvidence(86.429, 45.714, 'grid'),
      features,
      PatternClass.SparseGrid,
      defaultConfidenceCalibrationConfig,
    )

    expect(confidence.primary).toBeGreaterThan(0.75)
    expect(confidence.alternate).toBeLessThan(0.3)
    expect(confidence.primary).toBeGreaterThanOrEqual(confidence.alternate)
  })

  it('keeps ambiguous single-axis layouts above the alternate popover threshold', () => {
    const features = makeFeatureStub({
      numItems: 3,
      numRows: 1,
      numCols: 3,
      numRowGroups: 1,
      isSingleRow: true,
      isSingleColumn: false,
      crossRowAlignment: 0,
      allSameCount: true,
    })
    const confidence = calibrateConfidence(
      makeDecisionEvidence(40, 80, 'flex'),
      features,
      PatternClass.Ambiguous,
      defaultConfidenceCalibrationConfig,
    )

    expect(confidence.primary).toBeGreaterThan(0.3)
    expect(confidence.alternate).toBeGreaterThan(0.3)
    expect(confidence.primary).toBeGreaterThanOrEqual(confidence.alternate)
  })

  it('dampens very small layouts into low-confidence territory', () => {
    const features = makeFeatureStub({
      numItems: 1,
      numRows: 1,
      numCols: 1,
      numRowGroups: 1,
      isSingleItem: true,
      isSingleRow: true,
      isSingleColumn: true,
      crossRowAlignment: 0,
    })
    const confidence = calibrateConfidence(
      makeDecisionEvidence(0.5, 0.5, 'flex'),
      features,
      PatternClass.Ambiguous,
      defaultConfidenceCalibrationConfig,
    )

    expect(confidence.primary).toBeLessThan(0.25)
    expect(confidence.alternate).toBeLessThanOrEqual(confidence.primary)
  })
})
