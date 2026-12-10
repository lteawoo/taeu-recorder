import { useCallback, useRef, useState } from 'react'
import { getLanguage, t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { useRunner } from '@/run/useRunner'

export type EngineJob = { kind: 'record'; scenes: string[] } | { kind: 'render' } | { kind: 'login' }

export interface LogLine {
  key: number
  tone: 'out' | 'err' | 'info'
  text: string
}

interface Options {
  engineRoot: string | null
  projectDir: string | null
  /** 실행 직전에 부른다. false면 실행하지 않는다(저장 실패 등) */
  prepare: () => Promise<boolean>
  onDone: (job: EngineJob, ok: boolean) => void
}

const MAX_LINES = 3000

export function useEngine({ engineRoot, projectDir, prepare, onDone }: Options) {
  const runner = useRunner()
  const [job, setJob] = useState<EngineJob | null>(null)
  const [lines, setLines] = useState<LogLine[]>([])
  const nextKey = useRef(0)

  const append = useCallback((text: string, tone: LogLine['tone']) => {
    const line = { key: nextKey.current++, tone, text }
    setLines((previous) => [...previous.slice(-(MAX_LINES - 1)), line])
  }, [])

  const run = useCallback(
    async (next: EngineJob) => {
      if (!engineRoot || !projectDir || runner.running || !(await prepare())) {
        return
      }
      const args = next.kind === 'record' ? ['record', projectDir, ...next.scenes] : [next.kind, projectDir]
      setLines([])
      append(`$ node src/cli.ts ${args.join(' ')}`, 'info')
      setJob(next)
      let ok = false
      try {
        const outcome = await runner.start({ program: 'node', args: [joinPath(engineRoot, 'src', 'cli.ts'), ...args, '--lang', getLanguage()], cwd: engineRoot }, (line, stream) => {
          append(line, stream === 'stderr' ? 'err' : 'out')
        })
        ok = outcome.code === 0
        if (outcome.stopped) {
          append(t('run.stopped'), 'info')
        } else if (ok) {
          append(t('run.done'), 'info')
        } else {
          append(t('run.failedCode', { code: outcome.code ?? t('common.none') }), 'err')
        }
      } catch (error) {
        append(error instanceof Error ? error.message : String(error), 'err')
      }
      setJob(null)
      onDone(next, ok)
    },
    [engineRoot, projectDir, runner, prepare, onDone, append],
  )

  return { job, lines, run, stop: runner.stop, running: runner.running }
}

export type EngineState = ReturnType<typeof useEngine>
