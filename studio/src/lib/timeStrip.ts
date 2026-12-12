import { type CaptionTiming, MIN_CAPTION_SECONDS, captionIntervals, outputInterval, sceneWindow, resolveTimeReference } from '../../../src/captionTiming.ts'
import type { RenderedSegment, TimelineIdentity } from '../../../src/renderedTimeline.ts'
import type { TimelineItem } from '../project/document.ts'
import type { Take } from '../project/useProjectFiles.ts'

export type CaptionEdge = 'start' | 'end'
export type CaptionDraft = CaptionBar & { snap?: number }
export type CaptionEdgeChange = { at: CaptionTiming['at']; offset?: number; until?: number } | { until: number }

export const clampTime = (time: number, duration: number) => Math.max(0, Math.min(duration, time))
export const timePercent = (time: number, duration: number) => (clampTime(time, duration) / duration) * 100

export function keyTime(key: string, time: number, duration: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return time - 0.1
    case 'ArrowRight':
    case 'ArrowUp':
      return time + 0.1
    case 'Home':
      return 0
    case 'End':
      return duration
    default:
      return null
  }
}

export function timeAt(x: number, rect: Pick<DOMRect, 'left' | 'width'>, duration: number) {
  return clampTime((x - rect.left) / Math.max(1, rect.width) * duration, duration)
}

export function rulerTicks(duration: number, zoom = 1): number[] {
  if (!(duration > 0) || !Number.isFinite(duration)) {
    return [0]
  }
  const target = duration / (5 * zoom)
  const scale = 10 ** Math.floor(Math.log10(target))
  const step = ([1, 2, 5, 10].find((value) => value * scale >= target) ?? 10) * scale
  const ticks = [0]
  for (let i = 1; i * step < duration - step / 3; i++) {
    ticks.push(i * step)
  }
  return [...ticks, duration]
}

export interface CaptionBar {
  index: number
  from: number
  to: number
}

export function captionBars(captions: readonly CaptionTiming[], take: Take) {
  const bars: CaptionBar[] = []
  const missing: number[] = []
  captionIntervals(captions, take).forEach((interval, index) => {
    if (interval.kind === 'missing') {
      missing.push(index)
    } else {
      bars.push({ index, from: interval.from, to: interval.to })
    }
  })
  return { bars, missing }
}

export function captionTracks<T extends CaptionBar>(bars: readonly T[]): T[][] {
  const tracks: T[][] = []
  for (const bar of [...bars].sort((a, b) => a.from - b.from)) {
    const track = tracks.find((row) => {
      const last = row[row.length - 1]
      return Math.max(last.to, last.from + MIN_CAPTION_SECONDS) <= bar.from + 1e-9
    })
    if (track) {
      track.push(bar)
    } else {
      tracks.push([bar])
    }
  }
  return tracks
}

export function captionEdgeTime(edge: CaptionEdge, bar: CaptionBar, time: number, duration: number): number {
  const minSpan = Math.min(MIN_CAPTION_SECONDS, duration)
  const snapped = Math.round(time * 10 + 1e-9) / 10
  const upperStart = Math.floor((bar.to - minSpan + 1e-9) * 10) / 10
  const lowerEnd = Math.ceil((bar.from + minSpan - 1e-9) * 10) / 10
  return edge === 'start'
    ? clampTime(Math.min(snapped, upperStart), duration)
    : clampTime(Math.max(snapped, lowerEnd), duration)
}

export function dragCaption(
  bar: CaptionBar, part: CaptionEdge | 'move', time: number, duration: number,
  anchors: readonly number[], tolerance: number,
): CaptionDraft {
  const length = Math.max(0, bar.to - bar.from)
  const min = part === 'end' ? Math.min(duration, bar.from + MIN_CAPTION_SECONDS) : 0
  const max = part === 'start' ? Math.max(0, bar.to - MIN_CAPTION_SECONDS) : part === 'move' ? duration - length : duration
  let closest = tolerance
  let snap: number | undefined
  let position = part === 'move'
    ? clampTime(Math.round(time * 10) / 10, max)
    : captionEdgeTime(part, bar, time, duration)
  // For a translation either end may meet a mark. Keep the exact duration in both cases.
  const offsets = part === 'move' ? [0, length] : [0]
  for (const anchor of anchors) {
    for (const offset of offsets) {
      const candidate = anchor - offset
      const distance = Math.abs(candidate - time)
      if (candidate >= min && candidate <= max && distance <= closest) {
        closest = distance
        snap = anchor
        position = candidate
      }
    }
  }
  const from = part === 'end' ? bar.from : position
  const to = part === 'start' ? bar.to : part === 'move' ? from + length : position
  return { index: bar.index, from, to, snap }
}

export function captionEdgeChange(caption: CaptionTiming, edge: CaptionEdge, time: number, take: Take): CaptionEdgeChange {
  if (edge === 'end') {
    return { until: time }
  }
  if (typeof caption.at === 'string') {
    const anchor = resolveTimeReference(caption.at, take)
    if (anchor !== null) {
      return { at: caption.at, offset: Number((time - anchor).toFixed(8)) }
    }
  }
  return { at: time }
}

function groupItems(items: readonly TimelineIdentity[]): Map<string, number[]> {
  const groups = new Map<string, number[]>()
  items.forEach((item, index) => {
    const key = item.kind === 'scene' ? JSON.stringify(['scene', item.scene]) : JSON.stringify(['cover', item.title, item.sub])
    const positions = groups.get(key)
    if (positions) {
      positions.push(index)
    } else {
      groups.set(key, [index])
    }
  })
  return groups
}

export function renderedItemIndices(segments: readonly RenderedSegment[], current: readonly TimelineIdentity[], projectChanged = false): (number | null)[] {
  const rendered = groupItems(segments)
  const live = groupItems(current)
  const mapped = segments.map((): number | null => null)
  for (const [key, positions] of rendered) {
    const now = live.get(key)
    if (now?.length !== positions.length) continue
    if (positions.length === 1 || !projectChanged) {
      positions.forEach((index, occurrence) => { mapped[index] = now[occurrence] })
      continue
    }
    for (const index of positions) {
      const hash = segments[index].itemHash
      if (!hash || positions.some((other) => other !== index && segments[other].itemHash === hash)) continue
      const matches = now.filter((candidate) => current[candidate].itemHash === hash)
      if (matches.length === 1) mapped[index] = matches[0]
    }
  }
  return mapped
}

export interface CaptionRange extends CaptionBar {
  text: string
}

const SRT_TIME = String.raw`\d{2,}:\d{2}:\d{2},\d{3}`

export function renderedCaptionRanges(text: string): CaptionRange[] {
  const cue = new RegExp(`^\\d+\\n(${SRT_TIME})[ \\t]+-->[ \\t]+(${SRT_TIME})[^\\n]*\\n`, 'gm')
  const normalized = text.replace(/\r\n?/g, '\n')
  const headers = [...normalized.matchAll(cue)]
  const seconds = (stamp: string) => {
    const [hour, minute, second] = stamp.replace(',', '.').split(':').map(Number)
    return hour * 3600 + minute * 60 + second
  }
  return headers.flatMap((header, index) => {
    const from = seconds(header[1])
    const to = seconds(header[2])
    const content = normalized.slice(header.index + header[0].length, headers[index + 1]?.index).trim()
    return content && Number.isFinite(from) && Number.isFinite(to) && to > from ? [{ index, from, to, text: content }] : []
  })
}

// SRT times are rounded to milliseconds. During transitions multiple scenes can own the same instant.
export function captionSource(
  cue: CaptionRange,
  segments: readonly RenderedSegment[],
  indices: readonly (number | null)[],
  items: readonly TimelineItem[],
  takes: Record<string, Take>,
) {
  const matches = segments.flatMap((segment, position) => {
    const item = indices[position]
    if (item == null || segment.kind !== 'scene' || cue.from < segment.start - 0.001 ||
        cue.to > segment.start + segment.duration + 0.001) return []
    const scene = items[item]
    if (scene?.kind !== 'scene') return []
    const take = takes[scene.scene]
    const intervals = take ? captionIntervals(scene.captions, take) : []
    return scene.captions.flatMap((caption, index) => {
      const sameText = caption.text.replace(/\r\n?/g, '\n').trim() === cue.text
      const interval = intervals[index]
      const span = interval?.kind === 'interval' && take ? outputInterval(interval, sceneWindow(scene, take.duration)) : null
      const exact = span !== null &&
        Math.round((segment.start + span.from) * 1000) === Math.round(cue.from * 1000) &&
        Math.round((segment.start + Math.min(span.to, segment.duration)) * 1000) === Math.round(cue.to * 1000)
      return [{ item, index, exact, sameText }]
    })
  })
  const sameText = matches.filter((match) => match.sameText)
  const exact = matches.filter((match) => match.exact)
  const both = exact.filter((match) => match.sameText)
  if (both.length === 1) return both[0]
  if (sameText.length === 1 && !exact.length) return sameText[0]
  if (exact.length === 1 && !sameText.length) return exact[0]
  return null
}
