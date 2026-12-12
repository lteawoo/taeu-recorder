import type { SegmentTiming } from './timeline.ts'

export interface FileStamp {
  size: number
  modifiedMs: number
}

export type TimelineIdentity = ({ kind: 'scene'; scene: string } | { kind: 'cover'; title: string; sub: string }) & {
  itemHash?: string
}

export type RenderedSegment = TimelineIdentity & Pick<SegmentTiming, 'start' | 'duration' | 'overlap'>

export interface RenderedTimeline {
  version: 1
  projectHash?: string
  video: FileStamp
  duration: number
  segments: RenderedSegment[]
}

// Compare the parsed input, so YAML comments and formatting do not invalidate a render.
export function projectHash(project: unknown): string {
  const input = JSON.stringify(project)
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619)
  }
  return (hash >>> 0).toString(16)
}

export const renderedTimelineName = (name: string) => `${name}.timeline.json`

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isSegment(value: unknown): value is RenderedSegment {
  if (!isRecord(value) || (value.itemHash !== undefined && typeof value.itemHash !== 'string') ||
      !finiteTime(value.start) || !finiteTime(value.duration) || !finiteTime(value.overlap) ||
      value.duration === 0 || value.overlap > value.duration) {
    return false
  }
  if (value.kind === 'scene') {
    return typeof value.scene === 'string' && value.scene !== ''
  }
  return value.kind === 'cover' && typeof value.title === 'string' && typeof value.sub === 'string'
}

export function readRenderedTimeline(text: string, video: FileStamp): RenderedTimeline | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(raw) || raw.version !== 1 || !isRecord(raw.video) || raw.video.size !== video.size ||
      raw.video.modifiedMs !== video.modifiedMs || !finiteTime(raw.duration) || raw.duration === 0 ||
      !Array.isArray(raw.segments) || raw.segments.length === 0 || !raw.segments.every(isSegment)) {
    return null
  }
  const segments = raw.segments
  const duration = raw.duration
  const epsilon = 1e-6
  let end = 0
  for (const segment of segments) {
    if (Math.abs(segment.start + segment.overlap - end) > epsilon) {
      return null
    }
    end = segment.start + segment.duration
  }
  if (Math.abs(end - duration) > epsilon) {
    return null
  }
  const timeline: RenderedTimeline = { version: 1, video, duration, segments }
  if (typeof raw.projectHash === 'string') timeline.projectHash = raw.projectHash
  return timeline
}
