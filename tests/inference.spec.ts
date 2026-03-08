/**
 * ITERATION WORKFLOW
 * ──────────────────
 * 1. Run: `npm run test:unit` — all fixtures below.
 *
 * 2. Classify each failure:
 *    PASS      — primary matches expected type/cols/rows
 *    SOFT FAIL — correct layout is alternate (primary wrong, alternate right)
 *    HARD FAIL — correct layout not in either candidate
 *
 * 3. For each HARD FAIL, the `diagnose()` helper below prints:
 *    - Shape positions, canvas size
 *    - Stage 3 scores (gridScore, flexScore)
 *    - Which heuristic misfired
 *
 * 4. Tune the failing heuristic:
 *    HARD FAIL grid→flex: raise crossRowAlignment weight (decide.ts)
 *    HARD FAIL flex→grid: raise tailMissing or gapVariance signal (decide.ts)
 *    Wrong col count:     adjust colThreshold (cluster.ts, computeThresholds)
 *    Wrong justify:       adjust candidate error formula (flex.ts)
 *    Wrong sizing:        adjust fluidRatio threshold (sizing.ts)
 *
 * 5. Target: >90% primary match, >98% in top-2.
 *    For remaining <70% confidence cases, verify override UI resolves in ≤2 clicks.
 */

import { describe, expect, it } from 'vitest'
import { inferLayout } from '../src/inference/index'
import type { FlexLayout, GridLayout, InferenceResult, Item } from '../src/types'

/** Classify an inference result against expected type. */
function classify(result: InferenceResult, expectedType: string): 'PASS' | 'SOFT_FAIL' | 'HARD_FAIL' {
  if (result.primary.type === expectedType) return 'PASS'
  if (result.alternate?.type === expectedType) return 'SOFT_FAIL'
  return 'HARD_FAIL'
}

/** Print diagnostic info for a failing case (call from .only tests during tuning). */
function diagnose(label: string, result: InferenceResult, expectedType: string) {
  const cls = classify(result, expectedType)
  if (cls === 'PASS') return
  console.warn(`\n[${cls}] ${label}`)
  console.warn(`  primary:   ${result.primary.type} (${Math.round(result.primary.confidence * 100)}%)`)
  console.warn(`  alternate: ${result.alternate?.type ?? 'none'} (${Math.round((result.alternate?.confidence ?? 0) * 100)}%)`)
  console.warn(`  warnings:  ${result.warnings.join(', ') || 'none'}`)
}

import gridDense from './fixtures/grid-dense.json'
import gridSparse from './fixtures/grid-sparse.json'
import flexRow from './fixtures/flex-row.json'
import flexColumn from './fixtures/flex-column.json'
import flexWrap from './fixtures/flex-wrap.json'
import ambiguous from './fixtures/ambiguous.json'
import adversarial from './fixtures/adversarial.json'
import weakSparse from './fixtures/weak-sparse.json'

type Square = { x: number; y: number; w: number; h: number }

function toItems(squares: Square[]): Item[] {
  return squares.map((s, i) => ({ id: String(i), x: s.x, y: s.y, width: s.w, height: s.h }))
}

// ─── Dense grid fixtures ──────────────────────────────────────────────────────

describe('grid-dense fixtures', () => {
  for (const fixture of gridDense) {
    const f = fixture as typeof gridDense[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      if (f.expect.type === 'grid') {
        const layout = result.primary.layout as GridLayout
        expect(layout.columns.length).toBe(f.expect.cols)
        expect(layout.rows.length).toBe(f.expect.rows)

        const filled = result.occupancy.flat().filter(Boolean).length
        expect(filled).toBeGreaterThanOrEqual(f.expect.filled)

        for (let r = 0; r < f.expect.occupancy.length; r++) {
          for (let c = 0; c < f.expect.occupancy[r].length; c++) {
            const expected = f.expect.occupancy[r][c]
            const actual = result.occupancy[r]?.[c] !== null && result.occupancy[r]?.[c] !== undefined
            expect(actual).toBe(expected)
          }
        }
      }
    })
  }
})

// ─── Sparse grid fixtures ─────────────────────────────────────────────────────

describe('grid-sparse fixtures', () => {
  for (const fixture of gridSparse) {
    const f = fixture as typeof gridSparse[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      const layout = result.primary.layout as GridLayout
      expect(layout.columns.length).toBe(f.expect.cols)
      expect(layout.rows.length).toBe(f.expect.rows)

      // Verify occupancy map
      for (let r = 0; r < f.expect.occupancy.length; r++) {
        for (let c = 0; c < f.expect.occupancy[r].length; c++) {
          const expected = f.expect.occupancy[r][c]
          const actual = result.occupancy[r]?.[c] !== null && result.occupancy[r]?.[c] !== undefined
          expect(actual).toBe(expected)
        }
      }
    })
  }
})

// ─── Flex row fixtures ────────────────────────────────────────────────────────

describe('flex-row fixtures', () => {
  for (const fixture of flexRow) {
    const f = fixture as typeof flexRow[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      const layout = result.primary.layout as FlexLayout
      expect(layout.direction).toBe(f.expect.direction)
      expect(layout.wrap).toBe(f.expect.wrap)
      expect(layout.justifyContent).toBe(f.expect.justifyContent)
    })
  }
})

// ─── Flex column fixtures ─────────────────────────────────────────────────────

describe('flex-column fixtures', () => {
  for (const fixture of flexColumn) {
    const f = fixture as typeof flexColumn[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      const layout = result.primary.layout as FlexLayout
      expect(layout.direction).toBe(f.expect.direction)
      expect(layout.wrap).toBe(f.expect.wrap)
    })
  }
})

// ─── Flex wrap fixtures ───────────────────────────────────────────────────────

describe('flex-wrap fixtures', () => {
  for (const fixture of flexWrap) {
    const f = fixture as typeof flexWrap[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      const layout = result.primary.layout as FlexLayout
      expect(layout.wrap).toBe(f.expect.wrap)
    })
  }
})

// ─── Ambiguous fixtures ───────────────────────────────────────────────────────

describe('ambiguous fixtures', () => {
  for (const fixture of ambiguous) {
    const f = fixture as typeof ambiguous[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.alternate).toBeDefined()
      expect(result.alternate!.confidence).toBeGreaterThan(f.expect.alternateConfidenceMin)
    })
  }
})

// ─── Adversarial fixtures ─────────────────────────────────────────────────────

describe('adversarial fixtures', () => {
  for (const fixture of adversarial) {
    const f = fixture as typeof adversarial[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)
    })
  }
})

describe('weak-sparse fixtures', () => {
  for (const fixture of weakSparse) {
    const f = fixture as typeof weakSparse[0]
    it(f.name, () => {
      const result = inferLayout(toItems(f.squares), f.canvasWidth, f.canvasHeight)
      expect(result.primary.type).toBe(f.expect.type)

      const layout = result.primary.layout as GridLayout
      expect(layout.columns.length).toBe(f.expect.cols)
      expect(layout.rows.length).toBe(f.expect.rows)
      expect(result.primary.confidence).toBeGreaterThanOrEqual(f.expect.confidenceMin)
      expect(result.primary.debug?.canonicalization?.applied).toBe(f.expect.canonicalApplied)
      expect(result.primary.debug?.canonicalization?.templateFamily).toBe(f.expect.templateFamily)
    })
  }
})

// ─── Stage 10: Override unit tests ───────────────────────────────────────────

describe('override: forceType', () => {
  const grid3x3: Item[] = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      grid3x3.push({ id: `${r}-${c}`, x: c * 90, y: r * 90, width: 80, height: 80 })

  it('forceType=flex on 3×3 grid returns flex primary', () => {
    const result = inferLayout(grid3x3, 800, 600, { forceType: 'flex' })
    expect(result.primary.type).toBe('flex')
    diagnose('forceType flex on 3x3', result, 'flex')
  })

  it('forceType=grid on single row returns grid primary', () => {
    const items: Item[] = [
      { id: '0', x: 0, y: 0, width: 80, height: 80 },
      { id: '1', x: 90, y: 0, width: 80, height: 80 },
      { id: '2', x: 180, y: 0, width: 80, height: 80 },
    ]
    const result = inferLayout(items, 800, 600, { forceType: 'grid' })
    expect(result.primary.type).toBe('grid')
  })

  it('alternate candidate is still generated when forceType set', () => {
    const result = inferLayout(grid3x3, 800, 600, { forceType: 'flex' })
    expect(result.alternate).toBeDefined()
    expect(result.alternate!.type).toBe('grid')
  })
})

describe('override: span', () => {
  it('span override expands colEnd in placement and CSS', () => {
    const items: Item[] = [
      { id: '0', x: 0, y: 0, width: 80, height: 80 },
      { id: '1', x: 90, y: 0, width: 80, height: 80 },
      { id: '2', x: 0, y: 90, width: 80, height: 80 },
      { id: '3', x: 90, y: 90, width: 80, height: 80 },
    ]
    const withOverride = inferLayout(items, 800, 600, { forceType: 'grid', spans: { '0': { cols: 2, rows: 1 } } })
    const placement = (withOverride.primary.layout as GridLayout).placements.find((p) => p.itemId === '0')
    expect(placement).toBeDefined()
    expect(placement!.colEnd - placement!.colStart).toBe(2)
    expect(withOverride.primary.css).toContain('span 2')
  })

  it('span override is clamped to minimum 1', () => {
    const items: Item[] = [{ id: '0', x: 0, y: 0, width: 80, height: 80 }]
    const result = inferLayout(items, 800, 600, { forceType: 'grid', spans: { '0': { cols: 0, rows: 0 } } })
    const p = (result.primary.layout as GridLayout).placements.find((pl) => pl.itemId === '0')
    expect(p!.colEnd - p!.colStart).toBeGreaterThanOrEqual(1)
    expect(p!.rowEnd - p!.rowStart).toBeGreaterThanOrEqual(1)
  })
})

describe('override: justifyContent', () => {
  const rowItems: Item[] = [
    { id: '0', x: 0, y: 0, width: 80, height: 80 },
    { id: '1', x: 90, y: 0, width: 80, height: 80 },
    { id: '2', x: 180, y: 0, width: 80, height: 80 },
  ]

  it('justifyContent pin overrides inferred value', () => {
    const result = inferLayout(rowItems, 800, 600, { justifyContent: 'space-between' })
    const flex = result.primary.layout as FlexLayout
    expect(flex.justifyContent).toBe('space-between')
    expect(result.primary.css).toContain('justify-content: space-between')
  })

  it('all justifyContent values are accepted without crash', () => {
    const values = ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly'] as const
    for (const v of values) {
      const result = inferLayout(rowItems, 800, 600, { justifyContent: v })
      expect((result.primary.layout as FlexLayout).justifyContent).toBe(v)
    }
  })
})

describe('weak sparse canonicalization', () => {
  const triangle: Item[] = [
    { id: '0', x: 90, y: 0, width: 80, height: 80 },
    { id: '1', x: 0, y: 90, width: 80, height: 80 },
    { id: '2', x: 180, y: 90, width: 80, height: 80 },
  ]
  const hollowDiamond: Item[] = [
    { id: '0', x: 90, y: 0, width: 80, height: 80 },
    { id: '1', x: 0, y: 90, width: 80, height: 80 },
    { id: '2', x: 180, y: 90, width: 80, height: 80 },
    { id: '3', x: 90, y: 180, width: 80, height: 80 },
  ]
  const translatedHollowDiamond: Item[] = hollowDiamond.map((item) => ({
    ...item,
    x: item.x + 300,
    y: item.y + 200,
  }))

  it('improves the three-item triangle over literal inference', () => {
    const result = inferLayout(triangle, 800, 600)
    const literal = inferLayout(triangle, 800, 600, { canonicalization: 'literal' })

    expect(result.primary.type).toBe('grid')
    expect((result.primary.layout as GridLayout).columns.length).toBe(2)
    expect((result.primary.layout as GridLayout).rows.length).toBe(2)
    expect(result.primary.debug?.canonicalization?.applied).toBe(true)
    expect(result.primary.confidence).toBeGreaterThan(literal.primary.confidence)
  })

  it('canonicalizes weak hollow diamonds into a stronger compact grid', () => {
    const result = inferLayout(hollowDiamond, 800, 600)
    const literal = inferLayout(hollowDiamond, 800, 600, { canonicalization: 'literal' })
    expect(result.primary.type).toBe('grid')

    const grid = result.primary.layout as GridLayout
    expect(grid.columns.length).toBe(2)
    expect(grid.rows.length).toBe(2)
    expect(result.primary.debug?.canonicalization?.applied).toBe(true)
    expect(result.primary.debug?.canonicalization?.templateFamily).toBe('balanced-grid')
    expect(result.primary.confidence).toBeGreaterThan(literal.primary.confidence)
    expect(result.occupancy).toHaveLength(2)
    expect(result.occupancy[0]).toHaveLength(2)
    expect(result.occupancy.flat().filter(Boolean)).toHaveLength(4)
  })

  it('treats translated weak diamonds like the same canonical weak shape', () => {
    const base = inferLayout(hollowDiamond, 800, 600)
    const translated = inferLayout(translatedHollowDiamond, 800, 600)

    expect(base.primary.type).toBe('grid')
    expect(translated.primary.type).toBe('grid')
    expect(base.primary.debug?.canonicalization?.templateFamily).toBe('balanced-grid')
    expect(translated.primary.debug?.canonicalization?.templateFamily).toBe('balanced-grid')
    expect((translated.primary.layout as GridLayout).columns.length).toBe(2)
    expect((translated.primary.layout as GridLayout).rows.length).toBe(2)
    expect(translated.primary.confidence).toBeCloseTo(base.primary.confidence, 2)
  })

  it('respects canonicalization=literal and keeps the sparse occupancy', () => {
    const result = inferLayout(hollowDiamond, 800, 600, { canonicalization: 'literal' })
    expect(result.primary.type).toBe('grid')

    const grid = result.primary.layout as GridLayout
    expect(grid.columns.length).toBe(3)
    expect(grid.rows.length).toBe(3)
    expect(result.primary.debug?.canonicalization?.applied).toBe(false)
    expect(result.primary.debug?.canonicalization?.templateFamily).toBe('literal')
    expect(result.occupancy.flat().filter(Boolean)).toHaveLength(4)
  })

  it('assigns canonical slots from geometry rather than input array order', () => {
    const reordered = [hollowDiamond[2], hollowDiamond[0], hollowDiamond[3], hollowDiamond[1]]
    const original = inferLayout(hollowDiamond, 800, 600)
    const shuffled = inferLayout(reordered, 800, 600)

    const originalPlacements = (original.primary.layout as GridLayout).placements
      .slice()
      .sort((a, b) => a.itemId.localeCompare(b.itemId))
    const shuffledPlacements = (shuffled.primary.layout as GridLayout).placements
      .slice()
      .sort((a, b) => a.itemId.localeCompare(b.itemId))

    expect(shuffled.primary.debug?.canonicalization?.applied).toBe(true)
    expect(shuffledPlacements).toEqual(originalPlacements)
  })

  it('preserves canonicalization metadata on the grid alternate when flex is forced', () => {
    const result = inferLayout(hollowDiamond, 800, 600, { forceType: 'flex' })
    expect(result.primary.type).toBe('flex')
    expect(result.alternate?.type).toBe('grid')
    expect(result.alternate?.debug?.canonicalization?.weakSparse).toBe(true)
    expect(result.alternate?.debug?.canonicalization?.templateFamily).toBe('balanced-grid')
  })

  it('does not canonicalize stable sparse plus shapes', () => {
    const plusShape: Item[] = [
      { id: '0', x: 90, y: 0, width: 80, height: 80 },
      { id: '1', x: 0, y: 90, width: 80, height: 80 },
      { id: '2', x: 90, y: 90, width: 80, height: 80 },
      { id: '3', x: 180, y: 90, width: 80, height: 80 },
      { id: '4', x: 90, y: 180, width: 80, height: 80 },
    ]

    const result = inferLayout(plusShape, 800, 600)
    expect(result.primary.type).toBe('grid')
    expect(result.primary.debug?.canonicalization?.applied).toBe(false)
    expect((result.primary.layout as GridLayout).columns.length).toBe(3)
    expect((result.primary.layout as GridLayout).rows.length).toBe(3)
  })
})

// ─── CSS output sanity checks ─────────────────────────────────────────────────

describe('CSS output sanity', () => {
  it('3x3 grid produces valid grid CSS', () => {
    const items: Item[] = []
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        items.push({ id: `${r}-${c}`, x: c * 90, y: r * 90, width: 80, height: 80 })
      }
    }
    const result = inferLayout(items, 800, 600)
    expect(result.primary.css).toContain('display: grid')
    expect(result.primary.css).toContain('grid-template-columns')
    expect(result.primary.css).toContain('grid-template-rows')
  })

  it('single row produces flex CSS with display: flex', () => {
    const items: Item[] = [
      { id: 'a', x: 0, y: 0, width: 80, height: 80 },
      { id: 'b', x: 90, y: 0, width: 80, height: 80 },
      { id: 'c', x: 180, y: 0, width: 80, height: 80 },
    ]
    const result = inferLayout(items, 800, 600)
    expect(result.primary.css).toContain('display: flex')
    expect(result.primary.css).toContain('justify-content')
  })

  it('empty items returns empty result without crashing', () => {
    const result = inferLayout([], 800, 600)
    expect(result.primary).toBeDefined()
    expect(result.occupancy).toEqual([])
  })
})
