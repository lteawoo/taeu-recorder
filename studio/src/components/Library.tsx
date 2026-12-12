import { PackageOpen } from 'lucide-react'
import { useRef, useState } from 'react'
import { bridge } from '@/bridge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { engineJson } from '@/project/history'
import type { ProjectView } from '@/project/document'
import type { EngineJob, EngineState } from '@/run/useEngine'

type Usage = Record<'takes' | 'output' | 'cache' | 'studio', number>
type Export = Extract<EngineJob, { kind: 'render' }>
type Entry = { id: string; job: Export; state: 'pending' | 'active' | 'done' | 'failed' | 'stopped' }

interface Props {
  dir: string | null
  root: string
  view: ProjectView | null
  engine: EngineState
  busy: boolean
  dirty: boolean
  imported: (dir: string) => void
}

export function Library({ dir, root, view, engine, busy, dirty, imported }: Props) {
  const [open, setOpen] = useState(false)
  const [working, setWorking] = useState(false)
  const [usage, setUsage] = useState<Usage>()
  const [message, setMessage] = useState('')
  const [queue, setQueue] = useState<Entry[]>([])
  const [range, setRange] = useState('')
  const [translation, setTranslation] = useState('')
  const [cache, setCache] = useState(false)
  const [gif, setGif] = useState(false)
  const removed = useRef(new Set<string>())
  const blocked = busy || working || dirty
  const command = <T,>(...args: string[]) => engineJson<T>(root, 'library.ts', ...args)
  const handle = async (action: () => Promise<void>) => {
    setMessage('')
    setWorking(true)
    try { await action() } catch (error) { setMessage(String(error)) } finally { setWorking(false) }
  }
  const refresh = async () => {
    if (dir) setUsage(await command<Usage>('storage', dir))
  }
  const transfer = (action: 'pack' | 'template' | 'import') => handle(async () => {
    const source = action === 'import' ? await bridge.pickFolder() : dir
    if (!source) return
    const parent = await bridge.pickFolder()
    if (!parent) return
    const result = await command<string>(action, source, parent)
    if (action === 'import') {
      setOpen(false)
      imported(result)
    } else setMessage(result)
  })
  const run = () => handle(async () => {
    for (const { id, job, state } of queue) {
      if (state !== 'pending' || removed.current.has(id)) continue
      const update = (next: Entry['state']) => setQueue((entries) => entries.map((e) => e.id === id ? { ...e, state: next } : e))
      update('active')
      const result = await engine.run(job)
      update(result?.stopped ? 'stopped' : result?.ok ? 'done' : 'failed')
      if (result?.stopped || !result) break
    }
    removed.current.clear()
    await refresh()
  })
  const bounds = range.split('-').map(Number)
  const valid = !range || (/^\d+-\d+$/.test(range) && bounds[0] >= 1 && bounds[1] >= bounds[0] && bounds[1] <= (view?.timeline.length ?? 0))
  const progress = engine.progress
  return <>
    <Button size="icon-sm" variant="ghost" data-testid="library" disabled={busy}
      title={t('lib.title')} aria-label={t('lib.title')} onClick={() => {
        setOpen(true)
        void handle(refresh)
      }}><PackageOpen /></Button>
    <Dialog open={open} onOpenChange={(next) => { if (!working) setOpen(next) }}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto text-sm sm:max-w-2xl">
        <DialogTitle>{t('lib.title')}</DialogTitle>
        <p className="text-xs text-muted-foreground">{t('lib.warning')}</p>
        {dirty && <p className="text-amber-500">{t('history.dirty')}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" data-testid="import" disabled={blocked}
            onClick={() => { if (window.confirm(t('lib.trust'))) void transfer('import') }}>{t('lib.import')}</Button>
          {view && (['pack', 'template'] as const).map((action) =>
            <Button key={action} size="sm" variant="outline" disabled={blocked} data-testid={action}
              onClick={() => void transfer(action)}>{t(`lib.${action}`)}</Button>)}
        </div>
        {message && <p role="status" className="select-text break-all rounded bg-muted p-2">{message}</p>}
        {view && <>
          <h3 className="border-t pt-3 font-semibold">{t('lib.queue')}</h3>
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label>{t('lib.range', { count: view.timeline.length })}
              <Input data-testid="range" className="mt-1 w-32" placeholder={t('lib.all')} value={range}
                aria-invalid={!valid} onChange={(e) => setRange(e.target.value)} />
            </label>
            <select className="h-9 rounded border bg-background px-2" aria-label={t('production.locale')} value={translation}
              onChange={(e) => setTranslation(e.target.value)}>
              <option value="">{t('lib.original')}</option>
              {view.languages?.map((language) => <option key={language}>{language}</option>)}
            </select>
            <label className="flex h-9 items-center gap-1"><input checked={gif} type="checkbox"
              onChange={(e) => setGif(e.target.checked)} />+ GIF</label>
            <label className="flex h-9 items-center gap-1"><input checked={cache} type="checkbox"
              onChange={(e) => setCache(e.target.checked)} />{t('lib.reuse')}</label>
            <Button size="sm" disabled={blocked || !valid} data-testid="enqueue"
              onClick={() => setQueue([...queue, { id: crypto.randomUUID(), job: { kind: 'render', gif, translation, range, cache }, state: 'pending' }])}>
              {t('lib.add')}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('lib.hint')}</p>
          <div className="max-h-48 overflow-y-auto">
            {queue.map(({ id, job, state }) => <div key={id} className="flex items-center gap-3 border-b py-1" data-testid={'queue-' + state}>
              <span className="flex-1">{job.range || t('lib.all')} · {job.translation || t('lib.original')} · MP4{job.gif && ' + GIF'}{job.cache && ' · ' + t('lib.reuse')}</span>
              {t(`lib.${state}`)}
              {state === 'active' && progress && ('percent' in progress ? progress.percent + '%' : progress.current + '/' + progress.total)}
              {state !== 'active' && <Button variant="ghost" size="xs" onClick={() => {
                if (working) removed.current.add(id)
                setQueue((entries) => entries.filter((e) => e.id !== id))
              }}>{t('fx.remove')}</Button>}
            </div>)}
          </div>
          <div className="flex gap-2">
            <Button size="sm" data-testid="queue-start" disabled={blocked || !queue.some((e) => e.state === 'pending')} onClick={run}>{t('lib.start')}</Button>
            {engine.running && <Button size="sm" variant="outline" onClick={engine.stop}>{t('lib.stop')}</Button>}
          </div>
          {usage && <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs">
            {(Object.keys(usage) as (keyof Usage)[]).map((key) => <span key={key}>{t(`lib.${key}`)} · {(usage[key] / 1048576).toFixed(2)} MiB</span>)}
            <Button variant="outline" size="xs" data-testid="clear-cache" disabled={blocked || usage.cache === 0}
              onClick={() => { if (dir && window.confirm(t('lib.confirm'))) void handle(async () => setUsage(await command<Usage>('clear', dir))) }}>
              {t('lib.clear')}
            </Button>
          </div>}
        </>}
      </DialogContent>
    </Dialog>
  </>
}
