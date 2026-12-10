import { NumberField } from '@/components/form/NumberField'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import type { TimeRef } from '@/project/document'

interface Props {
  label: string
  value: TimeRef | undefined
  marks: Record<string, number>
  /** 있으면 '값 없음' 선택지를 이 문구로 둔다 */
  emptyLabel?: string
  onChange: (value: TimeRef | undefined) => void
}

const NONE = 'none'
const CUSTOM = 'custom'
const refValue = (name: string) => `ref:${name}`

function options(marks: Record<string, number>, current: TimeRef | undefined, optional: boolean) {
  const items = optional ? [] : [{ name: 'start', note: t('time.sceneStart') }]
  for (const [name, seconds] of Object.entries(marks)) {
    items.push({ name, note: formatSeconds(seconds) })
  }
  items.push({ name: 'end', note: t('time.sceneEnd') })
  if (typeof current === 'string' && !items.some((item) => item.name === current)) {
    items.push({ name: current, note: current === 'start' ? t('time.sceneStart') : t('time.notInTake') })
  }
  return items
}

function selected(value: TimeRef | undefined) {
  if (value === undefined) {
    return NONE
  }
  return typeof value === 'number' ? CUSTOM : refValue(value)
}

export function TimeSelect({ label, value, marks, emptyLabel, onChange }: Props) {
  const change = (next: string) => {
    if (next === NONE) {
      onChange(undefined)
    } else if (next === CUSTOM) {
      onChange(typeof value === 'number' ? value : 0)
    } else {
      onChange(next.slice(4))
    }
  }

  return (
    <div className="flex min-w-0 gap-1.5">
      <Select value={selected(value)} onValueChange={change}>
        <SelectTrigger size="sm" aria-label={label} className="min-w-0 flex-1">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {emptyLabel && <SelectItem value={NONE}>{emptyLabel}</SelectItem>}
          {options(marks, value, emptyLabel !== undefined).map((item) => (
            <SelectItem key={item.name} value={refValue(item.name)}>
              {item.name}{' '}
              <span className="text-xs text-muted-foreground">{item.note}</span>
            </SelectItem>
          ))}
          <SelectItem value={CUSTOM}>{t('common.custom')}</SelectItem>
        </SelectContent>
      </Select>
      {typeof value === 'number' && (
        <NumberField
          aria-label={t('time.secondsLabel', { label })}
          className="w-20 shrink-0 [&_input]:h-7"
          unit={t('unit.seconds')}
          value={value}
          onValueChange={(seconds) => {
            onChange(seconds ?? 0)
          }}
        />
      )}
    </div>
  )
}
