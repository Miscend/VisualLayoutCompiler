import React, { useRef, useState, useLayoutEffect } from 'react'
import { useCanvasStore } from './useCanvasStore'
import { DraggableItem } from './DraggableItem'
import { BreakpointBar } from './BreakpointBar'
import { ItemOverlay } from './ItemOverlay'
import type { InferenceResult } from '../types'
import type { SnapGuide, SnapSuggestion } from './snapping'

const PRESETS = [
  { label: 'Phone', w: 375, h: 667 },
  { label: 'Tablet', w: 768, h: 1024 },
  { label: 'Desktop', w: 1280, h: 800 },
  { label: 'Wide', w: 1920, h: 1080 },
] as const

type Props = { result: InferenceResult | null }

export function Canvas({ result }: Props) {
  const {
    items,
    canvasWidth,
    canvasHeight,
    breakpoints,
    selectedId,
    snapGuides,
    snapSuggestion,
    addItem,
    setSelected,
    setCanvasSize,
    clearSnapFeedback,
    updateItem,
  } =
    useCanvasStore()

  // Measure available width for the breakpoint bar
  const wrapRef = useRef<HTMLDivElement>(null)
  const [barWidth, setBarWidth] = useState(600)
  useLayoutEffect(() => {
    if (wrapRef.current) setBarWidth(wrapRef.current.offsetWidth)
  })

  // ── Resize handle refs ────────────────────────────────────────────────────
  type ResizeDrag = { startX: number; startY: number; startW: number; startH: number }
  const dragRef = useRef<ResizeDrag | null>(null)
  type Edge = 'right' | 'bottom' | 'corner'

  const startResize = (e: React.PointerEvent, edge: Edge) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, startW: canvasWidth, startH: canvasHeight }
    ;(e.currentTarget as HTMLElement).dataset.edge = edge
  }

  const onResizeMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    const { startX, startY, startW, startH } = dragRef.current
    const edge = (e.currentTarget as HTMLElement).dataset.edge as Edge
    const dx = e.clientX - startX
    const dy = e.clientY - startY
    const newW = edge !== 'bottom' ? Math.max(300, startW + dx) : canvasWidth
    const newH = edge !== 'right' ? Math.max(200, startH + dy) : canvasHeight
    setCanvasSize(newW, newH)
  }

  const onResizeUp = () => { dragRef.current = null }

  // ── Canvas interaction ────────────────────────────────────────────────────
  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const rect = e.currentTarget.getBoundingClientRect()
    addItem(Math.max(0, e.clientX - rect.left - 40), Math.max(0, e.clientY - rect.top - 40))
  }

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      setSelected(null)
      clearSnapFeedback()
    }
  }

  const handleStyle = (cursor: string): React.CSSProperties => ({
    background: '#e2e8f0',
    cursor,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  })

  return (
    <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      {/* ── Preset / rotation toolbar ───────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            data-testid={`preset-${p.label.toLowerCase()}`}
            onClick={() => setCanvasSize(p.w, p.h)}
            style={presetBtn(canvasWidth === p.w && canvasHeight === p.h)}
          >
            {p.label}
            <span style={{ color: '#94a3b8', marginLeft: 4 }}>{p.w}</span>
          </button>
        ))}
        <button
          title="Swap width ↔ height"
          onClick={() => setCanvasSize(canvasHeight, canvasWidth)}
          style={presetBtn(false)}
        >
          ⟳ Rotate
        </button>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: '#94a3b8', alignSelf: 'center' }}>
          {canvasWidth} × {canvasHeight}
        </span>
      </div>

      {/* ── Canvas + handles (CSS grid) ─────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `${canvasWidth}px 8px`,
          gridTemplateRows: `${canvasHeight}px 8px`,
        }}
      >
        {/* Canvas */}
        <div
          data-testid="canvas"
          data-canvas-width={canvasWidth}
          data-canvas-height={canvasHeight}
          style={{
            width: canvasWidth,
            height: canvasHeight,
            position: 'relative',
            border: '1px solid #cbd5e1',
            borderRadius: '8px 0 0 0',
            background: '#ffffff',
            overflow: 'hidden',
          }}
          onDoubleClick={handleDoubleClick}
          onClick={handleClick}
        >
          {/* Grid overlay */}
          <svg
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.3 }}
            width={canvasWidth}
            height={canvasHeight}
          >
            {Array.from({ length: Math.floor(canvasWidth / 20) }, (_, i) => (
              <line key={`v${i}`} x1={(i + 1) * 20} y1={0} x2={(i + 1) * 20} y2={canvasHeight} stroke="#e2e8f0" strokeWidth={1} />
            ))}
            {Array.from({ length: Math.floor(canvasHeight / 20) }, (_, i) => (
              <line key={`h${i}`} x1={0} y1={(i + 1) * 20} x2={canvasWidth} y2={(i + 1) * 20} stroke="#e2e8f0" strokeWidth={1} />
            ))}
          </svg>

          {items.map((item) => <DraggableItem key={item.id} item={item} />)}

          <SnapGuideOverlay guides={snapGuides} canvasWidth={canvasWidth} canvasHeight={canvasHeight} />
          <SnapSuggestionOverlay
            suggestion={snapSuggestion}
            onApply={() => {
              if (snapSuggestion?.action?.type !== 'move-item' || !snapSuggestion.action.itemId) return
              updateItem(snapSuggestion.action.itemId, {
                x: snapSuggestion.action.x,
                y: snapSuggestion.action.y,
              })
              clearSnapFeedback()
            }}
            onDismiss={clearSnapFeedback}
          />

          {/* Item override overlay for selected item */}
          {selectedId && result && (() => {
            const selectedItem = items.find((it) => it.id === selectedId)
            return selectedItem ? <ItemOverlay item={selectedItem} result={result} /> : null
          })()}

          {items.length === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 14, pointerEvents: 'none' }}>
              Double-click to place items
            </div>
          )}
        </div>

        {/* Right handle */}
        <div
          style={{ ...handleStyle('ew-resize'), height: canvasHeight, borderRadius: '0 4px 0 0' }}
          onPointerDown={(e) => startResize(e, 'right')}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
        >
          <div style={{ width: 2, height: 24, background: '#94a3b8', borderRadius: 1 }} />
        </div>

        {/* Bottom handle */}
        <div
          style={{ ...handleStyle('ns-resize'), width: canvasWidth, borderRadius: '0 0 4px 0' }}
          onPointerDown={(e) => startResize(e, 'bottom')}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
        >
          <div style={{ height: 2, width: 24, background: '#94a3b8', borderRadius: 1 }} />
        </div>

        {/* Corner handle */}
        <div
          style={{ ...handleStyle('nwse-resize'), width: 8, height: 8, borderRadius: '0 0 4px 0' }}
          onPointerDown={(e) => startResize(e, 'corner')}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
        />
      </div>

      {/* ── Breakpoint ruler ────────────────────────────────────────────────── */}
      <BreakpointBar breakpoints={breakpoints} canvasWidth={canvasWidth} barWidth={barWidth} />
    </div>
  )
}

function SnapSuggestionOverlay({
  suggestion,
  onApply,
  onDismiss,
}: {
  suggestion?: SnapSuggestion
  onApply: () => void
  onDismiss: () => void
}) {
  if (!suggestion) return null

  const palette = suggestion.kind === 'grid' || suggestion.kind === 'promote-grid'
    ? { bg: '#dbeafe', fg: '#1d4ed8', border: '#93c5fd' }
    : { bg: '#dcfce7', fg: '#166534', border: '#86efac' }
  const actionable = suggestion.kind === 'promote-grid' && suggestion.action?.type === 'move-item'

  return (
    <div
      data-testid="snap-suggestion"
      style={{
        position: 'absolute',
        left: 12,
        bottom: 12,
        padding: actionable ? '8px 10px' : '6px 10px',
        borderRadius: actionable ? 14 : 999,
        fontSize: 11,
        fontWeight: 700,
        background: palette.bg,
        color: palette.fg,
        border: `1px solid ${palette.border}`,
        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)',
        pointerEvents: 'auto',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <span>{suggestion.label}</span>
      {actionable && (
        <button
          data-testid="snap-suggestion-apply"
          onClick={(e) => {
            e.stopPropagation()
            onApply()
          }}
          style={{
            border: `1px solid ${palette.border}`,
            background: '#fff',
            color: palette.fg,
            borderRadius: 999,
            padding: '3px 8px',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          Apply
        </button>
      )}
      <button
        aria-label="Dismiss snap suggestion"
        onClick={(e) => {
          e.stopPropagation()
          onDismiss()
        }}
        style={{
          border: 'none',
          background: 'transparent',
          color: palette.fg,
          cursor: 'pointer',
          fontSize: 12,
          lineHeight: 1,
          padding: 0,
        }}
      >
        ×
      </button>
    </div>
  )
}

function SnapGuideOverlay({
  guides,
  canvasWidth,
  canvasHeight,
}: {
  guides: SnapGuide[]
  canvasWidth: number
  canvasHeight: number
}) {
  if (guides.length === 0) return null

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <svg width={canvasWidth} height={canvasHeight} style={{ position: 'absolute', inset: 0 }}>
        {guides.map((guide, index) => {
          if (guide.kind === 'line') {
            const stroke = guide.source === 'grid'
              ? '#94a3b8'
              : guide.source === 'ghost'
                ? '#60a5fa'
              : guide.source === 'center'
                ? '#06b6d4'
                : '#2563eb'

            return guide.axis === 'x'
              ? (
                  <line
                    key={`line-${index}`}
                    x1={guide.position}
                    y1={0}
                    x2={guide.position}
                    y2={canvasHeight}
                    stroke={stroke}
                    strokeDasharray={guide.source === 'grid' || guide.source === 'ghost' ? '4 4' : '6 4'}
                    strokeWidth={1.5}
                    opacity={0.9}
                  />
                )
              : (
                  <line
                    key={`line-${index}`}
                    x1={0}
                    y1={guide.position}
                    x2={canvasWidth}
                    y2={guide.position}
                    stroke={stroke}
                    strokeDasharray={guide.source === 'grid' || guide.source === 'ghost' ? '4 4' : '6 4'}
                    strokeWidth={1.5}
                    opacity={0.9}
                  />
                )
          }

          if (guide.kind === 'target') {
            return (
              <rect
                key={`target-${index}`}
                x={guide.x}
                y={guide.y}
                width={guide.width}
                height={guide.height}
                rx={6}
                fill="rgba(37, 99, 235, 0.08)"
                stroke="#2563eb"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            )
          }

          return guide.axis === 'x'
            ? (
                <line
                  key={`gap-${index}`}
                  x1={guide.start}
                  y1={guide.crossPosition}
                  x2={guide.end}
                  y2={guide.crossPosition}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  opacity={0.95}
                />
              )
            : (
                <line
                  key={`gap-${index}`}
                  x1={guide.crossPosition}
                  y1={guide.start}
                  x2={guide.crossPosition}
                  y2={guide.end}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  opacity={0.95}
                />
              )
        })}
      </svg>

      {guides.map((guide, index) => {
        const labelStyle: React.CSSProperties = {
          position: 'absolute',
          padding: '2px 6px',
          borderRadius: 999,
          fontSize: 10,
          fontWeight: 600,
          background: guide.kind === 'gap' ? '#fef3c7' : guide.kind === 'target' ? '#dbeafe' : guide.source === 'ghost' ? '#eff6ff' : '#dbeafe',
          color: guide.kind === 'gap' ? '#92400e' : '#1d4ed8',
          border: `1px solid ${guide.kind === 'gap' ? '#fbbf24' : '#93c5fd'}`,
          whiteSpace: 'nowrap',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.08)',
        }

        if (guide.kind === 'line') {
          const left = guide.axis === 'x'
            ? Math.min(Math.max(guide.position + 6, 6), canvasWidth - 64)
            : 6
          const top = guide.axis === 'x'
            ? 6
            : Math.min(Math.max(guide.position + 6, 6), canvasHeight - 24)

          return (
            <div key={`label-${index}`} style={{ ...labelStyle, left, top }}>
              {guide.label}
            </div>
          )
        }

        if (guide.kind === 'target') {
          return (
            <div
              key={`label-${index}`}
              style={{
                ...labelStyle,
                left: Math.min(Math.max(guide.x + 6, 6), canvasWidth - 96),
                top: Math.min(Math.max(guide.y - 22, 6), canvasHeight - 24),
              }}
            >
              {guide.label}
            </div>
          )
        }

        const midpoint = (guide.start + guide.end) / 2
        const left = guide.axis === 'x'
          ? Math.min(Math.max(midpoint - 24, 6), canvasWidth - 64)
          : Math.min(Math.max(guide.crossPosition + 8, 6), canvasWidth - 64)
        const top = guide.axis === 'x'
          ? Math.min(Math.max(guide.crossPosition + 8, 6), canvasHeight - 24)
          : Math.min(Math.max(midpoint - 10, 6), canvasHeight - 24)

        return (
          <div key={`label-${index}`} style={{ ...labelStyle, left, top }}>
            {guide.label}
          </div>
        )
      })}
    </div>
  )
}

function presetBtn(active: boolean): React.CSSProperties {
  return {
    padding: '4px 10px',
    fontSize: 11,
    border: `1px solid ${active ? '#2563eb' : '#e2e8f0'}`,
    borderRadius: 4,
    background: active ? '#eff6ff' : '#fff',
    color: active ? '#1d4ed8' : '#475569',
    cursor: 'pointer',
    fontWeight: active ? 600 : 400,
  }
}
