import { describe, expect, it } from 'vitest'
import type { Item } from '../../types'
import { applySoftSnap } from '../snapping'

function makeItem(id: string, x: number, y: number, width = 80, height = 80): Item {
  return { id, x, y, width, height }
}

describe('applySoftSnap', () => {
  it('snaps to nearby relational alignment lines before the coarse grid', () => {
    const result = applySoftSnap(
      { x: 96, y: 103, width: 80, height: 80 },
      [makeItem('a', 100, 220)],
      { enableCoarseGrid: true },
    )

    expect(result.x).toBe(100)
    expect(result.guides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'line', axis: 'x', position: 100, source: 'edge' }),
      ]),
    )
  })

  it('preserves an emerging row gap when the dragged item is near the repeated spacing', () => {
    const result = applySoftSnap(
      { x: 237, y: 2, width: 80, height: 80 },
      [
        makeItem('a', 0, 0),
        makeItem('b', 120, 0),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(240)
    expect(result.guides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'gap', axis: 'x', label: 'gap 40' }),
      ]),
    )
  })

  it('falls back to the coarse canvas grid when no relational snap exists', () => {
    const result = applySoftSnap(
      { x: 43, y: 58, width: 80, height: 80 },
      [],
      { enableCoarseGrid: true },
    )

    expect(result.x).toBe(40)
    expect(result.y).toBe(60)
    expect(result.guides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'line', axis: 'x', source: 'grid' }),
        expect.objectContaining({ kind: 'line', axis: 'y', source: 'grid' }),
      ]),
    )
  })

  it('uses structure quality only to break ties between nearby geometric snaps', () => {
    const result = applySoftSnap(
      { x: 238, y: 102, width: 80, height: 80 },
      [
        makeItem('isolated', 500, 101, 80, 20),
        makeItem('row-a', 0, 83, 80, 120),
        makeItem('row-b', 120, 83, 80, 120),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(240)
    expect(result.y).toBe(103)
    expect(result.suggestion).toEqual({
      kind: 'flex-row',
      label: 'aligns into a flex row',
    })
  })

  it('surfaces a grid-strengthening suggestion when both axes align', () => {
    const result = applySoftSnap(
      { x: 92, y: 88, width: 80, height: 80 },
      [
        makeItem('top', 90, 0),
        makeItem('left', 0, 90),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(90)
    expect(result.y).toBe(90)
    expect(result.suggestion).toEqual({
      kind: 'grid',
      label: 'strengthens grid structure',
    })
  })

  it('emits ghost rows, ghost columns, and a promote-to-grid action for a single missing cell', () => {
    const result = applySoftSnap(
      { id: 'drag', x: 92, y: 92, width: 80, height: 80 },
      [
        makeItem('a', 0, 0),
        makeItem('b', 90, 0),
        makeItem('c', 0, 90),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(90)
    expect(result.y).toBe(90)
    expect(result.guides).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'line', axis: 'x', source: 'ghost' }),
        expect.objectContaining({ kind: 'line', axis: 'y', source: 'ghost' }),
        expect.objectContaining({ kind: 'target', x: 90, y: 90 }),
      ]),
    )
    expect(result.suggestion).toEqual({
      kind: 'promote-grid',
      label: 'Promote to grid',
      pattern: 'grid',
      action: {
        type: 'move-item',
        itemId: 'drag',
        x: 90,
        y: 90,
      },
    })
  })

  it('does not surface composition guides when the missing cell target is too far away', () => {
    const result = applySoftSnap(
      { id: 'drag', x: 140, y: 140, width: 80, height: 80 },
      [
        makeItem('a', 0, 0),
        makeItem('b', 90, 0),
        makeItem('c', 0, 90),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(140)
    expect(result.y).toBe(140)
    expect(result.guides).toEqual([])
    expect(result.suggestion).toBeUndefined()
  })

  it('completes a plus pattern with ghost track guides', () => {
    const result = applySoftSnap(
      { id: 'drag', x: 88, y: 88, width: 80, height: 80 },
      [
        makeItem('top', 90, 0),
        makeItem('left', 0, 90),
        makeItem('right', 180, 90),
        makeItem('bottom', 90, 180),
      ],
      { enableCoarseGrid: false },
    )

    expect(result.x).toBe(90)
    expect(result.y).toBe(90)
    expect(result.guides.filter((guide) => guide.kind === 'line' && guide.source === 'ghost')).toHaveLength(6)
    expect(result.suggestion).toEqual({
      kind: 'grid',
      label: 'completes plus pattern',
      pattern: 'plus',
    })
  })
})
