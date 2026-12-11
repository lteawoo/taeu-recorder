import { ChevronDown, Copy, CopyPlus, LoaderCircle, Terminal } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { ActionMenu, copyText, selectedText } from '@/components/ActionMenu'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'
import type { LogLine } from '@/run/useEngine'

interface Props {
  lines: LogLine[]
  running: boolean
  onClose?: () => void
}

const TONE: Record<LogLine['tone'], string> = {
  out: 'text-foreground/90',
  err: 'text-red-300',
  info: 'text-sky-300',
}

export function LogPanel({ lines, running, onClose }: Props) {
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [lines])

  return (
    <section className="flex h-56 shrink-0 flex-col border-t">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-sm">
        <Terminal className="size-4 text-muted-foreground" />
        {t('log.title')}
        {running && <LoaderCircle className="size-3.5 animate-spin text-sky-300" aria-label={t('common.running')} />}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            title={t('status.hideLog')}
            aria-label={t('status.hideLog')}
          >
            <ChevronDown className="size-4" />
          </button>
        )}
      </div>
      <ActionMenu
        entries={() => {
          const selection = selectedText()
          return [
            { label: t('common.copy'), icon: <Copy />, disabled: selection === '', onSelect: () => void copyText(selection) },
            { label: t('common.copyAll'), icon: <CopyPlus />, disabled: lines.length === 0, onSelect: () => void copyText(lines.map((line) => line.text).join('\n')) },
          ]
        }}
      >
      <div ref={scroller} data-testid="run-log" className="min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-xs leading-5">
        {lines.length === 0 && <span className="text-muted-foreground">{t('log.empty')}</span>}
        {lines.map((line) => (
          <div key={line.key} className={cn('break-all whitespace-pre-wrap', TONE[line.tone])}>
            {line.text}
          </div>
        ))}
      </div>
      </ActionMenu>
    </section>
  )
}
