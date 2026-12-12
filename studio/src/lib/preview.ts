export type PreviewSource = 'scene' | 'edit' | 'final' | 'take' | 'failure'

export interface TakeMarkPoint {
  name: string
  time: number
  kind: 'start' | 'mark' | 'end'
}

export const roundTenths = (seconds: number): number => {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return 0
  }
  return Math.round(seconds * 10) / 10
}

export function resolvePreviewMode(requested: PreviewSource, hasTake: boolean, hasFailure: boolean): PreviewSource {
  if (requested === 'edit' || requested === 'final') return requested
  if (requested === 'take' && hasTake) {
    return 'take'
  }
  if (requested === 'failure' && hasFailure) {
    return 'failure'
  }
  return 'scene'
}

export function sortedTakeMarks(duration: number, marks: Record<string, number>): TakeMarkPoint[] {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0
  const middle = Object.entries(marks)
    .filter(([, time]) => Number.isFinite(time))
    .sort((a, b) => a[1] - b[1])
    .map(([name, time]): TakeMarkPoint => ({ name, time: Math.max(0, Math.min(safeDuration, time)), kind: 'mark' }))
  return [
    { name: 'start', time: 0, kind: 'start' },
    ...middle,
    { name: 'end', time: safeDuration, kind: 'end' },
  ]
}

export function draftReviewState(review: { id: string; until?: number } | undefined, originalId?: string) {
  const original = !!review && originalId === review.id
  return { original, canApply: !!review && review.until === undefined && !original }
}
