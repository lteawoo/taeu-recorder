import { History, Camera, RotateCcw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { changeSummary } from '@/lib/changeSummary'
import { getLanguage, t } from '@/i18n'
import { type Comparison, historyCommand } from '@/project/history'

interface Props {
  dir: string
  engineRoot: string
  dirty: boolean
  busy: boolean
  restored: () => void
  labels: Map<string, string>
  preferred?: string
  open: boolean
  onOpen: (next: boolean) => void
}

export function ProjectHistory({ preferred, labels, dir, engineRoot, dirty, busy, restored, open, onOpen }: Props) {
  const [entries, setEntries] = useState<string[]>([])
  const [id, setId] = useState('')
  const [diff, setDiff] = useState<Comparison>()
  const [checked, setChecked] = useState<string[]>([])
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const command = <T,>(action: string, ...args: string[]) => historyCommand<T>(engineRoot, dir, action, ...args)
  const run = async (action: () => Promise<void>) => {
    setWorking(true)
    setDone(false)
    setError('')
    try { await action() } catch (e) { setError(String(e)) } finally { setWorking(false) }
  }
  const compare = async (next: string) => {
    setId(next)
    setChecked([])
    setDiff(undefined)
    if (next) setDiff(await command<Comparison>('compare', next))
  }
  const refresh = async (preferred?: string) => {
    const ids = await command<string[]>('list')
    setEntries(ids)
    await compare(preferred ?? ids[0] ?? '')
  }
  useEffect(() => {
    if (open && preferred) void run(() => refresh(preferred))
  }, [open, preferred])
  const show = (next: boolean) => {
    if (working) return
    onOpen(next)
    if (next) void run(() => refresh())
  }
  const changes = diff?.changes ?? []
  const blocked = dirty || busy || working
  return <>
    <Button variant="ghost" size="icon-sm" data-testid="history-open" title={t('history.title')} aria-label={t('history.title')}
      disabled={busy} onClick={() => show(true)}><History /></Button>
    <Dialog open={open} onOpenChange={show}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-3xl">
        <div className="flex items-center justify-between gap-2 border-b py-4 pl-5 pr-12">
          <DialogTitle>{t('history.title')}</DialogTitle>
          <Button size="sm" variant="outline" data-testid="snapshot-create" disabled={blocked}
            onClick={() => void run(async () => refresh(await command<string>('manual')))}><Camera />{t('history.create')}</Button>
        </div>
        <div className="px-5 text-sm">
          {dirty && <p className="py-2 text-amber-400">{t('history.dirty')}</p>}
          {error && <p role="alert" className="py-2 text-destructive">{error}</p>}
          {done && <p role="status" className="py-2 text-teal-400">{t('history.restored')}</p>}
        </div>
        {!entries.length ? <p className="p-12 text-center text-sm text-muted-foreground">{t(working ? 'common.running' : 'history.none')}</p> :
          <div className="grid min-h-64 sm:grid-cols-[180px_minmax(0,1fr)]">
            <nav data-testid="snapshot-list" className="flex max-h-[56vh] gap-1 overflow-auto bg-muted/30 p-3 sm:flex-col sm:border-r">
              {entries.map(entry => {
                const [stamp, reason] = entry.split('-')
                return <button key={entry} disabled={working} aria-pressed={entry === id} onClick={() => void run(() => compare(entry))}
                  className="shrink-0 rounded-lg border border-transparent px-3 py-2 text-left text-sm hover:bg-muted aria-pressed:border-teal-400/30 aria-pressed:bg-teal-400/10 aria-pressed:text-teal-200">
                  <span className="block text-xs">{new Date(Number(stamp)).toLocaleString(getLanguage(), { dateStyle: 'short', timeStyle: 'short' })}</span>
                  {t(reason === 'agent' ? 'history.agent' : reason === 'restore' ? 'history.backup' : 'history.manual')}
                </button>
              })}
            </nav>
            <div className="max-h-[56vh] min-w-0 space-y-3 overflow-y-auto p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <b>{working ? t('common.running') : changes.length ? t('history.changes', { n: changes.length }) : t('history.same')}</b>
                <span className="text-xs text-muted-foreground">{t('history.scope')}</span>
              </div>
              {changes.map(({ name, before, current }) => {
                const info = changeSummary(name, before, current)
                const scene = name.startsWith('scenes/') ? name.slice(7, -3) : null
                const title = scene ? labels.get(scene) || scene : t(name === 'project.yml' ? 'history.project' : name === 'session.ts' ? 'history.session' : 'history.site')
                return <div key={name} className="space-y-3 rounded-xl border p-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={checked.includes(name)} disabled={working} onChange={event =>
                      setChecked(event.target.checked ? [...checked, name] : checked.filter(file => file !== name))} />
                    <b className="truncate">{title}</b>
                    <span className="truncate text-xs text-muted-foreground">{info.kind === 'value' ? t(`action.${info.label}`) : info.kind === 'setting' ? info.label : scene}</span>
                  </label>
                  {info.values ? <div className="grid grid-cols-2 gap-2">
                    {info.values.map((value,i) => <div className={i ? 'rounded-lg bg-teal-400/10 p-3 text-teal-200' : 'rounded-lg bg-muted p-3'} key={i}>
                      <div className="mb-1 text-xs text-muted-foreground">{t(i ? 'history.now' : 'history.then')}</div>
                      <div className="select-text whitespace-pre-wrap break-all">{value || '""'}</div>
                    </div>)}
                  </div> : <p className={info.kind === 'added' ? 'text-amber-300' : 'text-muted-foreground'}>
                    {info.kind === 'lines' ? t('history.lines', { n: info.count }) : t(info.kind === 'added' ? 'history.added' : 'history.removed')}
                  </p>}
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted-foreground">{t('history.code')}</summary>
                    <div className="my-2 select-text break-all font-mono">{name}</div>
                    <div className="grid gap-2 sm:grid-cols-2">{[before, current].map((text,i) => <div className="min-w-0" key={i}>
                      {t(i ? 'history.now' : 'history.then')}
                      <pre className="mt-1 max-h-52 select-text overflow-auto rounded bg-muted p-2 whitespace-pre-wrap break-all">{text ?? t('history.absent')}</pre>
                    </div>)}</div>
                  </details>
                </div>
              })}
            </div>
          </div>}
        {changes.length > 0 && <div className="flex flex-wrap justify-end gap-2 border-t p-4">
          {changes.length > 1 && <Button size="sm" variant="ghost" disabled={working} onClick={() =>
            setChecked(checked.length === changes.length ? [] : changes.map(file => file.name))}>{t(checked.length === changes.length ? 'history.clear' : 'history.select')}</Button>}
          <Button size="sm" className="bg-teal-300 text-zinc-950 hover:bg-teal-200" data-testid="snapshot-restore" disabled={blocked || !checked.length || !diff}
            onClick={() => {
              if (!diff || !window.confirm(t('history.confirm', { count: checked.length }))) return
              void run(async () => {
                const backup = await command<string>('restore', id, diff.revision, ...checked)
                restored()
                await refresh(backup)
                setDone(true)
              })
            }}><RotateCcw />{t('history.restore')} {checked.length > 0 && '(' + checked.length + ')'}</Button>
        </div>}
      </DialogContent>
    </Dialog>
  </>
}

export function Completion({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return <div role="status" className="flex items-center justify-center gap-2 border-b bg-muted px-3 py-1 text-xs">
    {message}
    <Button size="icon-xs" variant="ghost" aria-label={t('common.close')} onClick={onDismiss}><X /></Button>
  </div>
}
