import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpCircle, LoaderCircle } from 'lucide-react'
import { invoke } from '@tauri-apps/api/core'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { isTauri } from '@/bridge'
import { Button } from '@/components/ui/button'
import { installUpdate, type Stage } from '@/lib/update'
import { t } from '@/i18n'

export function UpdateNotice({ blocked }: { blocked: () => boolean }) {
  const [update, setUpdate] = useState<Update>()
  const [stage, setStage] = useState<Stage>('available')
  const [percent, setPercent] = useState<number>()
  const unsafe = useRef(blocked)
  const pending = useRef(false)
  useLayoutEffect(() => { unsafe.current = blocked })
  useEffect(() => {
    if (!isTauri) return
    let disposed = false
    let resource: Update | null = null
    async function find() {
      if (await invoke<string>('update_channel') !== 'direct' || disposed) return
      resource = await check({ timeout: 12_000 })
      if (disposed) await resource?.close()
      else if (resource) setUpdate(resource)
    }
    void find().catch(() => {}) // Background checks stay silent. Settings offers a manual check.
    return () => {
      disposed = true
      void resource?.close().catch(() => {})
    }
  }, [])

  if (!update) return null
  const working = stage === 'downloading' || stage === 'installing'
  const idle = async () => await invoke<boolean>('update_idle') && !unsafe.current()
  const start = async () => {
    if (pending.current) return
    pending.current = true
    try {
      await installUpdate(update, idle, relaunch, (next, value) => {
        setStage(next)
        setPercent(value)
      })
    } finally {
      pending.current = false
    }
  }
  return (
    <aside data-testid="update-notice" className="fixed right-4 bottom-12 z-40 grid min-w-72 gap-3 rounded-xl border bg-popover p-4 text-sm text-popover-foreground shadow-xl">
      {stage === 'installing' && <dialog ref={el => { if (el && !el.open) el.showModal() }} onCancel={e => e.preventDefault()}
        className="m-auto rounded-lg bg-popover p-5 text-sm text-popover-foreground backdrop:bg-black/40">{t('update.installing')}</dialog>}
      <div role="status" className="flex items-center gap-2 font-medium">
        {working ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUpCircle className="size-4 text-teal-300" />}
        {t(stage === 'failed' ? 'update.installFailed' : `update.${stage}`, { version: update.version })}
        {percent !== undefined && <span className="ml-auto tabular-nums">{percent}%</span>}
      </div>
      {stage === 'downloading' && <progress className="h-1 w-full accent-teal-300" max={100} value={percent} />}
      {!working && <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => {
          setUpdate(undefined)
          void update.close().catch(() => {})
        }}>{t('update.later')}</Button>
        {stage !== 'restart' && <Button size="sm" onClick={start}>{t('update.apply')}</Button>}
      </div>}
    </aside>
  )
}
