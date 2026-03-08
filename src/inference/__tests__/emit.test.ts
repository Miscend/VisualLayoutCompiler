import { describe, expect, it } from 'vitest'
import { emitCSS } from '../emit'
import type { FlexLayout, GridLayout } from '../../types'

// ─── Grid emission ────────────────────────────────────────────────────────────

describe('emitCSS — grid', () => {
  const base: GridLayout = {
    type: 'grid',
    columns: [{ size: 1, unit: 'fr' }, { size: 1, unit: 'fr' }, { size: 1, unit: 'fr' }],
    rows: [{ size: 1, unit: 'fr' }, { size: 1, unit: 'fr' }],
    gapX: 10,
    gapY: 10,
    placements: [],
  }

  it('emits display: grid', () => {
    expect(emitCSS(base)).toContain('display: grid')
  })

  it('uses repeat() for equal columns', () => {
    expect(emitCSS(base)).toContain('repeat(3, 1fr)')
  })

  it('uses repeat() for equal rows', () => {
    expect(emitCSS(base)).toContain('repeat(2, 1fr)')
  })

  it('uses gap shorthand when gapX === gapY', () => {
    expect(emitCSS(base)).toContain('gap: 10px')
    expect(emitCSS(base)).not.toContain('column-gap')
  })

  it('uses separate column-gap / row-gap when different', () => {
    const layout: GridLayout = { ...base, gapX: 10, gapY: 20 }
    const css = emitCSS(layout)
    expect(css).toContain('column-gap: 10px')
    expect(css).toContain('row-gap: 20px')
    // Should not contain a standalone 'gap:' property (only column-gap / row-gap)
    expect(css).not.toMatch(/^\s+gap:/m)
  })

  it('lists mixed column sizes explicitly', () => {
    const layout: GridLayout = {
      ...base,
      columns: [{ size: 100, unit: 'px' }, { size: 200, unit: 'px' }, { size: 100, unit: 'px' }],
    }
    const css = emitCSS(layout)
    expect(css).toContain('100px 200px 100px')
  })

  it('emits span notation for spanning item', () => {
    const layout: GridLayout = {
      ...base,
      placements: [
        { itemId: 'a', colStart: 1, colEnd: 3, rowStart: 1, rowEnd: 2 },
      ],
    }
    const css = emitCSS(layout)
    expect(css).toContain('grid-column: 1 / span 2')
  })

  it('emits row span for tall item', () => {
    const layout: GridLayout = {
      ...base,
      placements: [
        { itemId: 'b', colStart: 1, colEnd: 2, rowStart: 1, rowEnd: 3 },
      ],
    }
    const css = emitCSS(layout)
    expect(css).toContain('grid-row: 1 / span 2')
  })
})

// ─── Flex emission ────────────────────────────────────────────────────────────

describe('emitCSS — flex', () => {
  const base: FlexLayout = {
    type: 'flex',
    direction: 'row',
    wrap: 'nowrap',
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
  }

  it('emits display: flex', () => {
    expect(emitCSS(base)).toContain('display: flex')
  })

  it('omits flex-direction when row (default)', () => {
    expect(emitCSS(base)).not.toContain('flex-direction')
  })

  it('emits flex-direction: column when column', () => {
    const layout: FlexLayout = { ...base, direction: 'column' }
    expect(emitCSS(layout)).toContain('flex-direction: column')
  })

  it('omits flex-wrap when nowrap', () => {
    expect(emitCSS(base)).not.toContain('flex-wrap')
  })

  it('emits flex-wrap: wrap', () => {
    const layout: FlexLayout = { ...base, wrap: 'wrap' }
    expect(emitCSS(layout)).toContain('flex-wrap: wrap')
  })

  it('emits justify-content: space-between', () => {
    const layout: FlexLayout = { ...base, justifyContent: 'space-between' }
    expect(emitCSS(layout)).toContain('justify-content: space-between')
  })

  it('emits gap shorthand when gapMain === gapCross', () => {
    const layout: FlexLayout = { ...base, gapMain: 12, gapCross: 12 }
    expect(emitCSS(layout)).toContain('gap: 12px')
  })

  it('emits column-gap only when gapMain set without gapCross', () => {
    const layout: FlexLayout = { ...base, gapMain: 8 }
    expect(emitCSS(layout)).toContain('column-gap: 8px')
  })

  it('emits item sizing when itemSizing provided', () => {
    const layout: FlexLayout = {
      ...base,
      itemSizing: [{ itemId: 'x', flexBasis: 200 }],
    }
    const css = emitCSS(layout)
    expect(css).toContain('.item-x')
    expect(css).toContain('flex-basis: 200px')
  })
})
