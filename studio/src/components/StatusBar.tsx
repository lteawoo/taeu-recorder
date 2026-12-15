import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronUp, LoaderCircle, Sparkles, Square, Terminal, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DEFAULT_MODEL, providers } from '@/agents/providers'
import type { ProviderStatus } from '@/agents/readiness'
import type { AgentState } from '@/agents/useAgent'
import { ProviderMark } from '@/components/ProviderMark'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { type MessageKey, t } from '@/i18n'
import type { ProjectView } from '@/project/document'
import type { ProjectFiles } from '@/project/useProjectFiles'
import type { Problem } from '@/project/validate'
import { formatElapsed } from '@/run/progress'
import type { EngineState } from '@/run/useEngine'
import { useEnvironmentSnapshot } from '@/setup/useEnvironment'

interface Props {
  view: ProjectView | null
  files: ProjectFiles
  problems: Problem[]
  engine: EngineState
  agent: AgentState
  logOpen: boolean
  onToggleLog: () => void
  onOpenAgent: () => void
  onSelectProblem: (item: number) => void
}

function useElapsed(startedAt: number | null): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (startedAt === null) {
      return
    }
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])
  if (startedAt === null) {
    return '00:00'
  }
  return formatElapsed((now - startedAt) / 1000)
}

function progressPercent(engine: EngineState): number | null {
  const { progress } = engine
  if (!progress) {
    return null
  }
  if (progress.stage === 'encode' || progress.stage === 'gif') {
    return progress.percent
  }
  if (progress.total <= 0) {
    return null
  }
  return Math.min(100, Math.round((progress.current / progress.total) * 100))
}

function engineStatusText(engine: EngineState): string {
  const { job, progress } = engine
  if (engine.trial) return t('review.run') + ' · ' + engine.trial.review.scene
  if (progress?.stage === 'record') {
    return t('status.recordingScene', { current: progress.current, total: progress.total, scene: progress.scene })
  }
  if (progress?.stage === 'overlay') {
    return t('status.renderingOverlays', { current: progress.current, total: progress.total })
  }
  if (progress?.stage === 'encode') {
    return t('status.encoding', { percent: progress.percent })
  }
  if (progress?.stage === 'gif') {
    return t('status.exportingGif', { percent: progress.percent })
  }
  if (job?.kind === 'record') {
    return t('status.recording')
  }
  if (job?.kind === 'render') {
    return t('status.rendering')
  }
  if (job?.kind === 'login') {
    return t('status.loggingIn')
  }
  return t('common.running')
}

const READINESS_LABEL: Record<ProviderStatus, MessageKey> = {
  checking: 'agent.readiness.checking',
  ready: 'agent.readiness.ready',
  'signed-out': 'agent.readiness.signedOut',
  missing: 'agent.readiness.missing',
  unknown: 'agent.readiness.unknown',
}

const enabledProviders = providers.filter((provider) => provider.enabled)

function modelLabel(agent: AgentState): string {
  if (!agent.model || agent.model === DEFAULT_MODEL) {
    return t('agent.modelDefault')
  }
  return agent.models.find((candidate) => candidate.id === agent.model)?.label ?? agent.model
}

export function StatusBar({ view, files, problems, engine, agent, logOpen, onToggleLog, onOpenAgent, onSelectProblem }: Props) {
  const env = useEnvironmentSnapshot()
  const [agentStartedAt, setAgentStartedAt] = useState<number | null>(null)
  useEffect(() => {
    setAgentStartedAt(agent.running ? Date.now() : null)
  }, [agent.running])

  const elapsed = useElapsed(engine.running ? engine.startedAt : agent.running ? agentStartedAt : null)
  const percent = engine.running && !engine.trial ? progressPercent(engine) : null
  const currentModel = modelLabel(agent)

  const sceneNames = view ? [...new Set(view.timeline.filter((item) => item.kind === 'scene').map((item) => item.scene))] : []
  const recordedCount = sceneNames.filter((name) => Boolean(files.takes[name])).length
  const firstProblemItem = problems.find((problem) => problem.item !== null)?.item ?? null

  return (
    <footer
      data-testid="status-bar"
      className="flex h-7 shrink-0 items-center gap-3 border-t bg-card/80 px-3 text-xs text-muted-foreground select-none"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {engine.running ? (
          <>
            <LoaderCircle className="size-3.5 shrink-0 animate-spin text-sky-300" />
            <span data-testid="status-text" className="truncate text-foreground">
              {engineStatusText(engine)}
            </span>
            {percent !== null && (
              <div className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-label={`${percent}%`}>
                <div className="h-full bg-sky-400 transition-[width] duration-200" style={{ width: `${percent}%` }} />
              </div>
            )}
            <span className="shrink-0 font-mono text-[11px]">{elapsed}</span>
            {!engine.trial && <button
              type="button"
              onClick={engine.stop}
              className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              title={t('topbar.stop')}
            >
              <Square className="size-2.5 fill-current" />
              {t('topbar.stop')}
            </button>}
          </>
        ) : agent.running ? (
          <>
            <LoaderCircle className="size-3.5 shrink-0 animate-spin text-sky-300" />
            <ProviderMark providerId={agent.provider.id} className="size-3.5 shrink-0" />
            <span data-testid="status-text" className="truncate text-foreground">
              {t('status.agentRunning', { provider: agent.provider.label, model: currentModel })}
            </span>
            <span className="shrink-0 font-mono text-[11px]">{elapsed}</span>
            <button
              type="button"
              onClick={agent.stop}
              className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
              title={t('topbar.stop')}
            >
              <Square className="size-2.5 fill-current" />
              {t('topbar.stop')}
            </button>
          </>
        ) : env.acting ? (
          <>
            <LoaderCircle className="size-3.5 shrink-0 animate-spin text-sky-300" />
            <span data-testid="status-text" className="truncate text-foreground">
              {env.progress || t('env.progress.starting')}
            </span>
          </>
        ) : engine.lastResult && !(engine.lastResult.ok && engine.lastResult.job.kind === 'record' && engine.lastResult.job.review?.draftDir) ? (
          <>
            {engine.lastResult.stopped ? (
              <AlertTriangle className="size-3.5 shrink-0 text-amber-300" />
            ) : engine.lastResult.ok ? (
              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-300" />
            ) : (
              <XCircle className="size-3.5 shrink-0 text-red-300" />
            )}
            <span data-testid="status-text" className="truncate">
              {engine.lastResult.stopped
                ? t('run.stopped')
                : engine.lastResult.ok
                  ? t(engine.lastResult.job.kind === 'render' ? 'status.renderDone' : engine.lastResult.job.kind === 'record' ? 'status.recordDone' : 'run.done')
                  : t('status.failed')}
            </span>
          </>
        ) : (
          <span data-testid="status-text">{t('status.ready')}</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {view && problems.length > 0 && (
          <button
            type="button"
            data-testid="status-problems"
            onClick={() => {
              if (firstProblemItem !== null) {
                onSelectProblem(firstProblemItem)
              }
            }}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-amber-300 hover:bg-accent"
          >
            <AlertTriangle className="size-3" />
            <span>{t('status.problems', { count: problems.length })}</span>
          </button>
        )}

        {view && sceneNames.length > 0 && (
          <span data-testid="status-takes" className="font-mono text-[11px]">
            {t('status.takes', { done: recordedCount, total: sceneNames.length })}
          </span>
        )}

        {view && (
          <span data-testid="status-spec" className="font-mono text-[11px]">
            {view.size.width}×{view.size.height}
          </span>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-testid="status-ai-model"
              className="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-foreground/90 hover:bg-accent"
              title={t('status.switchProvider')}
            >
              <ProviderMark providerId={agent.provider.id} className="size-3.5 shrink-0" />
              <span className="max-w-44 truncate">
                {agent.provider.label} · {currentModel}
              </span>
              <ChevronUp className="size-3 opacity-60" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className="w-56">
            {enabledProviders.map((provider) => {
              const status: ProviderStatus = env.providers[provider.id]?.status ?? 'checking'
              const selected = provider.id === agent.provider.id
              return (
                <DropdownMenuItem
                  key={provider.id}
                  disabled={agent.running}
                  onSelect={() => {
                    if (!selected) {
                      agent.update({ providerId: provider.id })
                    }
                  }}
                >
                  <ProviderMark providerId={provider.id} className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{provider.label}</span>
                  <span
                    className={
                      status === 'ready'
                        ? 'text-xs text-emerald-300'
                        : status === 'signed-out'
                          ? 'text-xs text-amber-300'
                          : status === 'unknown'
                            ? 'text-xs text-rose-300'
                            : 'text-xs text-muted-foreground'
                    }
                  >
                    {t(READINESS_LABEL[status])}
                  </span>
                  <Check className={`size-3.5 shrink-0 ${selected ? 'opacity-100' : 'opacity-0'}`} />
                </DropdownMenuItem>
              )
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onOpenAgent}>
              <Sparkles className="size-3.5 text-sky-300" />
              <span>{t('status.openAgent')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {view && (
          <button
            type="button"
            data-testid="toggle-log"
            aria-expanded={logOpen}
            onClick={onToggleLog}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
            title={t(logOpen ? 'status.hideLog' : 'status.showLog')}
          >
            <Terminal className="size-3" />
            <span>{t('log.title')}</span>
            {logOpen ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />}
          </button>
        )}
      </div>
    </footer>
  )
}
