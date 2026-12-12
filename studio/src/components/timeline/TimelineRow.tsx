import { AlertTriangle, ArrowDown, ArrowUp, Copy, GripVertical, ChevronDown, ChevronUp, Clapperboard, LoaderCircle, RectangleHorizontal, Sparkles, Trash2, Video } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'
import { ActionMenu, type MenuEntry } from '@/components/ActionMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import { formatDateTime, formatSeconds } from '@/lib/format'
import type { RowActivity } from '@/lib/liveTimeline'
import { cn } from '@/lib/utils'
import type { TimelineItem } from '@/project/document'
import type { Take } from '@/project/useProjectFiles'

interface Props {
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

function TakeStatus({ take }: { take: Take | undefined }) {
  if (!take) {
    return <Badge variant="outline">{t('timeline.notRecorded')}</Badge>
  }
  return (
    <span className="truncate" title={formatDateTime(take.recordedAt)}>
      {t('timeline.shortTake', { duration: formatSeconds(take.duration), count: Object.keys(take.marks).length })}
    </span>
  )
}

function Thumbnail({ file, take }: { file: string; take: Take }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    const release = () => {
      video.onseeked = null
      video.onloadedmetadata = null
      video.removeAttribute('src')
      video.load()
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      video.onloadedmetadata = () => { video.currentTime = video.duration / 2 }
      video.onseeked = () => {
        target.getContext('2d')?.drawImage(video, 0, 0, target.width, target.height)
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
  }, [file, take.recordedAt])
  return <canvas ref={canvas} data-testid="scene-thumbnail" aria-hidden="true" width={144} height={81} className="w-14 shrink-0 rounded border bg-muted @[280px]:w-16" />
}

export function TimelineRow({ projectDir, item, index, count, take, hasFailure, fileMissing, multi, selected, playing, invalid, activity = null, onSelect, onDuplicate, dropTarget, onDragOver, onDrop, onMove, onRemove, onRecord, onAsk }: Props) {
  const isCover = item.kind === 'cover'
  const Icon = isCover ? RectangleHorizontal : Clapperboard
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
        'group flex select-none items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 outline-none hover:bg-accent/50 focus-visible:border-ring',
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
      {activity ? (
        <LoaderCircle className="size-4 shrink-0 animate-spin text-sky-300" aria-label={activity === 'recording' ? t('timeline.recording') : t('timeline.working')} />
      ) : take && item.kind === 'scene' ? (
        <Thumbnail key={item.scene + take.recordedAt} file={joinPath(projectDir, '.takes', item.scene, 'take.mp4')} take={take} />
      ) : (
        <Icon className={cn('size-4 shrink-0', isCover ? 'text-muted-foreground' : 'text-sky-300')} />
      )}
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-center gap-1.5 truncate text-sm">
          <span className={cn('truncate', !isCover && 'font-mono')}>{title}</span>
          {hasFailure && !activity && (
            <span title={t('timeline.hasFailure')} className="inline-flex shrink-0">
              <AlertTriangle className="size-3.5 text-amber-400" aria-label={t('timeline.hasFailure')} />
            </span>
          )}
          {invalid && <span className="size-1.5 shrink-0 rounded-full bg-destructive" title={t('timeline.needsFix')} />}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {activity === 'recording' && (
            <Badge variant="outline" className="border-sky-400/40 text-sky-300">
              {t('timeline.recording')}
            </Badge>
          )}
          {activity === 'working' && (
            <Badge variant="outline" className="border-sky-400/30 text-sky-300">
              {t('timeline.working')}
            </Badge>
          )}
          {isCover && <span>{t('timeline.coverMeta', { duration: formatSeconds(item.seconds ?? 2) })}</span>}
          {!isCover && fileMissing && !activity && <Badge variant="destructive">{t('timeline.sceneFileMissing')}</Badge>}
          {!isCover && !fileMissing && (activity ? take && <TakeStatus take={take} /> : <TakeStatus take={take} />)}
        </span>
      </div>
      <div className={cn('flex shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100', selected && 'opacity-100')} onClick={(event) => event.stopPropagation()}>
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
    </ActionMenu>
  )
}
