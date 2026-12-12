import { useMemo, useRef, useState } from 'react'
import { TimeStrip } from '@/components/preview/TimeStrip'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { sortedTakeMarks } from '@/lib/preview'
import { type CaptionBar, type CaptionDraft, type CaptionEdge, type CaptionEdgeChange, captionBars, captionEdgeChange, captionEdgeTime, keyTime, timeAt, timePercent } from '@/lib/timeStrip'
import type { Caption } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'

interface Props {
  scene: string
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

export function SceneTimeStrip({ scene, take, captions, playhead, onSeek, onEdit }: Props) {
  const { duration } = take
  const { bars, missing } = useMemo(() => captionBars(captions, take), [captions, take])
  const ranges = useMemo(() => bars.map((bar) => ({
    ...bar,
    text: captions[bar.index]?.text || t('timeStrip.caption', { index: bar.index + 1 }),
  })), [bars, captions])
  const marks = useMemo(() => sortedTakeMarks(duration, take.marks).filter((point) => point.kind === 'mark'), [duration, take.marks])
  const [selected, setSelected] = useState<number | null>(null)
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
        if (event.button !== 0 || !captionTrack.current || drag.current) {
          return
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          caption: captions[bar.index], bar, edge, pointer: event.pointerId, startX: event.clientX,
          origin: captionTrack.current.getBoundingClientRect(),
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
        const next = keyTime(event.key, time, duration)
        if (next !== null) {
          event.preventDefault()
          setSelected(bar.index)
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
      selectedCaption={selected}
      onCaptionSelect={setSelected}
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
