export type ProgressEvent =
  | { stage: 'record'; current: number; total: number; scene: string }
  | { stage: 'overlay'; current: number; total: number }
  | { stage: 'encode'; percent: number }
  | { stage: 'gif'; percent: number }

export type ProgressReporter = (event: ProgressEvent) => void

export const PROGRESS_PREFIX = '@progress '

export function formatProgressLine(event: ProgressEvent): string {
  return `${PROGRESS_PREFIX}${JSON.stringify(event)}`
}

/** ffmpeg `-progress pipe:1` 한 줄에서 0~100 진행률을 뽑는다 */
export function parseFfmpegProgressLine(line: string, totalSeconds: number): number | null {
  if (totalSeconds <= 0) {
    return null
  }
  const trimmed = line.trim()
  if (trimmed === 'progress=end') {
    return 100
  }
  const match = /^(?:out_time_us|out_time_ms)=(\d+)$/.exec(trimmed)
  if (!match) {
    return null
  }
  const microseconds = Number(match[1])
  if (!Number.isFinite(microseconds) || microseconds < 0) {
    return null
  }
  return Math.min(100, Math.max(0, Math.round((microseconds / 1_000_000 / totalSeconds) * 100)))
}
