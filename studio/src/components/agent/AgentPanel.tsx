import { BrowserCard, BrowserContext } from '@/components/preview/BrowserCard'
import { AgentTaskProgress } from './AgentTaskProgress'
import type { SceneDraft } from '@/agents/useSceneDraft'
import { type Workflow, workflowPrompt, workflows } from '@/agents/workflow'
import { LoaderCircle, MessageSquarePlus, RotateCcw, Send, Square, Target, X } from 'lucide-react'
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DEFAULT_EFFORT, DEFAULT_MODEL, providers } from '@/agents/providers'
import { type AgentTarget, type Suggestion, editPrompt, isSuggest, suggestPrompt, targetLabel } from '@/agents/target'
import { type AgentState, CUSTOM_MODEL } from '@/agents/useAgent'
import { AgentEntryView } from '@/components/agent/AgentEntryView'
import { Field } from '@/components/form/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { formatDateTime } from '@/lib/format'
import { captureTimelineTarget } from '@/lib/liveTimeline'
import type { ProjectView } from '@/project/document'

interface Props {
  sceneDraft: SceneDraft
  agent: AgentState
  view: ProjectView
  /** 요청을 맡길 범위. null이면 프로젝트 전체 */
  target: AgentTarget | null
  onClearTarget: () => void
  onApply: (target: AgentTarget, suggestion: Suggestion) => void
  /** 촬영·합성이 도는 동안은 실행을 막는다 */
  blocked: boolean
}

const NEW_CONVERSATION = 'new'

function placeholder(target: AgentTarget | null) {
  if (target?.kind === 'theme') {
    return t('agent.placeholder.theme')
  }
  if (isSuggest(target)) {
    return t('agent.placeholder.text')
  }
  return target ? t('agent.placeholder.item') : t('agent.placeholder.project')
}

export function AgentPanel({ sceneDraft, agent, view, target, onClearTarget, onApply, blocked }: Props) {
  const { settings, provider, update } = agent
  const [workflow, setWorkflow] = useState<Workflow | ''>('')
  const [language, setLanguage] = useState('en')
  const [prompt, setPrompt] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const label = target ? targetLabel(view, target) : null
  const scoped = label === null ? null : target
  const lostPlayhead = !!(target?.kind === 'item' && target.playhead && !label)
  const pending = sceneDraft.pending
  const identification = pending?.identification
  const proposal = identification?.proposal
  const selected = scoped?.kind === 'item' ? view.timeline[scoped.item] : null
  const intent = pending ?? (selected?.kind === 'scene' && scoped?.kind === 'item'
    ? { previous: selected.scene, index: scoped.item, seconds: scoped.playhead?.seconds } : null)
  const [automatic, setAutomatic] = useState(true)
  const input = useRef<HTMLTextAreaElement>(null)
  const last = agent.lastEdit
  const latest = agent.entries.findLast(entry => entry.kind === 'plan' || entry.kind === 'prompt')
  const pinned = !intent && latest?.kind === 'plan' ? latest : undefined
  const [settingsFor, setSettingsFor] = useState<string>()
  const planKey = agent.conversationId + '-' + pinned?.key
  const preview = useContext(BrowserContext)!
  const hasPreview = useSyncExternalStore(preview.subscribe, () => preview.snapshot()?.surface === 'agent')
  const collapsible = !!pinned || hasPreview
  const compact = collapsible && settingsFor !== planKey
  const task = target || intent ? '' : workflow
  useEffect(() => {
    if (sceneDraft.focusKey) input.current?.focus()
  }, [sceneDraft.focusKey])
  useEffect(() => { setPrompt('') }, [agent.conversationId])

  const validLanguage = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(language)
  const canRun = (!!pending || !last?.draftId) && (task !== 'translate' || validLanguage) && (!lostPlayhead || !!pending) && !blocked && !agent.running && provider.enabled && (task !== '' || prompt.trim() !== '') && agent.model !== ''

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [agent.entries, sceneDraft.phase, sceneDraft.canApply, sceneDraft.original])

  const submit = () => {
    if (canRun) {
      const request = prompt.trim() || (task ? t(`production.${task}`) : '')
      if (intent) {
        void sceneDraft.submit(intent, request, automatic)
        setPrompt('')
        return
      }
      const instruction = task ? workflowPrompt(task, view.name, request, language) : request
      void agent.run({
        request: task ? t(`production.${task}`) + ' · ' + (task === 'translate' ? language + ' ' : '') + prompt : request,
        review: task === 'review',
        access: task ? 'files' : undefined,
        prompt: isSuggest(scoped) ? suggestPrompt(view, scoped, request) : editPrompt(view, scoped, instruction),
        target: scoped,
        targetLabel: label,
        timelineTarget: captureTimelineTarget(view.timeline, scoped),
      })
      setWorkflow('')
      setPrompt('')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid max-h-[min(36vh,21rem)] min-h-12 min-w-0 gap-2 overflow-y-auto border-b p-3 [@media(max-height:760px)]:gap-1 [@media(max-height:760px)]:py-1">
        {collapsible && <button type="button" aria-expanded={!compact} onClick={() => setSettingsFor(compact ? planKey : undefined)}
          className="flex items-center justify-between gap-2 rounded text-xs text-muted-foreground hover:text-foreground">
          <span className="truncate">{provider.label} · {t(`agent.access.${settings.access}`)}</span>
          <span className="shrink-0">{t('task.settings')} {compact ? '⌄' : '⌃'}</span>
        </button>}
        {!compact && <>
        <div className="flex min-w-0 gap-2">
          <Field label="CLI" className="min-w-0 flex-1">
            <Select disabled={blocked || agent.running} value={settings.providerId} onValueChange={(providerId) => update({ providerId })}>
              <SelectTrigger size="sm" className="w-full" aria-label="CLI">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {providers.map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id} disabled={!candidate.enabled}>
                    {candidate.enabled ? candidate.label : t('agent.providerPending', { name: candidate.label })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t('agent.model')} className="min-w-0 flex-[1.4]">
            <Select value={settings.model} onValueChange={(model) => update({ model })}>
              <SelectTrigger size="sm" className="w-full" aria-label={t('agent.model')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {agent.models.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.id === DEFAULT_MODEL ? t('agent.modelDefault') : model.label}
                  </SelectItem>
                ))}
                {provider.allowCustomModel && <SelectItem value={CUSTOM_MODEL}>{t('common.custom')}</SelectItem>}
              </SelectContent>
            </Select>
          </Field>
          {provider.efforts && (
            <Field label="effort" className="min-w-0 flex-[0.85]">
              <Select value={settings.effort} onValueChange={(effort) => update({ effort })}>
                <SelectTrigger size="sm" className="w-full" aria-label="effort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {provider.efforts.map((effort) => (
                    <SelectItem key={effort.id} value={effort.id}>
                      {effort.id === DEFAULT_EFFORT ? t('agent.effortDefault') : effort.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        {settings.model === CUSTOM_MODEL && (
          <Input
            aria-label={t('agent.modelId')}
            className="h-7 font-mono"
            placeholder={t('agent.modelId')}
            value={settings.customModel}
            onChange={(event) => update({ customModel: event.target.value })}
          />
        )}
        {intent ? <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" data-testid="auto-trial" checked={automatic} disabled={blocked || agent.running}
            onChange={e => setAutomatic(e.target.checked)} />{t('draft.auto')}
        </label> : <Field label={t('agent.access')} className="min-w-0">
          <Select value={settings.access} onValueChange={(access) => update({ access: access as typeof settings.access })}>
            <SelectTrigger size="sm" className="w-full min-w-0" aria-label={t('agent.access')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="files">{t('agent.access.files')}</SelectItem>
              <SelectItem value="run">{t('agent.access.run')}</SelectItem>
            </SelectContent>
          </Select>
        </Field>}
        </>}
        {(intent || settings.access === 'files') && !provider.capabilities.filesOnlyEdit && (
          <p className="text-xs leading-5 text-amber-200/90">{t('agent.access.filesUnrestrictedWarning', { name: provider.label })}</p>
        )}
        {!intent && settings.access === 'run' && (
          <p className="text-xs leading-5 text-amber-200/90">
            {provider.capabilities.restrictRunToEngine ? t('agent.access.warning') : t('agent.access.runUnrestrictedWarning', { name: provider.label })}
          </p>
        )}
        {!compact && <Field label={t('agent.conversation')} className="min-w-0">
          <Select
            value={agent.conversationId ?? NEW_CONVERSATION}
            disabled={agent.running || !!pending}
            onValueChange={(id) => {
              if (id === NEW_CONVERSATION) {
                agent.startNew()
              } else {
                void agent.open(id)
              }
            }}
          >
            <SelectTrigger size="sm" className="w-full min-w-0" aria-label={t('agent.conversation')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NEW_CONVERSATION}>{t('agent.newConversation')}</SelectItem>
              {agent.conversations.map((conversation) => (
                <SelectItem key={conversation.id} value={conversation.id}>
                  <span className="truncate">{conversation.title}</span>{' '}
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDateTime(conversation.updatedAt)} · ${conversation.costUsd.toFixed(4)}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>}
      </div>
      {pinned && <div className="mx-3 mt-2 shrink-0">
        <AgentTaskProgress key={planKey} plan={pinned.plan} />
      </div>}

      <div ref={scroller} data-testid="agent-entries" className="grid min-h-20 auto-rows-max flex-1 content-start gap-2.5 overflow-y-auto p-3">
        {!intent && agent.entries.length === 0 && (
          <p className="text-xs leading-5 text-muted-foreground">
            {t('agent.intro')}
          </p>
        )}
        {agent.entries.map((entry) => entry === pinned ? null : (
          <AgentEntryView key={entry.key} entry={entry} view={view} onApply={onApply} />
        ))}
        <BrowserCard surface="agent" />
        {pending && sceneDraft.phase !== 'request' && (
          <div data-testid="draft-decision" className="sticky bottom-0 grid gap-2 bg-background py-1">
            <span role="status" className="text-xs font-medium text-muted-foreground">
              {sceneDraft.error || (sceneDraft.phase === 'review' && pending.review?.until
                ? t('review.partial', { n: pending.review.until })
                : t(`draft.${sceneDraft.phase}`))}
            </span>
            {proposal && sceneDraft.phase === 'confirm' ? <div data-testid="frame-proposal" className="grid gap-2 rounded-lg border p-2 text-sm break-words">
              {proposal.kind === 'question' ? <p>{proposal.question}</p> : <>
                <span className="text-xs text-teal-300">{t(proposal.kind === 'display' ? 'frame.display' : 'frame.action')}</span>
                <span>{proposal.kind === 'display' ? proposal.before : proposal.target} → <strong>{proposal.kind === 'display' ? proposal.after : proposal.action}</strong></span>
                <Button size="sm" data-testid="frame-confirm" disabled={blocked || !!prompt.trim()}
                  onClick={() => void sceneDraft.confirm(automatic)}>{t(automatic ? 'frame.test' : 'frame.write')}</Button>
              </>}
            </div> : !sceneDraft.working && <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => input.current?.focus()}>
                <RotateCcw/>{t('draft.again')}
              </Button>
              {sceneDraft.canApply && <Button size="sm" data-testid="draft-apply" className="flex-1 bg-teal-300 text-zinc-950 hover:bg-teal-200"
                onClick={() => void sceneDraft.apply()}>{t(pending.previous ? 'draft.replace' : 'timeline.addScene')}</Button>}
            </div>}
          </div>
        )}
        {agent.running && !pending && <LoaderCircle className="size-4 animate-spin text-sky-300" aria-label={t('common.running')} />}
      </div>

      <div className="grid shrink-0 gap-2 border-t p-3 [@media(max-height:760px)]:gap-1 [@media(max-height:760px)]:py-1">
        <div data-testid="agent-target" className="flex min-h-6 items-center gap-1.5 text-xs">
          <Target className="size-3.5 shrink-0 text-sky-300" />
          {pending ? <span className="truncate rounded-md bg-accent px-2 py-0.5 font-medium">{pending.previous || t('draft.new')}</span> : scoped || lostPlayhead ? (
            <>
              <span className="min-w-0 truncate rounded-md bg-accent px-2 py-0.5 font-medium">{label ?? t('agent.targetGone')}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{isSuggest(scoped) ? t('agent.scope.suggest') : t('agent.scope.item')}</span>
              <Button variant="ghost" size="icon-xs" aria-label={t('agent.clearTarget')} title={t('agent.clearTarget')} onClick={onClearTarget}>
                <X />
              </Button>
            </>
          ) : (
            <span className="text-muted-foreground">{t('agent.scope.project')}</span>
          )}
        </div>
        {last && !agent.running && !blocked && <div className="flex flex-wrap gap-1">
          {!pending && last.status === 'stopped' && <span className="self-center text-xs text-amber-300">{t('draft.stopped')}</span>}
          {last.snapshot && !pending && <Button variant="outline" size="xs" onClick={() => sceneDraft.compare(last.snapshot!)}>{t('history.title')}</Button>}
          {last.draftId && !pending && <Button size="xs" variant="outline" onClick={() => { setPrompt(last.request); void sceneDraft.reopen(last.draftId!) }}>
            {t(agent.canResume ? 'draft.resume' : 'draft.reopen')}</Button>}
          {(!last.draftId || pending || sceneDraft.error) && (last.status !== 'done' || pending && sceneDraft.phase === 'failed') && <Button variant="outline" size="xs"
            onClick={() => { setPrompt(last.request); input.current?.focus() }}>{t('draft.recall')}</Button>}
        </div>}
        {!pending && sceneDraft.error && <span role="alert" className="text-xs text-destructive">{sceneDraft.error}</span>}
        {!target && !pending && <div className="flex gap-2">
          <select className="min-w-0 flex-1 rounded border bg-background p-1 text-xs" aria-label={t('production.task')}
            data-testid="workflow" value={task} onChange={(e) => setWorkflow(e.target.value as Workflow | '')}>
            <option value="">{t('production.task')}</option>
            {workflows.map((id) => <option key={id} value={id}>{t(`production.${id}`)}</option>)}
          </select>
          {task === 'translate' && <Input className="w-24" value={language} placeholder="ko" maxLength={32}
            aria-label={t('production.locale')} aria-invalid={!validLanguage} onChange={(e) => setLanguage(e.target.value)} />}
        </div>}
        {task && <p className="text-xs text-muted-foreground">{t(`production.${task}Hint`)}</p>}
        {(sceneDraft.frame || identification && !sceneDraft.working) && <span className="text-xs text-muted-foreground">{t('frame.images')}</span>}
        {sceneDraft.frame && <div className="flex items-center gap-1 text-xs text-teal-300" data-testid="frame-chip">
          <Target className="size-3.5" />
          {t(sceneDraft.frame.shape.kind === 'point' ? 'frame.point' : 'frame.area')} · {sceneDraft.frame.seconds.toFixed(2)} s
          <Button variant="ghost" size="icon-xs" title={t('frame.remove')} aria-label={t('frame.remove')}
            onClick={() => { sceneDraft.setFrame(undefined); input.current?.focus() }}><X /></Button>
        </div>}
        <Textarea
          ref={input} data-testid="agent-prompt" aria-label={t('agent.request')}
          rows={3}
          className="max-h-48 min-h-20 resize-none [@media(max-height:760px)]:h-12 [@media(max-height:760px)]:min-h-12"
          placeholder={pending?.workspace ? t('draft.followUp') : pending ? t('draft.placeholder') : placeholder(scoped)}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              submit()
            }
          }}
        />
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={agent.startNew} disabled={!!pending || agent.running || (agent.conversationId === null && agent.entries.length === 0)}>
            <MessageSquarePlus />
            {t('agent.newConversation')}
          </Button>
          <span className="flex-1 text-right text-xs text-muted-foreground">{!intent && 'Ctrl+Enter'}</span>
          {agent.running ? (
            <Button variant="destructive" size="sm" onClick={agent.stop}>
              <Square />
              {t('topbar.stop')}
            </Button>
          ) : (
            <Button size="sm" data-testid="agent-send" onClick={submit} disabled={!canRun}>
              <Send />
              {t(sceneDraft.frame || identification ? 'frame.identify' : intent ? automatic ? 'draft.send' : 'draft.generate' : 'agent.run')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
