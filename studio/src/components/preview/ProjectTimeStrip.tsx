import type { RenderedTimeline } from '@engine/renderedTimeline'
import { CaptionRanges } from '@/components/preview/CaptionRanges'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { type CaptionRange, timePercent } from '@/lib/timeStrip'
import { cn } from '@/lib/utils'

interface Props {
  overview: RenderedTimeline
  indices: readonly (number | null)[]
  captions: readonly CaptionRange[]
  selection: number | null
  seconds: number
  onSeek: (time: number, index: number | null) => void
}

export function ProjectTimeStrip({ overview, indices, captions, selection, seconds, onSeek }: Props) {
  const { segments, duration } = overview
  const active = segments.findLastIndex((segment) => segment.start <= seconds)
  return (
    <div data-testid="project-time-strip" className="flex shrink-0 flex-col gap-2 border-t bg-background px-4 py-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t('timeStrip.project')}</span>
        <span className="font-mono text-sky-400 tabular-nums">{formatSeconds(seconds)} / {formatSeconds(duration)}</span>
      </div>
      <div className="relative h-8 rounded-sm bg-muted/60">
        {segments.map((segment, index) => {
          const kind = t(segment.kind === 'cover' ? 'timeline.cover' : 'timeStrip.sceneItem')
          const title = segment.kind === 'cover' ? segment.title : segment.scene
          const overlap = segment.overlap > 0 ? t('timeStrip.overlap', { time: formatSeconds(segment.overlap) }) : ''
          const unmatched = indices[index] === null ? t('timeStrip.itemMissing') : ''
          const label = [kind, title, formatSeconds(segment.start), overlap, unmatched].filter(Boolean).join(' · ')
          const selected = indices[index] !== null && indices[index] === selection
          return (
            <button
              key={index}
              type="button"
              aria-label={label}
              aria-pressed={selected}
              title={label}
              data-testid={`rendered-segment-${index}`}
              className={cn('absolute inset-y-0 min-w-px overflow-hidden rounded-sm border px-1 text-left text-xs focus-visible:outline-2 focus-visible:-outline-offset-2',
                segment.kind === 'cover' ? 'border-indigo-400/65 bg-indigo-900 text-indigo-100' : 'border-sky-400/65 bg-sky-900 text-sky-100',
                (active === index || selected) && 'border-white')}
              style={{ left: `${timePercent(segment.start, duration)}%`, width: `${timePercent(segment.duration, duration)}%` }}
              onClick={() => onSeek(segment.start, indices[index])}
            >
              {segment.overlap > 0 && (
                <span
                  aria-hidden="true"
                  data-testid={`transition-overlap-${index}`}
                  className="pointer-events-none absolute inset-y-0 left-0 border-r border-white/35 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgba(255,255,255,.14)_4px_6px)]"
                  style={{ width: `${timePercent(segment.overlap, segment.duration)}%` }}
                />
              )}
              <span className="relative block truncate">{title || kind}</span>
            </button>
          )
        })}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 w-px bg-sky-200" style={{ left: `${timePercent(seconds, duration)}%` }} />
      </div>
      <CaptionRanges ranges={captions} seconds={seconds} onSelect={(_, time) => onSeek(time, null)} />
    </div>
  )
}
