import { PatternClass } from './classifier'
import type { InferenceFeatures, TailWindowType } from './features'
import type { DecisionRuleName, InferencePolicy, ShortcutDecisionPolicy } from './policy'

export type DecisionRuleContribution = {
  name: DecisionRuleName
  gridDelta: number
  flexDelta: number
}

export type DecisionEvidence = {
  winner: 'grid' | 'flex'
  flexDirection: 'row' | 'column'
  gridScore: number
  flexScore: number
  contributions: DecisionRuleContribution[]
  patternClass: PatternClass
}

type ScoreAccumulator = {
  gridScore: number
  flexScore: number
  contributions: DecisionRuleContribution[]
}

function interpolate(value: number, start: number, end: number): number {
  if (start === end) return value >= end ? 1 : 0
  const t = (value - start) / (end - start)
  return Math.min(1, Math.max(0, t))
}

function addRule(
  accumulator: ScoreAccumulator,
  name: DecisionRuleName,
  gridDelta = 0,
  flexDelta = 0,
) {
  accumulator.gridScore += gridDelta
  accumulator.flexScore += flexDelta
  accumulator.contributions.push({ name, gridDelta, flexDelta })
}

function finalizeDecision(
  accumulator: ScoreAccumulator,
  flexDirection: 'row' | 'column',
  patternClass: PatternClass,
): DecisionEvidence {
  return {
    winner: accumulator.gridScore >= accumulator.flexScore ? 'grid' : 'flex',
    flexDirection,
    gridScore: accumulator.gridScore,
    flexScore: accumulator.flexScore,
    contributions: accumulator.contributions,
    patternClass,
  }
}

function shortcutDecision(
  shortcut: ShortcutDecisionPolicy,
  ruleName: DecisionRuleName,
  patternClass: PatternClass,
): DecisionEvidence {
  return {
    winner: shortcut.winner,
    flexDirection: shortcut.flexDirection,
    gridScore: shortcut.gridScore,
    flexScore: shortcut.flexScore,
    contributions: [{
      name: ruleName,
      gridDelta: shortcut.gridScore,
      flexDelta: shortcut.flexScore,
    }],
    patternClass,
  }
}

function tailRuleName(tailWindowType: TailWindowType): DecisionRuleName {
  if (tailWindowType === 'leading') return 'tail-wrap-leading-flex-bonus'
  if (tailWindowType === 'trailing') return 'tail-wrap-trailing-flex-bonus'
  return 'tail-wrap-interior-flex-bonus'
}

export function decide(
  features: InferenceFeatures,
  patternClass: PatternClass,
  policy: InferencePolicy,
): DecisionEvidence {
  if (features.isEmpty) {
    return shortcutDecision(policy.shortcuts.empty, 'shortcut-empty', patternClass)
  }

  if (features.isSingleItem) {
    return shortcutDecision(policy.shortcuts.singleItem, 'shortcut-single-item', patternClass)
  }

  if (features.isSingleRow) {
    return shortcutDecision(policy.shortcuts.singleRow, 'shortcut-single-row', patternClass)
  }

  if (features.isSingleColumn) {
    return shortcutDecision(policy.shortcuts.singleColumn, 'shortcut-single-column', patternClass)
  }

  const accumulator: ScoreAccumulator = {
    gridScore: 0,
    flexScore: 0,
    contributions: [],
  }

  addRule(
    accumulator,
    'two-dimensional-structure',
    policy.structure.twoDimensionalGridBonus,
  )

  addRule(
    accumulator,
    'alignment-split',
    policy.structure.alignmentSplit * features.crossRowAlignment,
    policy.structure.alignmentSplit * (1 - features.crossRowAlignment),
  )

  addRule(
    accumulator,
    'cross-row-alignment',
    policy.structure.crossRowAlignmentGridWeight * features.crossRowAlignment,
    policy.structure.crossRowAlignmentFlexWeight * (1 - features.crossRowAlignment),
  )

  if (features.avgGapVariance < policy.gapVariance.uniformityMax) {
    addRule(accumulator, 'uniform-gap-grid-bonus', policy.gapVariance.gridBonus)
  }

  addRule(
    accumulator,
    'gap-ratio-flex-signal',
    0,
    policy.gapRatio.flexSignal.amount * (
      1 - interpolate(
        features.gapRatio,
        policy.gapRatio.flexSignal.band.start,
        policy.gapRatio.flexSignal.band.end,
      )
    ),
  )

  addRule(
    accumulator,
    'gap-ratio-grid-signal',
    policy.gapRatio.gridSignal.amount * interpolate(
      features.gapRatio,
      policy.gapRatio.gridSignal.band.start,
      policy.gapRatio.gridSignal.band.end,
    ),
  )

  addRule(
    accumulator,
    'sparse-gap-flex-damping',
    0,
    -policy.gapRatio.sparseFlexDamping.amount * interpolate(
      features.gapRatio,
      policy.gapRatio.sparseFlexDamping.band.start,
      policy.gapRatio.sparseFlexDamping.band.end,
    ),
  )

  if (features.allSameCount) {
    addRule(accumulator, 'uniform-row-count-grid-bonus', policy.rowCounts.uniformGridBonus)
  } else {
    addRule(
      accumulator,
      'ragged-row-flex-bonus',
      0,
      policy.rowCounts.raggedFlexBonus * Math.max(0, 1 - features.crossRowAlignment * 2),
    )
  }

  if (
    features.numRowGroups >= policy.columnReuse.minRows &&
    features.maxColumnReuse >= policy.columnReuse.minReuse
  ) {
    addRule(accumulator, 'column-reuse-grid-bonus', policy.columnReuse.baseGridBonus)

    if (patternClass === PatternClass.SparseGrid) {
      addRule(
        accumulator,
        'column-reuse-alignment-grid-bonus',
        policy.columnReuse.alignmentGridBonus * features.crossRowAlignment,
      )

      const reuseRows = Math.max(0, features.maxColumnReuse - (policy.columnReuse.minReuse - 1))
      const extraRowGroups = Math.max(0, features.numRowGroups - (policy.columnReuse.minRows - 1))
      addRule(
        accumulator,
        'column-reuse-row-interaction-grid-bonus',
        policy.columnReuse.rowInteractionGridBonus * reuseRows * extraRowGroups,
      )
    }
  }

  const qualifiesForSparseGapBoost = patternClass === PatternClass.SparseGrid || (
    patternClass !== PatternClass.FlexWrap &&
    !features.allSameCount &&
    features.numRowGroups >= policy.sparseGapEvidence.minRows &&
    features.crossRowAlignment >= policy.sparseGapEvidence.minAlignment
  )

  if (qualifiesForSparseGapBoost) {
    addRule(
      accumulator,
      'sparse-gap-grid-boost',
      policy.sparseGapEvidence.gridBoost.amount * interpolate(
        features.gapRatio,
        policy.sparseGapEvidence.gridBoost.band.start,
        policy.sparseGapEvidence.gridBoost.band.end,
      ),
    )

    addRule(
      accumulator,
      'sparse-gap-ambiguity-damping',
      0,
      -policy.sparseGapEvidence.flexDamping.amount * interpolate(
        features.gapRatio,
        policy.sparseGapEvidence.flexDamping.band.start,
        policy.sparseGapEvidence.flexDamping.band.end,
      ),
    )
  }

  if (patternClass === PatternClass.FlexWrap && features.tailWindowType !== 'none') {
    const gapBand = features.tailWindowType === 'leading'
      ? policy.tailWrap.leadingGapBand
      : policy.tailWrap.nonLeadingGapBand

    addRule(
      accumulator,
      tailRuleName(features.tailWindowType),
      0,
      policy.tailWrap.strengthByType[features.tailWindowType] * (
        1 - interpolate(features.gapRatio, gapBand.start, gapBand.end)
      ),
    )
  }

  return finalizeDecision(accumulator, features.defaultFlexDirection, patternClass)
}
