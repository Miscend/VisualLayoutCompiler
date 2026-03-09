import { describe, expect, it } from 'vitest'
import type { BreakpointSnapshot, FlexLayout, InferenceResult, Orientation } from '../../types'
import { generateResponsiveCSS } from '../responsive'

const FLEX_LAYOUT: FlexLayout = {
  type: 'flex',
  direction: 'row',
  wrap: 'nowrap',
  justifyContent: 'flex-start',
  alignItems: 'stretch',
}

function makeSnapshot(
  width: number,
  height: number,
  orientation: Orientation,
  css: string,
): BreakpointSnapshot {
  const result: InferenceResult = {
    primary: {
      type: 'flex',
      layout: FLEX_LAYOUT,
      css,
      confidence: 1,
    },
    occupancy: [],
    warnings: [],
  }

  return {
    width,
    height,
    orientation,
    result,
    capturedManually: false,
  }
}

describe('generateResponsiveCSS', () => {
  it('adds orientation media conditions for same-width breakpoints', () => {
    const css = generateResponsiveCSS([
      makeSnapshot(400, 1000, 'portrait', '.container { color: red; }'),
      makeSnapshot(400, 300, 'landscape', '.container { color: blue; }'),
    ])

    expect(css).toContain('@media (min-width: 400px) and (aspect-ratio > 6/5)')
    expect(css).toContain('color: blue')
    expect(css).not.toContain('@media (min-width: 400px) {')
  })

  it('maps square orientation to bounded aspect-ratio media conditions', () => {
    const css = generateResponsiveCSS([
      makeSnapshot(360, 800, 'portrait', '.container { display: flex; }'),
      makeSnapshot(500, 500, 'square', '.container { display: grid; }'),
    ])

    expect(css).toContain(
      '@media (min-width: 500px) and (aspect-ratio >= 5/6) and (aspect-ratio <= 6/5)',
    )
    expect(css).toContain('display: grid')
  })
})
