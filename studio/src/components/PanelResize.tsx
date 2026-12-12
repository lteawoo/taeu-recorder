import { useRef, useState } from 'react'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'

const panels = {
  left: { min: 220, initial: 304, max: 480 },
  right: { min: 340, initial: 416, max: 600 },
  bottom: { min: 144, initial: 172, max: 480 },
}

export function usePanelSize(side: keyof typeof panels) {
  const { min, initial, max } = panels[side]
  const key = 'studio.panel.' + side
  const clamp = (value: number) => Math.max(min, Math.min(max, value))
  const [size, setSize] = useState(() => clamp(Number(localStorage.getItem(key)) || initial))
  const start = useRef({ coordinate: 0, size })
  const horizontal = side === 'bottom'
  const direction = side === 'left' ? 1 : -1
  const resize = (value: number) => {
    const next = clamp(value)
    setSize(next)
    localStorage.setItem(key, String(next))
  }
  const separator = (
    <div
      role="separator"
      aria-label={t(`resize.${side}`)}
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={size}
      tabIndex={0}
      data-testid={`resize-${side}`}
      className={cn('absolute z-40 touch-none hover:bg-sky-400/50 focus-visible:bg-sky-400/50',
        horizontal ? 'inset-x-0 -top-1 h-2 cursor-row-resize' : 'inset-y-0 w-2 cursor-col-resize',
        side === 'left' && '-right-1', side === 'right' && '-left-1')}
      onDoubleClick={() => resize(initial)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        const panel = event.currentTarget.parentElement!
        start.current = { coordinate: horizontal ? event.clientY : event.clientX, size: horizontal ? panel.clientHeight : panel.clientWidth }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const delta = (horizontal ? event.clientY : event.clientX) - start.current.coordinate
        resize(start.current.size + direction * delta)
      }}
      onKeyDown={(event) => {
        const decrease = horizontal ? 'ArrowUp' : 'ArrowLeft'
        const increase = horizontal ? 'ArrowDown' : 'ArrowRight'
        if (event.key !== decrease && event.key !== increase) return
        event.preventDefault()
        resize(size + direction * (event.key === increase ? 12 : -12))
      }}
    />
  )
  return { size, separator }
}
