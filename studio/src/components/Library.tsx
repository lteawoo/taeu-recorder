import { joinPath } from '@/lib/paths'
import { useEffect, useRef, useState } from 'react'
import { bridge } from '@/bridge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { getLanguage, t } from '@/i18n'
import { engineJson } from '@/project/history'
import type { ProjectView } from '@/project/document'
import type { EngineJob, EngineState } from '@/run/useEngine'

function languageName(language: string) {
  try { return new Intl.DisplayNames([getLanguage()], { type: 'language' }).of(language) ?? language }
  catch { return language }
}

type Usage = Record<'takes' | 'output' | 'cache' | 'studio', number>
type Export = Extract<EngineJob, { kind: 'render' }>
type Entry = { id: string; job: Export; state: 'pending' | 'active' | 'done' | 'failed' | 'stopped' }

interface Props {
  panel: 'export' | 'files' | 'storage' | null
  close: () => void
  dir: string | null
  root: string
  view: ProjectView | null
  engine: EngineState
  busy: boolean
  dirty: boolean
  imported: (dir: string) => void
}

export function Library({ panel, close, dir, root, view, engine, busy, dirty, imported }: Props) {

  const [working, setWorking] = useState(false)
  const [usage, setUsage] = useState<Usage>()
  const [message, setMessage] = useState('')
  const [queue, setQueue] = useState<Entry[]>([])
  const [part, setPart] = useState(false)
  const [first, setFirst] = useState(1)
  const [last, setLast] = useState(0)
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
      close()
      imported(result)
    } else setMessage(result)
  })
  useEffect(() => {
    setMessage('')
    if (panel === 'storage') void handle(refresh)
  }, [panel])
  const total = view?.timeline.length ?? 0
  const end = Math.min(last || total, total)
  const start = Math.min(first, end)
  const job: Export = { kind: 'render', range: part ? start + '-' + end : '', translation, cache, gif }
  const pending = queue.filter(e => e.state === 'pending')
  const output = (item: Export) => view?.name + (item.translation ? '.' + item.translation : '') + (item.range ? '.part-' + item.range : '')
  const entry = (): Entry => ({ id: crypto.randomUUID(), job, state: 'pending' })
  const run = () => handle(async () => {
    if (!dir) return
    const batch = pending.length ? pending : [entry()]
    const paths = batch.flatMap(e => ['.mp4', '.srt', ...(e.job.gif ? ['.gif'] : [])].map(ext => joinPath(dir, 'out', output(e.job) + ext)))
    if ((await Promise.all(paths.map(path => bridge.exists(path)))).some(Boolean) && !window.confirm(t('export.overwrite'))) return
    if (!pending.length) setQueue(entries => [...entries, ...batch])
    for (const { id, job } of batch) {
      if (removed.current.has(id)) continue
      const update = (state: Entry['state']) => setQueue(entries => entries.map(e => e.id === id ? { ...e, state } : e))
      update('active')
      const result = await engine.run(job)
      update(result?.stopped ? 'stopped' : result?.ok ? 'done' : 'failed')
      if (!result || result.stopped) break
    }
    removed.current.clear()
  })
  const options = view?.timeline.map((item, i) => <option key={i} value={i + 1}>{i + 1} · {item.kind === 'cover' ? item.title : item.section?.[1] || item.scene}</option>)
  const progress = engine.progress
  const selectStyle = 'min-w-0 flex-1 rounded-md border bg-background p-2 text-sm'
  return <Dialog open={!!panel} onOpenChange={next => { if (!next && !working) close() }}>
    <DialogContent aria-describedby={undefined} className="max-h-[90vh] overflow-y-auto text-sm sm:max-w-lg">
      <DialogTitle>{t(panel === 'files' ? 'export.projects' : panel === 'storage' ? 'export.storage' : 'workspace.export')}</DialogTitle>
      {message && <p role="status" className="select-text break-all rounded bg-muted p-2">{message}</p>}
      {panel === 'files' && <>
        {dirty && <p className="text-amber-400">{t('history.dirty')}</p>}
        <Button variant="outline" data-testid="import" disabled={blocked}
          onClick={() => { if (window.confirm(t('lib.trust'))) void transfer('import') }}>{t('lib.import')}</Button>
        {view && (['pack', 'template'] as const).map(action =>
          <Button key={action} variant="outline" disabled={blocked} data-testid={action}
            onClick={() => { if (window.confirm(t('lib.warning'))) void transfer(action) }}>{t(`lib.${action}`)}</Button>)}
      </>}
      {panel === 'storage' && usage && <>
        {(Object.keys(usage) as (keyof Usage)[]).map(key =>
          <div key={key} className="flex justify-between"><span>{t(`lib.${key}`)}</span><span>{(usage[key] / 1048576).toFixed(2)} MiB</span></div>)}
        <Button variant="outline" data-testid="clear-cache" disabled={busy || working || !usage.cache}
          onClick={() => { if (dir && window.confirm(t('lib.confirm'))) void handle(async () => setUsage(await command<Usage>('clear', dir))) }}>{t('lib.clear')}</Button>
      </>}
      {panel === 'export' && view && <>
        <fieldset disabled={working} className="grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-6 gap-y-4 border-t pt-5">
          <span>{t('export.format')}</span>
          <div className="flex flex-wrap items-center gap-2"><b>MP4</b><span className="text-muted-foreground">+ SRT</span>
            <label className="ml-auto flex gap-2"><input checked={gif} type="checkbox" onChange={e => setGif(e.target.checked)}/>{t('export.gif')}</label>
          </div>
          <span>{t('export.scope')}</span>
          <div className="flex flex-wrap gap-2">
            {[false, true].map(value => <Button key={String(value)} size="sm" variant="outline" aria-pressed={part === value}
              className="aria-pressed:border-teal-400/50 aria-pressed:bg-teal-400/10 aria-pressed:text-teal-200"
              onClick={() => setPart(value)}>{t(value ? 'export.part' : 'export.all')}</Button>)}
          </div>
          {part && <div className="col-span-2 flex min-w-0 items-center gap-2">
            <select className={selectStyle} data-testid="range" aria-label={t('export.from')} value={start}
              onChange={e => { const n = Number(e.target.value); setFirst(n); if (n > end) setLast(n) }}>{options}</select>
            –
            <select className={selectStyle} aria-label={t('export.to')} value={end}
              onChange={e => { const n = Number(e.target.value); setLast(n); if (n < start) setFirst(n) }}>{options}</select>
          </div>}
          <label htmlFor="export-lang">{t('export.language')}</label>
          <select id="export-lang" className={selectStyle} value={translation} onChange={e => setTranslation(e.target.value)}>
            <option value="">{t('lib.original')}</option>
            {view.languages?.map(lang => <option key={lang} value={lang}>{languageName(lang)}</option>)}
          </select>
          <details className="col-span-2 text-muted-foreground">
            <summary className="cursor-pointer">{t('export.advanced')}</summary>
            <label className="mt-3 flex gap-2"><input type="checkbox" checked={cache} onChange={e => setCache(e.target.checked)}/>{t('export.reuse')}</label>
          </details>
        </fieldset>
        {queue.length > 0 && <div className="max-h-48 overflow-y-auto border-t pt-2">
          {queue.map(({ id, job, state }) => <div className="flex items-center gap-2 py-1 text-xs" key={id} data-testid={'queue-' + state}>
            <span className="flex-1 truncate">{job.range || t('export.all')} · {job.translation || t('lib.original')} · MP4 + SRT{job.gif && ' + GIF'}</span>
            {t(`lib.${state}`)}
            {state === 'active' && progress && ('percent' in progress ? progress.percent + '%' : progress.current + '/' + progress.total)}
            {state !== 'active' && <Button variant="ghost" size="xs" onClick={() => {
              if (working) removed.current.add(id)
              setQueue(entries => entries.filter(e => e.id !== id))
            }}>{t('fx.remove')}</Button>}
          </div>)}
        </div>}
        <footer className="flex flex-wrap justify-end gap-2 border-t pt-4">
          {working ? <Button variant="outline" disabled={!engine.running} onClick={engine.stop}>{t('lib.stop')}</Button> : <>
            <Button variant="outline" disabled={busy || !total} data-testid="enqueue" onClick={() => {
              if (pending.some(e => output(e.job) === output(job))) return setMessage(t('export.duplicate'))
              setMessage('')
              setQueue([...queue, entry()])
            }}>{t('export.add')}</Button>
            <Button className="bg-teal-300 text-zinc-950 hover:bg-teal-200" data-testid="queue-start" disabled={busy || !total} onClick={run}>
              {pending.length ? t('export.start', { count: pending.length }) : t('workspace.export')}
            </Button>
          </>}
        </footer>
      </>}
    </DialogContent>
  </Dialog>
}
