import type { BrowserPreview } from '@/run/browserPreview'
import { trialStream } from './trial'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getLanguage, t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { type EngineProgress, parseProgressLine } from '@/run/progress'
import { useRunner } from '@/run/useRunner'

export type Review = { draftDir?: string; id: string; scene: string; until?: number; expected?: string }
export type EngineJob = { kind: 'record'; scenes: string[]; retries?: number; review?: Review & { action: 'preview' | 'adopt' | 'discard' } } | { kind: 'render'; gif?: boolean; translation?: string; range?: string; cache?: boolean } | { kind: 'login' }

export interface EngineResult {
  job: EngineJob
  ok: boolean
  stopped: boolean
  authRequired?: boolean
  finishedAt: number
}

export interface LogLine {
  key: number
  tone: 'out' | 'err' | 'info'
  text: string
}

interface Options {
  preview: BrowserPreview
  engineRoot: string | null
  projectDir: string | null
  /** 실행 직전에 부른다. false면 실행하지 않는다(저장 실패 등) */
  prepare: () => Promise<boolean>
  onDone: (job: EngineJob, ok: boolean, stopped: boolean) => void
}

const MAX_LINES = 3000

export function useEngine({ preview, engineRoot, projectDir, prepare, onDone }: Options) {
  const runner = useRunner()
  const [job, setJob] = useState<EngineJob | null>(null)
  const [lines, setLines] = useState<LogLine[]>([])
  const [progress, setProgress] = useState<EngineProgress | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [lastResult, setLastResult] = useState<EngineResult | null>(null)
  const [trial, setTrial] = useState<{ projectDir: string; review: Review; stream: ReturnType<typeof trialStream>; failed: boolean; authRequired?: boolean }>()
  useEffect(() => { setTrial(undefined) }, [projectDir])
  const nextKey = useRef(0)

  const append = useCallback((text: string, tone: LogLine['tone']) => {
    const line = { key: nextKey.current++, tone, text }
    setLines((previous) => [...previous.slice(-(MAX_LINES - 1)), line])
  }, [])

  const run = useCallback(
    async (next: EngineJob, surface: 'agent' | 'editor' = 'editor') => {
      if (!engineRoot || !projectDir || runner.running || (!(next.kind === 'record' && next.review?.action === 'discard') && !(await prepare()))) {
        return
      }
      if (next.kind !== 'record' || next.review) preview.clear()
      const args =
        next.kind === 'record'
          ? ['record', projectDir, ...next.scenes]
          : next.kind === 'render' && next.gif
            ? ['render', projectDir, '--gif']
            : [next.kind, projectDir]
      if (next.kind === 'render' && next.range) args.push('--range', next.range)
      if (next.kind === 'render' && next.cache) args.push('--cache')
      if (next.kind === 'render' && next.translation) args.push('--translation', next.translation)
      if (next.kind === 'record' && next.retries) args.push('--retries', String(next.retries))
      const cliArgs = [joinPath(engineRoot, 'src', 'cli.ts'), ...args, '--lang', getLanguage()]
      if (next.kind === 'record' || next.kind === 'render') {
        cliArgs.push('--progress')
      }
      if (next.kind === 'record' && next.review) {
        const { action, scene, id, until, expected, draftDir } = next.review
        cliArgs.splice(0, cliArgs.length, joinPath(engineRoot, 'src', 'sceneReview.ts'), action, draftDir ?? projectDir, scene, id)
        if (action === 'preview') cliArgs.push(until?.toString() ?? '', expected ?? '', '--live')
      }
      const live = next.kind === 'record' && next.review?.action === 'preview'
        ? { projectDir, review: next.review, stream: trialStream(), failed: false } : undefined
      setTrial(live)
      setLines([])
      setProgress(null)
      setStartedAt(Date.now())
      append('$ node ' + cliArgs.join(' '), 'info')
      setJob(next)
      let targetMismatch = false
      let authRequired = false
      let ok = false
      let stopped = false
      try {
        const outcome = await runner.start({ program: 'node', args: cliArgs, cwd: engineRoot }, (line, stream) => {
          if (stream === 'stderr' && line.includes('DISPLAY_TARGET_MISMATCH')) targetMismatch = true
          if (stream === 'stderr' && line.startsWith('@auth-required')) authRequired = true
          if (stream === 'stdout') {
            if (live?.stream.read(line)) return
            const parsed = parseProgressLine(line)
            if (parsed) {
              setProgress(parsed)
              return
            }
          }
          append(line, stream === 'stderr' ? 'err' : 'out')
        }, next.kind === 'record' && !next.review ? { view: preview, surface } : undefined)
        ok = outcome.code === 0 && !outcome.stopped
        stopped = outcome.stopped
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
      if (live) setTrial(!ok && !stopped ? { ...live, failed: true, authRequired } : undefined)
      setJob(null)
      setProgress(null)
      setStartedAt(null)
      setLastResult({ job: next, ok, stopped, authRequired, finishedAt: Date.now() })
      onDone(next, ok, stopped)
      return { ok, stopped, targetMismatch, authRequired }
    },
    [engineRoot, projectDir, runner, prepare, onDone, append, preview],
  )

  const applying = job?.kind === 'record' && job.review && job.review.action !== 'preview'
  return {
    trial: trial?.projectDir === projectDir ? trial : undefined,
    closeTrial: () => setTrial(undefined),
    job, lines, progress, startedAt, lastResult, run,
    stop: applying ? () => {} : runner.stop,
    running: runner.running,
  }
}

export type EngineState = ReturnType<typeof useEngine>
