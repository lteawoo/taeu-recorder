import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { ProjectState } from '@/project/useProject'

interface Props {
  project: ProjectState
  extra: string | null
  onClose: () => void
  onSelect: (item: number | null) => void
}

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" />
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="font-medium">{title}</span>
        {children}
      </div>
    </div>
  )
}

export function Notices({ project, extra, onSelect, onClose }: Props) {
  return (
    <>
      <Dialog open={Boolean(project.recovery)}>
        <DialogContent aria-describedby={undefined} showCloseButton={false}>
          <DialogTitle>{t('draft.available')}</DialogTitle>
          {project.recovery?.hash !== project.savedHash && <p className="text-sm">{t('draft.changed')}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => project.resolveRecovery(false)}>{t('draft.discard')}</Button>
            <Button onClick={() => project.resolveRecovery(true)}>{t('draft.restore')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {project.draftError && <Notice title={t('draft.error')} />}
      {extra && (
        <div role="status" className="flex max-h-24 items-center justify-between gap-2 overflow-auto border-b bg-muted px-3 py-1 text-xs">
          <span className="break-all">{extra}</span>
          <Button variant="ghost" size="xs" onClick={onClose}>{t('project.close')}</Button>
        </div>
      )}
      {project.loadError && (
        <Notice title={t('notice.loadError')}>
          <pre className="font-mono whitespace-pre-wrap text-muted-foreground">{project.loadError}</pre>
        </Notice>
      )}
      {project.saveError && (
        <Notice title={t('notice.saveError')}>
          <pre className="font-mono whitespace-pre-wrap text-muted-foreground">{project.saveError}</pre>
        </Notice>
      )}
      {project.saveBlocked && (
        <Notice title={t('notice.saveBlocked', { count: project.problems.length })}>
          <ul className="grid gap-0.5">
            {project.problems.map((problem, index) => (
              <li key={index}>
                <button type="button" className="text-left text-muted-foreground underline-offset-2 hover:underline" onClick={() => onSelect(problem.item)}>
                  {problem.item === null ? t('notice.project') : t('notice.item', { number: problem.item + 1 })} · {problem.message}
                </button>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {project.diskChanged && (
        <Notice title={t('notice.diskChanged')}>
          <div className="flex gap-2">
            <Button variant="outline" size="xs" onClick={() => void project.reload(true)}>
              {t('notice.loadDisk')}
            </Button>
            <Button variant="ghost" size="xs" onClick={project.dismissDiskChanged}>
              {t('notice.keepMine')}
            </Button>
          </div>
        </Notice>
      )}
    </>
  )
}
