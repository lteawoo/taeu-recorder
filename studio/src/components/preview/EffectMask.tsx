import { type Effect, region } from '@engine/effects'
import type { FrameSize } from '@engine/theme'
import { type RefObject, useEffect, useRef } from 'react'

export function EffectMask({ source, effect, size }: {
  source: RefObject<HTMLVideoElement | null>; effect: Effect; size: FrameSize
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height, x, y } = region(effect, size)
  useEffect(() => {
    const el = source.current
    const target = canvas.current
    const ctx = target?.getContext('2d')
    if (!el || !target || !ctx) return
    let frame = 0
    const draw = () => {
      if (el.readyState >= 2) {
        const dx = el.videoWidth / size.width
        const dy = el.videoHeight / size.height
        ctx.drawImage(el, x * dx, y * dy, width * dx, height * dy, 0, 0, target.width, target.height)
      }
      if (!el.paused) frame = requestAnimationFrame(draw)
    }
    const refresh = () => {
      cancelAnimationFrame(frame)
      draw()
    }
    const events = ['play', 'seeked', 'loadeddata']
    events.forEach((name) => el.addEventListener(name, refresh))
    draw()
    return () => {
      events.forEach((name) => el.removeEventListener(name, refresh))
      cancelAnimationFrame(frame)
    }
  }, [source, size, width, height, x, y])
  const mosaic = effect.kind === 'mosaic'
  return <canvas ref={canvas} width={Math.ceil(width / 16)} height={Math.ceil(height / 16)}
    style={{ position: 'absolute', background: 'black', left: x / size.width * 100 + '%', top: y / size.height * 100 + '%',
      width: width / size.width * 100 + '%', height: height / size.height * 100 + '%', imageRendering: mosaic ? 'pixelated' : 'auto',
      filter: mosaic ? undefined : 'blur(5px)' }} />
}
