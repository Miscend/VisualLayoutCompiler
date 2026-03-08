import { describe, expect, it } from 'vitest'
import { PatternClass } from '../classifier'
import type { DecisionEvidence } from '../decide'
import { mergeCanonicalizedDecision } from '../index'

function makeDecision(overrides: Partial<DecisionEvidence> = {}): DecisionEvidence {
  return {
    winner: 'flex',
    flexDirection: 'row',
    gridScore: 40,
    flexScore: 60,
    contributions: [],
    patternClass: PatternClass.Ambiguous,
    ...overrides,
  }
}

describe('mergeCanonicalizedDecision', () => {
  it('keeps the literal decision when canonicalized rescoring still prefers flex', () => {
    const literalDecision = makeDecision()
    const canonicalGridDecision = makeDecision({
      winner: 'flex',
      gridScore: 68,
      flexScore: 74,
      patternClass: PatternClass.WeakSparseGrid,
    })

    expect(
      mergeCanonicalizedDecision(
        literalDecision,
        canonicalGridDecision,
        true,
        PatternClass.WeakSparseGrid,
      ),
    ).toEqual(literalDecision)
  })

  it('adopts canonicalized evidence only when the rescored candidate actually wins as grid', () => {
    const literalDecision = makeDecision()
    const canonicalGridDecision = makeDecision({
      winner: 'grid',
      gridScore: 78,
      flexScore: 55,
      patternClass: PatternClass.SparseGrid,
      contributions: [{
        name: 'column-reuse-grid-bonus',
        gridDelta: 12,
        flexDelta: 0,
      }],
    })

    expect(
      mergeCanonicalizedDecision(
        literalDecision,
        canonicalGridDecision,
        true,
        PatternClass.SparseGrid,
      ),
    ).toEqual({
      ...canonicalGridDecision,
      contributions: [
        ...canonicalGridDecision.contributions,
        {
          name: 'canonical-weak-sparse-grid-bonus',
          gridDelta: 38,
          flexDelta: 0,
        },
      ],
      patternClass: PatternClass.SparseGrid,
    })
  })
})
