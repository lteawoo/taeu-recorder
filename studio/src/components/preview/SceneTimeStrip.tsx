import { type KeyboardEvent, type PointerEvent, useMemo, useRef, useState } from 'react'
import { CaptionRanges } from '@/components/preview/CaptionRanges'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { sortedTakeMarks } from '@/lib/preview'
import { type CaptionBar, type CaptionEdge, type CaptionEdgeChange, captionBars, captionEdgeChange, captionEdgeTime, captionTracks, clampTime, rulerTicks, timePercent } from '@/lib/timeStrip'
import { cn } from '@/lib/utils'
import type { Caption } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'

interface Props {
  take: Take
  captions: readonly Caption[]
  playhead: number
  onSeek: (time: number) => void
  onEdit: (index: number, change: CaptionEdgeChange) => void
}

interface Drag {
  caption: Caption
  bar: CaptionBar
  edge: CaptionEdge
  pointer: number
  startX: number
  origin: DOMRect
}

function keyTime(event: KeyboardEvent, time: number, duration: number): number | null {
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return time - 0.1
    case 'ArrowRight':
    case 'ArrowUp':
      return time + 0.1
    case 'Home':
      return 0
    case 'End':
      return duration
    default:
      return null
  }
}

function timeAt(x: number, rect: DOMRect, duration: number) {
  return clampTime((x - rect.left) / Math.max(1, rect.width) * duration, duration)
}

export function SceneTimeStrip({ take, captions, playhead, onSeek, onEdit }: Props) {
  const { duration } = take
  const { bars, missing } = useMemo(() => captionBars(captions, take), [captions, take])
  const tracks = useMemo(() => captionTracks(bars), [bars])
  const marks = useMemo(() => sortedTakeMarks(duration, take.marks).filter((point) => point.kind === 'mark'), [duration, take.marks])
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState<{ index: number; edge: CaptionEdge; time: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const safePlayhead = clampTime(playhead, duration)

  const displayedSpan = (bar: CaptionBar) => ({
    from: draft?.index === bar.index && draft.edge === 'start' ? draft.time : bar.from,
    to: draft?.index === bar.index && draft.edge === 'end' ? draft.time : bar.to,
  })
  const captionTitle = (index: number) => captions[index]?.text || t('timeStrip.caption', { index: index + 1 })

  const seekFromRuler = (event: PointerEvent<HTMLDivElement>) => {
    onSeek(timeAt(event.clientX, event.currentTarget.getBoundingClientRect(), duration))
  }

  const stopDrag = () => {
    drag.current = null
    setDraft(null)
  }

  const editEdge = (bar: CaptionBar, edge: CaptionEdge, time: number) => {
    const caption = captions[bar.index]
    const next = captionEdgeTime(edge, bar, time, duration)
    if (caption && Math.abs(next - (edge === 'start' ? bar.from : bar.to)) > 1e-8) {
      onEdit(bar.index, captionEdgeChange(caption, edge, next, take))
      onSeek(next)
    }
  }

  const handle = (bar: CaptionBar, edge: CaptionEdge, time: number) => (
    <button
      type="button"
      role="slider"
      aria-label={t(edge === 'start' ? 'timeStrip.captionStart' : 'timeStrip.captionEnd', { index: bar.index + 1 })}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={time}
      aria-valuetext={formatSeconds(time)}
      data-testid={`caption-${bar.index}-${edge}`}
      className="absolute inset-y-0 z-10 w-3 touch-none cursor-ew-resize rounded-sm border border-sky-500/70 bg-sky-200/85 hover:bg-white focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-sky-400"
      style={{
        left: edge === 'start'
          ? `clamp(0px, calc(${timePercent(time, duration)}% - 10px), calc(100% - 24px))`
          : `clamp(12px, calc(${timePercent(time, duration)}% - 2px), calc(100% - 12px))`,
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || !grid.current || drag.current) {
          return
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          caption: captions[bar.index], bar, edge, pointer: event.pointerId, startX: event.clientX,
          origin: grid.current.getBoundingClientRect(),
        }
        setSelected(bar.index)
      }}
      onPointerMove={(event) => {
        const active = drag.current
        if (active?.pointer === event.pointerId && Math.abs(event.clientX - active.startX) >= 2) {
          const time = captionEdgeTime(edge, active.bar, timeAt(event.clientX, active.origin, duration), duration)
          setDraft({ index: active.bar.index, edge, time })
        }
      }}
      onPointerUp={(event) => {
        const active = drag.current
        if (active?.pointer !== event.pointerId) {
          return
        }
        if (captions[active.bar.index] === active.caption && Math.abs(event.clientX - active.startX) >= 2) {
          editEdge(active.bar, active.edge, timeAt(event.clientX, active.origin, duration))
        }
        stopDrag()
      }}
      onLostPointerCapture={stopDrag}
      onPointerCancel={stopDrag}
      onKeyDown={(event) => {
        const next = keyTime(event, time, duration)
        if (next !== null) {
          event.preventDefault()
          setSelected(bar.index)
          editEdge(bar, edge, next)
        }
      }}
    />
  )

  return (
    <div data-testid="scene-time-strip" className="flex shrink-0 flex-col gap-2 border-t bg-background px-4 py-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t('timeStrip.scene')}</span>
        <span className="font-mono text-sky-400 tabular-nums" data-testid="take-playhead">{t('preview.playhead', { time: formatSeconds(safePlayhead) })}</span>
      </div>
      <div ref={grid} className="relative mx-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('timeStrip.seek')}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={safePlayhead}
          aria-valuetext={formatSeconds(safePlayhead)}
          data-testid="scene-time-ruler"
          className="relative h-6 touch-none cursor-ew-resize rounded-sm border-b border-border bg-muted/40 focus-visible:outline-2 focus-visible:outline-sky-400"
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
            const next = keyTime(event, safePlayhead, duration)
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
            >{t('format.seconds', { value: Number(tick.toFixed(duration < 1 ? 2 : 1)) })}</span>
          ))}
        </div>
        {marks.length > 0 && (
          <div className="relative h-5">
            {marks.map(({ name, time }) => (
              <button
                key={name}
                type="button"
                aria-label={t('timeStrip.mark', { name, time: formatSeconds(time) })}
                title={`${name} · ${formatSeconds(time)}`}
                className="absolute top-0 z-10 flex size-5 -translate-x-1/2 items-center justify-center rounded-sm text-amber-300 hover:bg-amber-500/20 focus:z-20 focus-visible:outline-2"
                style={{ left: `${timePercent(time, duration)}%` }}
                onClick={() => onSeek(time)}
              ><span className="size-2 rotate-45 rounded-[1px] bg-current" aria-hidden="true" /></button>
            ))}
          </div>
        )}
        <div className="max-h-24 space-y-1 overflow-x-hidden overflow-y-auto py-1">
          {tracks.map((track, index) => (
            <div className="relative h-6 rounded-sm bg-muted/40" key={index}>
              {track.map((bar) => {
                const { from, to } = displayedSpan(bar)
                const title = captionTitle(bar.index)
                return (
                  <div key={bar.index}>
                    <button
                      type="button"
                      title={`${title} · ${formatSeconds(from)} – ${formatSeconds(to)}`}
                      aria-pressed={selected === bar.index}
                      className={cn('absolute inset-y-0 min-w-px truncate rounded-sm border border-sky-500/55 bg-sky-500/20 px-2 text-left text-[11px] text-sky-100 focus-visible:outline-2',
                        selected === bar.index && 'border-sky-200 bg-sky-500/45',
                        to - from < 0.2 - 1e-9 && 'border-dashed')}
                      style={{ left: `${timePercent(from, duration)}%`, width: `${timePercent(Math.max(0, to - from), duration)}%` }}
                      onClick={() => { setSelected(bar.index); onSeek(from) }}
                    >{title}</button>
                    {handle(bar, 'start', from)}
                    {handle(bar, 'end', to)}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-20 w-px bg-sky-300" style={{ left: `${timePercent(safePlayhead, duration)}%` }} />
      </div>
      <CaptionRanges
        ranges={bars.map((bar) => ({
          ...bar,
          ...displayedSpan(bar),
          text: captionTitle(bar.index),
        }))}
        seconds={safePlayhead}
        onSelect={(index, time) => { setSelected(index); onSeek(time) }}
      />
      {missing.length > 0 && <p className="text-xs text-amber-400">{t('timeStrip.missingMarks', { count: missing.length })}</p>}
    </div>
  )
}
