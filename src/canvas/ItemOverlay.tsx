import type { InferenceResult, Item, GridLayout, JustifyContent } from '../types'
import { useCanvasStore } from './useCanvasStore'

type Props = {
  item: Item
  result: InferenceResult
}

const JUSTIFY_OPTIONS: JustifyContent[] = [
  'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly',
]

export function ItemOverlay({ item, result }: Props) {
  const { userConstraints, setConstraint, clearConstraints } = useCanvasStore()

  const isGrid = result.primary.layout.type === 'grid'
  const gridLayout = isGrid ? (result.primary.layout as GridLayout) : null

  // Inferred placement for this item
  const placement = gridLayout?.placements.find((p) => p.itemId === item.id)
  const inferredCols = placement ? placement.colEnd - placement.colStart : 1
  const inferredRows = placement ? placement.rowEnd - placement.rowStart : 1

  // Active overrides (pinned values)
  const pinnedSpan = userConstraints.spans?.[item.id]
  const colSpan = pinnedSpan?.cols ?? inferredCols
  const rowSpan = pinnedSpan?.rows ?? inferredRows

  const setSpan = (cols: number, rows: number) => {
    setConstraint({
      spans: { ...userConstraints.spans, [item.id]: { cols: Math.max(1, cols), rows: Math.max(1, rows) } },
    })
  }

  const clearSpan = () => {
    const next = { ...userConstraints.spans }
    delete next[item.id]
    setConstraint({ spans: next })
  }

  const activeJustify = userConstraints.justifyContent

  const hasAnyOverride =
    pinnedSpan != null ||
    userConstraints.forceType != null ||
    userConstraints.canonicalization != null ||
    userConstraints.justifyContent != null ||
    (userConstraints.sizing && Object.keys(userConstraints.sizing).length > 0)

  return (
    <div
      style={{
        position: 'absolute',
        left: item.x,
        top: item.y + item.height + 10,
        zIndex: 50,
        background: '#1e293b',
        color: '#f1f5f9',
        borderRadius: 8,
        padding: '10px 12px',
        fontSize: 11,
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        minWidth: 200,
        maxWidth: 280,
        pointerEvents: 'auto',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div style={{ marginBottom: 8, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1, fontSize: 10 }}>
        {item.id} · {isGrid ? 'Grid item' : 'Flex item'}
      </div>

      {/* Grid span controls */}
      {isGrid && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ marginBottom: 4, color: '#94a3b8' }}>
            Column span{pinnedSpan?.cols != null ? ' (pinned)' : ''}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                onClick={() => setSpan(n, rowSpan)}
                style={spanBtn(colSpan === n)}
              >
                {n}
              </button>
            ))}
          </div>

          <div style={{ marginBottom: 4, marginTop: 8, color: '#94a3b8' }}>
            Row span{pinnedSpan?.rows != null ? ' (pinned)' : ''}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                onClick={() => setSpan(colSpan, n)}
                style={spanBtn(rowSpan === n)}
              >
                {n}
              </button>
            ))}
          </div>

          {pinnedSpan && (
            <button onClick={clearSpan} style={clearBtn}>
              ↺ Reset span
            </button>
          )}
        </div>
      )}

      {/* Flex justify-content controls */}
      {!isGrid && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ marginBottom: 4, color: '#94a3b8' }}>
            justify-content{activeJustify ? ' (pinned)' : ''}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {JUSTIFY_OPTIONS.map((v) => (
              <button
                key={v}
                onClick={() => setConstraint({ justifyContent: v })}
                style={spanBtn(activeJustify === v || (!activeJustify && result.primary.layout.type === 'flex' && (result.primary.layout as import('../types').FlexLayout).justifyContent === v))}
              >
                {v.replace('flex-', '').replace('space-', 'sp-')}
              </button>
            ))}
          </div>
          {activeJustify && (
            <button
              onClick={() => setConstraint({ justifyContent: undefined })}
              style={clearBtn}
            >
              ↺ Reset justify
            </button>
          )}
        </div>
      )}

      {/* Global reset */}
      {hasAnyOverride && (
        <div style={{ borderTop: '1px solid #334155', paddingTop: 8, marginTop: 4 }}>
          <button onClick={clearConstraints} style={{ ...clearBtn, color: '#f87171' }}>
            ✕ Clear all overrides
          </button>
        </div>
      )}
    </div>
  )
}

function spanBtn(active: boolean): React.CSSProperties {
  return {
    padding: '3px 8px',
    border: `1px solid ${active ? '#60a5fa' : '#334155'}`,
    borderRadius: 4,
    background: active ? '#1d4ed8' : '#0f172a',
    color: active ? '#fff' : '#94a3b8',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: active ? 700 : 400,
  }
}

const clearBtn: React.CSSProperties = {
  marginTop: 6,
  padding: '3px 8px',
  border: 'none',
  background: 'none',
  color: '#60a5fa',
  cursor: 'pointer',
  fontSize: 11,
  display: 'block',
}
