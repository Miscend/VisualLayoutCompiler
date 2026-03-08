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
    expect(features.itemsPerRow).toEqual([3, 1, 1])
    expect(features.allSameCount).toBe(false)
    expect(features.crossRowAlignedPairs).toBe(3)
    expect(features.crossRowTotalPairs).toBe(7)
    expect(features.crossRowAlignment).toBeCloseTo(3 / 7, 5)
    expect(features.maxColumnReuse).toBe(3)
    expect(features.tailWindowStart).toBe(-1)
    expect(features.tailWindowType).toBe('none')
    expect(features.defaultFlexDirection).toBe('row')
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
})
