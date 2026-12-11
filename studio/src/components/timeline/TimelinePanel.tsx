import { Clapperboard, Plus, RectangleHorizontal, Settings2 } from 'lucide-react'
import { ActionMenu } from '@/components/ActionMenu'
import { TimelineRow } from '@/components/timeline/TimelineRow'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ProjectView, TimelineItem } from '@/project/document'
import type { ProjectFiles } from '@/project/useProjectFiles'
import type { Problem } from '@/project/validate'

interface Props {
  view: ProjectView
  files: ProjectFiles
  problems: Problem[]
  selection: number | null
  onSelect: (item: number | null) => void
  onMove: (item: number, delta: number) => void
  onRemove: (item: number) => void
  onAddCover: () => void
  onAddScene: (scene: string) => void
  /** 촬영·합성·AI가 도는 동안은 장면을 찍지 못한다 */
  busy: boolean
  onRecord: (scene: string) => void
  onAsk: (item: number) => void
}

function totalSeconds(timeline: TimelineItem[], files: ProjectFiles) {
  return timeline.reduce((sum, item) => sum + (item.kind === 'cover' ? (item.seconds ?? 2) : (files.takes[item.scene]?.duration ?? 0)), 0)
}

export function TimelinePanel({ view, files, problems, selection, onSelect, onMove, onRemove, onAddCover, onAddScene, busy, onRecord, onAsk }: Props) {
  const invalidItems = new Set(problems.map((problem) => problem.item))

  return (
    <aside className="flex w-76 shrink-0 flex-col border-r">
      <button
        type="button"
        data-testid="project-settings"
        onClick={() => onSelect(null)}
        className={cn('flex h-10 shrink-0 items-center gap-2 border-b px-3 text-left text-sm hover:bg-accent/50', selection === null && 'bg-accent')}
      >
        <Settings2 className="size-4 text-muted-foreground" />
        <span className="truncate font-mono">{view.name || t('timeline.unnamed')}</span>
        {invalidItems.has(null) && <span className="size-1.5 rounded-full bg-destructive" />}
        <span className="ml-auto text-xs text-muted-foreground">{t('timeline.projectSettings')}</span>
      </button>

      <div className="flex items-center justify-between px-3 pt-3 pb-1 text-xs text-muted-foreground">
        <span>{t('timeline.count', { count: view.timeline.length })}</span>
        <span>{t('timeline.about', { duration: formatSeconds(totalSeconds(view.timeline, files)) })}</span>
      </div>
      <ActionMenu
        entries={[
          { label: t('timeline.addCover'), icon: <RectangleHorizontal />, onSelect: onAddCover },
          { label: t('timeline.addScene'), icon: <Clapperboard />, items: files.sceneFiles.map((scene) => ({ label: scene, onSelect: () => onAddScene(scene) })) },
        ]}
      >
      <div data-testid="timeline-list" className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-0.5 overflow-x-hidden overflow-y-auto p-1.5">
        {view.timeline.map((item, index) => (
          <TimelineRow
            key={index}
            item={item}
            index={index}
            count={view.timeline.length}
            take={item.kind === 'scene' ? files.takes[item.scene] : undefined}
            hasFailure={item.kind === 'scene' && Boolean(files.failures[item.scene])}
            fileMissing={item.kind === 'scene' && !files.sceneFiles.includes(item.scene)}
            selected={selection === index}
            invalid={invalidItems.has(index)}
            onSelect={() => onSelect(index)}
            onMove={(delta) => onMove(index, delta)}
            onRemove={() => onRemove(index)}
            onRecord={item.kind === 'scene' && !busy && files.sceneFiles.includes(item.scene) ? () => onRecord(item.scene) : null}
            onAsk={() => onAsk(index)}
          />
        ))}
      </div>
      </ActionMenu>

      <div className="grid gap-1.5 border-t p-2">
        <span className="px-1 text-xs text-muted-foreground">{selection === null ? t('timeline.addAtEnd') : t('timeline.addBelow', { number: selection + 1 })}</span>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" className="flex-1" onClick={onAddCover}>
            <Plus />
            {t('timeline.cover')}
          </Button>
          <Select value="" onValueChange={onAddScene} disabled={files.sceneFiles.length === 0}>
            <SelectTrigger size="sm" className="flex-1" aria-label={t('timeline.addScene')}>
              <SelectValue placeholder={files.sceneFiles.length === 0 ? t('timeline.noSceneFiles') : t('timeline.addScene')} />
            </SelectTrigger>
            <SelectContent>
              {files.sceneFiles.map((scene) => (
                <SelectItem key={scene} value={scene}>
                  <span className="font-mono">{scene}</span>
                  <span className="text-xs text-muted-foreground">scenes/{scene}.ts</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </aside>
  )
}
