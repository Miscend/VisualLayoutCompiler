import { describe, expect, it } from 'vitest'
import { classifyPattern, PatternClass } from '../classifier'
import { defaultClassifierConfig } from '../policy'
import { buildFeatures, makeItem } from './helpers'

describe('classifyPattern', () => {
  it('classifies dense equal-row grids as uniform-grid', () => {
    const features = buildFeatures([
      makeItem('0', 0, 0),
      makeItem('1', 90, 0),
      makeItem('2', 0, 90),
      makeItem('3', 90, 90),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.UniformGrid)
  })

  it('classifies T-shapes as sparse-grid', () => {
    const features = buildFeatures([
      makeItem('t1', 0, 0),
      makeItem('t2', 90, 0),
      makeItem('t3', 180, 0),
      makeItem('t4', 90, 90),
      makeItem('t5', 90, 180),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.SparseGrid)
  })

  it('classifies hollow diamonds as weak-sparse-grid', () => {
    const features = buildFeatures([
      makeItem('a', 90, 0),
      makeItem('b', 0, 90),
      makeItem('c', 180, 90),
      makeItem('d', 90, 180),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.WeakSparseGrid)
  })

  it('classifies three-item triangles as weak-sparse-grid', () => {
    const features = buildFeatures([
      makeItem('a', 90, 0),
      makeItem('b', 0, 90),
      makeItem('c', 180, 90),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.WeakSparseGrid)
  })

  it('classifies staggered weak kites as weak-sparse-grid', () => {
    const features = buildFeatures([
      makeItem('a', 100, 0),
      makeItem('b', 0, 105),
      makeItem('c', 210, 120),
      makeItem('d', 130, 255),
    ])

    expect(features.compactnessWeakness).toBeGreaterThan(0.35)
    expect(features.totalWeakness).toBeGreaterThanOrEqual(defaultClassifierConfig.weakSparseTotalWeaknessMin)
    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.WeakSparseGrid)
  })

  it('classifies centered 4+2 wraps as flex-wrap', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 270, 0),
      makeItem('e', 90, 100),
      makeItem('f', 180, 100),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.FlexWrap)
  })

  it('leaves single-axis layouts as ambiguous', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
    ])

    expect(classifyPattern(features, defaultClassifierConfig)).toBe(PatternClass.Ambiguous)
  })

  it('keeps sparse layouts with a strong row/column story out of weak-sparse-grid', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 90, 90),
    ])

    expect(features.hasDominantRow).toBe(true)
    expect(classifyPattern(features, defaultClassifierConfig)).not.toBe(PatternClass.WeakSparseGrid)
  })
})
