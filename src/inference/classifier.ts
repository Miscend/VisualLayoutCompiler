import type { InferenceFeatures } from './features'

export const PatternClass = {
  UniformGrid: 'uniform-grid',
  WeakSparseGrid: 'weak-sparse-grid',
  SparseGrid: 'sparse-grid',
  FlexWrap: 'flex-wrap',
  Ambiguous: 'ambiguous',
} as const

export type PatternClass = typeof PatternClass[keyof typeof PatternClass]

export type ClassifierConfig = {
  uniformAlignmentMin: number
  sparseReuseMin: number
  sparseAlignmentMin: number
  weakSparseItemCountMax: number
  weakSparseColumnReuseMax: number
  weakSparsePairwiseAlignmentMax: number
  weakSparseTotalWeaknessMin: number
  weakSparseBucketWeaknessMin: number
  weakSparseMinBadBuckets: number
}

export function classifyPattern(
  features: InferenceFeatures,
  config: ClassifierConfig,
): PatternClass {
  const weaknessBuckets = [
    features.alignmentWeakness,
    features.compactnessWeakness,
    features.narrativeWeakness,
    features.stabilityWeakness,
  ]
  const badBucketCount = weaknessBuckets.filter(
    (value) => value >= config.weakSparseBucketWeaknessMin,
  ).length

  if (
    features.allSameCount &&
    features.crossRowAlignment >= config.uniformAlignmentMin
  ) {
    return PatternClass.UniformGrid
  }

  if (
    features.numItems >= 3 &&
    features.numItems <= config.weakSparseItemCountMax &&
    !features.hasDominantRow &&
    !features.hasDominantColumn &&
    features.maxColumnReuse <= config.weakSparseColumnReuseMax &&
    features.pairwiseAlignmentDensity <= config.weakSparsePairwiseAlignmentMax &&
    features.totalWeakness >= config.weakSparseTotalWeaknessMin &&
    badBucketCount >= config.weakSparseMinBadBuckets &&
    !features.hasFlexWrapStory &&
    features.numRows >= 2 &&
    features.numCols >= 2
  ) {
    return PatternClass.WeakSparseGrid
  }

  if (
    !features.allSameCount &&
    features.maxColumnReuse >= config.sparseReuseMin &&
    features.crossRowAlignment >= config.sparseAlignmentMin
  ) {
    return PatternClass.SparseGrid
  }

  if (
    features.isMonoDecreasing &&
    features.firstRowFullest &&
    features.tailWindowStart >= 0
  ) {
    return PatternClass.FlexWrap
  }

  return PatternClass.Ambiguous
}
