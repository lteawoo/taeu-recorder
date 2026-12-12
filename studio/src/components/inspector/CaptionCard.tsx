import { CAPTION_POSITIONS, type CaptionPosition } from '@engine/theme'
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Copy, Clock, Sparkles, Trash2 } from 'lucide-react'
import { useContext, useEffect, useRef } from 'react'
import { SelectedCaption } from '@/components/inspector/CaptionSelection'
import { ActionMenu } from '@/components/ActionMenu'
import { Field } from '@/components/form/Field'
import { NumberField } from '@/components/form/NumberField'
import { TimeSelect } from '@/components/form/TimeSelect'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { type MessageKey, t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import type { Caption, TimeRef } from '@/project/document'

const POSITION_DEFAULT = '__default__'

const POSITION_OPTIONS: { value: CaptionPosition; label: MessageKey }[] = [
  { value: 'bottom', label: 'caption.position.bottom' },
  { value: 'bottom-left', label: 'caption.position.bottomLeft' },
  { value: 'bottom-right', label: 'caption.position.bottomRight' },
  { value: 'top', label: 'caption.position.top' },
  { value: 'top-left', label: 'caption.position.topLeft' },
  { value: 'top-right', label: 'caption.position.topRight' },
]

interface Props {
  caption: Caption
  index: number
  count: number
  marks: Record<string, number>
  /** 장면 촬영본 프리뷰가 열려 있을 때 현재 재생 시각(초) */
  takeTime: number | null
  onAt: (at: TimeRef) => void
  onUntil: (until: TimeRef | undefined) => void
  onOffset: (offset: number | undefined) => void
  onPosition: (position: CaptionPosition | undefined) => void
  onText: (text: string) => void
  onMove: (delta: number) => void
  onDuplicate: () => void
  onRemove: () => void
  onAsk: () => void
}

export function CaptionCard({ caption, index, count, marks, takeTime, onAt, onUntil, onOffset, onPosition, onText, onMove: move, onDuplicate, onRemove: remove, onAsk }: Props) {
  const { selection, clear } = useContext(SelectedCaption)
  const onMove = (delta: number) => {
    clear()
    move(delta)
  }
  const onRemove = () => {
    clear()
    remove()
  }
  const selected = selection?.index === index
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) card.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, selection])
  const invalidPosition = caption.position !== undefined && !(CAPTION_POSITIONS as readonly string[]).includes(caption.position)
  return (
    <ActionMenu
      entries={[
        { label: t('menu.refine'), icon: <Sparkles />, onSelect: onAsk },
        'separator',
        { label: t('edit.duplicate'), icon: <Copy />, onSelect: onDuplicate },
        { label: t('common.moveUp'), icon: <ArrowUp />, disabled: index === 0, onSelect: () => onMove(-1) },
        { label: t('common.moveDown'), icon: <ArrowDown />, disabled: index === count - 1, onSelect: () => onMove(1) },
        'separator',
        { label: t('common.delete'), icon: <Trash2 />, danger: true, onSelect: onRemove },
      ]}
    >
    <div ref={card} data-testid={`caption-${index}`} data-selected={selected} className="grid gap-2 rounded-lg border bg-card/60 p-2.5 data-[selected=true]:border-teal-400">
      <div className="flex items-center">
        <span className="flex-1 text-xs text-muted-foreground">{t('caption.title', { number: index + 1 })}</span>
        <Button variant="ghost" size="icon-xs" aria-label={t('caption.refineLabel', { number: index + 1 })} title={t('caption.refine')} onClick={onAsk}>
          <Sparkles className="text-sky-300" />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={t('caption.up')} title={t('timeline.up')} disabled={index === 0} onClick={() => onMove(-1)}>
          <ChevronUp />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={t('caption.down')} title={t('timeline.down')} disabled={index === count - 1} onClick={() => onMove(1)}>
          <ChevronDown />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label={t('edit.duplicate')} title={t('edit.duplicate')} onClick={onDuplicate}><Copy /></Button>
        <Button variant="ghost" size="icon-xs" aria-label={t('caption.delete')} title={t('common.delete')} onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>
      <Textarea
        aria-label={t('caption.textLabel', { number: index + 1 })}
        rows={2}
        className="min-h-14 resize-none"
        placeholder={t('caption.placeholder')}
        value={caption.text}
        aria-invalid={caption.text.trim() === ''}
        onChange={(event) => onText(event.target.value)}
      />
      <div className="grid grid-cols-[1fr_1fr] gap-2">
        <Field label={t('caption.at')}>
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <TimeSelect label={t('caption.atShort')} value={caption.at} marks={marks} onChange={(at) => onAt(at ?? 'start')} />
            </div>
            {takeTime !== null && (
              <Button
                variant="outline"
                size="icon-xs"
                className="size-7 shrink-0"
                aria-label={t('caption.usePreviewTime', { time: formatSeconds(takeTime) })}
                title={t('caption.usePreviewTime', { time: formatSeconds(takeTime) })}
                onClick={() => onAt(takeTime)}
              >
                <Clock className="size-3.5 text-sky-300" />
              </Button>
            )}
          </div>
        </Field>
        <Field label={t('caption.until')}>
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <TimeSelect label={t('caption.untilShort')} value={caption.until} marks={marks} emptyLabel={t('caption.untilNext')} onChange={onUntil} />
            </div>
            {takeTime !== null && (
              <Button
                variant="outline"
                size="icon-xs"
                className="size-7 shrink-0"
                aria-label={t('caption.usePreviewTime', { time: formatSeconds(takeTime) })}
                title={t('caption.usePreviewTime', { time: formatSeconds(takeTime) })}
                onClick={() => onUntil(takeTime)}
              >
                <Clock className="size-3.5 text-sky-300" />
              </Button>
            )}
          </div>
        </Field>
      </div>
      <details open={invalidPosition || undefined}>
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          {t('caption.advanced')}{caption.offset ? ` · ${formatSeconds(caption.offset)}` : ''}
        </summary>
      <div className="mt-2 grid grid-cols-[1fr_1fr] gap-2">
        <Field label={t('caption.offset')}>
          <NumberField aria-label={t('caption.offsetShort')} className="[&_input]:h-7" unit={t('unit.seconds')} placeholder="0" value={caption.offset} onValueChange={onOffset} />
        </Field>
        <Field label={t('caption.position')}>
          <Select
            value={caption.position ?? POSITION_DEFAULT}
            onValueChange={(value) => onPosition(value === POSITION_DEFAULT ? undefined : (value as CaptionPosition))}
          >
            <SelectTrigger size="sm" className="w-full" aria-label={t('caption.positionShort')} aria-invalid={invalidPosition}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={POSITION_DEFAULT}>{t('caption.positionDefault')}</SelectItem>
              {POSITION_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {t(option.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      </details>
    </div>
    </ActionMenu>
  )
}
