import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Sparkles, Trash2 } from 'lucide-react'
import { ActionMenu } from '@/components/ActionMenu'
import { Field } from '@/components/form/Field'
import { NumberField } from '@/components/form/NumberField'
import { TimeSelect } from '@/components/form/TimeSelect'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import type { Caption, TimeRef } from '@/project/document'

interface Props {
  caption: Caption
  index: number
  count: number
  marks: Record<string, number>
  onAt: (at: TimeRef) => void
  onUntil: (until: TimeRef | undefined) => void
  onOffset: (offset: number | undefined) => void
  onText: (text: string) => void
  onMove: (delta: number) => void
  onRemove: () => void
  onAsk: () => void
}

export function CaptionCard({ caption, index, count, marks, onAt, onUntil, onOffset, onText, onMove, onRemove, onAsk }: Props) {
  return (
    <ActionMenu
      entries={[
        { label: t('menu.refine'), icon: <Sparkles />, onSelect: onAsk },
        'separator',
        { label: t('common.moveUp'), icon: <ArrowUp />, disabled: index === 0, onSelect: () => onMove(-1) },
        { label: t('common.moveDown'), icon: <ArrowDown />, disabled: index === count - 1, onSelect: () => onMove(1) },
        'separator',
        { label: t('common.delete'), icon: <Trash2 />, danger: true, onSelect: onRemove },
      ]}
    >
    <div data-testid={`caption-${index}`} className="grid gap-2 rounded-lg border bg-card/60 p-2.5">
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
          <TimeSelect label={t('caption.atShort')} value={caption.at} marks={marks} onChange={(at) => onAt(at ?? 'start')} />
        </Field>
        <Field label={t('caption.until')}>
          <TimeSelect label={t('caption.untilShort')} value={caption.until} marks={marks} emptyLabel={t('caption.untilNext')} onChange={onUntil} />
        </Field>
      </div>
      <Field label={t('caption.offset')} className="w-32">
        <NumberField aria-label={t('caption.offsetShort')} className="[&_input]:h-7" unit={t('unit.seconds')} placeholder="0" value={caption.offset} onValueChange={onOffset} />
      </Field>
    </div>
    </ActionMenu>
  )
}
