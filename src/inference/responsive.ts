import type { BreakpointSnapshot } from '../types'

/**
 * Pure function: breakpoint list → responsive CSS with media queries.
 * Mobile-first: narrowest breakpoint is base CSS, wider ones get @media wrappers.
 */
export function generateResponsiveCSS(snapshots: BreakpointSnapshot[]): string {
  if (snapshots.length === 0) return ''

  const sorted = [...snapshots].sort((a, b) => a.width - b.width)

  let css = `/* Base styles — ${sorted[0].width}px (${sorted[0].orientation}) */\n`
  css += sorted[0].result.primary.css

  for (let i = 1; i < sorted.length; i++) {
    const bp = sorted[i]
    const label = `${bp.width}px (${bp.orientation})`
    css += `\n\n/* ${label} */\n`
    css += `@media (min-width: ${bp.width}px) {\n`
    const indented = bp.result.primary.css
      .split('\n')
      .map((line) => (line.trim() === '' ? '' : `  ${line}`))
      .join('\n')
    css += indented
    css += '\n}'
  }

  return css
}

/** Structural key for diffing — detects layout changes that warrant a breakpoint. */
export function layoutKey(snapshot: Pick<BreakpointSnapshot, 'result'>): string {
  const { primary } = snapshot.result
  if (primary.layout.type === 'grid') {
    const family = primary.debug?.canonicalization?.templateFamily ?? 'literal'
    return `grid:${primary.layout.columns.length}x${primary.layout.rows.length}:${family}`
  }
  const flex = primary.layout
  return `flex:${flex.direction}:${flex.wrap}`
}
