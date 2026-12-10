import { Check, KeyRound, Save, Sparkles } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { isWebUrl } from '@/project/scaffold'
import type { SiteSetupState } from '@/project/useSiteSetup'

interface Props {
  projectDir: string
  site: string
  setup: SiteSetupState
  /** 촬영·합성·AI가 도는 동안은 새로 시작하지 못한다 */
  busy: boolean
  /** 캡처 파일을 다시 읽게 하는 값 */
  version: number
  onSite: (site: string) => void
  onLogin: () => void
  onExplore: () => void
}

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

export function SetupForm({ projectDir, site, setup, busy, version, onSite, onLogin, onExplore }: Props) {
  const siteOk = isWebUrl(site.trim()) || site.startsWith('file://')

  return (
    <div className="grid gap-3">
      <Hint>{t('setup.intro')}</Hint>

      <Step index={1} title={t('setup.site')}>
        <Input aria-label={t('newProject.url')} className="font-mono" spellCheck={false} placeholder="https://" value={site} aria-invalid={site !== '' && !siteOk} onChange={(event) => onSite(event.target.value)} />
      </Step>

      <Step index={2} title={t('setup.login')} state={<Badge variant={setup.loggedIn ? 'secondary' : 'outline'}>{setup.loggedIn ? t('topbar.saved') : t('common.none')}</Badge>}>
        <Hint>{t('setup.loginHint')}</Hint>
        <Button variant="outline" size="sm" className="justify-self-start" disabled={busy || !siteOk} onClick={onLogin}>
          <KeyRound />
          {setup.loggedIn ? t('setup.loginAgain') : t('setup.loginOpen')}
        </Button>
      </Step>

      <Step
        index={3}
        title={t('setup.explore')}
        state={
          setup.notes !== null && (
            <Badge variant="secondary">
              <Check />
              {t('setup.hasNotes')}
            </Badge>
          )
        }
      >
        <Hint>{t('setup.exploreHint')}</Hint>
        <Button size="sm" className="justify-self-start" disabled={busy || !siteOk} onClick={onExplore}>
          <Sparkles />
          {t('setup.exploreButton')}
        </Button>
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
