import { Minus, Plus } from 'lucide-react'
import { type ButtonHTMLAttributes, type PointerEvent, type ReactNode, type Ref, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePanelSize } from '@/components/PanelResize'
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
  moveProps?: (bar: CaptionRange) => ButtonHTMLAttributes<HTMLButtonElement>
  captionTrackRef?: Ref<HTMLDivElement>
  captionDraft?: CaptionDraft | null
  selectedCaption?: number | null
  onCaptionSelect: (index: number) => void
  renderCaptionHandles?: (caption: CaptionRange, displayed: CaptionRange) => ReactNode
  children?: ReactNode
}

export function TimeStrip({
  title, duration, seconds, videoTrack, captions, onSeek, testId, rulerTestId,
  playheadTestId, moveProps, captionTrackRef, captionDraft, selectedCaption, onCaptionSelect, renderCaptionHandles, children,
}: Props) {
  const playhead = clampTime(seconds, duration)
  const panel = usePanelSize('bottom')
  const [zoom, setZoom] = useState(1)
  const viewport = useRef<HTMLDivElement>(null)
  const dragStart = useRef(0)
  const previousZoom = useRef(zoom)
  useLayoutEffect(() => {
    const area = viewport.current
    if (!area) return
    const width = area.clientWidth - 56
    const x = playhead / duration * width * zoom
    if (previousZoom.current !== zoom || x < area.scrollLeft || x > area.scrollLeft + width) {
      area.scrollLeft = x - width / 2
    }
    previousZoom.current = zoom
  }, [zoom, playhead, duration])
  const tracks = useMemo(() => captionTracks(captions), [captions])

  // Keep the track assignment stable while a handle has pointer capture.
  const displayedRange = (caption: CaptionRange): CaptionRange => {
    if (captionDraft?.index !== caption.index) return caption
    return { ...caption, ...captionDraft }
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
    <section aria-label={title} data-testid={testId} style={{ height: `min(${panel.size}px, 60%)` }} className="relative flex shrink-0 flex-col gap-2 border-t bg-background px-4 py-2">
      {panel.separator}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{title}</span>
        <div className="flex items-center gap-1">
          <button type="button" aria-label={t('timeStrip.zoomOut')} disabled={zoom === 1} className="rounded p-1 hover:bg-accent disabled:opacity-30" onClick={() => setZoom(zoom / 2)}><Minus size={13} /></button>
          <button type="button" aria-label={t('timeStrip.fit')} title={t('timeStrip.fit')} className="w-8 rounded font-mono hover:bg-accent" onClick={() => setZoom(1)}>{zoom}×</button>
          <button type="button" aria-label={t('timeStrip.zoomIn')} disabled={zoom === 32} className="rounded p-1 hover:bg-accent disabled:opacity-30" onClick={() => setZoom(zoom * 2)}><Plus size={13} /></button>
        </div>
        {details && (
          <span data-testid="caption-timing" className="order-last font-mono text-teal-200 tabular-nums" title={details.text}>
            {formatCaptionRange(details.from, details.to)} · {t('timeStrip.length', { time: formatSeconds(Math.max(0, details.to - details.from), 3) })}
          </span>
        )}
        <span data-testid={playheadTestId} className="font-mono text-sky-400 tabular-nums">{formatSeconds(playhead)} / {formatSeconds(duration)}</span>
      </div>
      <div ref={viewport} data-testid="timeline-viewport" className="min-h-0 flex-1 space-y-2 overflow-auto">
        <div style={{ width: `calc(${zoom * 100}% - ${(zoom - 1) * 56}px)` }} className="relative grid grid-cols-[56px_minmax(0,1fr)] gap-y-1">
          <div aria-hidden="true" className="sticky top-0 left-0 z-40 col-start-1 row-start-1 bg-background" />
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
              const next = event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
                ? playhead + (event.key === 'ArrowRight' ? 1 : -1)
                : keyTime(event.key, playhead, duration)
              if (next !== null) {
                event.preventDefault()
                onSeek(clampTime(next, duration))
              }
            }}
          >
            {rulerTicks(duration, zoom).map((tick) => (
              <span
                key={tick}
                className={cn('pointer-events-none absolute bottom-0 border-l border-border pt-1 pl-1 font-mono text-[10px] whitespace-nowrap text-muted-foreground',
                  tick === duration && '-translate-x-full border-r border-l-0 pr-1 pl-0')}
                style={{ left: `${timePercent(tick, duration)}%` }}
              >{formatSeconds(tick, zoom > 1 || duration < 1 ? 3 : 1)}</span>
            ))}
          </div>

          <span className="sticky left-0 z-40 col-start-1 row-start-2 flex items-center bg-background text-xs text-muted-foreground">{t('timeStrip.videoTrack')}</span>
          <div data-testid="video-track" className="relative col-start-2 row-start-2 h-8 rounded-sm bg-muted/40">{videoTrack}</div>

          <span className="sticky left-0 z-40 col-start-1 row-start-3 bg-background pt-1 text-xs text-muted-foreground">{t('timeStrip.captionTrack')}</span>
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
                        {...moveProps?.(caption)}
                        onPointerDownCapture={(event) => { dragStart.current = event.clientX }}
                        title={`${text} · ${formatCaptionRange(from, to)}${moveProps ? ' · ' + t('timeStrip.move') : ''}`}
                        aria-label={`${text} · ${formatCaptionRange(from, to)}`}
                        aria-current={playhead >= from && playhead < to ? 'time' : undefined}
                        aria-pressed={selected}
                        data-testid={`caption-bar-${caption.index}`}
                        className={cn('absolute inset-y-0 min-w-px overflow-hidden rounded-sm border border-teal-500/55 bg-teal-500/20 text-left text-[11px] text-teal-100 hover:bg-teal-500/35 aria-[current=time]:bg-teal-600 focus-visible:outline-2 focus-visible:-outline-offset-2',
                          moveProps && 'touch-none cursor-grab select-none active:cursor-grabbing',
                          selected && 'border-white',
                          renderCaptionHandles && to - from < 0.2 - 1e-9 && 'border-dashed')}
                        style={{ left: `${left}%`, width: `${Math.max(0, timePercent(to, duration) - left)}%` }}
                        onClick={(event) => {
                          if (moveProps && event.detail && Math.abs(event.clientX - dragStart.current) >= 3) return
                          selectCaption(caption.index, from)
                        }}
                      ><span className={cn('block truncate px-2', selected && renderCaptionHandles && 'px-3.5')}>{text}</span></button>
                      {selected && renderCaptionHandles?.(caption, displayed)}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 col-start-2 row-start-1 row-end-4">
            {captionDraft?.snap !== undefined && (
              <div data-testid="snap-guide" className="absolute inset-y-0 w-px bg-amber-300" style={{ left: `${timePercent(captionDraft.snap, duration)}%` }} />
            )}
            <div data-testid="timeline-playhead" className="absolute inset-y-0 w-px bg-sky-300 before:absolute before:-left-1 before:border-x-4 before:border-t-[6px] before:border-transparent before:border-t-sky-300" style={{ left: `min(${timePercent(playhead, duration)}%, calc(100% - 1px))` }} />
          </div>
        </div>
        {children}
      </div>
    </section>
  )
}
