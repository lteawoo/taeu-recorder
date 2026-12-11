import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import type { CaptionRange } from '@/lib/timeStrip'
import { cn } from '@/lib/utils'

interface Props {
  ranges: readonly CaptionRange[]
  seconds: number
  onSelect: (index: number, time: number) => void
}

export function CaptionRanges({ ranges, seconds, onSelect }: Props) {
  if (!ranges.length) return null

  return (
    <section aria-label={t('timeStrip.captionRanges')} data-testid="caption-ranges" className="grid gap-1 border-t pt-2">
      <p className="text-xs text-muted-foreground">{t('timeStrip.captionRanges')}</p>
      <ul className="max-h-[5.5rem] space-y-0.5 overflow-auto">
        {ranges.map(({ index, from, to, text }) => {
          const active = seconds >= from && seconds < to
          const timing = `${formatSeconds(from)} – ${formatSeconds(to)}`
          return (
            <li key={index}>
              <button
                type="button"
                aria-current={active ? 'time' : undefined}
                title={`${timing} · ${text}`}
                data-testid={`caption-range-${index}`}
                className={cn('flex w-full items-baseline gap-2 rounded-sm px-1.5 py-0.5 text-left text-xs hover:bg-accent focus-visible:outline-2',
                  active && 'bg-sky-500/15')}
                onClick={() => onSelect(index, from)}
              >
                <span className="w-[13ch] shrink-0 font-mono text-sky-300 tabular-nums">{timing}</span>
                <span className="min-w-0 truncate">{text}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
