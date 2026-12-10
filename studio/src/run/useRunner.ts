import { useCallback, useRef, useState } from 'react'
import { type LineHandler, type RunSpec, bridge } from '@/bridge'

export interface RunOutcome {
  code: number | null
  stopped: boolean
}

/** 한 번에 한 프로세스만 돌리는 실행기 */
export function useRunner() {
  const [running, setRunning] = useState(false)
  const current = useRef<{ id: string; stopped: boolean } | null>(null)

  const start = useCallback((command: Omit<RunSpec, 'id'>, onLine: LineHandler) => {
    const job = { id: crypto.randomUUID(), stopped: false }
    current.current = job
    setRunning(true)
    return new Promise<RunOutcome>((resolve, reject) => {
      const finish = () => {
        current.current = null
        setRunning(false)
      }
      bridge
        .run({ id: job.id, ...command }, onLine, (code) => {
          finish()
          resolve({ code, stopped: job.stopped })
        })
        .catch((error: unknown) => {
          finish()
          reject(error instanceof Error ? error : new Error(String(error)))
        })
    })
  }, [])

  const stop = useCallback(() => {
    const job = current.current
    if (job) {
      job.stopped = true
      void bridge.kill(job.id)
    }
  }, [])

  return { running, start, stop }
}
