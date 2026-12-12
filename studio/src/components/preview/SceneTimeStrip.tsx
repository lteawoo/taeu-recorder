import { type PointerEvent, useMemo, useRef, useState } from 'react'
import { TimeStrip } from '@/components/preview/TimeStrip'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { sortedTakeMarks } from '@/lib/preview'
import { type CaptionBar, type CaptionDraft, type CaptionEdge, type CaptionEdgeChange, captionBars, captionEdgeChange, captionEdgeTime, dragCaption, keyTime, timeAt, timePercent } from '@/lib/timeStrip'
import type { Caption } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'

interface Props {
  trimStart: number
  trimEnd: number
  scene: string
  take: Take
  captions: readonly Caption[]
  selected: number | null
  onCaptionSelect: (index: number) => void
  playhead: number
  onSeek: (time: number) => void
  onEdit: (index: number, change: CaptionEdgeChange) => void
}

interface Drag {
  caption: Caption
  pointer: number
  startX: number
  origin: DOMRect
}

export function SceneTimeStrip({ trimStart, trimEnd, scene, take, captions, selected, onCaptionSelect, playhead, onSeek, onEdit }: Props) {
  const { duration } = take
  const { bars, missing } = useMemo(() => captionBars(captions, take), [captions, take])
  const ranges = useMemo(() => bars.map((bar) => ({
    ...bar,
    text: captions[bar.index]?.text || t('timeStrip.caption', { index: bar.index + 1 }),
  })), [bars, captions])
  const marks = useMemo(() => sortedTakeMarks(duration, take.marks).filter((point) => point.kind === 'mark'), [duration, take.marks])
  const [draft, setDraft] = useState<CaptionDraft | null>(null)
  const drag = useRef<Drag | null>(null)
  const captionTrack = useRef<HTMLDivElement>(null)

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

  const dragProps = (bar: CaptionBar, edge: CaptionEdge | 'move') => {
    const preview = (event: PointerEvent<HTMLButtonElement>) => {
      const active = drag.current
      if (!active || active.pointer !== event.pointerId || !captionTrack.current) return
      const rect = captionTrack.current.getBoundingClientRect()
      const delta = event.clientX - active.startX + active.origin.left - rect.left
      if (Math.abs(delta) < 3) return
      const time = edge === 'move'
        ? bar.from + delta / rect.width * duration
        : timeAt(event.clientX, rect, duration)
      const anchors = event.altKey ? [] : [0, duration, ...marks.map((mark) => mark.time)]
      return dragCaption(bar, edge, time, duration, anchors, 7 / rect.width * duration)
    }
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || !captionTrack.current || drag.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          caption: captions[bar.index], pointer: event.pointerId, startX: event.clientX,
          origin: captionTrack.current.getBoundingClientRect(),
        }
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        if (drag.current?.pointer === event.pointerId) setDraft(preview(event) ?? null)
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        const active = drag.current
        if (active?.pointer !== event.pointerId) return
        const next = preview(event)
        stopDrag()
        if (!next || captions[bar.index] !== active.caption) return
        if (Math.abs(next.from - bar.from) < 1e-8 && Math.abs(next.to - bar.to) < 1e-8) return
        const change = edge === 'end' ? { until: next.to } : captionEdgeChange(active.caption, 'start', next.from, take)
        if (edge === 'move') {
          change.until = Number(next.to.toFixed(8))
          onCaptionSelect(bar.index)
        }
        onEdit(bar.index, change)
        onSeek(edge === 'end' ? next.to : next.from)
      },
      onLostPointerCapture: stopDrag,
      onPointerCancel: stopDrag,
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
      className="absolute inset-y-0 z-10 w-3 touch-none cursor-ew-resize rounded-sm border border-teal-500/70 bg-teal-200/85 hover:bg-white focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-sky-400"
      style={{
        left: edge === 'start'
          ? `clamp(0px, calc(${timePercent(time, duration)}% - 10px), calc(100% - 24px))`
          : `clamp(12px, calc(${timePercent(time, duration)}% - 2px), calc(100% - 12px))`,
      }}
      {...dragProps(bar, edge)}
      onKeyDown={(event) => {
        const next = keyTime(event.key, time, duration)
        if (next !== null) {
          event.preventDefault()
          editEdge(bar, edge, next)
        }
      }}
    />
  )

  return (
    <TimeStrip
      title={t('timeStrip.scene')}
      duration={duration}
      seconds={playhead}
      captions={ranges}
      onSeek={onSeek}
      testId="scene-time-strip"
      rulerTestId="scene-time-ruler"
      playheadTestId="take-playhead"
      captionTrackRef={captionTrack}
      captionDraft={draft}
      moveProps={(bar) => dragProps(bar, 'move')}
      selectedCaption={selected}
      onCaptionSelect={onCaptionSelect}
      renderCaptionHandles={(bar, { from, to }) => <>{handle(bar, 'start', from)}{handle(bar, 'end', to)}</>}
      videoTrack={
        <>
          <button
            type="button"
            data-testid="scene-video-clip"
            className="absolute inset-0 overflow-hidden rounded-sm border border-white bg-sky-900 px-1 text-left text-xs text-sky-100 focus-visible:outline-2 focus-visible:-outline-offset-2"
            onClick={() => onSeek(0)}
          >
            <span className="block truncate">{scene}</span>
          </button>
          <span data-testid="trim-start" className="pointer-events-none absolute inset-y-0 left-0 border-r border-amber-300 bg-black/70" style={{ width: `${timePercent(trimStart, duration)}%` }} />
          <span data-testid="trim-end" className="pointer-events-none absolute inset-y-0 right-0 border-l border-amber-300 bg-black/70" style={{ width: `${100 - timePercent(trimEnd, duration)}%` }} />
          {marks.map(({ name, time }) => (
            <button
              key={name}
              type="button"
              aria-label={t('timeStrip.mark', { name, time: formatSeconds(time) })}
              title={`${name} · ${formatSeconds(time)}`}
              className="absolute -bottom-0.5 z-10 flex size-4 -translate-x-1/2 items-center justify-center rounded-sm text-amber-300 hover:bg-amber-500/20 focus:z-20 focus-visible:outline-2"
              style={{ left: `clamp(8px, ${timePercent(time, duration)}%, calc(100% - 8px))` }}
              onClick={() => onSeek(time)}
            ><span className="size-2 rotate-45 rounded-[1px] bg-current" aria-hidden="true" /></button>
          ))}
        </>
      }
    >
      {missing.length > 0 && <p className="text-xs text-amber-400">{t('timeStrip.missingMarks', { count: missing.length })}</p>}
    </TimeStrip>
  )
}
