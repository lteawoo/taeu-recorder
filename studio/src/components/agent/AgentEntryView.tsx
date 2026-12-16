import { AgentTaskProgress } from './AgentTaskProgress'
import { Check, CircleAlert, Copy, Wrench } from 'lucide-react'
import { memo, useState } from 'react'
import { type AgentTarget, type Suggestion, targetLabel, themeChanges } from '@/agents/target'
import type { AgentEntry } from '@/agents/useAgent'
import { ActionMenu, copyText, selectedText } from '@/components/ActionMenu'
import { Markdown } from '@/components/Markdown'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import type { ProjectView } from '@/project/document'

interface Props {
  entry: AgentEntry
  view: ProjectView
  onApply: (target: AgentTarget, suggestion: Suggestion) => void
}

function Suggestions({ entry, view, onApply }: Props & { entry: Extract<AgentEntry, { kind: 'suggestions' }> }) {
  const [applied, setApplied] = useState<number | null>(null)
  // 후보를 받은 뒤 항목을 지우거나 옮겼으면 엉뚱한 곳에 넣지 않게 막는다
  const gone = targetLabel(view, entry.target) === null

  return (
    <div data-testid="agent-suggestions" className="grid gap-1.5">
      {entry.items.map((item, index) => (
        <div key={index} className="flex items-start gap-2 rounded-lg border bg-card/60 px-2.5 py-2">
          <div className="grid min-w-0 flex-1 gap-0.5 text-sm">
            <span className="whitespace-pre-wrap">{item.kind === 'text' ? item.value : item.label}</span>
            {item.kind === 'theme' && themeChanges(view, item.values).map((line) => (
              <span key={line} className="text-xs text-muted-foreground">
                {line}
              </span>
            ))}
          </div>
          <Button
            variant={applied === index ? 'secondary' : 'outline'}
            size="xs"
            disabled={gone}
            onClick={() => {
              onApply(entry.target, item)
              setApplied(index)
            }}
          >
            {applied === index && <Check />}
            {applied === index ? t('agent.applied') : t('agent.apply')}
          </Button>
        </div>
      ))}
      {gone && <span className="text-xs text-muted-foreground">{t('agent.targetGone')}</span>}
    </div>
  )
}

function resultSummary(entry: Extract<AgentEntry, { kind: 'result' }>) {
  const parts = [t(!entry.ok ? 'run.failed' : entry.needsReview ? 'task.check' : entry.draftResult ? 'draft.written' : 'run.done')]
  if (entry.seconds !== undefined) {
    parts.push(formatSeconds(entry.seconds))
  }
  if (entry.turns !== undefined) {
    parts.push(t('agent.turns', { count: entry.turns }))
  }
  if (entry.costUsd !== undefined) {
    parts.push(`$${entry.costUsd.toFixed(4)}`)
  }
  return parts.join(' · ')
}

export const AgentEntryView = memo(function AgentEntryView({ entry, view, onApply }: Props) {
  if (entry.kind === 'plan') return <AgentTaskProgress plan={entry.plan} />
  if (entry.kind === 'prompt') {
    return (
      <div className="ml-6 grid gap-1 rounded-lg bg-accent px-3 py-2 text-sm whitespace-pre-wrap">
        {entry.target && <span className="text-xs text-muted-foreground">{entry.target}</span>}
        {entry.text}
      </div>
    )
  }
  if (entry.kind === 'suggestions') {
    return <Suggestions entry={entry} view={view} onApply={onApply} />
  }
  if (entry.kind === 'text') {
    return (
      // 글자를 골라 뒀으면 그 부분만, 아니면 이 답 전체를 복사한다
      <ActionMenu entries={() => [{ label: t('common.copy'), icon: <Copy />, onSelect: () => void copyText(selectedText() || entry.text) }]}>
        <Markdown content={entry.text} />
      </ActionMenu>
    )
  }
  if (entry.kind === 'tool') {
    return (
      <div className="flex items-start gap-1.5 text-xs">
        <Wrench className="mt-0.5 size-3.5 shrink-0 text-sky-300" />
        <span className="shrink-0 font-medium">{entry.name}</span>
        <span className="min-w-0 font-mono break-all text-muted-foreground">{entry.summary}</span>
      </div>
    )
  }
  if (entry.kind === 'error') {
    return (
      <div className="flex items-start gap-1.5 text-xs text-red-300">
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
        <span className="min-w-0 break-all whitespace-pre-wrap">{entry.text}</span>
      </div>
    )
  }
  if (entry.kind === 'result') {
    const Icon = entry.ok && !entry.needsReview ? Check : CircleAlert
    return (
      <div className="grid gap-1 border-t pt-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Icon className={entry.needsReview ? 'size-3.5 text-amber-300' : entry.ok ? 'size-3.5 text-emerald-300' : 'size-3.5 text-red-300'} />
          {resultSummary(entry)}
        </span>
        {!entry.ok && entry.text && <span className="whitespace-pre-wrap text-red-300">{entry.text}</span>}
      </div>
    )
  }
  if (entry.kind === 'info') {
    return <div className="text-xs text-muted-foreground">{entry.text}</div>
  }
  return (
    <div className="truncate font-mono text-[11px] text-muted-foreground/60" title={entry.text}>
      {entry.text}
    </div>
  )
}, (prev, next) => prev.entry === next.entry && (prev.entry.kind !== 'suggestions' || (prev.view === next.view && prev.onApply === next.onApply)))
