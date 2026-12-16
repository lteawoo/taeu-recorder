import { Clapperboard, FolderOpen, FolderPlus, PlayCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { SiteLink } from '@/components/SiteLink'
import { Checklist } from '@/components/setup/Checklist'
import { t } from '@/i18n'
import { useEnvironment } from '@/setup/useEnvironment'

interface Props {
  onOpenLink: (url: string) => void
  onExample: () => void
  onNew: () => void
  onOpen: () => void
}

function StartButton({ icon, title, note, onClick, primary }: { icon: ReactNode; title: string; note: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`grid gap-1 rounded-lg border p-3 text-left transition-colors hover:bg-accent ${primary ? 'border-sky-300/40 bg-sky-300/10' : 'bg-card/60'}`}
    >
      <span className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4">
        {icon}
        {title}
      </span>
      <span className="text-xs leading-5 text-muted-foreground">{note}</span>
    </button>
  )
}

/** 열린 프로젝트가 없을 때의 첫 화면. 환경을 확인하고 시작할 길을 고르게 한다 */
export function Welcome({ onExample, onNew, onOpen, onOpenLink }: Props) {
  const env = useEnvironment()

  return (
    <div data-testid="welcome" className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid w-full max-w-3xl gap-6 px-6 py-7">
        <header className="flex items-start gap-3">
          <Clapperboard className="mt-1 size-6 shrink-0 text-sky-300" />
          <div className="grid flex-1 gap-1">
            <h1 className="text-xl font-semibold">taeu-recorder</h1>
            <p className="text-sm text-muted-foreground">{t('welcome.tagline')}</p>
          </div>
        </header>

        <section className="grid gap-2">
          <h2 className="text-sm font-medium">{t('welcome.start')}</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <StartButton primary icon={<PlayCircle />} title={t('welcome.example.title')} note={t('welcome.example.note')} onClick={onExample} />
            <StartButton icon={<FolderPlus />} title={t('topbar.newProject')} note={t('welcome.new.note')} onClick={onNew} />
            <StartButton icon={<FolderOpen />} title={t('topbar.openProject')} note={t('welcome.open.note')} onClick={onOpen} />
          </div>
          <SiteLink page="guide" onOpenLink={onOpenLink} />
        </section>
        <Checklist env={env} title={t('settings.environment')} />
      </div>
    </div>
  )
}
