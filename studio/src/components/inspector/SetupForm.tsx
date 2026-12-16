import { BrowserCard } from '@/components/preview/BrowserCard'
import { AlertTriangle, KeyRound, LoaderCircle, Save, Sparkles } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { providers } from '@/agents/providers'
import type { ProviderReadiness, ProviderStatus } from '@/agents/readiness'
import { bridge } from '@/bridge'
import { ProviderMark } from '@/components/ProviderMark'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { type MessageKey, t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { isWebUrl } from '@/project/scaffold'
import type { SiteSetupState } from '@/project/useSiteSetup'

interface Props {
  projectDir: string
  site: string
  setup: SiteSetupState
  providerId: string
  providerReadiness: Record<string, ProviderReadiness>
  /** 촬영·합성·AI가 도는 동안은 새로 시작하지 못한다 */
  busy: boolean
  /** 캡처 파일을 다시 읽게 하는 값 */
  version: number
  onSite: (site: string) => void
  onProvider: (providerId: string) => void
  onOpenEnvironment: () => void
  onLogin: () => void
  onExplore: () => void
}

const STATUS_LABEL: Record<ProviderStatus, MessageKey> = {
  checking: 'agent.readiness.checking',
  ready: 'agent.readiness.ready',
  'signed-out': 'agent.readiness.signedOut',
  missing: 'agent.readiness.missing',
  unknown: 'agent.readiness.unknown',
}

const enabledProviders = providers.filter((provider) => provider.enabled)

function Step({ index, title, state, children }: { index: number; title: string; state?: ReactNode; children: ReactNode }) {
  return (
    <section data-testid={`setup-step-${index}`} className="grid min-w-0 gap-2.5 rounded-lg border bg-card/60 p-3">
      <div className="flex min-h-6 items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium">{index}</span>
        <h3 className="flex-1 text-sm font-medium">{title}</h3>
        {state}
      </div>
      {children}
    </section>
  )
}

const Hint = ({ children }: { children: ReactNode }) => <p className="text-xs leading-5 text-muted-foreground">{children}</p>

// 같은 이름으로 다시 찍힌 캡처를 브라우저가 예전 것으로 보여 주지 않게 한다
const versioned = (url: string, version: number) => `${url}${url.includes('?') ? '&' : '?'}v=${version}`

function Notes({ setup }: { setup: SiteSetupState }) {
  const saved = setup.notes ?? ''
  const [draft, setDraft] = useState(saved)

  // AI가 site.md를 고치면 디스크 내용으로 바꿔 보여 준다
  useEffect(() => {
    setDraft(saved)
  }, [saved])

  return (
    <>
      <Textarea
        aria-label={t('setup.notes')}
        rows={10}
        className="max-h-96 min-h-40 font-mono text-xs leading-5"
        spellCheck={false}
        placeholder={t('setup.notesPlaceholder')}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button variant="outline" size="sm" className="justify-self-start" disabled={draft === saved} onClick={() => void setup.saveNotes(draft)}>
        <Save />
        {t('setup.saveNotes')}
      </Button>
    </>
  )
}

const PROVIDER_WARNING = {
  'signed-out': 'setup.providerSignedOut',
  missing: 'setup.providerMissing',
  unknown: 'setup.providerUnknown',
} as const satisfies Partial<Record<ProviderStatus, MessageKey>>

export function SetupForm({ projectDir, site, setup, providerId, providerReadiness, busy, version, onSite, onProvider, onOpenEnvironment, onLogin, onExplore }: Props) {
  const siteOk = isWebUrl(site.trim()) || site.startsWith('file://')
  const currentProvider = enabledProviders.find((provider) => provider.id === providerId) ?? enabledProviders[0]
  const currentStatus: ProviderStatus = providerReadiness[currentProvider.id]?.status ?? 'checking'
  const { phase, error, context, stop } = setup.discovery
  const report = context?.preparation
  const status = phase ?? error ?? (report?.status === 'checking' ? 'stopped' : report?.status) ?? 'unknown'
  const canExplore = !busy && siteOk && currentStatus === 'ready'

  return (
    <div className="grid gap-3">
      <Hint>{t('setup.intro')}</Hint>

      <Step index={1} title={t('setup.site')}>
        <Input aria-label={t('newProject.url')} className="font-mono" spellCheck={false} disabled={busy} placeholder="https://" value={site} aria-invalid={site !== '' && !siteOk} onChange={(event) => onSite(event.target.value)} />
      </Step>

      <Step index={2} title={t('setup.login')} state={<Badge variant={setup.loggedIn ? 'secondary' : 'outline'}>{setup.loggedIn ? t('topbar.saved') : t('common.none')}</Badge>}>
        <Hint>{t('setup.loginHint')}</Hint>
        <Button variant="outline" size="sm" className="justify-self-start" disabled={busy || !siteOk} onClick={onLogin}>
          <KeyRound />
          {setup.loggedIn ? t('setup.loginAgain') : t('setup.loginOpen')}
        </Button>
      </Step>

      <Step index={3} title={t('setup.explore')}>
        <Hint>{t('setup.exploreHint')}</Hint>
        <BrowserCard surface="setup" />
        <div role="status" data-testid="discovery" data-state={status} className="grid gap-1 rounded-md bg-muted/50 p-2 text-xs leading-relaxed">
          <strong className={status === 'ready' ? 'text-teal-300' : ''}>{t(`discovery.${status}`)}</strong>
          {!phase && report && <>
            <span>{new Date(report.at).toLocaleString()}</span>
            {['ready','partial'].includes(status) && <>
              <span>{t(`discovery.access.${report.access}`)} · {t(`discovery.surface.${report.surface}`)}</span>
              {report.hints.length > 0 && <span>{t('discovery.hints')} · {report.hints.map(h => t(`discovery.hint.${h}`)).join(', ')}</span>}
              {report.scroll && <span>{t('discovery.scroll')}</span>}
              {report.changed && <span>{t('discovery.changed')}</span>}
              {report.blocked && <span>{t('discovery.blocked')}</span>}
              <img alt={t('setup.screenAlt', {name:t('setup.site')})} className="max-h-36 w-full rounded border object-contain"
                src={versioned(bridge.fileUrl(joinPath(projectDir,'.probe','initial','start.png')),report.at)} />
            </>}
          </>}
          {!!context?.count && <span>{t('discovery.count', {count:context.count})}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={currentProvider.id} disabled={busy} onValueChange={onProvider}>
            <SelectTrigger size="sm" data-testid="setup-provider-select" aria-label={t('setup.exploreProvider')} className="min-w-44">
              <ProviderMark providerId={currentProvider.id} className="size-3.5 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {enabledProviders.map((provider) => {
                const status: ProviderStatus = providerReadiness[provider.id]?.status ?? 'checking'
                return (
                  <SelectItem key={provider.id} value={provider.id}>
                    {provider.label}{' '}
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
                      · {t(STATUS_LABEL[status])}
                    </span>
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
          {phase ? <Button size="sm" variant="outline" onClick={stop}>{t('topbar.stop')}</Button> :
          <Button size="sm" data-testid="setup-explore-button"  disabled={!canExplore} onClick={onExplore}>
            {currentStatus === 'checking' ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
            {currentStatus === 'checking' ? t('setup.checkingAi') : t('setup.exploreButton')}
          </Button>}
        </div>
        {(currentStatus === 'signed-out' || currentStatus === 'missing' || currentStatus === 'unknown') && (
          <div data-testid="setup-provider-warning" className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
            <AlertTriangle className="size-3.5 shrink-0 text-amber-300" />
            <span className="min-w-0 flex-1">
              {t(PROVIDER_WARNING[currentStatus], { provider: currentProvider.label })}
            </span>
            <Button variant="ghost" size="xs" className="h-6 shrink-0 text-amber-100 hover:bg-amber-500/20" onClick={onOpenEnvironment}>
              {t('setup.openEnvironment')}
            </Button>
          </div>
        )}
      </Step>

      <Step index={4} title={t('setup.notes')}>
        <Hint>{t('setup.notesHint')}</Hint>
        <Notes setup={setup} />
        {setup.screens.length > 0 && (
          <div className="grid grid-cols-2 gap-2 border-t pt-2.5">
            {setup.screens.map((name) => (
              <figure key={name} className="grid min-w-0 gap-1">
                <img
                  src={versioned(bridge.fileUrl(joinPath(projectDir, '.probe', 'screens', `${name}.png`)), version)}
                  alt={t('setup.screenAlt', { name })}
                  className="aspect-video w-full rounded-md border object-cover object-top"
                />
                <figcaption className="truncate font-mono text-xs text-muted-foreground">{name}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </Step>
    </div>
  )
}
