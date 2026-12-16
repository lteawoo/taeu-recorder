import { ArrowUpRight, BookOpen, CircleHelp, Globe } from 'lucide-react'
import { homepage } from '../../../package.json'
import { getLanguage, t } from '@/i18n'

const pages = {
  home: { path: '', icon: Globe },
  guide: { path: 'guide/', icon: BookOpen },
  faq: { path: 'faq/', icon: CircleHelp },
}

interface Props {
  page: keyof typeof pages
  onOpenLink: (url: string) => void
}

export function SiteLink({ page, onOpenLink }: Props) {
  const { path, icon: Icon } = pages[page]
  const url = homepage + (getLanguage() === 'ko' ? 'ko/' : '') + path

  return (
    <button
      type="button"
      className="flex items-center gap-2 justify-self-start text-sm text-sky-300 underline-offset-2 hover:underline"
      title={url}
      onClick={() => onOpenLink(url)}
    >
      <Icon className="size-4" />
      {t(`site.${page}`)}
      <ArrowUpRight className="size-3.5" />
    </button>
  )
}
