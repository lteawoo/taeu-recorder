import type { SceneTransition, Theme } from './theme.ts'

interface SegmentLength {
  kind: 'cover' | 'scene'
  duration: number
  cutBefore?: boolean
}

export interface SegmentTiming {
  start: number
  duration: number
  overlap: number
  transition: SceneTransition | null
}

export function planTimeline(segments: readonly SegmentLength[], settings: Theme['transition'], fps: number, edited = false) {
  const frameAligned = edited || settings.scene > 0
  const units = frameAligned ? fps : 1
  const lengths = segments.map(({ duration }) => frameAligned ? Math.max(1, Math.round(duration * fps)) : duration)
  let end = 0
  const timing = segments.map((segment, index): SegmentTiming => {
    const previous = segments[index - 1]
    const besideCover = previous?.kind === 'cover' || segment.kind === 'cover'
    const requested = besideCover ? settings.cover : segment.cutBefore ? 0 : settings.scene
    const length = lengths[index]
    const clamped = previous ? Math.min(requested * units, lengths[index - 1] / 2, length / 2) : 0
    const overlap = frameAligned ? Math.floor(clamped + 1e-9) : clamped
    const start = end - overlap
    end += length - overlap
    return {
      start: start / units,
      duration: length / units,
      overlap: overlap / units,
      transition: overlap > 0 ? (besideCover ? 'fade' : settings.sceneStyle) : null,
    }
  })
  return { segments: timing, duration: end / units, frameAligned }
}
