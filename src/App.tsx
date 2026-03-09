import { useMemo, useEffect, useRef } from 'react'
import { Canvas } from './canvas/Canvas'
import { useCanvasStore } from './canvas/useCanvasStore'
import { OutputPanel } from './output/OutputPanel'
import { inferLayout } from './inference/index'
import { layoutKey } from './inference/responsive'
import type { Orientation } from './types'

function getOrientation(w: number, h: number): Orientation {
  if (w > h * 1.2) return 'landscape'
  if (h > w * 1.2) return 'portrait'
  return 'square'
}

export default function App() {
  const { items, canvasWidth, canvasHeight, userConstraints, breakpoints, captureBreakpoint } =
    useCanvasStore()

  const inferenceResult = useMemo(
    () =>
      items.length > 0
        ? inferLayout(items, canvasWidth, canvasHeight, userConstraints)
        : null,
    [items, canvasWidth, canvasHeight, userConstraints],
  )

  // Keep a ref so the size-change effect can read the latest result without being
  // in its dependency array (we only want to fire when the viewport changes).
  const resultRef = useRef(inferenceResult)
  resultRef.current = inferenceResult

  const breakpointsRef = useRef(breakpoints)
  breakpointsRef.current = breakpoints

  // Auto-capture a breakpoint whenever the canvas dimensions change and either
  // the layout structure OR orientation differs from the last snapshot.
  useEffect(() => {
    const result = resultRef.current
    if (!result) return

    const orientation = getOrientation(canvasWidth, canvasHeight)
    const snapshot = { width: canvasWidth, height: canvasHeight, orientation, result, capturedManually: false }
    const key = layoutKey(snapshot)

    const bps = breakpointsRef.current
    const last = bps.length > 0 ? bps[bps.length - 1] : null
    const lastKey = last ? layoutKey(last) : null
    const orientationChanged = last ? last.orientation !== orientation : true

    if (key !== lastKey || orientationChanged) {
      captureBreakpoint(snapshot)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasWidth, canvasHeight])

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* Header */}
      <header
        style={{
          padding: '12px 20px',
          background: '#1e293b',
          color: '#f1f5f9',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexShrink: 0,
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 15 }}>VisualCompiler</span>
        <span style={{ color: '#64748b', fontSize: 13 }}>
          Double-click canvas to place items · Drag to move with soft snap · Hold Alt to bypass · Drag corners to resize
        </span>
      </header>

      {/* Main layout */}
      <div style={{ display: 'flex', flex: 1, gap: 16, padding: 16, overflow: 'hidden' }}>
        {/* Canvas area */}
        <div style={{ flex: 1, overflow: 'auto', minWidth: 0 }}>
          <Canvas result={inferenceResult} />
        </div>

        {/* Output panel */}
        <OutputPanel result={inferenceResult} items={items} breakpoints={breakpoints} onCaptureBreakpoint={() => {
          const result = resultRef.current
          if (!result) return
          const orientation = getOrientation(canvasWidth, canvasHeight)
          captureBreakpoint({ width: canvasWidth, height: canvasHeight, orientation, result, capturedManually: true })
        }} />
      </div>

      {/* Hidden div for Playwright test access */}
      <div
        data-testid="inference-output"
        data-result={JSON.stringify(inferenceResult ?? {})}
        style={{ display: 'none' }}
      />
    </div>
  )
}
