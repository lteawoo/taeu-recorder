import { type ComponentProps, useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface Props extends Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> {
  value: number | undefined
  onValueChange: (value: number | undefined) => void
  unit?: string
}

const toText = (value: number | undefined) => (value === undefined ? '' : String(value))

/** 빈 칸은 undefined, 숫자가 아니면 null */
function parse(text: string) {
  const trimmed = text.trim()
  if (trimmed === '') {
    return undefined
  }
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function NumberField({ value, onValueChange, unit, className, ...props }: Props) {
  // "-"나 "1."처럼 치는 도중의 글자를 지키려고, 포커스가 있는 동안은 입력한 글자를 그대로 보인다
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && parse(draft) === null

  return (
    <div className={cn('relative', className)}>
      <Input
        {...props}
        inputMode="decimal"
        className={cn('tabular-nums', unit && 'pr-7')}
        aria-invalid={invalid || props['aria-invalid']}
        value={draft ?? toText(value)}
        onFocus={() => {
          setDraft(toText(value))
        }}
        onBlur={() => {
          setDraft(null)
        }}
        onChange={(event) => {
          setDraft(event.target.value)
          const parsed = parse(event.target.value)
          if (parsed !== null) {
            onValueChange(parsed)
          }
        }}
      />
      {unit && <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">{unit}</span>}
    </div>
  )
}
