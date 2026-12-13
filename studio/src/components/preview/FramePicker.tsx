import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Scan } from 'lucide-react'
import type { SceneDraft } from '@/agents/useSceneDraft'
import { frameShape, videoBounds, type FrameTarget, type Point } from '@/lib/frameTarget'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'

const clamp = (n: number) => Math.min(1, Math.max(0, n))

export function FramePicker({ videoRef, draft, source, disabled, onSelect, pauseEdit }: {
  videoRef: RefObject<HTMLVideoElement | null>
  draft: Pick<SceneDraft, 'frame' | 'setFrame' | 'attachFrame'>
  source: FrameTarget['source']
  disabled: boolean
  onSelect?: () => void
  pauseEdit?: (time: number) => void
}) {
  const { frame, setFrame } = draft
  const [bounds, setBounds] = useState<ReturnType<typeof videoBounds>>()
  const [cursor, setCursor] = useState<Point>()
  const [anchor, setAnchor] = useState<Point>()
  const button = useRef<HTMLButtonElement>(null)
  const plane = useRef<HTMLDivElement>(null)
  const video = videoRef.current
  const active = !!cursor

  useEffect(() => {
    const el = videoRef.current!
    const measure = () => {
      if (!el.videoWidth || !el.videoHeight) return
      if (el.ownerDocument !== document) {
        setBounds({ left: 0, top: 0, width: el.clientWidth, height: el.clientHeight })
        return
      }
      const box = videoBounds(el.getBoundingClientRect(), el.videoWidth, el.videoHeight)
      setBounds({ ...box, left: box.left + el.offsetLeft, top: box.top + el.offsetTop })
    }
    const reset = () => { setCursor(undefined); setAnchor(undefined); setFrame(undefined) }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    observer.observe(el.parentElement!)
    el.addEventListener('loadedmetadata', measure)
    el.addEventListener('play', reset)
    el.addEventListener('seeking', reset)
    measure()
    return () => {
      observer.disconnect()
      el.removeEventListener('loadedmetadata', measure)
      el.removeEventListener('play', reset)
      el.removeEventListener('seeking', reset)
    }
  }, [videoRef, setFrame])

  useLayoutEffect(() => () => setFrame(undefined), [setFrame])

  const cancel = useCallback(() => {
    setCursor(undefined)
    setAnchor(undefined)
    button.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!active || !video) return
    const controls = video.controls
    video.controls = false
    plane.current?.focus({ preventScroll: true })
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      cancel()
    }
    const owner = video.ownerDocument.defaultView
    owner?.addEventListener('keydown', onEscape)
    if (owner !== window) window.addEventListener('keydown', onEscape)
    return () => {
      window.removeEventListener('keydown', onEscape)
      owner?.removeEventListener('keydown', onEscape)
      video.controls = controls
    }
  }, [active, video, cancel])

  const commit = (end: Point) => {
    if (!video || disabled) return
    const start = anchor ?? end
    const click = bounds && Math.hypot((start.x - end.x) * bounds.width, (start.y - end.y) * bounds.height) < 3
    setCursor(undefined)
    setAnchor(undefined)
    onSelect?.()
    draft.attachFrame({ seconds: video.currentTime, source, shape: frameShape(start, click ? start : end) })
  }
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: clamp((e.clientX - rect.left) / rect.width), y: clamp((e.clientY - rect.top) / rect.height) }
  }
  const shape = cursor ? frameShape(anchor ?? cursor, cursor) : frame?.shape
  return <>
    <Button size="xs" variant="ghost" ref={button} data-testid="frame-picker" aria-pressed={active}
      disabled={disabled || !bounds} title={t('frame.pick')} className="aria-pressed:bg-teal-300/15 aria-pressed:text-teal-300"
      onClick={() => {
        if (active) return cancel()
        if (video) pauseEdit?.(video.currentTime)
        video?.pause()
        setCursor({ x: 0.5, y: 0.5 })
      }}><Scan />{t('frame.pick')}</Button>
    {shape && video?.parentElement && bounds && createPortal(
      <div ref={plane} className={active ? 'frame-picking' : undefined} data-testid="frame-plane" tabIndex={active ? 0 : -1} aria-label={t('frame.pick')}
        style={{ ...bounds, position: 'absolute', zIndex: 10, overflow: 'hidden', touchAction: 'none',
          cursor: 'crosshair', pointerEvents: active ? 'auto' : 'none',
          outline: active ? '3px solid #2dd4bf' : 'none', outlineOffset: -3 }}
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setAnchor(point(e))
          setCursor(point(e))
        }}
        onPointerMove={e => { if (e.isPrimary) setCursor(point(e)) }}
        onPointerUp={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) commit(point(e)) }}
        onPointerCancel={cancel}
        onKeyDown={e => {
          if (!cursor) return
          const step = e.altKey ? 0.001 : 0.01
          const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
          const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
          if (dx || dy) {
            setAnchor(e.shiftKey ? anchor ?? cursor : undefined)
            setCursor({ x: clamp(cursor.x + dx * step), y: clamp(cursor.y + dy * step) })
          } else if (e.key === 'Enter' || e.key === ' ') commit(cursor)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}>
        <div style={{ position: 'absolute', pointerEvents: 'none', border: '3px solid #14b8a6',
          boxSizing: 'border-box', boxShadow: '0 0 0 1px #000b', background: '#2dd4bf40',
          left: shape.x * 100 + '%', top: shape.y * 100 + '%',
          ...(shape.kind === 'area' ? { width: shape.width * 100 + '%', height: shape.height * 100 + '%' }
            : { width: 'max(16px, 2%)', aspectRatio: '1', borderRadius: '50%', transform: 'translate(-50%, -50%)' }) }} />
      </div>, video.parentElement)}
  </>
}
