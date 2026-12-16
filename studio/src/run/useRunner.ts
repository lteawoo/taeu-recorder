import { useCallback, useRef, useState } from 'react'
import { type LineHandler, type RunSpec, bridge } from '@/bridge'
import type { BrowserPreview, Surface } from './browserPreview'
import { relay } from './relay'

export interface RunOutcome {
  code: number | null
  stopped: boolean
}

interface Preview {
  view: BrowserPreview
  surface: Surface
  relayRoot?: string
}

/** 한 번에 한 프로세스만 돌리는 실행기 */
export function useRunner() {
  const [running, setRunning] = useState(false)
  const current = useRef<{ id: string; stopped: boolean } | null>(null)

  const start = useCallback(async (command: Omit<RunSpec, 'id'>, onLine: LineHandler, preview?: Preview) => {
    const job = { id: crypto.randomUUID(), stopped: false }
    current.current = job
    setRunning(true)
    const live = preview?.view.begin(preview.surface)
    let pipe: Awaited<ReturnType<typeof relay>> | undefined
    let code: number | null = null
    try {
      if (live && preview?.relayRoot) pipe = await relay(preview.relayRoot, command.cwd, live.read)
      if (!job.stopped) {
        const liveId = pipe ? pipe.id : live ? 'direct' : undefined
        code = await new Promise<number | null>((resolve, reject) => {
          bridge.run({ id: job.id, ...command, liveId }, (line, stream) => {
            if (!pipe && stream === 'stdout' && live?.read(line)) return
            onLine(line, stream)
          }, resolve).then(() => {
            if (job.stopped) void bridge.kill(job.id).catch(() => {})
          }, reject)
        })
      }
      return { code, stopped: job.stopped }
    } finally {
      pipe?.stop()
      live?.end(code === 0, job.stopped)
      current.current = null
      setRunning(false)
    }
  }, [])

  const stop = useCallback(() => {
    const job = current.current
    if (job) {
      job.stopped = true
      void bridge.kill(job.id).catch(() => {})
    }
  }, [])

  return { running, start, stop }
}
