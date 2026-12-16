import type { BrowserPreview } from '@/run/browserPreview'
import type { SiteContext } from '@engine/siteKnowledge'
import { requestContext } from './discovery'
import type { EngineState } from '@/run/useEngine'
import { createPlan, planInstruction, studioInstruction, type Plan, type Command } from './taskPlan'
import { verifiedVideo, observeCommands } from './taskEvidence'
import { engineJson, historyCommand, type Comparison } from '@/project/history'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type AgentMode, type Conversation, type EditRun, type ConversationSummary, listConversations, loadConversation, newConversation, saveConversation, summarize } from '@/agents/conversations'
import { type AgentEvent, type AgentOption, type AgentProvider, DEFAULT_EFFORT, DEFAULT_MODEL, providers } from '@/agents/providers'
import { type ProviderReadiness, pickDefaultProvider } from '@/agents/readiness'
import type { AgentAccess } from '@/agents/prompts'
import { type AgentTarget, type Suggestion, isSuggest, parseSuggestions } from '@/agents/target'
import { bridge } from '@/bridge'
import { t } from '@/i18n'
import type { AgentTimelineTarget } from '@/lib/liveTimeline'
import { useRunner } from '@/run/useRunner'

export const CUSTOM_MODEL = 'custom'

export interface AgentSettings {
  providerId: string
  model: string
  customModel: string
  effort: string
  access: AgentAccess
}

type Extra = { kind: 'plan'; plan: Plan } | { kind: 'prompt'; text: string; target: string | null } | { kind: 'suggestions'; target: AgentTarget; items: Suggestion[] }

export type AgentEntry = { key: number; draftResult?: boolean; needsReview?: boolean } & (AgentEvent | Extra)

export interface AgentRequest {
  identify?: { dir: string; images: string[]; result: (text: string) => void }
  draft?: { id: string; dir: string }
  /** 사용자가 적은 요청 그대로. 기록에 보인다 */
  request: string
  /** CLI에 넘길 전체 프롬프트 */
  prompt: string
  target: AgentTarget | null
  targetLabel: string | null
  timelineTarget?: AgentTimelineTarget | null
  /** 이번 실행에만 쓸 허용 범위. 없으면 설정값 */
  review?: boolean
  access?: AgentAccess
}

interface Options {
  preview: BrowserPreview
  engine: Pick<EngineState, 'run' | 'stop'>
  engineRoot: string | null
  projectDir: string | null
  /** 환경 점검에서 읽은 프로바이더별 설치·로그인 상태 */
  providerReadiness: Record<string, ProviderReadiness>
  /** 파일을 고치게 하기 전에 저장하지 않은 편집을 디스크에 맞춘다. false면 실행하지 않는다 */
  prepare: (review?: boolean) => Promise<string | false>
  /** 파일을 고치는 실행이 끝났을 때 */
  onFinished: (ok: boolean, stopped: boolean, confirmed: boolean) => void
}

const STORAGE_KEY = 'studio.agent'
const MAX_ENTRIES = 1000
const discoveredModels = new Map<string, AgentOption[]>()

const firstEnabled = providers.find((provider) => provider.enabled) ?? providers[0]

function defaults(provider: AgentProvider): AgentSettings {
  return { providerId: provider.id, model: provider.models[0]?.id ?? CUSTOM_MODEL, customModel: '', effort: DEFAULT_EFFORT, access: 'files' }
}

function loadSettings(): AgentSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<AgentSettings> | null
    const provider = providers.find((candidate) => candidate.id === stored?.providerId && candidate.enabled) ?? firstEnabled
    const base = defaults(provider)
    const sameProvider = stored?.providerId === provider.id
    const model = sameProvider && typeof stored?.model === 'string' && stored.model.trim() !== '' ? stored.model : base.model
    return { ...base, ...(sameProvider ? stored : {}), providerId: provider.id, model }
  } catch {
    return defaults(firstEnabled)
  }
}

const hasStoredSettings = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function discoverProviderModels(provider: AgentProvider, cwd: string): Promise<AgentOption[] | null> {
  const spec = provider.listModels
  if (!spec) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const lines: string[] = []
    bridge
      .run(
        { id: crypto.randomUUID(), program: spec.program, args: spec.args, cwd },
        (line) => {
          lines.push(line)
        },
        (code) => {
          if (code !== 0) {
            resolve(null)
            return
          }
          const found = spec.parse(lines)
          resolve(found.length > 0 ? [{ id: DEFAULT_MODEL, label: DEFAULT_MODEL }, ...found] : null)
        },
      )
      .catch(() => resolve(null))
  })
}

export function useAgent({ preview, engine, engineRoot, projectDir, providerReadiness, prepare, onFinished }: Options) {
  const runner = useRunner()
  const cancelled = useRef(false)
  const [finishing, setFinishing] = useState(false)
  const running = runner.running || finishing
  const [settings, setSettings] = useState(loadSettings)
  const [entries, setEntries] = useState<AgentEntry[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [saved, setSaved] = useState<ConversationSummary[]>([])
  const [runningTarget, setRunningTarget] = useState<AgentTimelineTarget | null>(null)
  // 실행 중에 쌓이는 기록과 세션 id를 끝날 때 한 번에 저장하려고 렌더와 따로 들고 있는다
  const active = useRef<Conversation | null>(null)
  const log = useRef<AgentEntry[]>([])
  const nextKey = useRef(0)

  const provider = providers.find((candidate) => candidate.id === settings.providerId) ?? firstEnabled
  const [modelsByProvider, setModelsByProvider] = useState<Record<string, AgentOption[]>>(() => Object.fromEntries(discoveredModels))
  const knownModels = modelsByProvider[provider.id] ?? provider.models
  const models =
    settings.model !== CUSTOM_MODEL && settings.model !== '' && !knownModels.some((candidate) => candidate.id === settings.model)
      ? [...knownModels, { id: settings.model, label: settings.model }]
      : knownModels
  const model = settings.model === CUSTOM_MODEL ? settings.customModel.trim() : settings.model

  // 고른 적이 없으면 로그인되어 바로 쓸 수 있는 CLI(없으면 설치된 CLI)로 시작한다. 사용자가 이미 골랐거나 대화를 시작했다면 바꾸지 않는다
  useEffect(() => {
    if (hasStoredSettings() || active.current) {
      return
    }
    const picked = pickDefaultProvider(
      providers.filter((candidate) => candidate.enabled).map((candidate) => candidate.id),
      providerReadiness,
    )
    if (!picked) {
      return
    }
    const found = providers.find((candidate) => candidate.id === picked)
    if (found) {
      setSettings((previous) => (previous.providerId === found.id ? previous : defaults(found)))
    }
  }, [providerReadiness])

  useEffect(() => {
    if (!engineRoot || !provider.listModels || discoveredModels.has(provider.id)) {
      return
    }
    let stale = false
    void discoverProviderModels(provider, engineRoot).then((found) => {
      if (stale || !found) {
        return
      }
      discoveredModels.set(provider.id, found)
      setModelsByProvider((previous) => ({ ...previous, [provider.id]: found }))
    })
    return () => {
      stale = true
    }
  }, [engineRoot, provider])

  const update = useCallback((patch: Partial<AgentSettings>) => {
    setSettings((previous) => {
      const switched = patch.providerId !== undefined && patch.providerId !== previous.providerId
      const base = switched ? defaults(providers.find((candidate) => candidate.id === patch.providerId) ?? firstEnabled) : previous
      const next = { ...base, ...patch }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const push = useCallback((events: (AgentEvent | Extra)[], draftResult = false) => {
    if (events.length === 0) {
      return
    }
    const keyed = events.map((event) => ({ ...event, key: nextKey.current++, ...(draftResult && event.kind === 'result' ? { draftResult: true } : {}) }))
    const live = log.current.find(entry => entry.kind === 'plan' && !entry.plan.outcome)
    log.current = [...log.current, ...keyed].slice(-MAX_ENTRIES)
    if (live && !log.current.includes(live)) log.current[0] = live
    setEntries(log.current)
  }, [])

  const show = useCallback((conversation: Conversation | null) => {
    if (preview.snapshot()?.surface === 'agent') preview.clear()
    active.current = conversation
    log.current = conversation?.entries ?? []
    nextKey.current = log.current.reduce((next, entry) => Math.max(next, entry.key + 1), 0)
    setEntries(log.current)
    setConversationId(conversation?.id ?? null)
  }, [preview])

  useEffect(() => {
    let stale = false
    show(null)
    setSaved([])
    if (projectDir) {
      listConversations(projectDir).then(
        (list) => {
          if (!stale) {
            setSaved(list)
          }
        },
        () => {},
      )
    }
    return () => {
      stale = true
    }
  }, [projectDir, show])

  const open = useCallback(
    async (id: string) => {
      if (!projectDir || running) {
        return
      }
      const conversation = await loadConversation(projectDir, id)
      if (conversation) {
        show(conversation)
      }
    },
    [projectDir, running, show],
  )

  const run = useCallback(
    async ({ identify, request, prompt, target, targetLabel, timelineTarget, access, review, draft }: AgentRequest) => {
      if (!engineRoot || !projectDir || running) {
        return
      }
      if (preview.snapshot()?.surface === 'agent') preview.clear()
      cancelled.current = false
      const suggest = isSuggest(target)
      const mode: AgentMode = suggest || identify ? 'suggest' : 'edit'
      const conversation = active.current ?? newConversation(provider.id, request)
      if (!active.current) {
        active.current = conversation
        setConversationId(conversation.id)
      }
      push([{ kind: 'prompt', text: request, target: targetLabel }])
      const prepared = suggest || draft ? undefined : await prepare(review)
      if (prepared === false) {
        push([{ kind: 'error', text: t('agent.saveFailedNotRun') }])
        return
      }
      const sameScope = suggest || conversation.lastEdit?.draftId === draft?.id
      const resumed = !identify && sameScope && conversation.providerId === provider.id ? conversation.sessions[mode] : null
      if (!sameScope) {
        conversation.sessions.edit = null
        conversation.sessionCost.edit = 0
      }
      const cwd = identify?.dir ?? draft?.dir ?? projectDir
      const seen: { sessionId: string | null; stopped: boolean } = { sessionId: null, stopped: false }
      const carried = resumed && provider.cumulativeCost ? conversation.sessionCost[mode] : 0
      const charge = (event: AgentEvent): AgentEvent => {
        if (event.kind !== 'result' || event.costUsd === undefined || !seen.sessionId) {
          return event
        }
        const spent = Math.max(0, event.costUsd - carried)
        if (!identify) conversation.sessionCost[mode] = event.costUsd
        conversation.costUsd += spent
        return { ...event, costUsd: spent }
      }
      let succeeded = false
      let failed = false
      let sawResult = false
      const parser = provider.createParser()
      let key: number | undefined
      let checkpoint: ReturnType<typeof setTimeout> | undefined
      let writing = Promise.resolve()
      const track = mode === 'edit' && !draft
      const studio = track && provider.id === 'codex' && /^Mac/.test(navigator.platform) &&
        access === undefined && settings.access === 'run'
      const instructions = studio ? planInstruction + '\n' + studioInstruction : planInstruction
      const label = (command: Command) => command.kind === 'record' ? t('task.record', { scene: command.scene }) : t('task.render')
      const compareEdits = () => {
        let comparison: Promise<Comparison | null> | undefined
        return async (file: string) => {
          if (!prepared) return false
          comparison ??= historyCommand<Comparison>(engineRoot, projectDir, 'compare', prepared).catch(() => null)
          return (await comparison)?.changes?.some(change => change.name === file && change.current !== null) ?? false
        }
      }
      const plan = createPlan(value => {
        if (active.current !== conversation) return
        if (key === undefined || !log.current.some(entry => entry.key === key)) {
          key = nextKey.current
          push([{ kind: 'plan', plan: value }])
        } else {
          log.current = log.current.map(entry => entry.key === key ? { ...entry, kind: 'plan' as const, plan: value } : entry)
          setEntries(log.current)
        }
        if (!value.outcome && !checkpoint) {
          checkpoint = setTimeout(() => {
            checkpoint = undefined
            const snapshot = { ...conversation, entries: log.current }
            writing = writing.then(() => saveConversation(projectDir, snapshot)).catch(() => {})
          }, 800)
        }
      }, studio)
      let checking = Promise.resolve()
      const checkCommands = track ? observeCommands(parser, plan, cwd, bridge, label) : undefined
      const emit = (rawEvents: AgentEvent[]) => {
        const events = rawEvents.map(charge)
        failed ||= events.some((event) => event.kind === 'result' && !event.ok)
        sawResult = sawResult || events.some((event) => event.kind === 'result')
        if (identify) {
          for (const event of events) {
            if (event.kind === 'result' && event.ok) identify.result(event.text)
            if (event.kind !== 'text' && (event.kind !== 'result' || !event.ok)) push([event])
          }
          return
        }
        if (!suggest) {
          push(track ? events.flatMap((event): AgentEvent[] => {
            if (event.kind === 'result' && event.ok && event.text.includes('@tvr-plan ')) {
              return [{ ...event, text: plan.text(event.text, true) }]
            }
            if (event.kind !== 'text') return [event]
            const text = plan.text(event.text)
            if (event.text.includes('@tvr-plan ')) checking = checking.then(() => plan.checkEdits(compareEdits()))
            return text.trim() ? [{ ...event, text }] : []
          }) : events, !!draft)
          return
        }
        // 답은 후보 목록(JSON)이라 글로 보여 주지 않고 고를 수 있는 카드로 바꾼다
        for (const event of events) {
          if (event.kind === 'result' && event.ok) {
            const items = parseSuggestions(target, event.text)
            push(items.length > 0 ? [{ kind: 'suggestions', target, items }] : [{ kind: 'error', text: t('agent.suggestParseFailed', { text: event.text.slice(0, 300) }) }])
          }
          if (event.kind !== 'text') {
            push([event])
          }
        }
      }
      setRunningTarget(timelineTarget ?? null)
      try {
        if (mode === 'edit') {
          setFinishing(true)
          const terms = request.slice(0, 2000)
          const context = await (draft
            ? engineJson<SiteContext>(engineRoot, 'sceneDraft.ts', 'evidence', projectDir, draft.id, terms)
            : engineJson<SiteContext>(engineRoot, 'discovery.ts', projectDir, 'lookup', terms)
          ).catch(() => null)
          setFinishing(false)
          if (context) prompt = requestContext(context) + '\n\n' + prompt
          if (cancelled.current) throw new Error(t('run.stopped'))
        }
        const command = provider.buildCommand({ images: identify?.images, mode, access: access ?? settings.access, prompt: track ? instructions + '\n\n' + prompt : prompt, model, effort: provider.efforts ? settings.effort : null, projectDir: cwd, engineRoot, sessionId: resumed })
        const outcome = await runner.start({ ...command, cwd }, (line) => {
          const events = parser.push(line)
          seen.sessionId = parser.sessionId() ?? seen.sessionId
          emit(events)
        }, track && (access ?? settings.access) === 'run'
          ? { view: preview, surface: 'agent', relayRoot: engineRoot }
          : undefined)
        if (parser.flush) {
          emit(parser.flush())
        }
        succeeded = outcome.code === 0 && !outcome.stopped && !failed
        seen.stopped = outcome.stopped
        if (outcome.stopped) {
          push([{ kind: 'info', text: t('run.stopped') }])
        } else if (!sawResult && (!draft || !succeeded)) {
          push([{ kind: outcome.code === 0 ? 'info' : 'error', text: t('agent.finishedCode', { code: outcome.code ?? t('common.none') }) }])
        }
      } catch (error) {
        // 실행조차 못 했으면 대개 그 CLI가 설치돼 있지 않거나 PATH에 없다
        push([
          { kind: 'error', text: error instanceof Error ? error.message : String(error) },
          { kind: 'info', text: t('agent.notStarted', { name: provider.label }) },
        ])
      } finally {
        setFinishing(true)
        setRunningTarget(null)
      }
      if (conversation.providerId !== provider.id) {
        conversation.providerId = provider.id
        conversation.sessions = { edit: null, suggest: null }
        conversation.sessionCost = { edit: 0, suggest: 0 }
      }
      if (!identify && seen.sessionId) {
        conversation.sessions[mode] = seen.sessionId
      } else if (resumed && !seen.stopped) {
        // 세션 id를 한 번도 못 봤다면 CLI가 그 세션을 열지 못한 것이다(세션 파일이 지워진 경우 등)
        conversation.sessions[mode] = null
        conversation.sessionCost[mode] = 0
        push([{ kind: 'error', text: t('agent.resumeFailed') }])
      }
      if (checkCommands) {
        await checkCommands()
        await checking
      }
      const jobs = plan.jobs()
      if (jobs.length && succeeded && sawResult && !cancelled.current && active.current === conversation) {
        const list = jobs.map(label).join('\n')
        if (window.confirm(t('task.confirmStudio', { list }))) {
          for (const job of jobs) {
            if (cancelled.current) break
            const end = plan.begin(job, label(job))
            const since = Date.now()
            const result = await engine.run(job.kind === 'record' ? { kind: 'record', scenes: [job.scene] } : job, 'agent')
              .catch(() => undefined)
            const saved = await verifiedVideo(bridge, projectDir, job, since)
            end(!!result?.ok, !!saved, result?.stopped)
            if (saved) push([{ kind: 'info', text: t('task.output', { path: saved }) }])
            if (!result?.stopped && (!result?.ok || !saved)) {
              push([{ kind: 'error', text: label(job) + ' · ' + t(result?.ok ? 'task.unverified' : 'task.failed') }])
            }
            if (result?.stopped) cancelled.current = true
            if (!result?.ok || !saved) {
              succeeded = false
              break
            }
          }
        } else {
          cancelled.current = true
        }
        if (cancelled.current) push([{ kind: 'info', text: t('run.stopped') }])
      }
      seen.stopped ||= cancelled.current
      const status: EditRun['status'] = seen.stopped ? 'stopped' : succeeded ? 'done' : 'failed'
      let confirmed = true
      if (checkCommands) {
        confirmed = await plan.finish(status, compareEdits())
        clearTimeout(checkpoint)
        await writing
      }
      if (!confirmed) {
        for (let i = log.current.length - 1; i >= 0; i--) {
          const entry = log.current[i]
          if (entry.kind === 'prompt') break
          if (entry.kind === 'result' && entry.ok) {
            log.current = log.current.with(i, { ...entry, needsReview: true })
            setEntries(log.current)
            break
          }
        }
      }
      if (!suggest) conversation.lastEdit = { status, request, draftId: draft?.id, snapshot: prepared }
      conversation.updatedAt = new Date().toISOString()
      conversation.entries = log.current
      try {
        await saveConversation(projectDir, conversation)
        setSaved(await listConversations(projectDir))
      } catch (error) {
        push([{ kind: 'error', text: t('agent.saveConversationFailed', { error: error instanceof Error ? error.message : String(error) }) }])
      }
      setFinishing(false)
      if (!suggest && !draft) onFinished(succeeded, seen.stopped, confirmed)
      return status
    },
    [preview, engine, engineRoot, projectDir, runner, running, provider, model, settings.effort, settings.access, push, prepare, onFinished],
  )

  // 아직 저장되지 않은 새 대화도 목록에서 고른 상태로 보이게 한다
  const current = active.current
  const conversations = current && conversationId === current.id && !saved.some((item) => item.id === current.id) ? [summarize(current), ...saved] : saved

  return {
    settings,
    provider,
    models,
    model,
    entries,
    lastEdit: current?.lastEdit,
    canResume: !!current && current.providerId === provider.id && !!current.sessions.edit,
    async finishDraft(id: string, snapshot?: string) {
      const conversation = active.current
      if (!projectDir || !conversation || conversation.lastEdit?.draftId !== id) return
      conversation.sessions.edit = null
      conversation.sessionCost.edit = 0
      if (snapshot) {
        push([{ kind: 'info', text: t('draft.done') }])
        conversation.entries = log.current
      }
      conversation.lastEdit = snapshot ? { request: conversation.lastEdit.request, status: 'done', snapshot } : undefined
      await saveConversation(projectDir, conversation)
      setSaved(await listConversations(projectDir))
    },
    conversationId,
    conversations,
    running,
    runningTarget,
    update,
    run,
    stop: () => {
      cancelled.current = true
      if (finishing) engine.stop()
      else runner.stop()
    },
    open,
    startNew: () => {
      if (!running) {
        show(null)
      }
    },
  }
}

export type AgentState = ReturnType<typeof useAgent>
