import type { FlexLayout, GridLayout, ItemPlacement, TrackDef } from '../types'

/**
 * Pure CSS emitter: Layout AST → CSS string.
 * No layout logic here — only formatting.
 */
export function emitCSS(layout: GridLayout | FlexLayout): string {
  if (layout.type === 'grid') return emitGrid(layout)
  return emitFlex(layout)
}

// ─── Grid emitter ─────────────────────────────────────────────────────────────

function emitGrid(layout: GridLayout): string {
  const cols = formatTracks(layout.columns)
  const rows = formatTracks(layout.rows)

  const gapLine =
    layout.gapX === layout.gapY
      ? `gap: ${layout.gapX}px;`
      : `column-gap: ${layout.gapX}px;\n  row-gap: ${layout.gapY}px;`

  const container = [
    '.container {',
    '  display: grid;',
    `  grid-template-columns: ${cols};`,
    `  grid-template-rows: ${rows};`,
    `  ${gapLine}`,
    '}',
  ].join('\n')

  // Determine if the grid is dense (all cells filled)
  const numCols = layout.columns.length
  const numRows = layout.rows.length
  const totalCells = numCols * numRows
  const filledCells = layout.placements.length // rough approximation

  // Emit per-item placement only for sparse grids or spanning items
  const itemRules = layout.placements
    .filter((p) => {
      const colSpan = p.colEnd - p.colStart
      const rowSpan = p.rowEnd - p.rowStart
      const needsExplicit = colSpan > 1 || rowSpan > 1 || filledCells < totalCells
      return needsExplicit
    })
    .map((p) => formatPlacement(p))
    .join('\n')

  return itemRules ? `${container}\n\n${itemRules}` : container
}

function formatTracks(tracks: TrackDef[]): string {
  if (tracks.length === 0) return 'auto'

  // Check if all tracks are the same
  const first = tracks[0]
  const allSame = tracks.every((t) => t.size === first.size && t.unit === first.unit)

  if (allSame && tracks.length > 1) {
    return `repeat(${tracks.length}, ${formatTrack(first)})`
  }

  return tracks.map(formatTrack).join(' ')
}

function formatTrack(track: TrackDef): string {
  if (track.unit === 'fr') return `${track.size}fr`
  if (track.unit === 'auto') return 'auto'
  return `${track.size}px`
}

function formatPlacement(p: ItemPlacement): string {
  const colSpan = p.colEnd - p.colStart
  const rowSpan = p.rowEnd - p.rowStart
  const colVal = colSpan === 1 ? `${p.colStart}` : `${p.colStart} / span ${colSpan}`
  const rowVal = rowSpan === 1 ? `${p.rowStart}` : `${p.rowStart} / span ${rowSpan}`

  const lines: string[] = [`.item-${p.itemId} {`]
  if (colSpan > 1 || p.colStart > 1) lines.push(`  grid-column: ${colVal};`)
  if (rowSpan > 1 || p.rowStart > 1) lines.push(`  grid-row: ${rowVal};`)
  lines.push('}')

  return lines.join('\n')
}

// ─── Flex emitter ─────────────────────────────────────────────────────────────

function emitFlex(layout: FlexLayout): string {
  const lines: string[] = ['display: flex;']

  if (layout.direction !== 'row') {
    lines.push(`flex-direction: ${layout.direction};`)
  }

  if (layout.wrap !== 'nowrap') {
    lines.push(`flex-wrap: ${layout.wrap};`)
  }

  lines.push(`justify-content: ${layout.justifyContent};`)
  lines.push(`align-items: ${layout.alignItems};`)

  if (layout.gapMain !== undefined && layout.gapCross !== undefined) {
    if (layout.gapMain === layout.gapCross) {
      lines.push(`gap: ${layout.gapMain}px;`)
    } else {
      if (layout.direction === 'row') {
        lines.push(`column-gap: ${layout.gapMain}px;`)
        lines.push(`row-gap: ${layout.gapCross}px;`)
      } else {
        lines.push(`row-gap: ${layout.gapMain}px;`)
        lines.push(`column-gap: ${layout.gapCross}px;`)
      }
    }
  } else if (layout.gapMain !== undefined) {
    const prop = layout.direction === 'row' ? 'column-gap' : 'row-gap'
    lines.push(`${prop}: ${layout.gapMain}px;`)
  }

  const container = ['.container {', ...lines.map((l) => `  ${l}`), '}'].join('\n')

  // Item sizing (only if non-uniform)
  const itemRules =
    layout.itemSizing
      ?.map((s) => {
        const props: string[] = []
        if (s.flexBasis !== undefined && s.flexBasis !== 'auto') {
          props.push(`  flex-basis: ${s.flexBasis}px;`)
        }
        if (s.flexGrow !== undefined) props.push(`  flex-grow: ${s.flexGrow};`)
        if (props.length === 0) return ''
        return [`.item-${s.itemId} {`, ...props, '}'].join('\n')
      })
      .filter(Boolean)
      .join('\n') ?? ''

  return itemRules ? `${container}\n\n${itemRules}` : container
}
