import { describe, expect, it } from 'vitest'
import type { FlexLayout, Item } from '../../types'
import { inferLayout } from '../index'

describe('axis pin constraints', () => {
  it('pins items into the same inferred row', () => {
    const items: Item[] = [
      { id: 'a', x: 0, y: 0, width: 80, height: 80 },
      { id: 'b', x: 100, y: 70, width: 80, height: 80 },
      { id: 'c', x: 200, y: 140, width: 80, height: 80 },
    ]

    const base = inferLayout(items, 800, 600)
    const pinned = inferLayout(items, 800, 600, { pinnedRows: [['a', 'b', 'c']] })

    expect(base.occupancy.length).toBeGreaterThan(1)
    expect(pinned.occupancy).toHaveLength(1)
    expect(pinned.primary.type).toBe('flex')
    expect((pinned.primary.layout as FlexLayout).direction).toBe('row')
  })

  it('pins items into the same inferred column', () => {
    const items: Item[] = [
      { id: 'a', x: 0, y: 0, width: 80, height: 80 },
      { id: 'b', x: 110, y: 100, width: 80, height: 80 },
      { id: 'c', x: 220, y: 200, width: 80, height: 80 },
    ]

    const base = inferLayout(items, 800, 600)
    const pinned = inferLayout(items, 800, 600, { pinnedCols: [['a', 'b', 'c']] })

    expect(base.occupancy[0].length).toBeGreaterThan(1)
    expect(pinned.occupancy[0]).toHaveLength(1)
    expect(pinned.primary.type).toBe('flex')
    expect((pinned.primary.layout as FlexLayout).direction).toBe('column')
  })
})
