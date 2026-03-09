import { create } from 'zustand'
import { nanoid } from 'nanoid'
import type { Item, UserConstraints, BreakpointSnapshot } from '../types'
import type { SnapGuide, SnapSuggestion } from './snapping'

type CanvasState = {
  items: Item[]
  canvasWidth: number
  canvasHeight: number
  selectedId: string | null
  userConstraints: UserConstraints
  breakpoints: BreakpointSnapshot[]
  snapGuides: SnapGuide[]
  snapSuggestion?: SnapSuggestion

  addItem: (x: number, y: number) => void
  updateItem: (id: string, patch: Partial<Omit<Item, 'id'>>) => void
  removeItem: (id: string) => void
  setSelected: (id: string | null) => void
  setCanvasSize: (width: number, height: number) => void
  setConstraint: (constraints: UserConstraints) => void
  clearConstraints: () => void
  captureBreakpoint: (snapshot: BreakpointSnapshot) => void
  removeBreakpoint: (width: number) => void
  clearBreakpoints: () => void
  setSnapGuides: (guides: SnapGuide[]) => void
  clearSnapGuides: () => void
  clearSnapFeedback: () => void
  setSnapSuggestion: (suggestion?: SnapSuggestion) => void
  clearSnapSuggestion: () => void
}

export const useCanvasStore = create<CanvasState>((set) => ({
  items: [],
  canvasWidth: 800,
  canvasHeight: 600,
  selectedId: null,
  userConstraints: {},
  breakpoints: [],
  snapGuides: [],
  snapSuggestion: undefined,

  addItem: (x, y) =>
    set((state) => ({
      items: [...state.items, { id: nanoid(6), x, y, width: 80, height: 80 }],
    })),

  updateItem: (id, patch) =>
    set((state) => ({
      items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),

  removeItem: (id) =>
    set((state) => ({
      items: state.items.filter((item) => item.id !== id),
      selectedId: state.selectedId === id ? null : state.selectedId,
      snapGuides: [],
      snapSuggestion: undefined,
    })),

  setSelected: (id) => set({ selectedId: id }),

  setCanvasSize: (width, height) => set({ canvasWidth: width, canvasHeight: height }),

  setConstraint: (constraints) =>
    set((state) => ({ userConstraints: { ...state.userConstraints, ...constraints } })),

  clearConstraints: () => set({ userConstraints: {} }),

  captureBreakpoint: (snapshot) =>
    set((state) => {
      // Replace existing snapshot at this width or append
      const existing = state.breakpoints.findIndex((b) => b.width === snapshot.width)
      if (existing >= 0) {
        const next = [...state.breakpoints]
        next[existing] = snapshot
        return { breakpoints: next }
      }
      return { breakpoints: [...state.breakpoints, snapshot] }
    }),

  removeBreakpoint: (width) =>
    set((state) => ({ breakpoints: state.breakpoints.filter((b) => b.width !== width) })),

  clearBreakpoints: () => set({ breakpoints: [] }),

  setSnapGuides: (guides) => set({ snapGuides: guides }),

  clearSnapGuides: () => set({ snapGuides: [] }),

  clearSnapFeedback: () => set({ snapGuides: [], snapSuggestion: undefined }),

  setSnapSuggestion: (suggestion) => set({ snapSuggestion: suggestion }),

  clearSnapSuggestion: () => set({ snapSuggestion: undefined }),
}))

// Expose store in dev mode for Playwright tests
if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>)['__canvasStore'] = useCanvasStore
}
