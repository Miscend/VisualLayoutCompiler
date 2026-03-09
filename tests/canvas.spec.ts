import { test, expect, type Page } from '@playwright/test'
import type { InferenceResult, GridLayout, FlexLayout, BreakpointSnapshot } from '../src/types'
import * as fs from 'fs'

type Square = { x: number; y: number; w: number; h: number }

async function placeItems(page: Page, squares: Square[]) {
  await page.evaluate((sq) => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      setState: (state: { items: Array<{ id: string; x: number; y: number; width: number; height: number }> }) => void
    }
    store.setState({
      items: sq.map((s, i) => ({
        id: String(i),
        x: s.x,
        y: s.y,
        width: s.w,
        height: s.h,
      })),
    })
  }, squares)
}

async function getResult(page: Page): Promise<InferenceResult> {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="inference-output"]')
    if (!el) return false
    const data = el.getAttribute('data-result')
    if (!data || data === '{}') return false
    try {
      const parsed = JSON.parse(data)
      return parsed && parsed.primary != null
    } catch {
      return false
    }
  }, { timeout: 5000 })

  const dataAttr = await page.getAttribute('[data-testid="inference-output"]', 'data-result')
  return JSON.parse(dataAttr!) as InferenceResult
}

async function getItems(page: Page): Promise<Array<{ id: string; x: number; y: number; width: number; height: number }>> {
  return page.evaluate(() => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      getState: () => {
        items: Array<{ id: string; x: number; y: number; width: number; height: number }>
      }
    }
    return store.getState().items
  })
}

async function getUserConstraints(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      getState: () => {
        userConstraints: Record<string, unknown>
      }
    }
    return store.getState().userConstraints
  })
}

async function dragItem(page: Page, itemId: string, deltaX: number, deltaY: number, options?: { alt?: boolean }) {
  const item = page.locator(`[data-item-id="${itemId}"]`)
  const box = await item.boundingBox()
  if (!box) throw new Error(`Item ${itemId} is not visible`)

  const startX = box.x + box.width / 2
  const startY = box.y + box.height / 2

  if (options?.alt) {
    await page.keyboard.down('Alt')
  }

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + deltaX, startY + deltaY)
  await page.mouse.up()

  if (options?.alt) {
    await page.keyboard.up('Alt')
  }
}

// ─── Basic tests ──────────────────────────────────────────────────────────────

test('app loads without errors', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-testid="canvas"]')).toBeVisible()
})

test('placing items shows inference output', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.primary).toBeDefined()
  expect(result.primary.css).toContain('display:')
})

test('dragging near the canvas edge clamps item bounds with and without Alt bypass', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 700, y: 500, w: 80, h: 80 },
  ])

  await dragItem(page, '0', 200, 200)
  let [item] = await getItems(page)
  expect(item.x).toBe(720)
  expect(item.y).toBe(520)

  await placeItems(page, [
    { x: 700, y: 500, w: 80, h: 80 },
  ])

  await dragItem(page, '0', 200, 200, { alt: true })
  ;[item] = await getItems(page)
  expect(item.x).toBe(720)
  expect(item.y).toBe(520)
})

test('promote-to-grid suggestion persists after drag and applies without creating overrides', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 },
    { x: 150, y: 150, w: 80, h: 80 },
  ])

  await dragItem(page, '3', -58, -58)

  const suggestion = page.getByTestId('snap-suggestion')
  await expect(suggestion).toContainText('Promote to grid')
  await expect(page.getByTestId('snap-suggestion-apply')).toBeVisible()

  await page.getByTestId('snap-suggestion-apply').click()

  const items = await getItems(page)
  const dragged = items.find((item) => item.id === '3')
  expect(dragged?.x).toBe(90)
  expect(dragged?.y).toBe(90)
  expect(await getUserConstraints(page)).toEqual({})

  const result = await getResult(page)
  expect(result.primary.type).toBe('grid')
  await expect(page.getByText("Composition doesn't map to a CSS layout model")).toHaveCount(0)
  await expect(suggestion).toHaveCount(0)
})

test('deleting an item clears item-level overrides and hides the overrides banner', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 },
    { x: 90, y: 90, w: 80, h: 80 },
  ])

  await applyConstraint(page, { spans: { '0': { cols: 2, rows: 1 } } })
  await expect(page.getByText('Overrides:')).toBeVisible()

  await page.click('[data-item-id="0"]')
  await page.click('[data-item-id="0"] button')

  await expect(page.locator('[data-item-id="0"]')).toHaveCount(0)
  await expect(page.getByText('Overrides:')).toHaveCount(0)

  const constraints = await getUserConstraints(page)
  const spans = constraints.spans as Record<string, unknown> | undefined
  expect(spans).toBeUndefined()
})

// ─── Grid detection ───────────────────────────────────────────────────────────

test('3x3 dense grid detected as grid', async ({ page }) => {
  await page.goto('/')
  const squares: Square[] = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
    }
  }
  await placeItems(page, squares)
  const result = await getResult(page)
  expect(result.primary.type).toBe('grid')
  const layout = result.primary.layout as GridLayout
  expect(layout.columns.length).toBe(3)
  expect(layout.rows.length).toBe(3)
})

test('plus-shape detected as grid with correct occupancy', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 },
    { x: 90, y: 90, w: 80, h: 80 },
    { x: 180, y: 90, w: 80, h: 80 },
    { x: 90, y: 180, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.primary.type).toBe('grid')
  expect(result.occupancy).toHaveLength(3)
  expect(result.occupancy[0]).toHaveLength(3)
  // Center row is fully filled
  expect(result.occupancy[1].every((cell) => cell !== null)).toBe(true)
})

test('low-confidence nudge stays hidden for sparse grid shapes', async ({ page }) => {
  await page.goto('/')

  const sparseGridShapes: Record<string, Square[]> = {
    plus: [
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 90, y: 90, w: 80, h: 80 },
      { x: 180, y: 90, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
    ],
    t: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 90, y: 90, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
    ],
    l: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 0, y: 180, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
      { x: 180, y: 180, w: 80, h: 80 },
    ],
    triangle: [
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 180, y: 90, w: 80, h: 80 },
    ],
    hollowDiamond: [
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 180, y: 90, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
    ],
    translatedHollowDiamond: [
      { x: 390, y: 200, w: 80, h: 80 },
      { x: 300, y: 290, w: 80, h: 80 },
      { x: 480, y: 290, w: 80, h: 80 },
      { x: 390, y: 380, w: 80, h: 80 },
    ],
    offsetDiamond: [
      { x: 120, y: 10, w: 80, h: 80 },
      { x: 10, y: 110, w: 80, h: 80 },
      { x: 230, y: 100, w: 80, h: 80 },
      { x: 110, y: 220, w: 80, h: 80 },
    ],
    wideSparseCross: [
      { x: 140, y: 0, w: 80, h: 80 },
      { x: 0, y: 130, w: 80, h: 80 },
      { x: 280, y: 130, w: 80, h: 80 },
      { x: 140, y: 280, w: 80, h: 80 },
    ],
    staggeredKite: [
      { x: 100, y: 0, w: 80, h: 80 },
      { x: 0, y: 105, w: 80, h: 80 },
      { x: 210, y: 120, w: 80, h: 80 },
      { x: 130, y: 255, w: 80, h: 80 },
    ],
  }

  const nudgeBanner = page.getByText("Composition doesn't map to a CSS layout model")
  for (const [shapeName, squares] of Object.entries(sparseGridShapes)) {
    await placeItems(page, squares)
    const result = await getResult(page)
    expect(result.primary.type, `${shapeName} should resolve as grid`).toBe('grid')
    expect(result.primary.confidence, `${shapeName} should clear nudge threshold`).toBeGreaterThanOrEqual(0.25)
    await expect(nudgeBanner, `${shapeName} should not show low-confidence nudge`).toHaveCount(0)
  }
})

test('weak sparse shapes surface canonicalized grid regressions in the browser', async ({ page }) => {
  await page.goto('/')

  const weakSparseCases: Record<string, {
    squares: Square[]
    expectedCols: number
    expectedRows: number
    expectedTemplate: string
  }> = {
    triangle: {
      squares: [
        { x: 90, y: 0, w: 80, h: 80 },
        { x: 0, y: 90, w: 80, h: 80 },
        { x: 180, y: 90, w: 80, h: 80 },
      ],
      expectedCols: 2,
      expectedRows: 2,
      expectedTemplate: 'balanced-grid',
    },
    hollowDiamond: {
      squares: [
        { x: 90, y: 0, w: 80, h: 80 },
        { x: 0, y: 90, w: 80, h: 80 },
        { x: 180, y: 90, w: 80, h: 80 },
        { x: 90, y: 180, w: 80, h: 80 },
      ],
      expectedCols: 2,
      expectedRows: 2,
      expectedTemplate: 'balanced-grid',
    },
    translatedHollowDiamond: {
      squares: [
        { x: 390, y: 200, w: 80, h: 80 },
        { x: 300, y: 290, w: 80, h: 80 },
        { x: 480, y: 290, w: 80, h: 80 },
        { x: 390, y: 380, w: 80, h: 80 },
      ],
      expectedCols: 2,
      expectedRows: 2,
      expectedTemplate: 'balanced-grid',
    },
    offsetDiamond: {
      squares: [
        { x: 120, y: 10, w: 80, h: 80 },
        { x: 10, y: 110, w: 80, h: 80 },
        { x: 230, y: 100, w: 80, h: 80 },
        { x: 110, y: 220, w: 80, h: 80 },
      ],
      expectedCols: 2,
      expectedRows: 2,
      expectedTemplate: 'balanced-grid',
    },
    wideSparseCross: {
      squares: [
        { x: 140, y: 0, w: 80, h: 80 },
        { x: 0, y: 130, w: 80, h: 80 },
        { x: 280, y: 130, w: 80, h: 80 },
        { x: 140, y: 280, w: 80, h: 80 },
      ],
      expectedCols: 3,
      expectedRows: 2,
      expectedTemplate: 'hero-with-supporting-items',
    },
    staggeredKite: {
      squares: [
        { x: 100, y: 0, w: 80, h: 80 },
        { x: 0, y: 105, w: 80, h: 80 },
        { x: 210, y: 120, w: 80, h: 80 },
        { x: 130, y: 255, w: 80, h: 80 },
      ],
      expectedCols: 2,
      expectedRows: 2,
      expectedTemplate: 'balanced-grid',
    },
  }

  for (const [shapeName, shape] of Object.entries(weakSparseCases)) {
    await placeItems(page, shape.squares)
    const result = await getResult(page)

    expect(result.primary.type, `${shapeName} should resolve as grid`).toBe('grid')
    expect(result.primary.confidence, `${shapeName} should avoid the low-confidence flex fallback`).toBeGreaterThanOrEqual(0.25)
    expect(result.primary.debug?.canonicalization?.applied, `${shapeName} should be canonicalized`).toBe(true)
    expect(result.primary.debug?.canonicalization?.templateFamily, `${shapeName} should use the expected canonical template`).toBe(shape.expectedTemplate)

    const layout = result.primary.layout as GridLayout
    expect(layout.columns.length, `${shapeName} columns`).toBe(shape.expectedCols)
    expect(layout.rows.length, `${shapeName} rows`).toBe(shape.expectedRows)

    await expect(page.getByText("Composition doesn't map to a CSS layout model")).toHaveCount(0)
    await page.screenshot({ path: `tests/screenshots/weak-sparse-${shapeName}.png` })
  }
})

test('ambiguous single-row layouts show the alternate popover instead of the low-confidence nudge', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])

  const result = await getResult(page)
  expect(result.primary.type).toBe('flex')
  expect(result.primary.confidence).toBeGreaterThanOrEqual(0.25)
  expect(result.alternate?.confidence).toBeGreaterThan(0.3)

  await expect(page.getByText("Composition doesn't map to a CSS layout model")).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ambiguous — see alternatives' })).toBeVisible()

  await page.getByRole('button', { name: 'Ambiguous — see alternatives' }).click()
  await expect(page.getByText('Layout Candidates')).toBeVisible()
})

// ─── Flex detection ───────────────────────────────────────────────────────────

test('single row of 4 items detected as flex-row', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 100, w: 80, h: 80 },
    { x: 90, y: 100, w: 80, h: 80 },
    { x: 180, y: 100, w: 80, h: 80 },
    { x: 270, y: 100, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.primary.type).toBe('flex')
  const layout = result.primary.layout as FlexLayout
  expect(layout.direction).toBe('row')
})

test('single column detected as flex-column', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 100, y: 0, w: 80, h: 80 },
    { x: 100, y: 90, w: 80, h: 80 },
    { x: 100, y: 180, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.primary.type).toBe('flex')
  const layout = result.primary.layout as FlexLayout
  expect(layout.direction).toBe('column')
})

// ─── CSS output ───────────────────────────────────────────────────────────────

test('grid CSS contains grid-template-columns', async ({ page }) => {
  await page.goto('/')
  const squares: Square[] = []
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
    }
  }
  await placeItems(page, squares)
  const result = await getResult(page)
  expect(result.primary.type).toBe('grid')
  expect(result.primary.css).toContain('grid-template-columns')
  expect(result.primary.css).toContain('grid-template-rows')
})

test('flex CSS contains display: flex', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.primary.css).toContain('display: flex')
})

// ─── Ambiguity ────────────────────────────────────────────────────────────────

test('alternate candidate is always provided', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])
  const result = await getResult(page)
  expect(result.alternate).toBeDefined()
})

// ─── Viewport / breakpoints ───────────────────────────────────────────────────

async function setCanvasSize(page: Page, width: number, height: number) {
  await page.evaluate(([w, h]) => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      setState: (state: { canvasWidth: number; canvasHeight: number }) => void
    }
    store.setState({ canvasWidth: w, canvasHeight: h })
  }, [width, height] as [number, number])
}

async function getBreakpoints(page: Page): Promise<BreakpointSnapshot[]> {
  return page.evaluate(() => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      getState: () => { breakpoints: BreakpointSnapshot[] }
    }
    return store.getState().breakpoints
  })
}

test('preset buttons set canvas dimensions', async ({ page }) => {
  await page.goto('/')
  await page.click('[data-testid="preset-desktop"]')
  const width = await page.getAttribute('[data-testid="canvas"]', 'data-canvas-width')
  expect(Number(width)).toBe(1280)
})

test('resize captures breakpoint when layout structure changes', async ({ page }) => {
  await page.goto('/')
  // 3×2 grid at 900px
  const squares = []
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++)
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
  await placeItems(page, squares)
  await setCanvasSize(page, 900, 600)
  await page.waitForTimeout(100)
  const result900 = await getResult(page)
  expect(result900.primary.type).toBe('grid')
  expect((result900.primary.layout as GridLayout).columns.length).toBe(3)

  // Resize to 500px — items no longer fit 3-wide, expect reflow
  await setCanvasSize(page, 500, 600)
  await page.waitForTimeout(100)
  const bps = await getBreakpoints(page)
  expect(bps.length).toBeGreaterThanOrEqual(1)
})

test('orientation field reflects canvas aspect ratio', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [{ x: 0, y: 0, w: 80, h: 80 }])
  await setCanvasSize(page, 1000, 400) // landscape
  await page.waitForTimeout(100)
  let bps = await getBreakpoints(page)
  const landscapeBp = bps.find((b) => b.width === 1000)
  expect(landscapeBp?.orientation).toBe('landscape')

  await setCanvasSize(page, 400, 1000) // portrait
  await page.waitForTimeout(100)
  bps = await getBreakpoints(page)
  const portraitBp = bps.find((b) => b.width === 400)
  expect(portraitBp?.orientation).toBe('portrait')
})

test('same width keeps distinct breakpoints per orientation', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [{ x: 0, y: 0, w: 80, h: 80 }])

  await setCanvasSize(page, 400, 1000) // portrait
  await page.waitForTimeout(100)
  await setCanvasSize(page, 400, 300) // landscape
  await page.waitForTimeout(100)

  const bps = await getBreakpoints(page)
  const width400 = bps.filter((b) => b.width === 400)
  expect(width400).toHaveLength(2)
  expect(width400.map((b) => b.orientation).sort()).toEqual(['landscape', 'portrait'])
})

test('manual capture adds breakpoint even without structural change', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
  ])
  await setCanvasSize(page, 800, 600)
  await page.waitForTimeout(100)
  const before = await getBreakpoints(page)
  // Click the capture breakpoint button
  await page.click('button:has-text("+ Capture breakpoint")')
  const after = await getBreakpoints(page)
  // Manual capture should upsert at current width
  const manualBp = after.find((b) => b.capturedManually)
  expect(manualBp).toBeDefined()
  expect(after.length).toBeGreaterThanOrEqual(before.length)
})

test('breakpoints accumulate across multiple resizes', async ({ page }) => {
  await page.goto('/')
  const squares = []
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++)
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
  await placeItems(page, squares)

  for (const w of [1200, 800, 500]) {
    await setCanvasSize(page, w, 600)
    await page.waitForTimeout(80)
  }
  const bps = await getBreakpoints(page)
  expect(bps.length).toBeGreaterThanOrEqual(1)
})

// ─── Overrides (Stage 10) ────────────────────────────────────────────────────

async function applyConstraint(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      getState: () => { setConstraint: (c: Record<string, unknown>) => void }
    }
    store.getState().setConstraint(p)
  }, patch)
}

async function clearConstraints(page: Page) {
  await page.evaluate(() => {
    const store = (window as unknown as Record<string, unknown>)['__canvasStore'] as {
      getState: () => { clearConstraints: () => void }
    }
    store.getState().clearConstraints()
  })
}

test('override: force flex on layout that defaults to grid', async ({ page }) => {
  await page.goto('/')
  // 3×3 grid — defaults to grid
  const squares: Square[] = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
  await placeItems(page, squares)
  const before = await getResult(page)
  expect(before.primary.type).toBe('grid')

  await applyConstraint(page, { forceType: 'flex' })
  const after = await getResult(page)
  expect(after.primary.type).toBe('flex')
  // Alternate should still be grid
  expect(after.alternate?.type).toBe('grid')
})

test('override: force grid on single row that defaults to flex', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])
  const before = await getResult(page)
  expect(before.primary.type).toBe('flex')

  await applyConstraint(page, { forceType: 'grid' })
  const after = await getResult(page)
  expect(after.primary.type).toBe('grid')
})

test('override: span override changes grid-column CSS', async ({ page }) => {
  await page.goto('/')
  // 2×2 grid, item "0" is at col1 row1 (single span by default)
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 },
    { x: 90, y: 90, w: 80, h: 80 },
  ])
  const before = await getResult(page)
  expect(before.primary.type).toBe('grid')
  // Default: item 0 should have span 1
  expect(before.primary.css).not.toContain('span 2')

  await applyConstraint(page, { spans: { '0': { cols: 2, rows: 1 } } })
  const after = await getResult(page)
  expect(after.primary.css).toContain('span 2')
})

test('override: justify-content pin changes flex CSS', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])
  // Force flex so we can test justify-content
  await applyConstraint(page, { forceType: 'flex' })
  const before = await getResult(page)
  const originalJustify = (before.primary.layout as FlexLayout).justifyContent

  // Pin to something different
  const target = originalJustify === 'center' ? 'space-between' : 'center'
  await applyConstraint(page, { justifyContent: target })
  const after = await getResult(page)
  expect((after.primary.layout as FlexLayout).justifyContent).toBe(target)
  expect(after.primary.css).toContain(`justify-content: ${target}`)
})

test('override: constraints persist across viewport resize', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 180, y: 0, w: 80, h: 80 },
  ])
  await applyConstraint(page, { forceType: 'grid' })
  await setCanvasSize(page, 600, 400)
  await page.waitForTimeout(100)
  const result = await getResult(page)
  // Despite resize, layout type pin must hold
  expect(result.primary.type).toBe('grid')
})

test('override: clear constraints restores inferred layout', async ({ page }) => {
  await page.goto('/')
  const squares: Square[] = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      squares.push({ x: c * 90, y: r * 90, w: 80, h: 80 })
  await placeItems(page, squares)

  await applyConstraint(page, { forceType: 'flex' })
  const overridden = await getResult(page)
  expect(overridden.primary.type).toBe('flex')

  await clearConstraints(page)
  const restored = await getResult(page)
  expect(restored.primary.type).toBe('grid')
})

// ─── Warnings ────────────────────────────────────────────────────────────────

test('empty canvas returns empty result without crashing', async ({ page }) => {
  await page.goto('/')
  await placeItems(page, [])
  // With no items, data-result should be "{}"
  const dataAttr = await page.getAttribute('[data-testid="inference-output"]', 'data-result')
  const parsed = JSON.parse(dataAttr!)
  // No items = null inference result
  expect(Object.keys(parsed)).toHaveLength(0)
})

// ─── Fuzz: shape heuristics with screenshots ──────────────────────────────────

test.describe('fuzz: shape heuristics with screenshots', () => {
  const T_SHAPE = [
    { x: 0, y: 0, w: 80, h: 80 }, { x: 90, y: 0, w: 80, h: 80 }, { x: 180, y: 0, w: 80, h: 80 },
    { x: 90, y: 90, w: 80, h: 80 }, { x: 90, y: 180, w: 80, h: 80 },
  ]
  const PLUS_SHAPE = [
    { x: 90, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 }, { x: 90, y: 90, w: 80, h: 80 }, { x: 180, y: 90, w: 80, h: 80 },
    { x: 90, y: 180, w: 80, h: 80 },
  ]
  const L_SHAPE = [
    { x: 0, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 },
    { x: 0, y: 180, w: 80, h: 80 }, { x: 90, y: 180, w: 80, h: 80 }, { x: 180, y: 180, w: 80, h: 80 },
  ]
  const FLEX_WRAP_3PLUS2 = [
    { x: 0, y: 0, w: 80, h: 80 }, { x: 90, y: 0, w: 80, h: 80 }, { x: 180, y: 0, w: 80, h: 80 },
    { x: 0, y: 90, w: 80, h: 80 }, { x: 90, y: 90, w: 80, h: 80 },
  ]

  test.beforeAll(() => fs.mkdirSync('tests/screenshots', { recursive: true }))

  test('sequential: T-shape stays/becomes grid correctly at each step', async ({ page }) => {
    await page.goto('/')

    // Step 1: single item → flex (trivially)
    await placeItems(page, T_SHAPE.slice(0, 1))
    const s1 = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/seq-t-step1.png' })
    expect(s1.primary.type).toBe('flex')

    // Step 2: 2-item single row → flex
    await placeItems(page, T_SHAPE.slice(0, 2))
    const s2 = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/seq-t-step2.png' })
    expect(s2.primary.type).toBe('flex')

    // Step 3: 3-item single row (numRows===1 shortcut) → flex
    await placeItems(page, T_SHAPE.slice(0, 3))
    const s3 = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/seq-t-step3.png' })
    expect(s3.primary.type).toBe('flex')

    // Step 4: 3 top + 1 center (numRows=2, numCols=3) — the fragile intermediate.
    await placeItems(page, T_SHAPE.slice(0, 4))
    const s4 = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/seq-t-step4-should-be-grid.png' })
    expect(s4.primary.type).toBe('grid')
    const l4 = s4.primary.layout as GridLayout
    expect(l4.columns.length).toBe(3)
    expect(l4.rows.length).toBe(2)
    expect(s4.warnings).toEqual([])

    // Step 5: complete T-shape
    await placeItems(page, T_SHAPE)
    const s5 = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/seq-t-step5-complete.png' })
    expect(s5.primary.type).toBe('grid')
    const l5 = s5.primary.layout as GridLayout
    expect(l5.columns.length).toBe(3)
    expect(l5.rows.length).toBe(3)
    expect(s5.occupancy).toHaveLength(3)
    expect(s5.occupancy[0]).toHaveLength(3)
    expect(s5.occupancy[1][1]).not.toBeNull()
    expect(s5.warnings).toEqual([])
  })

  test('structure: plus-shape has correct 3×3 tracks and occupancy', async ({ page }) => {
    await page.goto('/')
    await placeItems(page, PLUS_SHAPE)
    const r = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/plus-structure.png' })
    expect(r.primary.type).toBe('grid')
    const l = r.primary.layout as GridLayout
    expect(l.columns.length).toBe(3)
    expect(l.rows.length).toBe(3)
    expect(r.occupancy).toHaveLength(3)
    expect(r.occupancy[1].every(c => c !== null)).toBe(true)
    expect(r.occupancy[0][0]).toBeNull()
    expect(r.occupancy[0][2]).toBeNull()
    expect(r.warnings).toEqual([])
  })

  test('structure: L-shape has correct 3×3 tracks', async ({ page }) => {
    await page.goto('/')
    await placeItems(page, L_SHAPE)
    const r = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/l-structure.png' })
    expect(r.primary.type).toBe('grid')
    const l = r.primary.layout as GridLayout
    expect(l.columns.length).toBe(3)
    expect(l.rows.length).toBe(3)
    expect(r.occupancy[0][0]).not.toBeNull()
    expect(r.occupancy[0][1]).toBeNull()
    expect(r.occupancy[2][2]).not.toBeNull()
    expect(r.warnings).toEqual([])
  })

  const CLAMP_WIDTHS = [240, 210, 180]

  for (const w of CLAMP_WIDTHS) {
    test(`clamp: T-shape grid stable at canvas ${w}px (clamping rightmost item)`, async ({ page }) => {
      await page.goto('/')
      await placeItems(page, T_SHAPE)
      await setCanvasSize(page, w, 600)
      await page.waitForTimeout(50)
      const r = await getResult(page)
      await page.screenshot({ path: `tests/screenshots/t-clamp-w${w}.png` })
      expect(r.primary.type).toBe('grid')
      const l = r.primary.layout as GridLayout
      expect(l.columns.length).toBe(3)
      expect(l.rows.length).toBe(3)
      expect(r.warnings).toEqual([])
    })
  }

  test('clamp: no spurious breakpoint when T-shape stays grid under clamping', async ({ page }) => {
    await page.goto('/')
    await placeItems(page, T_SHAPE)
    await setCanvasSize(page, 800, 600)
    await page.waitForTimeout(100)
    const bpsBefore = await getBreakpoints(page)

    await setCanvasSize(page, 230, 600)
    await page.waitForTimeout(100)
    const bpsAfter = await getBreakpoints(page)
    await page.screenshot({ path: 'tests/screenshots/t-clamp-breakpoints.png' })

    const newBps = bpsAfter.filter(b => !bpsBefore.some(bb => bb.width === b.width))
    const structuralChange = newBps.some(b => {
      const key = b.result.primary.layout.type === 'grid'
        ? `grid:${(b.result.primary.layout as GridLayout).columns.length}x${(b.result.primary.layout as GridLayout).rows.length}`
        : 'flex'
      return key !== 'grid:3x3'
    })
    expect(structuralChange).toBe(false)
  })

  test('flex-wrap 3+2: stays flex with wrap=wrap, direction=row', async ({ page }) => {
    await page.goto('/')
    await placeItems(page, FLEX_WRAP_3PLUS2)
    const r = await getResult(page)
    await page.screenshot({ path: 'tests/screenshots/flex-wrap-3plus2.png' })
    expect(r.primary.type).toBe('flex')
    const l = r.primary.layout as FlexLayout
    expect(l.direction).toBe('row')
    expect(l.wrap).toBe('wrap')
  })

  test('flex-wrap 3+2: stays flex across canvas widths [600,800,1000,1280]', async ({ page }) => {
    for (const width of [600, 800, 1000, 1280]) {
      await page.goto('/')
      await placeItems(page, FLEX_WRAP_3PLUS2)
      await setCanvasSize(page, width, 600)
      await page.waitForTimeout(50)
      const r = await getResult(page)
      await page.screenshot({ path: `tests/screenshots/flex-wrap-w${width}.png` })
      expect(r.primary.type).toBe('flex')
    }
  })
})
