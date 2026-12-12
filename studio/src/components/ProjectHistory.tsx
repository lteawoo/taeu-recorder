import { History, Camera, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { t } from '@/i18n'
import { type Comparison, historyCommand } from '@/project/history'

interface Props {
  dir: string
  engineRoot: string
  notify: boolean
  onNotify: (enabled: boolean) => void
  dirty: boolean
  busy: boolean
  restored: () => void
  open: boolean
  onOpen: (next: boolean) => void
}

export function ProjectHistory({ dir, engineRoot, dirty, busy, notify, onNotify, restored, open, onOpen }: Props) {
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
  const show = (next: boolean) => {
    if (working) return
    onOpen(next)
    if (next) void run(() => refresh())
  }
  const blocked = dirty || busy || working
  return <>
    <Button variant="ghost" size="icon-sm" data-testid="history-open" title={t('history.title')} aria-label={t('history.title')}
      disabled={busy} onClick={() => show(true)}><History /></Button>
    <Dialog open={open} onOpenChange={show}>
      <DialogContent aria-describedby={undefined} className="max-h-[90vh] grid-rows-[auto_auto_auto_minmax(0,1fr)_auto] sm:max-w-4xl">
        <DialogTitle>{t('history.title')}</DialogTitle>
        <div className="flex items-center gap-2">
          <select data-testid="snapshot-list" className="min-w-0 flex-1 rounded border bg-background p-2"
            aria-label={t('history.title')} value={id} disabled={working} onChange={(event) => void run(() => compare(event.target.value))}>
            {entries.map((entry) => {
              const [stamp, reason] = entry.split('-')
              return <option key={entry} value={entry}>{new Date(Number(stamp)).toLocaleString()} · {t(reason === 'agent' ? 'history.agent' : reason === 'restore' ? 'history.backup' : 'history.manual')}</option>
            })}
          </select>
          <Button size="sm" variant="outline" data-testid="snapshot-create" disabled={blocked}
            onClick={() => void run(async () => refresh(await command<string>('manual')))}><Camera />{t('history.create')}</Button>
        </div>
        <div className="text-xs text-muted-foreground">
          {t('history.scope')}
          <label className="mt-2 flex gap-2">
            <input type="checkbox" checked={notify} onChange={async (event) => {
              const enabled = event.target.checked
              if (enabled && 'Notification' in window && Notification.permission === 'default') {
                await Notification.requestPermission().catch(() => {})
              }
              onNotify(enabled)
            }} />
            {t('history.notify')}
          </label>
          {notify && (!('Notification' in window) || Notification.permission !== 'granted') && <p>{t('history.fallback')}</p>}
          {dirty && <p className="text-amber-400">{t('history.dirty')}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {done && <p role="status" className="text-teal-400">{t('history.restored')}</p>}
        </div>
        <div className="min-h-24 overflow-y-auto rounded-lg border">
          {working ? <p className="p-4">{t('common.running')}</p> : !diff || !diff.changes.length
            ? <p className="p-4">{t(id ? 'history.same' : 'history.none')}</p>
            : diff.changes.map(({ name, before, current }) => <div className="border-b p-3" key={name}>
              <label className="flex items-center gap-2 font-mono text-sm">
                <input type="checkbox" checked={checked.includes(name)} onChange={(event) =>
                  setChecked(event.target.checked ? [...checked, name] : checked.filter((file) => file !== name))} />
                {name}
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                {[before, current].map((text, i) => <div className="min-w-0" key={i}>
                  <div className="mb-1 text-muted-foreground">{t(i ? 'history.now' : 'history.then')}</div>
                  <pre className="max-h-52 overflow-auto rounded bg-muted p-2 whitespace-pre-wrap break-all">{text ?? t('history.absent')}</pre>
                </div>)}
              </div>
            </div>)}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={!diff || working} onClick={() =>
            setChecked(checked.length === diff?.changes.length ? [] : diff?.changes.map((file) => file.name) ?? [])}>{t('history.toggle')}</Button>
          <Button size="sm" data-testid="snapshot-restore" disabled={blocked || !checked.length || !diff}
            onClick={() => {
              if (!diff || !window.confirm(t('history.confirm', { count: checked.length }))) return
              void run(async () => {
                const backup = await command<string>('restore', id, diff.revision, ...checked)
                restored()
                await refresh(backup)
                setDone(true)
              })
            }}><RotateCcw />{t('history.restore')} ({checked.length})</Button>
        </div>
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
