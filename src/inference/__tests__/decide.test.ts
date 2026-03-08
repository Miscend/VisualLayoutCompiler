import { describe, expect, it } from 'vitest'
import { decide } from '../decide'
import { computeThresholds, detectTracks } from '../cluster'
import type { Item } from '../../types'

const makeItem = (id: string, x: number, y: number, w = 80, h = 80): Item => ({
  id, x, y, width: w, height: h,
})

function runDecide(items: Item[]) {
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)
  return decide(items, colTracks, rowTracks)
}

describe('decide', () => {
  it('returns flex for empty items', () => {
    const result = runDecide([])
    expect(result.winner).toBe('flex')
  })

  it('returns flex with confidence 0.5 for single item', () => {
    const result = runDecide([makeItem('a', 100, 100)])
    expect(result.winner).toBe('flex')
    expect(result.confidence).toBeCloseTo(0.5, 1)
  })

  it('returns flex for 5 items in a single row', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 270, 0),
      makeItem('e', 360, 0),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexDirection).toBe('row')
    expect(result.confidence).toBeGreaterThan(0.4)
  })

  it('returns flex column for items in a single column', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 0, 90),
      makeItem('c', 0, 180),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexDirection).toBe('column')
  })

  it('returns grid for a 3×3 dense grid', () => {
    const items = []
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        items.push(makeItem(`${r}-${c}`, c * 90, r * 90))
      }
    }
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
  })

  it('returns grid for a 2×3 dense grid', () => {
    const items = []
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        items.push(makeItem(`${r}-${c}`, c * 90, r * 90))
      }
    }
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
  })

  it('returns grid for plus-shape', () => {
    const items = [
      makeItem('top', 90, 0),
      makeItem('left', 0, 90),
      makeItem('center', 90, 90),
      makeItem('right', 180, 90),
      makeItem('bottom', 90, 180),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.confidence).toBeGreaterThan(0.15)
  })

  it('confidence is in [0, 1]', () => {
    const items = [makeItem('a', 0, 0), makeItem('b', 100, 0), makeItem('c', 200, 0)]
    const result = runDecide(items)
    expect(result.confidence).toBeGreaterThanOrEqual(0)
    expect(result.confidence).toBeLessThanOrEqual(1)
  })

  it('returns both gridScore and flexScore', () => {
    const items = [makeItem('a', 0, 0), makeItem('b', 90, 0)]
    const result = runDecide(items)
    expect(typeof result.gridScore).toBe('number')
    expect(typeof result.flexScore).toBe('number')
  })

  it('prefers flex for ragged rows (flex-wrap pattern)', () => {
    // 3 items in row 1, 2 items in row 2 packed from left = flex-wrap
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 0, 100),
      makeItem('e', 90, 100),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
  })

  it('returns grid for sparse aligned 3+2 with wide gaps', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 180, 0),
      makeItem('c', 360, 0),
      makeItem('d', 0, 120),
      makeItem('e', 180, 120),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.gridScore).toBeGreaterThan(result.flexScore)
  })

  it('returns flex for wrapped 3+2 with tight gaps', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 180, 0),
      makeItem('d', 0, 120),
      makeItem('e', 90, 120),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexScore).toBeGreaterThan(result.gridScore)
  })

  // ── New tests: shape heuristics ───────────────────────────────────────────

  it('returns grid for partial T-shape (3 top + 1 center, 4 items)', () => {
    const items = [
      makeItem('t1', 0, 0), makeItem('t2', 90, 0), makeItem('t3', 180, 0),
      makeItem('t4', 90, 90),
    ]
    expect(runDecide(items).winner).toBe('grid')
  })

  it('returns flex for tight staggered 3+2 (second row right-shifted)', () => {
    // row0: x=0,90,180 / row1: x=90,180 is a valid wrapped flex row with end alignment
    const items = [
      makeItem('a', 0, 0), makeItem('b', 90, 0), makeItem('c', 180, 0),
      makeItem('d', 90, 90), makeItem('e', 180, 90),
    ]
    expect(runDecide(items).winner).toBe('flex')
  })

  it('returns grid for T-shape (full 5 items) with comfortable margin', () => {
    const items = [
      makeItem('t1', 0, 0), makeItem('t2', 90, 0), makeItem('t3', 180, 0),
      makeItem('t4', 90, 90), makeItem('t5', 90, 180),
    ]
    const r = runDecide(items)
    expect(r.winner).toBe('grid')
    expect(r.gridScore - r.flexScore).toBeGreaterThan(5)
    expect(r.confidence).toBeGreaterThan(0.15)
  })

  it('returns grid for L-shape (left column + bottom row)', () => {
    const items = [
      makeItem('l1', 0, 0),
      makeItem('l2', 0, 90),
      makeItem('l3', 0, 180), makeItem('l4', 90, 180), makeItem('l5', 180, 180),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.confidence).toBeGreaterThan(0.15)
  })

  it('returns grid for 4×2 dense grid (wider layout)', () => {
    const items = Array.from({ length: 8 }, (_, i) =>
      makeItem(`${i}`, (i % 4) * 90, Math.floor(i / 4) * 90)
    )
    expect(runDecide(items).winner).toBe('grid')
  })

  it('returns grid for T-shape with ±3px x-jitter', () => {
    const items = [
      makeItem('t1', 2, 0), makeItem('t2', 88, 0), makeItem('t3', 183, 0),
      makeItem('t4', 91, 90), makeItem('t5', 89, 180),
    ]
    expect(runDecide(items).winner).toBe('grid')
  })

  it('returns flex for flex-wrap 4+3 (monotone ragged, packed from left)', () => {
    const items = [
      makeItem('a', 0, 0), makeItem('b', 90, 0), makeItem('c', 180, 0), makeItem('d', 270, 0),
      makeItem('e', 0, 100), makeItem('f', 90, 100), makeItem('g', 180, 100),
    ]
    expect(runDecide(items).winner).toBe('flex')
  })

  it('returns flex for centered tight wrap 4+2', () => {
    const items = [
      makeItem('a', 0, 0), makeItem('b', 90, 0), makeItem('c', 180, 0), makeItem('d', 270, 0),
      makeItem('e', 90, 100), makeItem('f', 180, 100),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexScore).toBeGreaterThan(result.gridScore)
  })

  it('flex-wrap 3+2 flexScore leads gridScore by >10 points', () => {
    const items = [
      makeItem('a', 0, 0), makeItem('b', 90, 0), makeItem('c', 180, 0),
      makeItem('d', 0, 100), makeItem('e', 90, 100),
    ]
    const r = runDecide(items)
    expect(r.winner).toBe('flex')
    expect(r.flexScore - r.gridScore).toBeGreaterThan(10)
  })

  it('keeps low gap-ratio 3+2 wrap on the flex side below the 0.4 band', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 110, 0),
      makeItem('c', 220, 0),
      makeItem('d', 0, 110),
      makeItem('e', 110, 110),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexScore).toBeGreaterThan(result.gridScore)
  })

  it('keeps centered wrap in the neutral gap-ratio band on the flex side', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 130, 0),
      makeItem('c', 260, 0),
      makeItem('d', 130, 120),
      makeItem('e', 260, 120),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexScore).toBeGreaterThan(result.gridScore)
  })

  it('keeps left-aligned neutral-band sparse 3+2 on the grid side', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 130, 0),
      makeItem('c', 260, 0),
      makeItem('d', 0, 120),
      makeItem('e', 130, 120),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.gridScore).toBeGreaterThan(result.flexScore)
  })

  it('keeps high gap-ratio aligned 3+2 on the grid side above the 1.0 band', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 200, 0),
      makeItem('c', 400, 0),
      makeItem('d', 0, 130),
      makeItem('e', 200, 130),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.gridScore).toBeGreaterThan(result.flexScore)
  })

  it('keeps slightly uneven row gaps under the relaxed uniformity cutoff on the grid side', () => {
    const items = [
      makeItem('a', 0, 0),
      makeItem('b', 90, 0),
      makeItem('c', 185, 0),
      makeItem('d', 0, 100),
      makeItem('e', 90, 100),
      makeItem('f', 185, 100),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('grid')
    expect(result.gridScore).toBeGreaterThan(result.flexScore)
  })

  it('handles mixed-width centered wrap near the boundary using median item width', () => {
    const items = [
      makeItem('a', 0, 0, 70),
      makeItem('b', 90, 0, 80),
      makeItem('c', 190, 0, 90),
      makeItem('d', 90, 110, 80),
      makeItem('e', 190, 110, 90),
    ]
    const result = runDecide(items)
    expect(result.winner).toBe('flex')
    expect(result.flexScore).toBeGreaterThan(result.gridScore)
  })
})
