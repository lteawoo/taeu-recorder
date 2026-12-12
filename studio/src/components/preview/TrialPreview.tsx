import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LoaderCircle, Pencil, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { ActionLine } from '@/lib/actionLines'
import type { EngineState } from '@/run/useEngine'

type Trial = NonNullable<EngineState['trial']>

function Screen({ stream, failed }: Trial) {
  const frame = useSyncExternalStore(stream.subscribe, stream.snapshot)
  return <div className="flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg bg-black/60">
    {frame ? <img data-testid="trial-frame" alt={t('review.screen')} className="size-full object-contain" src={frame} />
      : failed ? <span className="text-sm text-muted-foreground">{t('review.noFrame')}</span>
      : <LoaderCircle className="size-5 animate-spin text-teal-300" />}
  </div>
}

export function TrialPreview({ trial, engine, steps }: { trial: Trial; engine: EngineState; steps: ActionLine[] }) {
  const { review, failed } = trial
  const active = Number(engine.lines.findLast(line => line.text.startsWith('@step '))?.text.slice(6)) || 0
  const row = useRef<HTMLLIElement>(null)
  const [waiting, setWaiting] = useState(false)
  const step = steps[active - 1]
  const total = review.until ?? steps.length
  useEffect(() => {
    row.current?.scrollIntoView({ block: 'nearest' })
    setWaiting(false)
    if (failed || !step || !['click', 'type', 'point', 'spot', 'zoom'].includes(step.kind)) return
    const timer = setTimeout(() => setWaiting(true), 2500)
    return () => clearTimeout(timer)
  }, [active, failed, step?.kind])
  const missing = failed && engine.lines.some(line => /waiting for (?:locator|getBy)|scrollIntoViewIfNeeded: Timeout/i.test(line.text))
  const status = failed ? t(missing ? 'review.missing' : 'review.failed')
    : waiting ? t('review.waiting') : t(active ? 'review.working' : 'review.preparing')
  return (
    <section data-testid="trial" className="@container flex min-h-0 flex-1 flex-col gap-3 p-3">
      <header className="flex items-center gap-2 text-sm">
        <b className="shrink-0">{t('review.run')}</b>
        <span className="truncate text-muted-foreground">{review.scene}</span>
        {active > 0 && <span className="ml-auto shrink-0 tabular-nums">{active}{total > 0 && ' / ' + total}</span>}
      </header>
      <div className={steps.length ? 'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,30%)] gap-3 @[640px]:grid-cols-[minmax(0,1fr)_190px] @[640px]:grid-rows-1' : 'grid min-h-0 flex-1 grid-rows-1'}>
        <Screen {...trial}/>
        {steps.length > 0 && <ol className="min-h-0 space-y-1 overflow-auto">
          {steps.slice(0, total).map(({ kind, line, field }, index) => {
            const selected = active === index + 1
            return <li key={line} ref={selected ? row : null} data-step-active={selected} aria-current={selected ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-md px-2 py-2 text-sm ${!selected ? 'text-muted-foreground' : failed ? 'bg-red-400/15 text-red-300' : 'bg-teal-300/10 text-teal-300'}`}>
              <span className="font-mono text-xs">{String(index + 1).padStart(2, '0')}</span>
              <span className="shrink-0">{t(`action.${kind}`)}</span>
              {field && <span className="truncate text-xs">{field.value}{field.type === 'ms' && ' ms'}</span>}
            </li>
          })}
        </ol>}
      </div>
      <footer className="flex shrink-0 items-center justify-between gap-2 border-t pt-2">
        <span role="status" className={failed ? 'text-sm text-red-300' : 'text-sm text-teal-300'}>{status}</span>
        {failed ? <Button size="sm" onClick={engine.closeTrial}><Pencil />{t('review.back')}</Button>
          : <Button size="sm" variant="outline" onClick={engine.stop}><Square />{t('topbar.stop')}</Button>}
      </footer>
    </section>
  )
}
