import { describe, expect, it } from 'vitest'
import { classifyPattern, PatternClass } from '../classifier'
import { decide } from '../decide'
import { defaultClassifierConfig, defaultInferencePolicy } from '../policy'
import { buildFeatures, makeFeatureStub, makeItem } from './helpers'

function findContribution(name: string, contributions: Array<{ name: string; gridDelta: number; flexDelta: number }>) {
  return contributions.find((contribution) => contribution.name === name)
}

describe('policy decisions', () => {
  it('keeps sparse-grid strengthening isolated to sparse-grid patterns', () => {
    const uniformFeatures = buildFeatures([
      makeItem('0', 0, 0),
      makeItem('1', 90, 0),
      makeItem('2', 180, 0),
      makeItem('3', 0, 90),
      makeItem('4', 90, 90),
      makeItem('5', 180, 90),
      makeItem('6', 0, 180),
      makeItem('7', 90, 180),
      makeItem('8', 180, 180),
    ])

    const uniformDecision = decide(
      uniformFeatures,
      classifyPattern(uniformFeatures, defaultClassifierConfig),
      defaultInferencePolicy,
    )

    expect(findContribution('column-reuse-grid-bonus', uniformDecision.contributions)?.gridDelta).toBe(16)
    expect(findContribution('column-reuse-alignment-grid-bonus', uniformDecision.contributions)).toBeUndefined()
    expect(findContribution('column-reuse-row-interaction-grid-bonus', uniformDecision.contributions)).toBeUndefined()
  })

  it('adds named sparse-grid margin rules for T-shapes', () => {
    const features = buildFeatures([
      makeItem('t1', 0, 0),
      makeItem('t2', 90, 0),
      makeItem('t3', 180, 0),
      makeItem('t4', 90, 90),
      makeItem('t5', 90, 180),
    ])

    const decision = decide(features, PatternClass.SparseGrid, defaultInferencePolicy)

    expect(decision.winner).toBe('grid')
    expect(findContribution('column-reuse-alignment-grid-bonus', decision.contributions)?.gridDelta).toBeGreaterThan(0)
    expect(findContribution('column-reuse-row-interaction-grid-bonus', decision.contributions)?.gridDelta).toBeGreaterThan(0)
  })

  it('uses the interior tail-wrap rule for centered wraps', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 270, 0),
      makeItem('e', 90, 100),
      makeItem('f', 180, 100),
    ])

    const decision = decide(features, PatternClass.FlexWrap, defaultInferencePolicy)

    expect(decision.winner).toBe('flex')
    expect(findContribution('tail-wrap-interior-flex-bonus', decision.contributions)?.flexDelta).toBeGreaterThan(0)
  })

  it('applies exact alignment split deltas for synthetic feature vectors', () => {
    const decision = decide(
      makeFeatureStub({
        crossRowAlignment: 0.75,
        allSameCount: true,
        maxColumnReuse: 0,
        numRowGroups: 2,
        gapRatio: 0.5,
      }),
      PatternClass.UniformGrid,
      defaultInferencePolicy,
    )

    const alignmentSplit = findContribution('alignment-split', decision.contributions)
    expect(alignmentSplit).toEqual({
      name: 'alignment-split',
      gridDelta: 22.5,
      flexDelta: 7.5,
    })
  })
})
