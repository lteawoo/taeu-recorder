import { type PointerEvent, type ReactNode, type Ref, useMemo } from 'react'
import { t } from '@/i18n'
import { formatCaptionRange, formatSeconds } from '@/lib/format'
import { type CaptionDraft, type CaptionRange, captionTracks, clampTime, keyTime, rulerTicks, timeAt, timePercent } from '@/lib/timeStrip'
import { cn } from '@/lib/utils'

interface Props {
  title: string
  duration: number
  seconds: number
  videoTrack: ReactNode
  captions: readonly CaptionRange[]
  onSeek: (seconds: number) => void
  testId: string
  rulerTestId: string
  playheadTestId?: string
  captionTrackRef?: Ref<HTMLDivElement>
  captionDraft?: CaptionDraft | null
  selectedCaption?: number | null
  onCaptionSelect: (index: number) => void
  renderCaptionHandles?: (caption: CaptionRange, displayed: CaptionRange) => ReactNode
  children?: ReactNode
}

export function TimeStrip({
  title, duration, seconds, videoTrack, captions, onSeek, testId, rulerTestId,
  playheadTestId, captionTrackRef, captionDraft, selectedCaption, onCaptionSelect, renderCaptionHandles, children,
}: Props) {
  const playhead = clampTime(seconds, duration)
  const tracks = useMemo(() => captionTracks(captions), [captions])

  // Keep the track assignment stable while a handle has pointer capture.
  const displayedRange = (caption: CaptionRange): CaptionRange => {
    if (captionDraft?.index !== caption.index) return caption
    return captionDraft.edge === 'start' ? { ...caption, from: captionDraft.time } : { ...caption, to: captionDraft.time }
  }
  const selectedBar = captions.find((caption) => caption.index === selectedCaption)
  const details = selectedBar && displayedRange(selectedBar)
  const selectCaption = (index: number, time: number) => {
    onCaptionSelect(index)
    onSeek(time)
  }
  const seekFromRuler = (event: PointerEvent<HTMLDivElement>) => {
    onSeek(timeAt(event.clientX, event.currentTarget.getBoundingClientRect(), duration))
  }

  return (
    <section aria-label={title} data-testid={testId} className="flex h-[min(10.75rem,45%)] shrink-0 flex-col gap-2 border-t bg-background px-4 py-2">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{title}</span>
        {details && (
          <span data-testid="caption-timing" className="font-mono text-teal-200 tabular-nums" title={details.text}>
            {formatCaptionRange(details.from, details.to)} · {t('timeStrip.length', { time: formatSeconds(Math.max(0, details.to - details.from), 3) })}
          </span>
        )}
        <span data-testid={playheadTestId} className="font-mono text-sky-400 tabular-nums">{formatSeconds(playhead)} / {formatSeconds(duration)}</span>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        <div className="relative grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2 gap-y-1">
          <div
            role="slider"
            tabIndex={0}
            aria-label={t('timeStrip.seek')}
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={playhead}
            aria-valuetext={formatSeconds(playhead)}
            data-testid={rulerTestId}
            className="sticky top-0 z-20 col-start-2 row-start-1 h-6 touch-none cursor-ew-resize rounded-sm border-b border-border bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400"
            onPointerDown={(event) => {
              if (event.button === 0) {
                event.currentTarget.setPointerCapture(event.pointerId)
                seekFromRuler(event)
              }
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) seekFromRuler(event)
            }}
            onKeyDown={(event) => {
              const next = keyTime(event.key, playhead, duration)
              if (next !== null) {
                event.preventDefault()
                onSeek(clampTime(next, duration))
              }
            }}
          >
            {rulerTicks(duration).map((tick) => (
              <span
                key={tick}
                className={cn('pointer-events-none absolute bottom-0 border-l border-border pt-1 pl-1 font-mono text-[10px] whitespace-nowrap text-muted-foreground',
                  tick === duration && '-translate-x-full border-r border-l-0 pr-1 pl-0')}
                style={{ left: `${timePercent(tick, duration)}%` }}
              >{formatSeconds(tick, duration < 1 ? 3 : 1)}</span>
            ))}
          </div>

          <span className="col-start-1 row-start-2 self-center text-xs text-muted-foreground">{t('timeStrip.videoTrack')}</span>
          <div data-testid="video-track" className="relative col-start-2 row-start-2 h-8 rounded-sm bg-muted/40">{videoTrack}</div>

          <span className="col-start-1 row-start-3 mt-1 text-xs text-muted-foreground">{t('timeStrip.captionTrack')}</span>
          <div ref={captionTrackRef} data-testid="caption-track" className="col-start-2 row-start-3 space-y-1">
            {tracks.length === 0 && <div className="h-6 rounded-sm bg-muted/40" />}
            {tracks.map((track, index) => (
              <div className="relative h-6 rounded-sm bg-muted/40" key={index}>
                {track.map((caption) => {
                  const displayed = displayedRange(caption)
                  const { from, to, text } = displayed
                  const left = timePercent(from, duration)
                  const selected = selectedCaption === caption.index
                  return (
                    <div key={caption.index}>
                      <button
                        type="button"
                        title={`${text} · ${formatCaptionRange(from, to)}`}
                        aria-label={`${text} · ${formatCaptionRange(from, to)}`}
                        aria-current={playhead >= from && playhead < to ? 'time' : undefined}
                        aria-pressed={selected}
                        data-testid={`caption-bar-${caption.index}`}
                        className={cn('absolute inset-y-0 min-w-px overflow-hidden rounded-sm border border-teal-500/55 bg-teal-500/20 text-left text-[11px] text-teal-100 hover:bg-teal-500/35 aria-[current=time]:bg-teal-600 focus-visible:outline-2 focus-visible:-outline-offset-2',
                          selected && 'border-white',
                          renderCaptionHandles && to - from < 0.2 - 1e-9 && 'border-dashed')}
                        style={{ left: `${left}%`, width: `${Math.max(0, timePercent(to, duration) - left)}%` }}
                        onClick={() => selectCaption(caption.index, from)}
                      ><span className={cn('block truncate px-2', selected && renderCaptionHandles && 'px-3.5')}>{text}</span></button>
                      {selected && renderCaptionHandles?.(caption, displayed)}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 col-start-2 row-start-1 row-end-4">
            <div data-testid="timeline-playhead" className="absolute inset-y-0 w-px bg-sky-300" style={{ left: `min(${timePercent(playhead, duration)}%, calc(100% - 1px))` }} />
          </div>
        </div>
        {children}
      </div>
    </section>
  )
}
