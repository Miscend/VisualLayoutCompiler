import type { InferenceFeatures } from './features'

export const PatternClass = {
  UniformGrid: 'uniform-grid',
  SparseGrid: 'sparse-grid',
  FlexWrap: 'flex-wrap',
  Ambiguous: 'ambiguous',
} as const

export type PatternClass = typeof PatternClass[keyof typeof PatternClass]

export type ClassifierConfig = {
  uniformAlignmentMin: number
  sparseReuseMin: number
  sparseAlignmentMin: number
}

export function classifyPattern(
  features: InferenceFeatures,
  config: ClassifierConfig,
): PatternClass {
  if (
    features.allSameCount &&
    features.crossRowAlignment >= config.uniformAlignmentMin
  ) {
    return PatternClass.UniformGrid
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
