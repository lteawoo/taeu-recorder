import { Popover } from 'radix-ui'
import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { ActionSetting } from '@/lib/actionLines'

export function StepSetting({ setting, disabled, change }: {
  setting: ActionSetting
  disabled: boolean
  change: (value: number) => void
}) {
  const { kind, value, min, max, step } = setting
  const label = t(`scene.${kind}`)
  const unit = kind === 'scale' ? '×' : 'ms'
  const [text, setText] = useState<string>()
  return <Popover.Root onOpenChange={() => setText(undefined)}>
    <Popover.Trigger asChild>
      <Button size="xs" variant="ghost" disabled={disabled} title={label} aria-label={label}
        className="shrink-0 text-xs tabular-nums text-muted-foreground" data-testid={kind}>
        <SlidersHorizontal />{value}{unit}
      </Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content sideOffset={6} collisionPadding={8} className="z-50 grid w-60 gap-3 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg">
        <label className="flex items-center gap-1">
          <span className="flex-1">{label}</span>
          <input className="w-20 rounded border bg-background px-2 py-1" type="number" min={min}
            step={kind === 'scale' ? 0.1 : 1} disabled={disabled} value={text ?? value}
            onBlur={() => setText(undefined)}
            onKeyDown={e => {
              if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) setText(undefined)
            }}
            onChange={e => {
              setText(e.target.value)
              change(e.target.valueAsNumber)
            }} />{unit}
        </label>
        <input type="range" min={min} max={Math.max(max, value)} step={step} value={value} disabled={disabled}
          aria-label={label} className="w-full accent-teal-400" onChange={e => change(e.target.valueAsNumber)} />
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}
