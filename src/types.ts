// ─── Primitive geometry ───────────────────────────────────────────────────────

export type Item = {
  id: string
  x: number       // left edge, canvas-relative px
  y: number       // top edge, canvas-relative px
  width: number
  height: number
}

// ─── Track definitions ────────────────────────────────────────────────────────

export type TrackUnit = 'fr' | 'px' | 'auto'

export type TrackDef = {
  size: number
  unit: TrackUnit
}

// Internal track (in px) used during inference
export type Track = {
  start: number   // left/top edge of track in px
  end: number     // right/bottom edge of track in px
  size: number    // end - start
}

// ─── Layout ASTs ─────────────────────────────────────────────────────────────

export type ItemPlacement = {
  itemId: string
  colStart: number   // 1-based CSS grid line (inclusive)
  colEnd: number     // 1-based CSS grid line (exclusive end, for span notation)
  rowStart: number
  rowEnd: number
}

export type GridLayout = {
  type: 'grid'
  columns: TrackDef[]
  rows: TrackDef[]
  gapX: number
  gapY: number
  placements: ItemPlacement[]
}

export type JustifyContent =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'

export type AlignItems = 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline'

export type ItemSizing = {
  itemId: string
  flexBasis?: number | 'auto'
  flexGrow?: number
  flexShrink?: number
  width?: number | 'auto'
}

export type FlexLayout = {
  type: 'flex'
  direction: 'row' | 'column'
  wrap: 'nowrap' | 'wrap'
  justifyContent: JustifyContent
  alignItems: AlignItems
  gapMain?: number
  gapCross?: number
  itemSizing?: ItemSizing[]
}

export type CanonicalizationMode = 'auto' | 'literal'

export type CanonicalTemplateFamily =
  | 'literal'
  | 'balanced-grid'
  | 'anchored-3col'
  | 'hero-with-supporting-items'

export type CanonicalizationDebug = {
  applied: boolean
  mode: CanonicalizationMode
  weakSparse: boolean
  templateFamily: CanonicalTemplateFamily
  literalScore: number
  selectedScore: number
  reasons: string[]
}

export type LayoutCandidateDebug = {
  canonicalization?: CanonicalizationDebug
}

// ─── Inference output ─────────────────────────────────────────────────────────

export type LayoutCandidate = {
  type: 'grid' | 'flex'
  layout: GridLayout | FlexLayout
  css: string
  confidence: number   // 0.0–1.0 reliability score; calibrated for stable UI thresholds, not a probability
  debug?: LayoutCandidateDebug
}

export type InferenceResult = {
  primary: LayoutCandidate
  alternate?: LayoutCandidate
  occupancy: (Item | null)[][]
  warnings: string[]
}

// ─── Internal inference types ─────────────────────────────────────────────────

export type ClusterResult = {
  representative: number
  members: number[]
}

export type OccupancyGrid = {
  cells: (Item | null)[][]
  colTracks: Track[]
  rowTracks: Track[]
  colLines: number[]
  rowLines: number[]
}

// ─── User constraints (from disambiguation UI) ────────────────────────────────

export type TrackSizingPin = { size: number; unit: 'fr' | 'px' }

export type UserConstraints = {
  forceType?: 'grid' | 'flex'
  pinnedRows?: string[][]                         // groups of item IDs forced into same row
  pinnedCols?: string[][]                         // groups of item IDs forced into same column
  spans?: Record<string, { cols: number; rows: number }>  // itemId → span override
  sizing?: Record<number, TrackSizingPin>         // 0-based colIdx → pinned track size
  justifyContent?: JustifyContent                 // flex justify-content pin
  canonicalization?: CanonicalizationMode
}

// ─── Viewport / breakpoints ───────────────────────────────────────────────────

export type Orientation = 'landscape' | 'portrait' | 'square'

export type BreakpointSnapshot = {
  width: number
  height: number
  orientation: Orientation
  result: InferenceResult
  capturedManually: boolean
}
