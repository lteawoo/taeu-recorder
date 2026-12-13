import type { SceneDraft } from '@/agents/useSceneDraft'
import { FramePicker } from './FramePicker'
import { annotation, brandHtml } from '@engine/effects'
import { EffectMask } from './EffectMask'
import { CAPTION_POSITIONS, type CaptionPosition, captionHtml, coverHtml, frameBackdropHtml, frameGeometry, overlayCss, sectionHtml, stageRect, systemColor } from '@engine/theme'
import { PlayerControls } from './PlayerControls'
import { type CSSProperties, type Ref, useImperativeHandle, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cacheBusted } from './media'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { type EditClip, type EditPlan, cutRange, editPlan, editTime, sourceTime } from '@/lib/editPreview'
import { joinPath } from '@/lib/paths'
import { timePercent } from '@/lib/timeStrip'
import type { ProjectView } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'
import { useFitScale } from './DesignPreview'
import { TimeStrip } from './TimeStrip'

export interface EditActions {
  view: ProjectView
  busy: boolean
  onAskAt: (index: number, time: number) => void
  onCut: (item: number, cut: NonNullable<ReturnType<typeof cutRange>>) => void
  onText: (item: number, caption: number, text: string) => void
}

export interface EditPlayback {
  pauseAtSource: () => { index: number; scene: string; seconds: number } | null
  seekSource: (index: number, seconds: number) => void
}

interface Props extends EditActions {
  ref: Ref<EditPlayback>
  timingOpen: boolean
  comparing: boolean
  sceneDraft: SceneDraft
  projectDir: string
  takes: Record<string, Take>
  hidden: boolean
  selection: number | null
  pendingSeek: number | null
  onSeekHandled: () => void
  onSelect: (item: number) => void
  onPlayingItem: (item: number | null) => void
  onCaption: (item: number, caption: number) => void
}

type Cue = EditPlan['captions'][number]

function sceneEntry(clip?: EditClip) {
  return clip ? clip.start + clip.overlap : 0
}

function transitionStyle(clip: EditClip, time: number): CSSProperties {
  if (time < clip.start) return { visibility: 'hidden' }
  if (!clip.overlap || time >= clip.start + clip.overlap) return {}
  const p = (time - clip.start) / clip.overlap
  switch (clip.transition) {
    case 'slideleft': return { transform: `translateX(${100 * (1 - p)}%)` }
    case 'smoothleft': return { transform: `translateX(${100 * (1 - p * p * (3 - 2 * p))}%)` }
    case 'wipeleft': return { clipPath: `inset(0 0 0 ${100 * (1 - p)}%)` }
    case 'fadeblack': return { opacity: Math.min(1, 2 * p), filter: `brightness(${Math.max(0, 2 * p - 1)})` }
    default: return { opacity: p }
  }
}

function Layer({ clip, view, dir, time, playing, comparing, cues, edit, systems, picker }: {
  picker?: { toolbar: HTMLDivElement; draft: SceneDraft; busy: boolean; pause: (time: number) => void; select: () => void }
  comparing: boolean
  clip: EditClip; view: ProjectView; dir: string; time: number; playing: boolean
  cues: Cue[]; edit: (cue: Cue) => void; systems: string[]
}) {
  const [body, setBody] = useState<HTMLElement | null>(null)
  const mount = useCallback((frame: HTMLIFrameElement | null) => {
    const doc = frame?.contentDocument
    if (!doc) return
    doc.open()
    doc.write('<!doctype html><meta charset="utf-8"><body></body>')
    doc.close()
    setBody(doc.body)
  }, [])
  const { item, window: range, take } = clip
  const { theme, size } = view
  const css = useMemo(() => overlayCss(theme, size), [theme, size])
  const video = useRef<HTMLVideoElement>(null)
  const src = item.kind === 'scene' && take
    ? cacheBusted(joinPath(dir, '.takes', item.scene, 'take.mp4'), take.recordedAt) : ''
  const [failed, setFailed] = useState('')
  const active = time >= clip.start && time < clip.start + clip.duration
  useEffect(() => {
    const el = video.current
    if (!el || !range) return
    const sync = () => {
      const at = sourceTime(clip, time)!
      const run = playing && active
      if (Math.abs(el.currentTime - at) > (run && !el.paused ? 0.12 : 0.001)) el.currentTime = at
      el.playbackRate = range.rate
      if (!run) el.pause()
      else if (el.paused && !el.ended) void el.play().catch(() => {})
    }
    if (el.readyState >= 1) sync()
    else el.addEventListener('loadedmetadata', sync)
    return () => el.removeEventListener('loadedmetadata', sync)
  }, [body, time, playing, active, range, clip, src])
  const rect = comparing ? { x: 0, y: 0, ...size } : stageRect(size, theme)
  const at = range ? range.start + (time - clip.start) * range.rate : 0
  const effects = item.kind === 'scene' ? item.effects?.filter((e) => at >= e.from && at < e.to) ?? [] : []
  const visibleEffects = comparing ? [] : effects
  const cameras = visibleEffects.filter((e) => e.kind === 'zoom').reverse().map((e) => {
    const progress = (at - e.from) / (e.to - e.from)
    const x = e.x + ((e.endX ?? e.x) - e.x) * progress
    const y = e.y + ((e.endY ?? e.y) - e.y) * progress
    const zoom = e.zoom ?? 2
    return `translate(${x * (1 - zoom)}%,${y * (1 - zoom)}%) scale(${zoom})`
  }).join(' ')
  const framed = !comparing && frameGeometry(size, theme) !== null
  const section = item.kind === 'scene' && item.section
  return <div className="absolute inset-0" style={comparing ? undefined : transitionStyle(clip, time)}>
    <iframe title={t('live.tab') + ' ' + (clip.index + 1)} ref={mount} className="absolute inset-0 size-full border-0" />
    {body && createPortal(<>
      <style>{css + 'body{background:' + theme.caption.barBackground + '}.caption{cursor:text}body:has(.frame-picking) *:not(.frame-picking){pointer-events:none}'}</style>
      {item.kind === 'cover' ? <div dangerouslySetInnerHTML={{ __html: coverHtml(item.title, item.sub) }} /> : <>
        {framed && <div dangerouslySetInnerHTML={{ __html: frameBackdropHtml(theme) }} />}
        <div className={framed ? 'frame-video' : ''} style={framed ? undefined : { position: 'fixed', overflow: 'hidden', left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
          <div style={{ position: 'relative', width: '100%', height: '100%', transformOrigin: '0 0', transform: cameras }}>
          <video ref={video} key={src} src={src} muted playsInline preload="auto" onError={() => setFailed(src)}
            style={{ display: 'block', width: '100%', height: '100%', objectFit: comparing ? 'contain' : 'fill' }} />
          {visibleEffects.map((e, i) => (e.kind === 'mosaic' || e.kind === 'blur') &&
            <EffectMask key={i} source={video} effect={e} size={size} />)}
          </div>
        </div>
        {visibleEffects.map((e, i) => <div key={i} dangerouslySetInnerHTML={{ __html: annotation(e, rect, view.brand?.color) }} />)}
        {!comparing && section && <div dangerouslySetInnerHTML={{ __html: sectionHtml(systemColor(view.systems, systems, section[0]), ...section) }} />}
        {!comparing && cues.map((cue) => {
          if (cue.item !== clip.index || time < cue.from || time >= cue.to) return null
          const pos = item.captions[cue.caption].position as CaptionPosition
          const fade = Math.min(theme.transition.caption, (cue.to - cue.from) / 2)
          return <div key={cue.index} title={t('live.edit')} style={{ opacity: fade ? Math.min(1, (time - cue.from) / fade, (cue.to - time) / fade) : 1 }}
            onDoubleClick={() => edit(cue)}
            dangerouslySetInnerHTML={{ __html: captionHtml(cue.text, CAPTION_POSITIONS.includes(pos) ? pos : undefined) }} />
        })}
      </>}
      {!comparing && view.brand && <div dangerouslySetInnerHTML={{ __html: brandHtml(view.brand) }} />}
    </>, body)}
    {picker && body && src && failed !== src && !effects.some(e => e.kind === 'mosaic' || e.kind === 'blur') && createPortal(
      <FramePicker key={src + ':' + item.itemHash} draft={picker.draft} videoRef={video} source="recorded"
        disabled={picker.busy} onSelect={picker.select} pauseEdit={picker.pause} />, picker.toolbar)}
    {src && failed === src && <div className="absolute inset-0 grid place-items-center bg-black text-3xl text-white">{t('live.unavailable')}</div>}
  </div>
}

export function EditPreview({ ref, timingOpen, comparing, sceneDraft, view, projectDir, takes, hidden, selection, pendingSeek, onSeekHandled, onSelect,
  onPlayingItem, onCaption, onCut, onText, onAskAt, busy }: Props) {
  const plan = useMemo(() => editPlan(view, takes), [view, takes])
  const { duration, segments, captions } = plan
  const [position, setPosition] = useState(() => sceneEntry(segments.find(s => s.index === selection)))
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState<EditClip>()
  const [mark, setMark] = useState<{ plan: EditPlan; index: number; time: number }>()
  const [draft, setDraft] = useState<{ cue: Cue; text: string }>()
  const time = Math.min(position, duration)
  const active = segments.findLastIndex((clip) => clip.start <= time)
  const clip = segments[active]
  const loopEnd = segments[active + 1]?.start ?? duration
  const looping = !!loop && loop === clip && !timingOpen
  useEffect(() => { if (!looping) setLoop(undefined) }, [looping])
  const { width, height } = view.size
  const outerWidth = view.portrait ? Math.max(width, height * 9 / 16) : width
  const outerHeight = view.portrait ? outerWidth * 16 / 9 : height
  const { box, scale } = useFitScale(outerWidth, outerHeight)
  const systems = useMemo(() => [...new Set(view.timeline.flatMap((item) => item.kind === 'scene' && item.section ? [item.section[0]] : []))], [view])
  const seek = useCallback((at: number) => setPosition(Math.min(duration, Math.max(0, at))), [duration])
  useEffect(() => {
    if (timingOpen) return
    if (!hidden) onPlayingItem(clip?.index ?? null)
    return () => onPlayingItem(null)
  }, [timingOpen, hidden, clip?.index, onPlayingItem])
  useEffect(() => {
    if (timingOpen || pendingSeek === null) return
    const next = segments.find((s) => s.index === pendingSeek)
    if (next) seek(sceneEntry(next))
    onSeekHandled()
  }, [timingOpen, pendingSeek, segments, onSeekHandled, seek])
  useEffect(() => {
    if (hidden || position >= duration) setPlaying(false)
    if (position > duration) seek(duration)
  }, [hidden, position, duration, seek])
  useEffect(() => {
    if (!playing || hidden || comparing) return
    let previous = performance.now()
    let id: number
    const tick = (now: number) => {
      const dt = Math.max(0, now - previous) / 1000
      previous = now
      setPosition(at => looping ? loop.start + (at - loop.start + dt) % (loopEnd - loop.start) : Math.min(duration, at + dt))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, hidden, comparing, duration, looping, loop, loopEnd])
  useImperativeHandle(ref, () => ({
    pauseAtSource() {
      if (clip?.item.kind !== 'scene' || !clip.window) return null
      setPlaying(false)
      return { index: clip.index, scene: clip.item.scene, seconds: sourceTime(clip, time)! }
    },
    seekSource(index, seconds) {
      const position = editTime(plan, index, seconds, view.fps)
      if (position !== null) seek(position)
    },
  }))
  const toggle = () => {
    if (time >= duration) seek(0)
    setPlaying(!playing)
  }
  const edit = (cue: Cue) => {
    if (busy) return
    setPlaying(false)
    onCaption(cue.item, cue.caption)
    setDraft({ cue, text: cue.text })
  }
  const marked = mark?.plan === plan && mark.index === clip?.index ? mark.time : undefined
  const split = clip && cutRange(clip, time, time, view.fps)
  const cut = clip && marked !== undefined && marked !== time && cutRange(clip, Math.min(time, marked), Math.max(time, marked), view.fps)
  const start = active > 0 && time < clip.start + clip.overlap ? active - 1 : active
  const picker = toolbar && clip?.window && !hidden && start === active ? {
    toolbar, draft: sceneDraft, busy: busy || !!draft,
    pause: (seconds: number) => {
      setPlaying(false)
      const at = editTime(plan, clip.index, seconds, view.fps)
      if (at !== null) seek(at)
    },
    select: () => onSelect(clip.index),
  } : undefined
  if (!duration) return <div className="grid flex-1 place-items-center text-sm text-muted-foreground">{t('live.empty')}</div>
  return <div data-testid="edit-preview" className={timingOpen ? 'hidden' : 'flex min-h-0 flex-1 flex-col bg-black/40'} tabIndex={0}
    onKeyDown={(event) => {
      if (event.defaultPrevented || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.code === 'Space' && event.target === event.currentTarget) { event.preventDefault(); toggle() }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        seek(time + (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowLeft' ? -1 : 1))
      }
    }}>
    <div className="relative min-h-0 flex-1 p-3">
      <div ref={box} className="flex h-full items-center justify-center overflow-hidden">
        <div className="relative shrink-0 overflow-hidden bg-black shadow-lg" style={{ width: outerWidth * scale, height: outerHeight * scale }}>
          <div className="absolute origin-top-left" style={{ width, height, left: (outerWidth - width) * scale / 2, top: (outerHeight - height) * scale / 2, transform: `scale(${scale})` }}>
            {!timingOpen && segments.slice(start, start + 2).map((segment) =>
              <Layer key={segment.index} view={view} clip={segment} time={time} dir={projectDir} playing={playing && !hidden && !comparing} comparing={comparing && segment === clip}
                cues={captions} edit={edit} systems={systems} picker={segment === clip ? picker : undefined} />)}
          </div>
        </div>
      </div>
      {draft && !comparing && <form className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-lg border bg-background p-2 shadow-xl"
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || !draft.text.trim() || !captions.includes(draft.cue)) return
          onText(draft.cue.item, draft.cue.caption, draft.text)
          setDraft(undefined)
        }}>
        <textarea autoFocus aria-label={t('live.edit')} data-testid="edit-caption" className="min-w-0 flex-1 rounded border p-2 text-sm"
          value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          onKeyDown={(event) => { if (event.key === 'Escape') setDraft(undefined) }} />
        {!captions.includes(draft.cue) && <span role="alert">{t('batch.stale')}</span>}
        <Button size="sm" type="submit" disabled={busy || !draft.text.trim() || !captions.includes(draft.cue)}>{t('agent.apply')}</Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => setDraft(undefined)}>{t('common.cancel')}</Button>
      </form>}
    </div>
    <PlayerControls mode="edit" time={time} duration={duration} playing={playing} toggle={toggle}
      looping={looping} from={clip.start} to={loopEnd}
      onLoop={() => {
        setLoop(looping ? undefined : clip)
        if (!looping) { seek(clip.start); setPlaying(true) }
      }}
      split={!busy && split ? () => { setPlaying(false); onCut(clip.index, split) } : undefined}
      mark={!busy && clip.window ? () => {
        setPlaying(false)
        setMark(marked === undefined ? { plan, index: clip.index, time } : undefined)
      } : undefined}
      marked={marked}
      remove={!busy && cut && marked !== undefined ? () => {
        setPlaying(false)
        onCut(clip.index, cut)
        seek(Math.min(time, marked))
      } : undefined}
      ask={!busy && clip.window ? () => { setPlaying(false); onAskAt(clip.index, sourceTime(clip, time)!) } : undefined}
      info={plan.skipped ? t('live.skipped', { count: plan.skipped }) : undefined}>
      <div ref={setToolbar} className="contents" />
    </PlayerControls>
    {!timingOpen && <TimeStrip title={t('live.tab')} testId="edit-strip" rulerTestId="edit-ruler" duration={duration} seconds={time}
      captions={captions} onSeek={seek} onCaptionSelect={(index) => edit(captions[index])}
      selectedCaption={draft?.cue.index}
      videoTrack={segments.map((s) => (
        <button type="button" key={s.index} data-testid={`edit-segment-${s.index}`} aria-pressed={selection === s.index}
          className="absolute inset-y-0 truncate rounded border border-sky-300/40 bg-sky-950 px-2 text-left text-xs aria-pressed:border-white aria-current:bg-sky-700"
          aria-current={s === clip ? 'time' : undefined}
          style={{ left: timePercent(s.start, duration) + '%', width: timePercent(s.duration, duration) + '%' }}
          onClick={() => { onSelect(s.index); seek(sceneEntry(s)) }}>{s.item.kind === 'scene' ? s.item.scene : s.item.title}</button>
      ))} />}
  </div>
}
