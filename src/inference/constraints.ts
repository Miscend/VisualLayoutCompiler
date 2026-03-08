import type { Item, UserConstraints } from '../types'

type Axis = 'x' | 'y'

export function applyPinnedAxisConstraints(
  items: Item[],
  constraints?: Pick<UserConstraints, 'pinnedRows' | 'pinnedCols'>,
): Item[] {
  if (!constraints?.pinnedRows?.length && !constraints?.pinnedCols?.length) return items

  const rowPinned = applyPinnedGroups(items, constraints?.pinnedRows, 'y')
  return applyPinnedGroups(rowPinned, constraints?.pinnedCols, 'x')
}

function applyPinnedGroups(items: Item[], groups: string[][] | undefined, axis: Axis): Item[] {
  if (!groups || groups.length === 0) return items

  const idToIndex = new Map(items.map((item, index) => [item.id, index]))
  const parent = items.map((_, index) => index)

  const find = (index: number): number => {
    if (parent[index] !== index) parent[index] = find(parent[index])
    return parent[index]
  }

  const union = (left: number, right: number) => {
    const leftRoot = find(left)
    const rightRoot = find(right)
    if (leftRoot !== rightRoot) parent[rightRoot] = leftRoot
  }

  for (const group of groups) {
    const indices = group
      .map((itemId) => idToIndex.get(itemId))
      .filter((index): index is number => index !== undefined)
    if (indices.length < 2) continue
    const [first, ...rest] = indices
    for (const index of rest) union(first, index)
  }

  const representativeByRoot = new Map<number, number>()
  for (let index = 0; index < items.length; index++) {
    const root = find(index)
    const existing = representativeByRoot.get(root)
    if (existing !== undefined) continue

    const memberIndices = items
      .map((_, candidateIndex) => candidateIndex)
      .filter((candidateIndex) => find(candidateIndex) === root)

    if (memberIndices.length < 2) continue

    const coordinate = Math.round(
      memberIndices.reduce((sum, candidateIndex) => sum + items[candidateIndex][axis], 0) / memberIndices.length,
    )
    representativeByRoot.set(root, coordinate)
  }

  if (representativeByRoot.size === 0) return items

  return items.map((item, index) => {
    const coordinate = representativeByRoot.get(find(index))
    if (coordinate === undefined) return item
    return {
      ...item,
      [axis]: coordinate,
    }
  })
}
