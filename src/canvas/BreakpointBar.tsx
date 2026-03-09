import type { BreakpointSnapshot } from '../types'
import { useCanvasStore } from './useCanvasStore'

const MIN_W = 300
const MAX_W = 1920

type Props = {
  breakpoints: BreakpointSnapshot[]
  canvasWidth: number
  barWidth: number
}

export function BreakpointBar({ breakpoints, canvasWidth, barWidth }: Props) {
  const { setCanvasSize, removeBreakpoint } = useCanvasStore()

  const toX = (w: number) => ((w - MIN_W) / (MAX_W - MIN_W)) * barWidth

  const currentX = Math.round(toX(canvasWidth))

  return (
    <div
      style={{
        position: 'relative',
        height: 32,
        background: '#f1f5f9',
        borderRadius: 4,
        border: '1px solid #e2e8f0',
        overflow: 'visible',
        marginTop: 6,
      }}
    >
      {/* Ruler ticks */}
      {[375, 768, 1024, 1280, 1440, 1920].map((w) => {
        const x = toX(w)
        if (x < 0 || x > barWidth) return null
        return (
          <div
            key={w}
            style={{
              position: 'absolute',
              left: x,
              top: 0,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              pointerEvents: 'none',
            }}
          >
            <div style={{ width: 1, height: 8, background: '#cbd5e1' }} />
            <span style={{ fontSize: 9, color: '#94a3b8', marginTop: 1, whiteSpace: 'nowrap' }}>
              {w}
            </span>
          </div>
        )
      })}

      {/* Current viewport line */}
      <div
        style={{
          position: 'absolute',
          left: currentX,
          top: 0,
          width: 2,
          height: '100%',
          background: '#2563eb',
          opacity: 0.5,
          pointerEvents: 'none',
        }}
      />

      {/* Captured breakpoint markers */}
      {breakpoints.map((bp) => {
        const x = toX(bp.width)
        const yOffset = bp.orientation === 'portrait' ? 6 : bp.orientation === 'landscape' ? -6 : 0
        return (
          <div
            key={`${bp.width}-${bp.orientation}`}
            title={`${bp.width}px (${bp.orientation}) — click to jump, right-click to remove`}
            onClick={() => setCanvasSize(bp.width, bp.height)}
            onContextMenu={(e) => {
              e.preventDefault()
              removeBreakpoint(bp.width, bp.orientation)
            }}
            style={{
              position: 'absolute',
              left: x - 6,
              top: `calc(50% + ${yOffset}px)`,
              transform: 'translateY(-50%)',
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: bp.capturedManually ? '#7c3aed' : '#2563eb',
              border: '2px solid #fff',
              cursor: 'pointer',
              boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
              zIndex: 1,
            }}
          />
        )
      })}
    </div>
  )
}
