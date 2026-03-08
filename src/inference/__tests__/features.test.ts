import { describe, expect, it } from 'vitest'
import { buildFeatures, makeItem } from './helpers'

describe('computeFeatures', () => {
  it('captures sparse T-shape structure exactly', () => {
    const features = buildFeatures([
      makeItem('t1', 0, 0),
      makeItem('t2', 90, 0),
      makeItem('t3', 180, 0),
      makeItem('t4', 90, 90),
      makeItem('t5', 90, 180),
    ])

    expect(features.numItems).toBe(5)
    expect(features.numRows).toBe(3)
    expect(features.numCols).toBe(3)
    expect(features.numColGroups).toBe(3)
    expect(features.itemsPerRow).toEqual([3, 1, 1])
    expect(features.itemsPerCol).toEqual([1, 3, 1])
    expect(features.allSameCount).toBe(false)
    expect(features.crossRowAlignedPairs).toBe(3)
    expect(features.crossRowTotalPairs).toBe(7)
    expect(features.crossRowAlignment).toBeCloseTo(3 / 7, 5)
    expect(features.maxColumnReuse).toBe(3)
    expect(features.maxItemsPerRow).toBe(3)
    expect(features.maxItemsPerCol).toBe(3)
    expect(features.hasDominantRow).toBe(true)
    expect(features.hasDominantColumn).toBe(true)
    expect(features.tailWindowStart).toBe(-1)
    expect(features.tailWindowType).toBe('none')
    expect(features.hasFlexWrapStory).toBe(false)
    expect(features.defaultFlexDirection).toBe('row')
    expect(features.totalWeakness).toBeLessThan(2.05)
    expect(features.alignmentWeakness).toBeLessThan(0.55)
  })

  it('derives tail-window descriptors for centered wrap rows', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 270, 0),
      makeItem('e', 90, 100),
      makeItem('f', 180, 100),
    ])

    expect(features.itemsPerRow).toEqual([4, 2])
    expect(features.isMonoDecreasing).toBe(true)
    expect(features.firstRowFullest).toBe(true)
    expect(features.tailRowSize).toBe(2)
    expect(features.tailWindowStart).toBe(1)
    expect(features.tailWindowType).toBe('interior')
    expect(features.hasFlexWrapStory).toBe(true)
    expect(features.crossRowAlignedPairs).toBe(2)
    expect(features.crossRowTotalPairs).toBe(8)
    expect(features.crossRowAlignment).toBeCloseTo(0.25, 5)
  })

  it('sets explicit single-axis feature flags', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
    ])

    expect(features.isSingleRow).toBe(true)
    expect(features.isSingleColumn).toBe(false)
    expect(features.defaultFlexDirection).toBe('row')
  })

  it('marks hollow diamonds as weak on both axes', () => {
    const features = buildFeatures([
      makeItem('a', 90, 0),
      makeItem('b', 0, 90),
      makeItem('c', 180, 90),
      makeItem('d', 90, 180),
    ])

    expect(features.itemsPerRow).toEqual([1, 2, 1])
    expect(features.itemsPerCol).toEqual([1, 2, 1])
    expect(features.maxItemsPerRow).toBe(2)
    expect(features.maxItemsPerCol).toBe(2)
    expect(features.hasDominantRow).toBe(false)
    expect(features.hasDominantColumn).toBe(false)
    expect(features.hasFlexWrapStory).toBe(false)
    expect(features.crossRowAlignment).toBeLessThan(0.34)
    expect(features.pairwiseAlignmentDensity).toBeLessThan(0.5)
    expect(features.holeToItemRatio).toBeGreaterThanOrEqual(1)
    expect(features.alignmentWeakness).toBeGreaterThan(0.55)
    expect(features.compactnessWeakness).toBeGreaterThan(0.3)
    expect(features.narrativeWeakness).toBeGreaterThan(0.55)
    expect(features.totalWeakness).toBeGreaterThanOrEqual(2.05)
  })

  it('captures three-item triangle structure as weak sparse geometry', () => {
    const features = buildFeatures([
      makeItem('a', 90, 0),
      makeItem('b', 0, 90),
      makeItem('c', 180, 90),
    ])

    expect(features.numItems).toBe(3)
    expect(features.itemsPerRow).toEqual([1, 2])
    expect(features.itemsPerCol).toEqual([1, 1, 1])
    expect(features.hasDominantRow).toBe(false)
    expect(features.hasDominantColumn).toBe(false)
    expect(features.hasFlexWrapStory).toBe(false)
    expect(features.crossRowAlignment).toBe(0)
    expect(features.nearSymmetryWithoutAnchor).toBeGreaterThan(0.5)
    expect(features.alignmentWeakness).toBeGreaterThan(0.55)
    expect(features.narrativeWeakness).toBeGreaterThan(0.55)
    expect(features.totalWeakness).toBeGreaterThanOrEqual(2.05)
  })

  it('flags outlier-driven sparse inflation as compactness and stability weakness', () => {
    const features = buildFeatures([
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 0, 90),
      makeItem('d', 420, 180),
    ])

    expect(features.singleItemEnvelopeExpansion).toBeGreaterThan(0.35)
    expect(features.compactnessWeakness).toBeGreaterThan(0.4)
    expect(features.stabilityWeakness).toBeGreaterThan(0.4)
  })
})
