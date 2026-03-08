import { describe, expect, it } from 'vitest'
import type { Item } from '../../types'
import { computeThresholds, detectTracks } from '../cluster'
import { inferFlex } from '../flex'

function inferFlexLayout(items: Item[], canvasWidth: number, canvasHeight: number) {
  const { colThreshold, rowThreshold } = computeThresholds(items)
  const { colTracks, rowTracks } = detectTracks(items, colThreshold, rowThreshold)
  return inferFlex(items, colTracks, rowTracks, canvasWidth, canvasHeight)
}

describe('inferFlex sparse wrap justification', () => {
  it('keeps centered 2+1 triangles centered across canvas widths', () => {
    const items: Item[] = [
      { id: 'a', x: 50, y: 0, width: 80, height: 80 },
      { id: 'b', x: 250, y: 0, width: 80, height: 80 },
      { id: 'c', x: 150, y: 120, width: 80, height: 80 },
    ]

    const desktop = inferFlexLayout(items, 1280, 800)
    const phone = inferFlexLayout(items, 375, 667)

    expect(desktop.wrap).toBe('wrap')
    expect(phone.wrap).toBe('wrap')
    expect(desktop.justifyContent).toBe('center')
    expect(phone.justifyContent).toBe('center')
  })

  it('keeps left-anchored 2+1 triangles start-aligned across canvas widths', () => {
    const items: Item[] = [
      { id: 'a', x: 40, y: 0, width: 80, height: 80 },
      { id: 'b', x: 240, y: 0, width: 80, height: 80 },
      { id: 'c', x: 65, y: 120, width: 80, height: 80 },
    ]

    const tablet = inferFlexLayout(items, 768, 1024)
    const phone = inferFlexLayout(items, 375, 667)

    expect(tablet.justifyContent).toBe('flex-start')
    expect(phone.justifyContent).toBe('flex-start')
  })
})
