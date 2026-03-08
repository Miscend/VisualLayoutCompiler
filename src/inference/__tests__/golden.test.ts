import { describe, expect, it } from 'vitest'
import { buildGoldenSnapshot, type InferenceScenario } from './helpers'

const scenarios: InferenceScenario[] = [
  {
    name: 'empty',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [],
  },
  {
    name: 'single-item',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 100, y: 120, w: 80, h: 80 },
    ],
  },
  {
    name: 'single-row',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 270, y: 0, w: 80, h: 80 },
    ],
  },
  {
    name: 'single-column',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 0, y: 180, w: 80, h: 80 },
    ],
  },
  {
    name: 'uniform-3x3-grid',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 90, y: 90, w: 80, h: 80 },
      { x: 180, y: 90, w: 80, h: 80 },
      { x: 0, y: 180, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
      { x: 180, y: 180, w: 80, h: 80 },
    ],
  },
  {
    name: 'sparse-t-shape',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 90, y: 90, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
    ],
  },
  {
    name: 'sparse-l-shape',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 0, y: 90, w: 80, h: 80 },
      { x: 0, y: 180, w: 80, h: 80 },
      { x: 90, y: 180, w: 80, h: 80 },
      { x: 180, y: 180, w: 80, h: 80 },
    ],
  },
  {
    name: 'aligned-3-plus-2-grid',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 360, y: 0, w: 80, h: 80 },
      { x: 0, y: 120, w: 80, h: 80 },
      { x: 180, y: 120, w: 80, h: 80 },
    ],
  },
  {
    name: 'flex-wrap-4-plus-2',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
      { x: 270, y: 0, w: 80, h: 80 },
      { x: 90, y: 100, w: 80, h: 80 },
      { x: 180, y: 100, w: 80, h: 80 },
    ],
  },
  {
    name: 'ambiguous-mixed',
    canvasWidth: 800,
    canvasHeight: 600,
    squares: [
      { x: 0, y: 0, w: 80, h: 80 },
      { x: 90, y: 0, w: 80, h: 80 },
      { x: 180, y: 0, w: 80, h: 80 },
    ],
  },
]

const expectedSnapshots = {
  empty: {
    name: 'empty',
    winner: 'flex',
    gridScore: 0,
    flexScore: 0,
    confidence: 0,
    flexDirection: 'row',
  },
  'single-item': {
    name: 'single-item',
    winner: 'flex',
    gridScore: 0.5,
    flexScore: 0.5,
    confidence: 0,
    flexDirection: 'row',
  },
  'single-row': {
    name: 'single-row',
    winner: 'flex',
    gridScore: 40,
    flexScore: 80,
    confidence: 0.373,
    flexDirection: 'row',
  },
  'single-column': {
    name: 'single-column',
    winner: 'flex',
    gridScore: 30,
    flexScore: 70,
    confidence: 0.88,
    flexDirection: 'column',
  },
  'uniform-3x3-grid': {
    name: 'uniform-3x3-grid',
    winner: 'grid',
    gridScore: 81.333,
    flexScore: 50,
    confidence: 0.354,
    flexDirection: 'row',
  },
  'sparse-t-shape': {
    name: 'sparse-t-shape',
    winner: 'grid',
    gridScore: 86.429,
    flexScore: 45.714,
    confidence: 0.846,
    flexDirection: 'row',
  },
  'sparse-l-shape': {
    name: 'sparse-l-shape',
    winner: 'grid',
    gridScore: 86.429,
    flexScore: 45.714,
    confidence: 0.846,
    flexDirection: 'row',
  },
  'aligned-3-plus-2-grid': {
    name: 'aligned-3-plus-2-grid',
    winner: 'grid',
    gridScore: 75.333,
    flexScore: 39.833,
    confidence: 0.707,
    flexDirection: 'row',
  },
  'flex-wrap-4-plus-2': {
    name: 'flex-wrap-4-plus-2',
    winner: 'flex',
    gridScore: 49.5,
    flexScore: 72,
    confidence: 0.472,
    flexDirection: 'row',
  },
  'ambiguous-mixed': {
    name: 'ambiguous-mixed',
    winner: 'flex',
    gridScore: 40,
    flexScore: 80,
    confidence: 0.313,
    flexDirection: 'row',
  },
} as const

describe('inference golden snapshots', () => {
  for (const scenario of scenarios) {
    it(scenario.name, () => {
      expect(buildGoldenSnapshot(scenario)).toEqual(expectedSnapshots[scenario.name as keyof typeof expectedSnapshots])
    })
  }
})
