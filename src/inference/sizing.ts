import type { Track, TrackDef } from '../types'
import { mean, variance } from './cluster'

/**
 * Decide whether to use fr or px units for tracks and generate TrackDef[].
 *
 * - If items fill >85% of the canvas dimension → fluid (fr units)
 * - Otherwise → fixed (px units)
 */
export function inferSizing(
  tracks: Track[],
  canvasDimension: number,
): TrackDef[] {
  if (tracks.length === 0) return []

  const totalTrackSize = tracks.reduce((sum, t) => sum + t.size, 0)
  const fluidRatio = totalTrackSize / canvasDimension

  if (fluidRatio > 0.85) {
    return toFrTracks(tracks)
  } else {
    return toPxTracks(tracks)
  }
}

function toFrTracks(tracks: Track[]): TrackDef[] {
  const sizes = tracks.map((t) => t.size)
  const minSize = Math.min(...sizes)
  if (minSize <= 0) return tracks.map(() => ({ size: 1, unit: 'fr' as const }))

  const frValues = sizes.map((s) => Math.round(s / minSize))
  // If all fr values are the same, normalize to 1
  const allSame = frValues.every((f) => f === frValues[0])
  return frValues.map((f) => ({
    size: allSame ? 1 : f,
    unit: 'fr' as const,
  }))
}

function toPxTracks(tracks: Track[]): TrackDef[] {
  const sizes = tracks.map((t) => t.size)
  const m = mean(sizes)
  const v = variance(sizes)
  const regularityRatio = m > 0 ? v / (m * m) : 0

  // If highly regular (variance < 5% of mean²), use the mean for all
  if (regularityRatio < 0.05) {
    const rounded = Math.round(m)
    return tracks.map(() => ({ size: rounded, unit: 'px' as const }))
  }

  // Mixed sizes — emit each individually
  return sizes.map((s) => ({ size: Math.round(s), unit: 'px' as const }))
}
