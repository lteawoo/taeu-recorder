import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { HEX_COLOR } from '@/project/themeFields'

interface Props {
  label: string
  value: string
  onValueChange: (value: string) => void
}

export function ColorField({ label, value, onValueChange }: Props) {
  // 치는 도중의 글자를 지키려고, 포커스가 있는 동안은 입력한 글자를 그대로 보인다
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? value

  return (
    <div className="flex gap-1.5">
      <Input
        aria-label={label}
        className="min-w-0 flex-1 font-mono"
        spellCheck={false}
        aria-invalid={!HEX_COLOR.test(shown)}
        value={shown}
        onFocus={() => {
          setDraft(value)
        }}
        onBlur={() => {
          setDraft(null)
        }}
        onChange={(event) => {
          const next = event.target.value.trim()
          setDraft(event.target.value)
          if (HEX_COLOR.test(next)) {
            onValueChange(next.toLowerCase())
          }
        }}
      />
      <input
        type="color"
        aria-label={t('color.pick', { label })}
        className="h-8 w-9 shrink-0 cursor-pointer rounded-lg border border-input bg-transparent p-0.5 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
        value={HEX_COLOR.test(value) ? value.toLowerCase() : '#000000'}
        onChange={(event) => {
          onValueChange(event.target.value)
        }}
      />
    </div>
  )
}
