import { describe, expect, it } from 'vitest'
import { cluster1D, computeThresholds, detectTracks, mean, median, variance } from '../cluster'
import type { Item } from '../../types'

// ─── Math helpers ─────────────────────────────────────────────────────────────

describe('median', () => {
  it('handles single element', () => expect(median([5])).toBe(5))
  it('handles odd array', () => expect(median([1, 3, 2])).toBe(2))
  it('handles even array', () => expect(median([1, 2, 3, 4])).toBe(2.5))
  it('handles empty', () => expect(median([])).toBe(0))
})

describe('mean', () => {
  it('handles empty', () => expect(mean([])).toBe(0))
  it('handles single', () => expect(mean([4])).toBe(4))
  it('handles multiple', () => expect(mean([0, 100])).toBe(50))
})

describe('variance', () => {
  it('returns 0 for single element', () => expect(variance([5])).toBe(0))
  it('returns 0 for identical elements', () => expect(variance([3, 3, 3])).toBe(0))
  it('computes correctly', () => expect(variance([0, 4])).toBeCloseTo(4))
})

// ─── cluster1D ────────────────────────────────────────────────────────────────

describe('cluster1D', () => {
  it('returns empty for empty input', () => {
    expect(cluster1D([], 10)).toEqual([])
  })

  it('returns single cluster for single element', () => {
    const result = cluster1D([5], 10)
    expect(result).toHaveLength(1)
    expect(result[0].representative).toBe(5)
  })

  it('splits two groups clearly separated', () => {
    const result = cluster1D([0, 1, 2, 100, 101, 102], 10)
    expect(result).toHaveLength(2)
    expect(result[0].representative).toBeCloseTo(1)
    expect(result[1].representative).toBeCloseTo(101)
  })

  it('merges all when threshold is large enough', () => {
    expect(cluster1D([0, 5, 10], 6)).toHaveLength(1)
  })

  it('keeps separate when threshold too small', () => {
    expect(cluster1D([0, 5, 10], 4)).toHaveLength(3)
  })

  it('handles unsorted input', () => {
    const result = cluster1D([102, 0, 101, 1, 100, 2], 10)
    expect(result).toHaveLength(2)
  })
})

// ─── detectTracks ─────────────────────────────────────────────────────────────

const makeItem = (id: string, x: number, y: number, w = 80, h = 80): Item => ({
  id, x, y, width: w, height: h,
})

describe('detectTracks', () => {
  it('returns empty for no items', () => {
    const result = detectTracks([], 10, 10)
    expect(result.colTracks).toEqual([])
    expect(result.rowTracks).toEqual([])
  })

  it('detects 3 columns from 3 items in a row', () => {
    // Items at x=0,90,180 each 80px wide, 10px gap
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
    ]
    const { colTracks } = detectTracks(items, 8, 8)
    // Should detect 3 CONTENT column tracks (not gap tracks)
    expect(colTracks).toHaveLength(3)
    expect(colTracks[0].start).toBeCloseTo(0)
    expect(colTracks[1].start).toBeCloseTo(90)
    expect(colTracks[2].start).toBeCloseTo(180)
  })

  it('detects 3 rows from 3 items in a column', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 0, 90),
      makeItem('c', 0, 180),
    ]
    const { rowTracks } = detectTracks(items, 8, 8)
    expect(rowTracks).toHaveLength(3)
    expect(rowTracks[0].start).toBeCloseTo(0)
    expect(rowTracks[1].start).toBeCloseTo(90)
    expect(rowTracks[2].start).toBeCloseTo(180)
  })

  it('does NOT create phantom track at center of spanning item', () => {
    // Wide item: x=0, width=170 (covers 2 columns with 10px gap)
    // Normal items below: x=0,w=80 and x=90,w=80
    const items = [
      makeItem('wide', 0, 0, 170, 80),
      makeItem('a', 0, 90, 80, 80),
      makeItem('b', 90, 90, 80, 80),
    ]
    const { colTracks } = detectTracks(items, 8, 8)
    // Should detect 2 columns (x=0 and x=90), not a 3rd at x=85 (center of wide item)
    // The wide item starts at x=0, so it clusters with the left column
    expect(colTracks.length).toBeLessThanOrEqual(3)
    // No track should start at the center of the wide item (~85)
    const hasPhantomCenter = colTracks.some((t) => Math.abs(t.start - 85) < 5)
    expect(hasPhantomCenter).toBe(false)
  })

  it('detects 2 columns and 2 rows from a 2×2 grid', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 0, 90),
      makeItem('d', 90, 90),
    ]
    const { colTracks, rowTracks } = detectTracks(items, 8, 8)
    expect(colTracks).toHaveLength(2)
    expect(rowTracks).toHaveLength(2)
  })

  it('detects 3×3 grid', () => {
    const items = []
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        items.push(makeItem(`${r}-${c}`, c * 90, r * 90))
      }
    }
    const { colTracks, rowTracks } = detectTracks(items, 8, 8)
    expect(colTracks).toHaveLength(3)
    expect(rowTracks).toHaveLength(3)
  })
})

// ─── computeThresholds ────────────────────────────────────────────────────────

describe('computeThresholds', () => {
  it('computes relative thresholds', () => {
    const items = [makeItem('a', 0, 0, 100, 100), makeItem('b', 110, 0, 100, 100)]
    const { colThreshold, rowThreshold } = computeThresholds(items)
    expect(colThreshold).toBeGreaterThan(0)
    expect(colThreshold).toBeLessThan(100)
    expect(rowThreshold).toBeGreaterThan(0)
  })

  it('threshold scales with item size', () => {
    const bigItems = [makeItem('a', 0, 0, 200, 200), makeItem('b', 210, 0, 200, 200)]
    const smallItems = [makeItem('a', 0, 0, 40, 40), makeItem('b', 50, 0, 40, 40)]
    const big = computeThresholds(bigItems)
    const small = computeThresholds(smallItems)
    expect(big.colThreshold).toBeGreaterThan(small.colThreshold)
  })
})
