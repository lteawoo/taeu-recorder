export type EngineProgress =
  | { stage: 'record'; current: number; total: number; scene: string }
  | { stage: 'overlay'; current: number; total: number }
  | { stage: 'encode'; percent: number }
  | { stage: 'gif'; percent: number }

const PROGRESS_PREFIX = '@progress '

export function parseProgressLine(line: string): EngineProgress | null {
  if (!line.startsWith(PROGRESS_PREFIX)) {
    return null
  }
  try {
    const parsed = JSON.parse(line.slice(PROGRESS_PREFIX.length)) as Record<string, unknown>
    if (parsed.stage === 'record' && typeof parsed.current === 'number' && typeof parsed.total === 'number' && typeof parsed.scene === 'string') {
      return { stage: 'record', current: parsed.current, total: parsed.total, scene: parsed.scene }
    }
    if (parsed.stage === 'overlay' && typeof parsed.current === 'number' && typeof parsed.total === 'number') {
      return { stage: 'overlay', current: parsed.current, total: parsed.total }
    }
    if (parsed.stage === 'encode' && typeof parsed.percent === 'number') {
      return { stage: 'encode', percent: Math.min(100, Math.max(0, Math.round(parsed.percent))) }
    }
    if (parsed.stage === 'gif' && typeof parsed.percent === 'number') {
      return { stage: 'gif', percent: Math.min(100, Math.max(0, Math.round(parsed.percent))) }
    }
  } catch {
    // 형식이 어긋난 줄은 일반 로그로 흘려보낸다
  }
  return null
}

/** 경과 시간(초)을 MM:SS 형식으로 바꾼다 */
export function formatElapsed(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
