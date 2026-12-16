import { ArrowLeft, Download, Info, LoaderCircle, MonitorCheck, RefreshCw, Settings2 } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { APP_VERSION, checkForUpdate, LICENSE, LICENSE_URL, NOTICES, RELEASES_URL, REPO_URL, type UpdateCheck } from '@/about'
import { Field } from '@/components/form/Field'
import { SiteLink } from '@/components/SiteLink'
import { GitHubMark } from '@/components/GitHubMark'
import { Markdown } from '@/components/Markdown'
import { Checklist } from '@/components/setup/Checklist'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LANGUAGES, type Language, type MessageKey, getLanguage, setLanguage, t } from '@/i18n'
import { formatDateTime } from '@/lib/format'
import { useEnvironment } from '@/setup/useEnvironment'

export type SettingsTab = 'general' | 'about' | 'environment' | 'update'

interface Props {
  general: ReactNode
  tab: SettingsTab
  onTab: (tab: SettingsTab) => void
  onBack: () => void
  onOpenLink: (url: string) => void
}

const MENU: { id: SettingsTab; label: MessageKey; icon: ReactNode }[] = [
  { id: 'general', label: 'settings.general', icon: <Settings2 /> },
  { id: 'about', label: 'settings.about', icon: <Info /> },
  { id: 'environment', label: 'settings.environment', icon: <MonitorCheck /> },
  { id: 'update', label: 'settings.update', icon: <Download /> },
]

const CHECKED_KEY = 'studio.updateCheckedAt'

function General() {
  return (
    <Field label={t('settings.language')} className="max-w-xs">
      <Select value={getLanguage()} onValueChange={(next) => setLanguage(next as Language)}>
        <SelectTrigger className="w-full" aria-label={t('settings.language')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((language) => (
            <SelectItem key={language.id} value={language.id}>
              {language.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function About({ node, onOpenLink }: { node: string; onOpenLink: (url: string) => void }) {
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <span className="text-2xl font-semibold">taeu-recorder</span>
        <span className="font-mono text-sm text-muted-foreground">v{APP_VERSION}</span>
        <SiteLink page="home" onOpenLink={onOpenLink} />
        <SiteLink page="guide" onOpenLink={onOpenLink} />
        <SiteLink page="faq" onOpenLink={onOpenLink} />
        <button type="button" className="flex items-center gap-2 justify-self-start text-sm text-sky-300 underline-offset-2 hover:underline" onClick={() => onOpenLink(REPO_URL)}>
          <GitHubMark className="size-4" />
          {REPO_URL.replace('https://', '')}
        </button>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {t('settings.license')}
          <button type="button" className="text-sky-300 underline-offset-2 hover:underline" onClick={() => onOpenLink(LICENSE_URL)}>
            {LICENSE}
          </button>
        </span>
      </div>
      <section className="grid gap-2">
        <h2 className="text-sm font-medium">{t('settings.openSource')}</h2>
        <ul className="rounded-lg border bg-card/60 text-sm">
          {NOTICES.map((notice) => (
            <li key={notice.name} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
              <span className="w-28 shrink-0 font-medium">{notice.name}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{notice.name === 'Node.js' ? node : ''}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{notice.license}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function statusText(checking: boolean, result: UpdateCheck | null, error: string | null) {
  if (checking) {
    return t('update.checking')
  }
  if (error) {
    return t('update.failed')
  }
  if (result?.kind === 'available') {
    return t('update.available', { version: result.version })
  }
  if (result?.kind === 'none') {
    return t('update.none')
  }
  return result ? t('update.latest') : ''
}

function Update({ onOpenLink }: { onOpenLink: (url: string) => void }) {
  const [state, setState] = useState<{ checking: boolean; result: UpdateCheck | null; error: string | null }>({ checking: true, result: null, error: null })
  const [checkedAt, setCheckedAt] = useState(() => localStorage.getItem(CHECKED_KEY))
  const { checking, result, error } = state

  const check = async () => {
    setState({ checking: true, result: null, error: null })
    try {
      setState({ checking: false, result: await checkForUpdate(), error: null })
      const now = new Date().toISOString()
      localStorage.setItem(CHECKED_KEY, now)
      setCheckedAt(now)
    } catch (failure) {
      setState({ checking: false, result: null, error: failure instanceof Error ? failure.message : String(failure) })
    }
  }

  useEffect(() => {
    void check()
  }, [])

  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-4 rounded-lg border bg-card/60 px-4 py-4">
        <div className="grid min-w-0 flex-1 gap-1">
          <span className="font-mono text-lg">v{APP_VERSION}</span>
          <span data-testid="update-status" className={`text-sm ${result?.kind === 'available' ? 'text-sky-300' : error ? 'text-red-300' : 'text-muted-foreground'}`}>
            {statusText(checking, result, error)}
          </span>
          {error && <span className="truncate text-xs text-muted-foreground">{error}</span>}
        </div>
        {result?.kind === 'available' && (
          <Button size="sm" onClick={() => onOpenLink(result.url)}>
            <Download />
            {t('update.get', { version: result.version })}
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={checking} onClick={() => void check()}>
          {checking ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
          {t('update.check')}
        </Button>
      </div>

      {result?.kind === 'available' && result.notes && (
        <section className="grid gap-2">
          <h2 className="text-sm font-medium">{t('update.changes')}</h2>
          <div className="max-h-80 overflow-y-auto rounded-lg border bg-card/60 px-4 py-3">
            <Markdown content={result.notes} onOpenLink={onOpenLink} />
          </div>
        </section>
      )}

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        {checkedAt && <span>{t('update.lastChecked', { time: formatDateTime(checkedAt) })}</span>}
        <button type="button" className="text-sky-300 underline-offset-2 hover:underline" onClick={() => onOpenLink(RELEASES_URL)}>
          {t('update.releases')}
        </button>
      </div>
    </div>
  )
}

/** 앱 정보, 실행 환경, 업데이트를 보는 화면. 창을 띄우지 않고 작업 화면 자리를 대신한다 */
export function SettingsPage({ general, tab, onTab, onBack, onOpenLink }: Props) {
  const env = useEnvironment()
  const current = MENU.find((item) => item.id === tab) ?? MENU[0]

  return (
    <div data-testid="settings" className="flex min-h-0 flex-1">
      <nav className="flex w-56 shrink-0 flex-col gap-1 border-r p-3">
        <Button variant="ghost" size="sm" className="mb-2 justify-start" onClick={onBack}>
          <ArrowLeft />
          {t('settings.back')}
        </Button>
        <span className="px-2.5 pb-1 text-xs text-muted-foreground">{t('settings.title')}</span>
        {MENU.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.id === tab ? 'page' : undefined}
            className={`flex h-8 items-center gap-2 rounded-lg px-2.5 text-left text-sm [&_svg]:size-4 ${item.id === tab ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'}`}
            onClick={() => onTab(item.id)}
          >
            {item.icon}
            {t(item.label)}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-2xl gap-6 px-8 py-8">
          <h1 className="text-lg font-semibold">{t(current.label)}</h1>
          {tab === 'general' && <><General />{general}</>}
          {tab === 'about' && <About node={env.node} onOpenLink={onOpenLink} />}
          {tab === 'environment' && <Checklist env={env} />}
          {tab === 'update' && <Update onOpenLink={onOpenLink} />}
        </div>
      </div>
    </div>
  )
}
