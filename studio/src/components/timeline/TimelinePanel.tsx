import type { SceneDraft } from '@/agents/useSceneDraft'
import { editPlan } from '@/lib/editPreview'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { usePanelSize } from '@/components/PanelResize'
import { AlertTriangle, Clapperboard, ListChecks, Copy, ClipboardPaste, FileCode2, LoaderCircle, Plus, RectangleHorizontal, Settings2 } from 'lucide-react'
import { ActionMenu } from '@/components/ActionMenu'
import { TimelineRow } from '@/components/timeline/TimelineRow'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { type AgentTimelineActivity, timelineRowActivity, unregisteredSceneFiles } from '@/lib/liveTimeline'
import { cn } from '@/lib/utils'
import type { copyItems, ProjectView } from '@/project/document'
import type { ProjectFiles } from '@/project/useProjectFiles'
import type { Problem } from '@/project/validate'

interface Props {
  pending: SceneDraft['pending']
  onNewScene: () => void
  reviewOpen: boolean
  onCopy: (indices: number[]) => ReturnType<typeof copyItems>
  onPaste: (items: ReturnType<typeof copyItems>) => void
  projectDir: string
  view: ProjectView
  files: ProjectFiles
  problems: Problem[]
  selection: number | null
  playingItem: number | null
  onSelect: (item: number | null) => void
  onDuplicate: (index: number) => void
  onMove: (item: number, delta: number) => void
  onRemove: (item: number) => void
  onAddCover: () => void
  onAddScene: (scene: string) => void
  /** 촬영·합성·AI가 도는 동안은 장면을 찍지 못한다 */
  busy: boolean
  recordingScene: string | null
  agentActivity: AgentTimelineActivity
  onRecord: (scene: string) => void
  onAsk: (item: number) => void
}

export function TimelinePanel({
  projectDir, onCopy, onPaste, pending, onNewScene, reviewOpen,
  view,
  files,
  problems,
  selection,
  playingItem,
  onSelect,
  onDuplicate,
  onMove,
  onRemove,
  onAddCover,
  onAddScene,
  busy,
  recordingScene,
  agentActivity,
  onRecord,
  onAsk,
}: Props) {
  const { duration, clips } = useMemo(() => {
    const plan = editPlan(view, files.takes)
    return { duration: plan.duration, clips: new Map(plan.segments.map(clip => [clip.index, clip])) }
  }, [view, files.takes])
  const invalidItems = new Set(problems.map((problem) => problem.item))
  const draftScenes = unregisteredSceneFiles(view.timeline, files.sceneFiles)
  const draftsActive =
    draftScenes.some((scene) => scene === recordingScene || (agentActivity.active && agentActivity.sceneName === scene)) ||
    (agentActivity.active && agentActivity.itemIndex === null && agentActivity.sceneName === null)

  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const panel = usePanelSize('left')
  const [multi, setMulti] = useState(false)
  const [checked, setChecked] = useState<number[]>([])
  const [clipboard, setClipboard] = useState<ReturnType<typeof copyItems>>([])
  useEffect(() => setChecked([]), [view.timeline])
  const indices = multi ? checked : selection === null ? [] : [selection]
  const copy = () => setClipboard(onCopy([...indices].sort((a, b) => a - b)))
  const paste = () => {
    onPaste(clipboard)
    setMulti(false)
    setChecked([])
  }
  const toggle = (index: number) => setChecked((rows) => rows.includes(index)
    ? rows.filter((row) => row !== index) : [...rows, index])

  const placeholder = pending && !pending.previous && <div data-testid="pending-scene"
    ref={node => { node?.scrollIntoView({ block: 'nearest' }) }}
    className="mx-1 flex items-center gap-2 rounded-lg border border-dashed border-teal-300/50 bg-teal-300/10 p-3 text-sm text-teal-200">
    <Clapperboard className="size-4"/><span className="truncate">{pending.candidate?.title || t('draft.new')}</span>
  </div>
  return (
    <aside inert={!!pending} style={{ width: `min(${panel.size}px, calc(45vw - 185px))` }} className="@container relative flex shrink-0 flex-col border-r">
      {panel.separator}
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

      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span>{t('timeline.count', { count: view.timeline.length })}</span>
          {agentActivity.active && (
            <span data-testid="timeline-ai-working" className="inline-flex items-center gap-1 text-sky-300">
              <LoaderCircle className="size-3 animate-spin" />
              <span>{t('timeline.aiWorking')}</span>
            </span>
          )}
        </span>
        <span>{t('timeline.about', { duration: formatSeconds(duration) })}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1 px-2 pb-1">
        <Button size="icon-xs" variant="ghost" aria-label={t('live.multi')} title={t('live.multi')} data-testid="multi"
          aria-pressed={multi} className="aria-pressed:bg-sky-500/20 aria-pressed:text-sky-300"
          onClick={() => { setMulti(!multi); setChecked([]) }}><ListChecks /></Button>
        <Button size="xs" variant="ghost" onClick={copy} disabled={!indices.length} title={t('live.copy')} data-testid="copy-items">
          <Copy />{t('common.copy')} {multi && checked.length}
        </Button>
        <Button size="xs" variant="ghost" onClick={paste} disabled={busy || !clipboard.length} data-testid="paste-items">
          <ClipboardPaste />{t('live.paste')}{clipboard.length > 0 && ' ' + clipboard.length}
        </Button>
      </div>
      <ActionMenu
        entries={[
          { label: t('timeline.addCover'), icon: <RectangleHorizontal />, onSelect: onAddCover },
          { label: t('timeline.addScene'), icon: <Clapperboard />, items: files.sceneFiles.map((scene) => ({ label: scene, onSelect: () => onAddScene(scene) })) },
        ]}
      >
      <div data-testid="timeline-list" className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-0.5 overflow-x-hidden overflow-y-auto p-1.5">
        {view.timeline.map((item, index) => (
          <Fragment key={index}>
          {pending?.index === index && placeholder}
          <TimelineRow
            projectDir={projectDir}
            key={index}
            item={item}
            theme={view.theme}
            size={view.size}
            clip={clips.get(index)}
            index={index}
            count={view.timeline.length}
            take={item.kind === 'scene' ? files.takes[item.scene] : undefined}
            hasFailure={item.kind === 'scene' && Boolean(files.failures[item.scene])}
            fileMissing={item.kind === 'scene' && !files.sceneFiles.includes(item.scene)}
            playing={playingItem === index}
            multi={multi}
            selected={multi ? checked.includes(index) : selection === index}
            invalid={invalidItems.has(index)}
            activity={timelineRowActivity(item, index, recordingScene, agentActivity)}
            onSelect={() => multi ? toggle(index) : onSelect(index)}
            onDuplicate={() => onDuplicate(index)}
            dropTarget={dropIndex === index}
            onDragOver={setDropIndex}
            onDrop={(to) => {
              setDropIndex(null)
              if (to !== null && to !== index) onMove(index, to - index)
            }}
            onMove={(delta) => onMove(index, delta)}
            onRemove={() => onRemove(index)}
            onRecord={item.kind === 'scene' && !busy && files.sceneFiles.includes(item.scene) ? () => onRecord(item.scene) : null}
            onAsk={() => onAsk(index)}
          />
          </Fragment>
        ))}
        {pending?.index === view.timeline.length && placeholder}
        {draftScenes.length > 0 && (
          <div data-testid="timeline-drafts" className="mt-2 grid gap-1 border-t border-dashed pt-2">
            <span className="px-2 text-[11px] font-medium text-muted-foreground">
              {draftsActive ? t('timeline.draftsWorking', { count: draftScenes.length }) : t('timeline.drafts', { count: draftScenes.length })}
            </span>
            {draftScenes.map((scene) => {
              const isRecording = recordingScene === scene
              const isWorking = !isRecording && agentActivity.active && agentActivity.sceneName === scene
              const take = files.takes[scene]
              const hasFailure = Boolean(files.failures[scene])
              return (
                <div
                  key={scene}
                  data-testid={`timeline-draft-${scene}`}
                  className={cn(
                    'flex select-none items-center gap-2 rounded-lg border border-dashed px-2 py-1.5 text-muted-foreground',
                    (isRecording || isWorking) && 'border-sky-400/40 bg-sky-400/5 text-foreground',
                  )}
                >
                  {isRecording || isWorking ? (
                    <LoaderCircle className="size-3.5 shrink-0 animate-spin text-sky-300" />
                  ) : (
                    <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex items-center gap-1.5 truncate font-mono text-xs">
                      <span className="truncate">{scene}</span>
                      {hasFailure && !isRecording && !isWorking && (
                        <span title={t('timeline.hasFailure')} className="inline-flex shrink-0">
                          <AlertTriangle className="size-3 text-amber-400" aria-label={t('timeline.hasFailure')} />
                        </span>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                      {isRecording ? (
                        <Badge variant="outline" className="border-sky-400/40 text-sky-300">
                          {t('timeline.recording')}
                        </Badge>
                      ) : isWorking ? (
                        <Badge variant="outline" className="border-sky-400/30 text-sky-300">
                          {t('timeline.working')}
                        </Badge>
                      ) : take ? (
                        <span className="truncate">{formatSeconds(take.duration)}</span>
                      ) : (
                        <span className="truncate">{t('timeline.unregistered')}</span>
                      )}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    disabled={busy}
                    aria-label={t('timeline.addDraftScene', { scene })}
                    title={t('timeline.addDraftScene', { scene })}
                    onClick={() => onAddScene(scene)}
                  >
                    <Plus />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </div>
      </ActionMenu>

      <div className="grid gap-1.5 border-t p-2">
        <span className="px-1 text-xs text-muted-foreground">{selection === null ? t('timeline.addAtEnd') : t('timeline.addBelow', { number: selection + 1 })}</span>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" className="flex-1" onClick={onAddCover}>
            <Plus />
            {t('timeline.cover')}
          </Button>
          <Button variant="outline" size="sm" data-testid="new-scene" disabled={busy || reviewOpen} className="flex-1" onClick={onNewScene}>
            <Plus />{t('timeStrip.sceneItem')}
          </Button>
          <Select value="" onValueChange={onAddScene} disabled={files.sceneFiles.length === 0}>
            <SelectTrigger size="sm" className="w-8 justify-center px-1" title={t('draft.reuse')} aria-label={t('draft.reuse')}>
              <span className="sr-only"><SelectValue placeholder={t('draft.reuse')} /></span>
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
