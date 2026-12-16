import { Check, ChevronDown, Circle, CircleAlert, CircleHelp, LoaderCircle, Minus, Square } from 'lucide-react'
import { useId, useState } from 'react'
import type { Plan, Task } from '@/agents/taskPlan'
import { t } from '@/i18n'

const icons = { completed: Check, pending: Circle, failed: CircleAlert, running: LoaderCircle, blocked: CircleAlert,
  skipped: Minus, stopped: Square, unverified: CircleHelp }

function status(task: Task) {
  if (task.status === 'running' && task.attempts > 1) return t('task.retry', { n: task.attempts - 1 })
  if (task.status === 'failed' && task.saved) return t('task.saved')
  return t(`task.${task.status}`)
}

export function AgentTaskProgress({ plan }: { plan: Plan }) {
  const { tasks, outcome } = plan
  const id = useId()
  const [expanded, setExpanded] = useState<boolean>()
  const [small] = useState(() => window.innerHeight <= 760)
  const [finishedOpen, setFinishedOpen] = useState(false)
  const active = tasks.find(task => task.status === 'running')
  const problem = tasks.find(task => task.status === 'failed' || task.status === 'blocked')
  const done = tasks.filter(task => task.status === 'completed').length
  const success = outcome === 'done' && done === tasks.length
  const open = success ? finishedOpen : expanded ?? (!small && !outcome && tasks.length > 1)
  const current = active ?? problem
  const summary = outcome === 'stopped' ? t('task.stopped') : current ? current.title + ' · ' + status(current)
    : success ? t('task.complete') : outcome === 'failed' ? t('task.failed')
    : outcome ? t('task.check') : t('task.progress')
  const color = problem || outcome === 'failed' ? 'text-amber-300' : success ? 'text-teal-300' : 'text-foreground'
  return (
    <div data-testid="task-progress" className="min-w-0 rounded-lg border bg-card/60 text-xs">
      <button type="button" aria-expanded={open} aria-controls={id} title={summary}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-sky-300"
        onClick={() => success ? setFinishedOpen(!open) : setExpanded(!open)}>
        <span role="status" className={'min-w-0 flex-1 truncate font-medium ' + color}>{summary}</span>
        <span className="text-muted-foreground tabular-nums">{t('task.count', { done, total: tasks.length })}</span>
        <ChevronDown className={'size-3.5 ' + (open ? 'rotate-180' : '')} />
      </button>
      <div className="mx-2.5 mb-2 flex h-0.5 gap-0.5" aria-hidden="true">
        {tasks.map(task => <span key={task.id} className={'flex-1 rounded ' + (task.status === 'completed' ? 'bg-teal-300'
          : task.status === 'running' ? 'bg-sky-300' : ['failed', 'blocked'].includes(task.status) ? 'bg-amber-300' : 'bg-muted')} />)}
      </div>
      <ol id={id} hidden={!open} tabIndex={0} className="max-h-[min(19vh,12rem)] [@media(max-height:760px)]:max-h-20 overflow-y-auto border-t p-1 focus-visible:ring-1 focus-visible:ring-inset">
        {tasks.map(task => {
          const Icon = icons[task.status]
          const tone = task.status === 'running' ? 'bg-sky-400/10 text-sky-300'
            : ['failed', 'blocked'].includes(task.status) ? 'bg-amber-400/10 text-amber-300'
            : task.status === 'completed' ? 'text-foreground' : 'text-muted-foreground'
          return <li key={task.id} className={'flex items-center gap-2 rounded px-1.5 py-1.5 ' + tone}>
            <Icon className={'size-3.5 shrink-0 ' + (task.status === 'running' ? 'motion-safe:animate-spin' : task.status === 'completed' ? 'text-teal-300' : '')} />
            <span className="min-w-0 flex-1 break-words">{task.title}</span>
            <span className="max-w-[45%] text-right">{status(task)}</span>
          </li>
        })}
      </ol>
    </div>
  )
}
