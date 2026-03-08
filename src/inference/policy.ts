import type { ClassifierConfig } from './classifier'
import type { TailWindowType } from './features'

export type ShortcutDecisionPolicy = {
  winner: 'grid' | 'flex'
  gridScore: number
  flexScore: number
  flexDirection: 'row' | 'column'
}

export type InterpolationBand = {
  start: number
  end: number
}

export type DecisionRuleName =
  | 'shortcut-empty'
  | 'shortcut-single-item'
  | 'shortcut-single-row'
  | 'shortcut-single-column'
  | 'two-dimensional-structure'
  | 'alignment-split'
  | 'cross-row-alignment'
  | 'uniform-gap-grid-bonus'
  | 'gap-ratio-flex-signal'
  | 'gap-ratio-grid-signal'
  | 'sparse-gap-flex-damping'
  | 'uniform-row-count-grid-bonus'
  | 'ragged-row-flex-bonus'
  | 'column-reuse-grid-bonus'
  | 'column-reuse-alignment-grid-bonus'
  | 'column-reuse-row-interaction-grid-bonus'
  | 'sparse-gap-grid-boost'
  | 'sparse-gap-ambiguity-damping'
  | 'canonical-weak-sparse-grid-bonus'
  | 'tail-wrap-leading-flex-bonus'
  | 'tail-wrap-interior-flex-bonus'
  | 'tail-wrap-trailing-flex-bonus'

export type InferencePolicy = {
  shortcuts: {
    empty: ShortcutDecisionPolicy
    singleItem: ShortcutDecisionPolicy
    singleRow: ShortcutDecisionPolicy
    singleColumn: ShortcutDecisionPolicy
  }
  structure: {
    twoDimensionalGridBonus: number
    alignmentSplit: number
    crossRowAlignmentGridWeight: number
    crossRowAlignmentFlexWeight: number
  }
  gapVariance: {
    uniformityMax: number
    gridBonus: number
  }
  gapRatio: {
    flexSignal: {
      amount: number
      band: InterpolationBand
    }
    gridSignal: {
      amount: number
      band: InterpolationBand
    }
    sparseFlexDamping: {
      amount: number
      band: InterpolationBand
    }
  }
  rowCounts: {
    uniformGridBonus: number
    raggedFlexBonus: number
  }
  columnReuse: {
    minRows: number
    minReuse: number
    baseGridBonus: number
    alignmentGridBonus: number
    rowInteractionGridBonus: number
  }
  sparseGapEvidence: {
    minAlignment: number
    minRows: number
    gridBoost: {
      amount: number
      band: InterpolationBand
    }
    flexDamping: {
      amount: number
      band: InterpolationBand
    }
  }
  tailWrap: {
    strengthByType: Record<TailWindowType, number>
    leadingGapBand: InterpolationBand
    nonLeadingGapBand: InterpolationBand
  }
}

export type CanonicalizationPolicy = {
  minScoreGain: number
  maxLiteralPrimaryConfidence: number
  maxAverageMovementPx: number
  maxSingleItemMovementPx: number
}

export const defaultClassifierConfig: ClassifierConfig = {
  uniformAlignmentMin: 0.5,
  sparseReuseMin: 3,
  sparseAlignmentMin: 0.4,
  weakSparseItemCountMax: 8,
  weakSparseColumnReuseMax: 2,
  weakSparsePairwiseAlignmentMax: 0.45,
  weakSparseTotalWeaknessMin: 2.05,
  weakSparseBucketWeaknessMin: 0.55,
  weakSparseMinBadBuckets: 2,
}

export const defaultInferencePolicy: InferencePolicy = {
  shortcuts: {
    empty: { winner: 'flex', gridScore: 0, flexScore: 0, flexDirection: 'row' },
    singleItem: { winner: 'flex', gridScore: 0.5, flexScore: 0.5, flexDirection: 'row' },
    singleRow: { winner: 'flex', gridScore: 40, flexScore: 80, flexDirection: 'row' },
    singleColumn: { winner: 'flex', gridScore: 30, flexScore: 70, flexDirection: 'column' },
  },
  structure: {
    twoDimensionalGridBonus: 12,
    alignmentSplit: 30,
    crossRowAlignmentGridWeight: 40,
    crossRowAlignmentFlexWeight: 30,
  },
  gapVariance: {
    uniformityMax: 0.2,
    gridBonus: 20,
  },
  gapRatio: {
    flexSignal: {
      amount: 10,
      band: { start: 0.4, end: 0.7 },
    },
    gridSignal: {
      amount: 20,
      band: { start: 0.7, end: 1.0 },
    },
    sparseFlexDamping: {
      amount: 4,
      band: { start: 0.9, end: 1.3 },
    },
  },
  rowCounts: {
    uniformGridBonus: 10,
    raggedFlexBonus: 10,
  },
  columnReuse: {
    minRows: 3,
    minReuse: 3,
    baseGridBonus: 16,
    alignmentGridBonus: 8,
    rowInteractionGridBonus: 5,
  },
  sparseGapEvidence: {
    minAlignment: 0.4,
    minRows: 2,
    gridBoost: {
      amount: 8,
      band: { start: 0.9, end: 1.2 },
    },
    flexDamping: {
      amount: 4,
      band: { start: 0.9, end: 1.2 },
    },
  },
  tailWrap: {
    strengthByType: {
      none: 0,
      leading: 12,
      interior: 12,
      trailing: 12,
    },
    leadingGapBand: { start: 0.4, end: 0.7 },
    nonLeadingGapBand: { start: 0.7, end: 1.0 },
  },
}

export const defaultCanonicalizationPolicy: CanonicalizationPolicy = {
  minScoreGain: 8,
  maxLiteralPrimaryConfidence: 0.58,
  maxAverageMovementPx: 110,
  maxSingleItemMovementPx: 160,
}
