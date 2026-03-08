import type { Item } from '../../types'
import { classifyPattern } from '../classifier'
import { computeThresholds, detectTracks } from '../cluster'
import { decide } from '../decide'
import { computeFeatures, type InferenceFeatures } from '../features'
import { inferLayout } from '../index'
import { defaultClassifierConfig, defaultInferencePolicy } from '../policy'

export type Square = {
  x: number
  y: number
  w: number
  h: number
}

export type InferenceScenario = {
  name: string
  canvasWidth: number
  canvasHeight: number
  squares: Square[]
}

export function makeItem(id: string, x: number, y: number, w = 80, h = 80): Item {
  return { id, x, y, width: w, height: h }
}

export function toItems(squares: Square[]): Item[] {
  return squares.map((square, index) =>
    makeItem(String(index), square.x, square.y, square.w, square.h),
  )
}

export function runDecision(items: Item[]) {
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)
  const features = computeFeatures(items, colTracks, rowTracks)
  const patternClass = classifyPattern(features, defaultClassifierConfig)
  return decide(features, patternClass, defaultInferencePolicy)
}

export function buildFeatures(items: Item[]) {
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)
  return computeFeatures(items, colTracks, rowTracks)
}

export function makeFeatureStub(overrides: Partial<InferenceFeatures> = {}): InferenceFeatures {
  return {
    numItems: 4,
    numCols: 2,
    numRows: 2,
    numRowGroups: 2,
    numColGroups: 2,
    rowThreshold: 32,
    colThreshold: 32,
    rowGroups: [],
    columnGroups: [],
    isEmpty: false,
    isSingleItem: false,
    isSingleRow: false,
    isSingleColumn: false,
    crossRowAlignment: 0.5,
    crossRowAlignedPairs: 2,
    crossRowTotalPairs: 4,
    pairwiseAlignmentDensity: 0.5,
    rowGapVariances: [0],
    avgGapVariance: 0,
    rowGapRatios: [0.5],
    gapRatio: 0.5,
    itemsPerRow: [2, 2],
    itemsPerCol: [2, 2],
    allSameCount: true,
    columnReuse: {
      reuseByColumn: [2, 2],
      reusedColumnCount: 2,
      maxColumnReuse: 2,
    },
    maxColumnReuse: 2,
    maxItemsPerRow: 2,
    maxItemsPerCol: 2,
    hasDominantRow: false,
    hasDominantColumn: false,
    dominantRowParticipation: 0.5,
    dominantColumnParticipation: 0.5,
    axisDominanceGap: 0,
    rowContinuity: 0.75,
    columnContinuity: 0.75,
    plausibleWrapScore: 0.4,
    holeToItemRatio: 0,
    centroidDispersion: 0.25,
    singleItemEnvelopeExpansion: 0,
    nearSymmetryWithoutAnchor: 0.25,
    alignmentWeakness: 0.55,
    compactnessWeakness: 0.1,
    narrativeWeakness: 0.45,
    stabilityWeakness: 0.25,
    totalWeakness: 1.35,
    isMonoDecreasing: true,
    firstRowFullest: true,
    tailRowSize: 2,
    tailWindowStart: -1,
    tailWindowType: 'none',
    hasFlexWrapStory: false,
    defaultFlexDirection: 'row',
    ...overrides,
  }
}

export function round(value: number, digits = 3): number {
  return Number(value.toFixed(digits))
}

export function buildGoldenSnapshot(scenario: InferenceScenario) {
  const items = toItems(scenario.squares)
  const decision = runDecision(items)
  const result = inferLayout(items, scenario.canvasWidth, scenario.canvasHeight)

  return {
    name: scenario.name,
    winner: decision.winner,
    gridScore: round(decision.gridScore),
    flexScore: round(decision.flexScore),
    confidence: round(result.primary.confidence),
    flexDirection: decision.flexDirection,
  }
}
