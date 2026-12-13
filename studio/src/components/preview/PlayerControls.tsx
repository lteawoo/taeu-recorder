import { Flag, Maximize, Pause, Play, Repeat, Scissors, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'

interface Props {
  mode: 'edit' | 'take'
  playing: boolean
  time: number
  duration: number
  toggle: () => void
  looping: boolean
  from: number
  to: number
  onLoop: () => void
  ask?: () => void
  split?: () => void
  mark?: () => void
  marked?: number
  remove?: () => void
  info?: string
  children: ReactNode
}

export function PlayerControls({ mode, playing, time, duration, toggle, looping, from, to, onLoop,
  ask, split, mark, marked, remove, info, children }: Props) {
  return <div className="@container shrink-0 px-2 pb-2 text-xs" data-testid={mode + '-controls'}>
    <div className="flex items-center gap-1">
      <Button size="icon-sm" variant="ghost" aria-label={t('edit.play')} title={t('edit.play')}
        data-testid={mode + '-play'} aria-pressed={playing} onClick={toggle}>
        {playing ? <Pause /> : <Play />}
      </Button>
      <span data-testid={mode + '-clock'} className="shrink-0 font-mono tabular-nums">{time.toFixed(2)} / {duration.toFixed(2)}</span>
      <span className="min-w-0 flex-1 truncate text-center text-muted-foreground" title={info}>{info}</span>
      <Button size="icon-sm" variant="ghost" aria-label={t('preview.loop')} aria-pressed={looping} disabled={to <= from}
        title={t('preview.loop') + ' · ' + from.toFixed(2) + ' – ' + to.toFixed(2) + ' s'}
        className="aria-pressed:bg-sky-500/20 aria-pressed:text-sky-300" onClick={onLoop}><Repeat /></Button>
      <Button size="icon-sm" variant="ghost" aria-label={t('preview.fullscreen')} title={t('preview.fullscreen')}
        onClick={event => {
          if (document.fullscreenElement) void document.exitFullscreen()
          else void event.currentTarget.closest('section')?.requestFullscreen()
        }}><Maximize /></Button>
    </div>
    <div className="flex items-center gap-1 overflow-x-auto">
      <Button size="xs" variant="outline" data-testid={mode + '-split'} disabled={!split} onClick={split}
        title={t('live.split')} aria-label={t('live.split')}><Scissors /><span className="hidden @[510px]:inline">{t('live.split')}</span></Button>
      <Button size="xs" variant="ghost" data-testid={mode + '-mark'} disabled={!mark} onClick={mark}
        title={marked === undefined ? t('live.mark') : marked.toFixed(2) + ' ×'} aria-label={t('live.mark')} aria-pressed={marked !== undefined}
        className="aria-pressed:text-teal-300"><Flag /><span className="hidden @[510px]:inline">{marked === undefined ? t('live.mark') : marked.toFixed(2) + ' ×'}</span></Button>
      <Button size="xs" variant="ghost" data-testid={mode + '-remove'} disabled={!remove} onClick={remove}
        title={t('live.remove')} aria-label={t('live.remove')}><Trash2 /><span className="hidden @[510px]:inline">{t('live.remove')}</span></Button>
      <Button size="xs" variant="ghost" className="ml-auto" data-testid={mode + '-ask'} disabled={!ask} onClick={ask}>{t('history.ask')}</Button>
      {children}
    </div>
  </div>
}
