import { Check, CircleAlert, LoaderCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { type MessageKey, t } from '@/i18n'
import { type ActionId, type CheckId, type EnvironmentState, isWindows } from '@/setup/useEnvironment'

interface Item {
  id: CheckId
  title: MessageKey
  note: MessageKey
  action?: { id: ActionId; label: MessageKey; working: MessageKey }
  /** 버튼으로 대신해 줄 수 없을 때 보일 안내 */
  manual?: MessageKey
}

const ITEMS: Item[] = [
  { id: 'browser', title: 'env.browser.title', note: 'env.browser.note', action: { id: 'browser', label: 'env.browser.action', working: 'env.browser.working' } },
  { id: 'ffmpeg', title: 'env.ffmpeg.title', note: 'env.ffmpeg.note' },
  {
    id: 'agent',
    title: 'env.agent.title',
    note: 'env.agent.note',
    action: isWindows ? { id: 'agent', label: 'env.agent.action', working: 'env.agent.working' } : undefined,
    manual: 'env.agent.manual',
  },
  { id: 'login', title: 'env.login.title', note: 'env.login.note', action: { id: 'login', label: 'env.login.action', working: 'env.login.working' } },
]

function StatusIcon({ status }: { status: EnvironmentState['checks'][CheckId]['status'] }) {
  if (status === 'checking') {
    return <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t('env.status.checking')} />
  }
  return status === 'ok' ? <Check className="size-4 shrink-0 text-emerald-300" aria-label={t('env.status.ready')} /> : <CircleAlert className="size-4 shrink-0 text-amber-300" aria-label={t('env.status.needed')} />
}

function Row({ item, env }: { item: Item; env: EnvironmentState }) {
  const check = env.checks[item.id]
  const action = item.id === 'login' && !env.canLoginAction ? undefined : item.action
  const working = action !== undefined && env.acting === action.id
  const blocked = item.id === 'login' && env.checks.agent.status !== 'ok'

  return (
    <li data-testid={`check-${item.id}`} data-status={check.status} className="grid gap-1 border-b px-4 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <StatusIcon status={check.status} />
        <div className="grid min-w-0 flex-1">
          <span className="text-sm font-medium">{t(item.title)}</span>
          <span className="truncate text-xs text-muted-foreground">{check.status === 'checking' ? t(item.note) : check.detail() || t(item.note)}</span>
        </div>
        {check.status === 'missing' && action && (
          <Button size="sm" variant="outline" disabled={env.acting !== null || blocked} onClick={() => void env.act(action.id)}>
            {working && <LoaderCircle className="animate-spin" />}
            {working ? t(action.working) : t(action.label)}
          </Button>
        )}
      </div>
      {check.status === 'missing' && !action && item.manual && <p className="pl-7 text-xs text-muted-foreground">{t(item.manual)}</p>}
      {check.status === 'missing' && item.id === 'login' && <p className="pl-7 text-xs text-muted-foreground">{t(item.note)}</p>}
      {working && env.progress && <p className="truncate pl-7 font-mono text-xs text-muted-foreground">{env.progress}</p>}
    </li>
  )
}

/** 촬영·합성·AI에 필요한 것의 상태와, 없는 것을 채우는 버튼. title은 화면 제목이 따로 없을 때만 준다 */
export function Checklist({ env, title }: { env: EnvironmentState; title?: string }) {
  const settled = Object.values(env.checks).every((check) => check.status !== 'checking')

  return (
    <section className="grid gap-2">
      <div className="flex items-center">
        <h2 className="flex-1 text-sm font-medium">{title}</h2>
        <Button variant="ghost" size="xs" disabled={!settled || env.acting !== null} onClick={() => void env.refresh()}>
          <RefreshCw />
          {t('env.recheck')}
        </Button>
      </div>
      <ul className="rounded-lg border bg-card/60">
        {ITEMS.map((item) => (
          <Row key={item.id} item={item} env={env} />
        ))}
      </ul>
      {!env.acting && env.progress && <p className="text-xs whitespace-pre-wrap text-amber-200/90">{env.progress}</p>}
      {settled && env.recordReady && !env.agentReady && (
        <p className="text-xs leading-5 text-muted-foreground">{t('env.agentOptional')}</p>
      )}
    </section>
  )
}
