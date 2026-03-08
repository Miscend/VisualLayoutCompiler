import type { GridLayout, FlexLayout, LayoutCandidate, Item } from '../types'

type Props = {
  candidate: LayoutCandidate
  items: Item[]
  intrinsic?: boolean
}

// Palette of pastel colors for item boxes
const COLORS = [
  '#bfdbfe', '#bbf7d0', '#fde68a', '#fecaca', '#ddd6fe',
  '#fed7aa', '#cffafe', '#d1fae5', '#fce7f3', '#e0e7ff',
]

function colorForId(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) & 0xffff
  return COLORS[hash % COLORS.length]
}

// Convert TrackDef[] to CSS string
function tracksToCSS(tracks: { size: number; unit: string }[]): string {
  if (tracks.length === 0) return 'auto'
  const first = tracks[0]
  const allSame = tracks.every((t) => t.size === first.size && t.unit === first.unit)
  const fmt = (t: { size: number; unit: string }) =>
    t.unit === 'fr' ? `${t.size}fr` : t.unit === 'auto' ? 'auto' : `${t.size}px`
  if (allSame && tracks.length > 1) return `repeat(${tracks.length}, ${fmt(first)})`
  return tracks.map(fmt).join(' ')
}

export function LivePreview({ candidate, items, intrinsic = false }: Props) {
  const { layout } = candidate

  if (layout.type === 'grid') {
    return <GridPreview layout={layout} items={items} intrinsic={intrinsic} />
  }
  return <FlexPreview layout={layout} items={items} intrinsic={intrinsic} />
}

// ─── Grid Preview ─────────────────────────────────────────────────────────────

function GridPreview({ layout, items, intrinsic }: { layout: GridLayout; items: Item[]; intrinsic: boolean }) {
  const containerStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: tracksToCSS(layout.columns),
    gridTemplateRows: tracksToCSS(layout.rows),
    gap: layout.gapX === layout.gapY
      ? `${layout.gapX}px`
      : `${layout.gapY}px ${layout.gapX}px`,
    width: intrinsic ? 'fit-content' : '100%',
    minHeight: 40,
  }

  const placementMap = new Map(
    layout.placements.map((p) => [p.itemId, p]),
  )

  const numCols = layout.columns.length
  const numRows = layout.rows.length
  const totalCells = numCols * numRows
  const isDense = layout.placements.length >= totalCells

  return (
    <div style={containerStyle}>
      {items.map((item) => {
        const p = placementMap.get(item.id)
        const itemStyle: React.CSSProperties = {
          background: colorForId(item.id),
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 10,
          fontWeight: 600,
          color: '#374151',
          minHeight: isDense ? 40 : 56,
          padding: 4,
        }
        if (p) {
          const colSpan = p.colEnd - p.colStart
          const rowSpan = p.rowEnd - p.rowStart
          itemStyle.gridColumn = colSpan > 1 ? `${p.colStart} / span ${colSpan}` : String(p.colStart)
          itemStyle.gridRow = rowSpan > 1 ? `${p.rowStart} / span ${rowSpan}` : String(p.rowStart)
        }
        return (
          <div key={item.id} style={itemStyle}>
            {item.id}
          </div>
        )
      })}
    </div>
  )
}

// ─── Flex Preview ─────────────────────────────────────────────────────────────

function FlexPreview({ layout, items, intrinsic }: { layout: FlexLayout; items: Item[]; intrinsic: boolean }) {
  const containerStyle: React.CSSProperties = {
    display: intrinsic ? 'inline-flex' : 'flex',
    flexDirection: layout.direction,
    flexWrap: layout.wrap,
    justifyContent: layout.justifyContent,
    alignItems: layout.alignItems,
    width: intrinsic ? 'fit-content' : '100%',
    minHeight: 40,
  }

  if (layout.gapMain !== undefined && layout.gapCross !== undefined) {
    containerStyle.gap = layout.gapMain === layout.gapCross
      ? `${layout.gapMain}px`
      : layout.direction === 'row'
        ? `${layout.gapCross}px ${layout.gapMain}px`
        : `${layout.gapMain}px ${layout.gapCross}px`
  } else if (layout.gapMain !== undefined) {
    if (layout.direction === 'row') containerStyle.columnGap = `${layout.gapMain}px`
    else containerStyle.rowGap = `${layout.gapMain}px`
  }

  const sizingMap = new Map(
    (layout.itemSizing ?? []).map((s) => [s.itemId, s]),
  )

  return (
    <div style={containerStyle}>
      {items.map((item) => {
        const s = sizingMap.get(item.id)
        const itemStyle: React.CSSProperties = {
          background: colorForId(item.id),
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 10,
          fontWeight: 600,
          color: '#374151',
          minWidth: layout.direction === 'row' ? 36 : undefined,
          minHeight: layout.direction === 'column' ? 36 : 40,
          padding: '6px 10px',
          flexShrink: 0,
        }
        if (s?.flexBasis !== undefined && s.flexBasis !== 'auto') {
          itemStyle.flexBasis = `${s.flexBasis}px`
        }
        if (s?.flexGrow !== undefined) {
          itemStyle.flexGrow = s.flexGrow
        }
        return (
          <div key={item.id} style={itemStyle}>
            {item.id}
          </div>
        )
      })}
    </div>
  )
}
