import { MIN_CAPTION_SECONDS, captionIntervals, outputInterval, sceneWindow } from '../../../src/captionTiming.ts'
import { planTimeline } from '../../../src/timeline.ts'
import type { ProjectView } from '../project/document.ts'
import type { Take } from '../project/useProjectFiles.ts'

export function editPlan(view: ProjectView, takes: Record<string, Take>) {
  const fps = Math.max(1, view.fps || 30)
  const clips = view.timeline.flatMap((item, index) => {
    const take = item.kind === 'scene' ? takes[item.scene] : undefined
    const window = item.kind === 'scene' ? sceneWindow(item, take?.duration ?? 0) : null
    const duration = window ? window.duration : item.kind === 'cover' ? item.seconds ?? 2 : 0
    if (!Number.isFinite(duration) || duration <= 0 || (window && (!take || window.start < 0 ||
        window.rate < 0.25 || window.rate > 4 || duration < 1 / fps))) return []
    const edited = !!(window && take && (window.start > 0 || window.end < take.duration || window.rate !== 1))
    return [{ kind: item.kind, cutBefore: item.kind === 'scene' && item.cutBefore, item, index, take, window, duration, edited }]
  })
  const timing = planTimeline(clips, view.theme.transition, fps, clips.some((clip) => clip.edited))
  const segments = clips.map((clip, i) => ({ ...clip, ...timing.segments[i] }))
  const captions = segments.flatMap(({ item, index, take, window, start, duration }) => {
    if (item.kind !== 'scene' || !window || !take) return []
    return captionIntervals(item.captions, take).flatMap((interval, caption) => {
      if (interval.kind !== 'interval') return []
      const { from, to } = outputInterval(interval, window)
      if (to - from < MIN_CAPTION_SECONDS - 1e-9 || from >= duration) return []
      return [{ item: index, caption, text: item.captions[caption].text, from: start + from, to: start + Math.min(to, duration) }]
    })
  }).map((cue, index) => ({ ...cue, index }))
  return { segments, captions, duration: timing.duration, skipped: view.timeline.length - segments.length }
}

export type EditPlan = ReturnType<typeof editPlan>
export type EditClip = EditPlan['segments'][number]

export function cutRange(clip: EditClip, from: number, to: number, fps: number) {
  if (!clip.window || !Number.isFinite(from) || !Number.isFinite(to) || from > to ||
      from < clip.start || to > clip.start + clip.duration) return null
  const { start, end, rate } = clip.window
  const source = (time: number) => Number((start + (time - clip.start) * rate).toFixed(8))
  const left = from === clip.start ? start : source(from)
  const right = to === clip.start + clip.duration ? end : source(to)
  const frame = rate / fps
  if (left === start && right === end) return null
  if ((left !== start && left - start < frame - 1e-9) || (right !== end && end - right < frame - 1e-9)) return null
  if (from === to && (left === start || right === end)) return null
  return { left: left > start ? left : null, right: right < end ? right : null }
}

export function sourceTime(clip: EditClip, time: number) {
  const range = clip.window
  return range ? Math.min(range.end, range.start + Math.max(0, time - clip.start) * range.rate) : null
}

export function editTime(plan: EditPlan, index: number, seconds: number, fps: number) {
  const i = plan.segments.findIndex(segment => segment.index === index)
  const clip = plan.segments[i]
  if (!clip?.window) return null
  const next = plan.segments[i + 1]
  const at = clip.start + Math.max(0, seconds - clip.window.start) / clip.window.rate
  if (next && at >= next.start) return Math.max(clip.start, next.start - 1 / fps)
  const entry = clip.start + clip.overlap
  const sourceGap = (entry - at) * clip.window.rate
  if (sourceGap > 0 && sourceGap <= 0.000001 + 1e-10) return entry
  return Math.min(plan.duration, at)
}
