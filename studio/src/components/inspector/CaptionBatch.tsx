import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { type ProjectView, setCaptionText } from '@/project/document'
import type { ProjectState } from '@/project/useProject'

interface Props {
  view: ProjectView
  edit: ProjectState['edit']
}

export function CaptionBatch({ view, edit }: Props) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string[]>([])
  const [source, setSource] = useState('')
  const rows = view.timeline.flatMap((item, scene) => item.kind === 'scene'
    ? item.captions.map((caption, index) => ({ scene, name: item.scene, index, text: caption.text }))
    : [])
  const identity = JSON.stringify(rows)
  const stale = source !== identity
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) {
        setDraft(rows.map((row) => row.text))
        setSource(identity)
      }
      setOpen(next)
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!rows.length} data-testid="batch-open">{t('batch.title')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('batch.title')}</DialogTitle>
          <DialogDescription>{t(stale ? 'batch.stale' : 'batch.hint')}</DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[55vh] gap-3 overflow-y-auto p-1">
          {rows.map((row, i) => (
            <label key={i} className="grid gap-1 text-xs text-muted-foreground">
              {row.scene + 1}. {row.name} · {t('timeStrip.caption', { index: row.index + 1 })}
              <Textarea data-testid={`batch-${i}`} value={draft[i] ?? ''} disabled={stale}
                onChange={(event) => setDraft(draft.with(i, event.target.value))} />
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button data-testid="batch-apply" disabled={stale || draft.some((text) => !text.trim())}
            onClick={() => {
              edit((doc) => rows.forEach(({ scene, index, text }, i) => {
                if (draft[i] !== text) setCaptionText(doc, scene, index, draft[i])
              }))
              setOpen(false)
            }}>{t('batch.apply')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
