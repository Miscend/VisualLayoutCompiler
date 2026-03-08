import { PatternClass } from './classifier'
import type { DecisionEvidence } from './decide'
import type { InferenceFeatures } from './features'

export type CalibrationPoint = {
  margin: number
  confidence: number
}

export type PatternCalibration = {
  primary: CalibrationPoint[]
  alternate: CalibrationPoint[]
}

export type ConfidenceCalibrationConfig = {
  byPatternClass: Record<PatternClass, PatternCalibration>
  alignment: {
    highThreshold: number
    highPrimaryBonus: number
    highAlternatePenalty: number
    lowThreshold: number
    lowPrimaryPenalty: number
    lowAlternateBonus: number
  }
  smallLayouts: {
    tinyItemCountMax: number
    tinyPrimaryPenalty: number
    tinyAlternatePenalty: number
    smallItemCountMax: number
    smallPrimaryPenalty: number
    smallAlternatePenalty: number
    singleAxisPrimaryPenalty: number
    singleAxisAlternateBonus: number
  }
}

export type CalibratedConfidence = {
  primary: number
  alternate: number
  normalizedMargin: number
}

export type CandidateConfidenceContext = {
  decision: DecisionEvidence
  features: InferenceFeatures
  patternClass: PatternClass
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function interpolatePiecewise(points: CalibrationPoint[], value: number): number {
  if (points.length === 0) return 0
  if (value <= points[0].margin) return points[0].confidence

  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1]
    const current = points[index]

    if (value <= current.margin) {
      const span = current.margin - previous.margin
      if (span === 0) return current.confidence
      const t = (value - previous.margin) / span
      return previous.confidence + (current.confidence - previous.confidence) * t
    }
  }

  return points[points.length - 1].confidence
}

export const defaultConfidenceCalibrationConfig: ConfidenceCalibrationConfig = {
  byPatternClass: {
    [PatternClass.UniformGrid]: {
      primary: [
        { margin: 0, confidence: 0.24 },
        { margin: 0.12, confidence: 0.56 },
        { margin: 0.22, confidence: 0.74 },
        { margin: 0.35, confidence: 0.88 },
        { margin: 0.5, confidence: 0.94 },
        { margin: 0.7, confidence: 0.96 },
      ],
      alternate: [
        { margin: 0, confidence: 0.04 },
        { margin: 0.4, confidence: 0.12 },
        { margin: 0.7, confidence: 0.22 },
        { margin: 1, confidence: 0.35 },
      ],
    },
    [PatternClass.WeakSparseGrid]: {
      primary: [
        { margin: 0, confidence: 0.18 },
        { margin: 0.12, confidence: 0.42 },
        { margin: 0.25, confidence: 0.64 },
        { margin: 0.4, confidence: 0.78 },
        { margin: 0.6, confidence: 0.88 },
      ],
      alternate: [
        { margin: 0, confidence: 0.06 },
        { margin: 0.4, confidence: 0.16 },
        { margin: 0.7, confidence: 0.28 },
        { margin: 1, confidence: 0.42 },
      ],
    },
    [PatternClass.SparseGrid]: {
      primary: [
        { margin: 0, confidence: 0.26 },
        { margin: 0.12, confidence: 0.56 },
        { margin: 0.25, confidence: 0.8 },
        { margin: 0.4, confidence: 0.92 },
        { margin: 0.6, confidence: 0.96 },
      ],
      alternate: [
        { margin: 0, confidence: 0.03 },
        { margin: 0.4, confidence: 0.1 },
        { margin: 0.7, confidence: 0.18 },
        { margin: 1, confidence: 0.28 },
      ],
    },
    [PatternClass.FlexWrap]: {
      primary: [
        { margin: 0, confidence: 0.22 },
        { margin: 0.15, confidence: 0.48 },
        { margin: 0.3, confidence: 0.7 },
        { margin: 0.5, confidence: 0.88 },
        { margin: 0.7, confidence: 0.94 },
      ],
      alternate: [
        { margin: 0, confidence: 0.05 },
        { margin: 0.4, confidence: 0.15 },
        { margin: 0.7, confidence: 0.26 },
        { margin: 1, confidence: 0.4 },
      ],
    },
    [PatternClass.Ambiguous]: {
      primary: [
        { margin: 0, confidence: 0.12 },
        { margin: 0.15, confidence: 0.26 },
        { margin: 0.3, confidence: 0.42 },
        { margin: 0.5, confidence: 0.62 },
        { margin: 0.7, confidence: 0.78 },
      ],
      alternate: [
        { margin: 0, confidence: 0.08 },
        { margin: 0.4, confidence: 0.2 },
        { margin: 0.7, confidence: 0.34 },
        { margin: 1, confidence: 0.52 },
      ],
    },
  },
  alignment: {
    highThreshold: 0.7,
    highPrimaryBonus: 0.06,
    highAlternatePenalty: 0.05,
    lowThreshold: 0.3,
    lowPrimaryPenalty: 0.06,
    lowAlternateBonus: 0.05,
  },
  smallLayouts: {
    tinyItemCountMax: 1,
    tinyPrimaryPenalty: 0.15,
    tinyAlternatePenalty: 0.2,
    smallItemCountMax: 3,
    smallPrimaryPenalty: 0.06,
    smallAlternatePenalty: 0.05,
    singleAxisPrimaryPenalty: 0.02,
    singleAxisAlternateBonus: 0.05,
  },
}

export function calibrateConfidence(
  decision: DecisionEvidence,
  features: InferenceFeatures,
  patternClass: PatternClass,
  config: ConfidenceCalibrationConfig,
): CalibratedConfidence {
  const total = decision.gridScore + decision.flexScore
  const normalizedMargin = total > 0 ? Math.abs(decision.gridScore - decision.flexScore) / total : 0
  const ambiguity = 1 - normalizedMargin
  const calibration = config.byPatternClass[patternClass]

  let primary = interpolatePiecewise(calibration.primary, normalizedMargin)
  let alternate = interpolatePiecewise(calibration.alternate, ambiguity)

  if (features.crossRowAlignment >= config.alignment.highThreshold) {
    primary += config.alignment.highPrimaryBonus
    alternate -= config.alignment.highAlternatePenalty
  } else if (features.crossRowAlignment <= config.alignment.lowThreshold) {
    primary -= config.alignment.lowPrimaryPenalty
    alternate += config.alignment.lowAlternateBonus
  }

  if (features.numItems <= config.smallLayouts.tinyItemCountMax) {
    primary -= config.smallLayouts.tinyPrimaryPenalty
    alternate -= config.smallLayouts.tinyAlternatePenalty
  } else if (features.numItems <= config.smallLayouts.smallItemCountMax) {
    primary -= config.smallLayouts.smallPrimaryPenalty
    alternate -= config.smallLayouts.smallAlternatePenalty
  }

  if (features.isSingleRow || features.isSingleColumn) {
    primary -= config.smallLayouts.singleAxisPrimaryPenalty
    alternate += config.smallLayouts.singleAxisAlternateBonus
  }

  primary = clamp(primary)
  alternate = clamp(Math.min(primary, alternate))

  return {
    primary,
    alternate,
    normalizedMargin,
  }
}

export function calibrateCandidateConfidences(
  primaryCandidate: CandidateConfidenceContext,
  alternateCandidate: CandidateConfidenceContext,
  config: ConfidenceCalibrationConfig,
): CalibratedConfidence {
  const primaryConfidence = calibrateConfidence(
    primaryCandidate.decision,
    primaryCandidate.features,
    primaryCandidate.patternClass,
    config,
  )
  const alternateConfidence = calibrateConfidence(
    alternateCandidate.decision,
    alternateCandidate.features,
    alternateCandidate.patternClass,
    config,
  )

  return {
    primary: primaryConfidence.primary,
    alternate: Math.min(primaryConfidence.primary, alternateConfidence.alternate),
    normalizedMargin: primaryConfidence.normalizedMargin,
  }
}
