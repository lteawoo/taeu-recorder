export type TimeReference = number | string

export interface CaptionTiming {
  at: TimeReference
  until?: TimeReference
  offset?: number
}

interface TakeTiming {
  duration: number
  marks: Record<string, number>
}

export type CaptionInterval =
  | { kind: 'interval'; from: number; to: number }
  | { kind: 'missing'; reference: TimeReference }

export const MIN_CAPTION_SECONDS = 0.2

export function resolveTimeReference(ref: TimeReference, take: TakeTiming): number | null {
  if (typeof ref === 'number') {
    return Number.isFinite(ref) ? ref : null
  }
  if (ref === 'start') {
    return 0
  }
  if (ref === 'end') {
    return take.duration
  }
  return Object.hasOwn(take.marks, ref) && Number.isFinite(take.marks[ref]) ? take.marks[ref] : null
}

export function captionIntervals(captions: readonly CaptionTiming[], take: TakeTiming): CaptionInterval[] {
  const clamp = (seconds: number) => Math.min(take.duration, Math.max(0, seconds))
  const starts = captions.map(({ at, offset = 0 }) => {
    const base = resolveTimeReference(at, take)
    return base === null ? null : clamp(base + (Number.isFinite(offset) ? offset : 0))
  })
  return captions.map((caption, index) => {
    const from = starts[index]
    if (from === null) {
      return { kind: 'missing', reference: caption.at }
    }
    if (caption.until !== undefined) {
      const until = resolveTimeReference(caption.until, take)
      return until === null ? { kind: 'missing', reference: caption.until } : { kind: 'interval', from, to: clamp(until) }
    }
    const next = starts[index + 1]
    return next === null ? { kind: 'missing', reference: captions[index + 1].at } : { kind: 'interval', from, to: next ?? take.duration }
  })
}

export interface SceneEdit {
  trimStart?: number
  trimEnd?: number
  playbackRate?: number
}

export function sceneWindow(edit: SceneEdit, duration: number) {
  const start = edit.trimStart ?? 0
  const end = Math.min(edit.trimEnd ?? duration, duration)
  const rate = edit.playbackRate ?? 1
  return { start, end, rate, duration: Math.max(0, end - start) / rate }
}

export function outputInterval(span: { from: number; to: number }, window: ReturnType<typeof sceneWindow>) {
  const from = (Math.max(span.from, window.start) - window.start) / window.rate
  const to = (Math.min(span.to, window.end) - window.start) / window.rate
  return { from, to }
}
