import { type Language, getLanguage, t } from '@/i18n'

const LOCALE: Record<Language, string> = { en: 'en-US', ko: 'ko-KR' }
const formatters = new Map<Language, Intl.DateTimeFormat>()

function dateTime() {
  const language = getLanguage()
  let formatter = formatters.get(language)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE[language], { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    formatters.set(language, formatter)
  }
  return formatter
}

export function formatSeconds(seconds: number, precision = 1) {
  return t('format.seconds', { value: Number(seconds.toFixed(precision)) })
}

export function formatCaptionRange(from: number, to: number) {
  return `${formatSeconds(from, 3)} – ${formatSeconds(to, 3)}`
}

export function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTime().format(date)
}

export function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}…` : text
}
