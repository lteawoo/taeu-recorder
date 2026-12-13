import { AlertTriangle, ArrowDown, ArrowUp, Copy, GripVertical, ChevronDown, ChevronUp, Clapperboard, LoaderCircle, Sparkles, Trash2, Video } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'
import { ActionMenu, type MenuEntry } from '@/components/ActionMenu'
import { coverBackground } from '@engine/theme'
import type { EditClip } from '@/lib/editPreview'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { formatDateTime, formatSeconds } from '@/lib/format'
import type { RowActivity } from '@/lib/liveTimeline'
import { cn } from '@/lib/utils'
import type { ProjectView, TimelineItem } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'

interface Props extends Pick<ProjectView, 'theme' | 'size'> {
  clip?: EditClip
  projectDir: string
  item: TimelineItem
  index: number
  count: number
  take: Take | undefined
  hasFailure: boolean
  fileMissing: boolean
  multi: boolean
  selected: boolean
  playing: boolean
  invalid: boolean
  activity?: RowActivity | null
  onSelect: () => void
  onDuplicate: () => void
  dropTarget: boolean
  onDragOver: (index: number | null) => void
  onDrop: (index: number | null) => void
  onMove: (delta: number) => void
  onRemove: () => void
  /** 이 장면만 찍는다. 촬영할 수 없는 상태면 null */
  onRecord: (() => void) | null
  /** 장면은 그 항목을, 표지는 제목을 AI에 맡긴다 */
  onAsk: () => void
}

function CoverThumbnail({ item, theme, size }: Pick<Props, 'theme' | 'size'> & { item: Extract<TimelineItem, { kind: 'cover' }> }) {
  const { cover } = theme
  const left = cover.align === 'left'
  return (
    <svg data-testid="cover-thumbnail" className="size-full" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
      <foreignObject width="100%" height="100%">
        <div className="flex size-full flex-col justify-center" style={{
          background: coverBackground(cover), color: theme.text, fontFamily: theme.font,
          lineHeight: 'normal', gap: 20, alignItems: left ? 'flex-start' : 'center',
          textAlign: left ? 'left' : 'center', padding: left ? '0 9%' : 0,
        }}>
          <b style={{ fontSize: cover.titleSize, fontWeight: 700, letterSpacing: '-.02em' }}>{item.title}</b>
          {item.sub && <span style={{ fontSize: cover.subSize, color: cover.subColor, letterSpacing: '-.01em' }}>{item.sub}</span>}
        </div>
      </foreignObject>
    </svg>
  )
}

function Thumbnail({ file, take, at }: { file: string; take: Take; at: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    const release = () => {
      video.onerror = null
      video.onseeked = null
      video.onloadedmetadata = null
      video.removeAttribute('src')
      video.load()
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      video.onerror = release
      video.onloadedmetadata = () => { video.currentTime = Math.min(at, video.duration) }
      video.onseeked = () => {
        const scale = Math.min(target.width / video.videoWidth, target.height / video.videoHeight)
        const w = video.videoWidth * scale
        const h = video.videoHeight * scale
        const context = target.getContext('2d')
        context?.clearRect(0, 0, target.width, target.height)
        context?.drawImage(video, (target.width - w) / 2, (target.height - h) / 2, w, h)
        release()
      }
      const url = bridge.fileUrl(file)
      video.src = url + (url.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(take.recordedAt)
    })
    observer.observe(target)
    return () => {
      observer.disconnect()
      release()
    }
  }, [file, take.recordedAt, at])
  return <canvas ref={canvas} data-testid="scene-thumbnail" aria-hidden="true" width={144} height={81} className="size-full" />
}

export function TimelineRow({ projectDir, theme, size, clip, item, index, count, take, hasFailure, fileMissing, multi, selected, playing, invalid, activity = null, onSelect, onDuplicate, dropTarget, onDragOver, onDrop, onMove, onRemove, onRecord, onAsk }: Props) {
  const isCover = item.kind === 'cover'
  const type = isCover ? t('timeline.cover') : t('timeStrip.sceneItem')
  const status = activity ? t(activity === 'recording' ? 'timeline.recording' : 'timeline.working')
    : fileMissing ? t('timeline.sceneFileMissing') : hasFailure ? t('timeline.hasFailure')
    : !isCover && !take ? t('timeline.notRecorded') : type
  const title = isCover ? item.title || t('timeline.untitledCover') : item.scene
  const menu: MenuEntry[] = [
    ...(isCover ? [] : [{ label: t('menu.recordScene'), icon: <Video />, disabled: onRecord === null, onSelect: onRecord ?? undefined }]),
    { label: isCover ? t('menu.refineTitle') : t('menu.askAi'), icon: <Sparkles />, onSelect: onAsk },
    'separator',
    { label: t('edit.duplicate'), icon: <Copy />, onSelect: onDuplicate },
    { label: t('common.moveUp'), icon: <ArrowUp />, disabled: index === 0, onSelect: () => onMove(-1) },
    { label: t('common.moveDown'), icon: <ArrowDown />, disabled: index === count - 1, onSelect: () => onMove(1) },
    'separator',
    { label: t('common.delete'), icon: <Trash2 />, danger: true, onSelect: onRemove },
  ]

  return (
    <ActionMenu entries={menu} onOpen={multi ? undefined : onSelect}>
    <div
      role="button"
      tabIndex={0}
      data-row={index}
      aria-pressed={selected}
      aria-current={playing ? 'time' : undefined}
      data-testid={`timeline-item-${index}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'group flex select-none items-center gap-1 @[280px]:gap-2 rounded-lg border border-transparent px-2 py-1.5 outline-none hover:bg-accent/50 focus-visible:border-ring',
        selected && 'border-border bg-accent',
        playing && 'shadow-[inset_3px_0_0_var(--color-sky-400)]',
        activity === 'recording' && 'border-sky-400/40 bg-sky-400/8',
        activity === 'working' && 'border-sky-400/30 bg-sky-400/5',
        selected && activity && 'bg-accent',
        dropTarget && 'border-sky-400 bg-sky-400/15',
      )}
    >
      {multi && <input type="checkbox" aria-label={title} checked={selected} readOnly className="pointer-events-none accent-sky-400" tabIndex={-1} />}
      <span data-testid={`reorder-${index}`} title={t('edit.reorder')}
        className="w-4 shrink-0 touch-none cursor-grab text-right text-xs text-muted-foreground tabular-nums active:cursor-grabbing"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-row]')
          onDragOver(row ? Number(row.dataset.row) : null)
        }}
        onPointerCancel={() => onDrop(null)}
        onPointerUp={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-row]')
          if (Number(row?.dataset.row) === index) onSelect()
          onDrop(row ? Number(row.dataset.row) : null)
        }}>
        <span className="group-hover:hidden">{index + 1}</span>
        <GripVertical className="hidden size-4 group-hover:block" />
      </span>
      <span title={status} role="img" aria-label={status}
        className="relative grid aspect-video w-14 shrink-0 place-items-center overflow-hidden rounded bg-muted ring-1 ring-inset ring-foreground/10 @[280px]:w-16">
        {isCover ? <CoverThumbnail item={item} theme={theme} size={size} />
          : take ? <Thumbnail key={item.scene + take.recordedAt} file={joinPath(projectDir, '.takes', item.scene, 'take.mp4')} take={take}
              at={clip?.window ? (clip.window.start + clip.window.end) / 2 : take.duration / 2} />
          : <Clapperboard className="size-4 text-muted-foreground" />}
        {activity ? (
          <span className="absolute inset-0 grid place-items-center bg-black/50">
            <LoaderCircle className="size-4 animate-spin text-sky-300" />
          </span>
        ) : (fileMissing || hasFailure) && (
          <span className="absolute right-0 bottom-0 rounded-tl bg-black/85 p-0.5">
            <AlertTriangle className={cn('size-3.5', fileMissing ? 'text-red-400' : 'text-amber-400')} />
          </span>
        )}
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-y-0.5">
        <span className="col-span-2 flex items-center gap-1.5 text-sm @[280px]:col-span-1">
          <span className="truncate" title={title}>{title}</span>
          {invalid && <span className="size-1.5 shrink-0 rounded-full bg-destructive" title={t('timeline.needsFix')} />}
        </span>
        {clip && <span className="col-start-1 row-start-2 truncate text-xs tabular-nums text-muted-foreground" title={take && formatDateTime(take.recordedAt)}>
          {take?.needsRecording ? <span className="text-amber-300" title={t('scene.retake')}>{t('scene.retake')}</span> : formatSeconds(clip.duration)}
        </span>}
        <div className={cn('col-start-2 row-start-2 flex shrink-0 @max-[280px]:[&>button]:size-5 @[280px]:row-span-2 @[280px]:row-start-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100', selected && 'opacity-100')} onClick={(event) => event.stopPropagation()}>
          <Button variant="ghost" size="icon-xs" aria-label={t('timeline.up')} title={t('timeline.up')} disabled={index === 0} onClick={() => onMove(-1)}>
            <ChevronUp />
          </Button>
          <Button variant="ghost" size="icon-xs" aria-label={t('timeline.down')} title={t('timeline.down')} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ChevronDown />
          </Button>
          <Button variant="ghost" size="icon-xs" aria-label={t('common.delete')} title={t('common.delete')} onClick={onRemove}>
            <Trash2 />
          </Button>
        </div>
      </div>
    </div>
    </ActionMenu>
  )
}
