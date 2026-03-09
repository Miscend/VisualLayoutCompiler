import React, { useRef } from 'react'
import type { Item } from '../types'
import { applySoftSnap } from './snapping'
import { useCanvasStore } from './useCanvasStore'

type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw' | 'move'

const HANDLE_CURSORS: Record<Handle, string> = {
  n: 'n-resize',
  ne: 'ne-resize',
  e: 'e-resize',
  se: 'se-resize',
  s: 's-resize',
  sw: 'sw-resize',
  w: 'w-resize',
  nw: 'nw-resize',
  move: 'move',
}

const MIN_SIZE = 20

function clampToCanvas(position: number, size: number, canvasSize: number): number {
  return Math.max(0, Math.min(canvasSize - size, position))
}

type Props = {
  item: Item
}

export function DraggableItem({ item }: Props) {
  const {
    items,
    canvasWidth,
    canvasHeight,
    updateItem,
    setSelected,
    selectedId,
    removeItem,
    setSnapGuides,
    setSnapSuggestion,
    clearSnapGuides,
    clearSnapSuggestion,
    snapSuggestion,
  } = useCanvasStore()
  const isSelected = selectedId === item.id

  const dragRef = useRef<{
    startX: number
    startY: number
    startItem: Item
    handle: Handle
  } | null>(null)

  const handlePointerDown = (e: React.PointerEvent, handle: Handle) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startItem: { ...item },
      handle,
    }
    setSelected(item.id)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    const { startX, startY, startItem, handle } = dragRef.current
    const dx = e.clientX - startX
    const dy = e.clientY - startY

    let { x, y, width, height } = startItem

    if (handle === 'move') {
      const proposedX = clampToCanvas(startItem.x + dx, width, canvasWidth)
      const proposedY = clampToCanvas(startItem.y + dy, height, canvasHeight)

      if (e.altKey) {
        x = proposedX
        y = proposedY
        clearSnapGuides()
        clearSnapSuggestion()
      } else {
        const snapResult = applySoftSnap(
          { id: item.id, x: proposedX, y: proposedY, width: startItem.width, height: startItem.height },
          items.filter((candidate) => candidate.id !== item.id),
        )
        x = clampToCanvas(snapResult.x, width, canvasWidth)
        y = clampToCanvas(snapResult.y, height, canvasHeight)
        setSnapGuides(snapResult.guides)
        setSnapSuggestion(snapResult.suggestion)
      }
    } else {
      clearSnapGuides()
      clearSnapSuggestion()
      if (handle.includes('e')) width = Math.max(MIN_SIZE, startItem.width + dx)
      if (handle.includes('s')) height = Math.max(MIN_SIZE, startItem.height + dy)
      if (handle.includes('w')) {
        const newW = Math.max(MIN_SIZE, startItem.width - dx)
        x = startItem.x + (startItem.width - newW)
        width = newW
      }
      if (handle.includes('n')) {
        const newH = Math.max(MIN_SIZE, startItem.height - dy)
        y = startItem.y + (startItem.height - newH)
        height = newH
      }
    }

    updateItem(item.id, { x, y, width, height })
  }

  const handlePointerUp = () => {
    dragRef.current = null
    clearSnapGuides()
    if (snapSuggestion?.kind !== 'promote-grid') {
      clearSnapSuggestion()
    }
  }

  const handles: Handle[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']

  return (
    <div
      data-item-id={item.id}
      style={{
        position: 'absolute',
        left: item.x,
        top: item.y,
        width: item.width,
        height: item.height,
        boxSizing: 'border-box',
        border: isSelected ? '2px solid #2563eb' : '2px solid #94a3b8',
        borderRadius: 4,
        background: isSelected ? '#eff6ff' : '#f1f5f9',
        cursor: 'move',
        userSelect: 'none',
        touchAction: 'none',
      }}
      onPointerDown={(e) => handlePointerDown(e, 'move')}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* Item label */}
      <span
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 11,
          color: '#64748b',
          pointerEvents: 'none',
        }}
      >
        {item.id}
      </span>

      {/* Resize handles */}
      {handles.map((handle) => (
        <div
          key={handle}
          style={{
            position: 'absolute',
            width: 8,
            height: 8,
            background: '#2563eb',
            borderRadius: 2,
            cursor: HANDLE_CURSORS[handle],
            ...handlePosition(handle),
          }}
          onPointerDown={(e) => {
            e.stopPropagation()
            e.currentTarget.setPointerCapture(e.pointerId)
            dragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              startItem: { ...item },
              handle,
            }
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      ))}

      {/* Delete button (visible when selected) */}
      {isSelected && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            removeItem(item.id)
          }}
          style={{
            position: 'absolute',
            top: -10,
            right: -10,
            width: 18,
            height: 18,
            borderRadius: '50%',
            background: '#ef4444',
            color: 'white',
            border: 'none',
            cursor: 'pointer',
            fontSize: 12,
            lineHeight: '18px',
            textAlign: 'center',
            padding: 0,
          }}
        >
          ×
        </button>
      )}
    </div>
  )
}

function handlePosition(handle: Handle): React.CSSProperties {
  const mid = 'calc(50% - 4px)'
  const near = -5
  const positions: Record<Handle, React.CSSProperties> = {
    n:  { top: near, left: mid },
    ne: { top: near, right: near },
    e:  { top: mid, right: near },
    se: { bottom: near, right: near },
    s:  { bottom: near, left: mid },
    sw: { bottom: near, left: near },
    w:  { top: mid, left: near },
    nw: { top: near, left: near },
    move: {},
  }
  return positions[handle]
}
