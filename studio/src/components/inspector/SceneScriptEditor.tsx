import { StepSetting } from './StepSetting'
import { editStep, travel, type ActionHistory } from '@/lib/actionHistory'
import { TrialPreview } from '../preview/TrialPreview'
import type { EngineState } from '@/run/useEngine'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { actionSetting, changeSetting, canMoveStep, moveStep, actionLines, changeAction, arrange, additions, sceneTargets, addStep } from '@/lib/actionLines'
import { GripVertical, Code2, ListOrdered, Save, Undo2, Redo2, RotateCcw, Play, Ellipsis, Plus, Hourglass, MousePointerClick, Type, Keyboard, ZoomIn, ZoomOut, Flag, Scan, ScanLine, MousePointer2, Hand, MoveVertical, Globe, Scissors } from 'lucide-react'
import { type KeyboardEvent, useEffect, useMemo, useState } from 'react'
import { bridge } from '@/bridge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'

const icons = { wait: Hourglass, click: MousePointerClick, type: Type, keys: Keyboard, zoom: ZoomIn, zoomOut: ZoomOut,
  mark: Flag, spot: Scan, spotOff: ScanLine, point: MousePointer2, press: Hand, scrollTo: MoveVertical, go: Globe, cut: Scissors, code: Code2 }

export type ScriptDrafts = Map<string, EditorState>

interface Props {
  needsRecording?: boolean
  drafts: ScriptDrafts
  projectDir: string
  scene: string
  fileExists: boolean
  filesVersion: number
  engine: EngineState
  onRecord: (code: string, until?: number) => void
  busy: boolean
  onSaved: () => void
}

const STARTER_SCRIPT = `export default {
  async run(s) {
    await s.wait(1000)
  },
}
`

interface EditorState extends ActionHistory {
  path: string
  loaded: boolean
  saved: string
  saving: boolean
  error: string | null
}

const EMPTY: EditorState = { past: [], future: [], path: '', loaded: false, saved: '', draft: '', saving: false, error: null }

export function SceneScriptEditor({ needsRecording, engine, drafts, onRecord, busy, projectDir, scene, fileExists, filesVersion, onSaved }: Props) {
  const filePath = joinPath(projectDir, 'scenes', `${scene}.ts`)
  const [source, setSource] = useState(false)
  const [state, setState] = useState<EditorState>(() => drafts.get(filePath) ?? EMPTY)

  const current = state.path === filePath ? state : EMPTY
  const dirty = current.loaded && (current.draft !== current.saved || !fileExists)

  useEffect(() => {
    if (dirty) drafts.set(filePath, { ...current, saving: false })
    else drafts.delete(filePath)
  }, [current, dirty, drafts, filePath])

  useEffect(() => {
    let stale = false
    async function load() {
      const exists = fileExists || await bridge.exists(filePath)
      const text = exists ? await bridge.readText(filePath) : ''
      if (stale) return
      setState(prev => prev.loaded && (prev.draft !== prev.saved || prev.saved === text) ? prev : {
        ...EMPTY,
        path: filePath, loaded: true, saved: text, draft: exists ? text : STARTER_SCRIPT, saving: false, error: null,
      })
    }
    void load().catch(error => {
      if (!stale) setState(prev => ({ ...prev, path: filePath, error: String(error) }))
    })
    return () => {
      stale = true
    }
  }, [filePath, fileExists, filesVersion])

  const save = async () => {
    if (!current.loaded || current.saving) {
      return
    }
    const targetPath = filePath
    const content = current.draft
    setState((prev) => (prev.path === targetPath ? { ...prev, saving: true, error: null } : prev))
    try {
      if (fileExists ? await bridge.readText(targetPath) !== current.saved : await bridge.exists(targetPath)) throw Error(t('workspace.conflict'))
      await bridge.writeText(targetPath, content)
      drafts.delete(targetPath)
      setState((prev) => (prev.path === targetPath ? { ...prev, saved: content, saving: false, error: null } : prev))
      onSaved()
    } catch (error) {
      setState((prev) =>
        prev.path === targetPath
          ? { ...prev, saving: false, error: error instanceof Error ? error.message : String(error) }
          : prev,
      )
    }
  }

  const change = (draft: string, group?: string) => setState(prev => editStep(prev, draft, group))
  const history = (redo: boolean) => {
    if (busy || current.saving) return
    setState(prev => travel(prev, redo))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (dirty) {
        void save()
      }
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      const el = event.currentTarget
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = `${current.draft.slice(0, start)}  ${current.draft.slice(end)}`
      change(next)
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2
      })
    }
  }

  const [drag, setDrag] = useState<{ from: number; to: number; code: string }>()
  const [adding, setAdding] = useState(false)
  const [target, setTarget] = useState('')
  const targets = useMemo(() => (adding ? sceneTargets(current.draft) : []), [adding, current.draft])
  const steps = useMemo(() => actionLines(current.draft), [current.draft])
  const visibleSteps = useMemo(() => steps.map((step, index) => ({ step, index })).filter(({ step }) => step.kind !== 'code'), [steps])
  const trial = engine.trial?.review.scene === scene ? engine.trial : undefined
  const ready = !dirty && current.loaded && !current.saving && !busy
  const dropIndex = (x: number, y: number) => {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-action-index]')
    const to = Number(target?.dataset.actionIndex)
    return drag && drag.code === current.draft && canMoveStep(steps, drag.from, to) ? to : -1
  }
  if (trial) return <TrialPreview trial={trial} steps={steps} engine={engine} />
  const showCode = source || !steps.length
  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-3"
      onBlur={() => setState(prev => prev.group ? { ...prev, group: undefined } : prev)}
      onKeyDown={event => {
        if (event.key === 'Escape') setDrag(undefined)
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
        const key = event.key.toLowerCase()
        if (key !== 'z' && !(event.ctrlKey && key === 'y')) return
        event.preventDefault()
        history(key === 'y' || event.shiftKey)
      }}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-semibold">{scene}</span>
        {!dirty && needsRecording && <Badge variant="outline" className="text-amber-300" data-testid="retake">{t('scene.retake')}</Badge>}
        {dirty && <Badge variant="destructive">{t('topbar.unsaved')}</Badge>}
        <div className="flex">
          {([false, true] as const).map(redo => {
            const label = t(redo ? 'scene.redoStep' : 'scene.undoStep')
            return <Button key={label} size="icon-xs" variant="ghost" data-testid={redo ? 'redo-step' : 'undo-step'}
              aria-label={label} title={label} disabled={busy || current.saving || !(redo ? current.future : current.past).length}
              onClick={() => history(redo)}>{redo ? <Redo2 /> : <Undo2 />}</Button>
          })}
        </div>
        {steps.length > 0 && <Button variant="ghost" size="xs" data-testid="toggle-scene-script" onClick={() => setSource(!source)}>
          {source ? <ListOrdered /> : <Code2 />}
          {source ? t('workspace.actions') : t('scene.scriptShow')}
        </Button>}
      </div>
      {current.error && <p role="alert" className="text-xs text-destructive">{current.error}</p>}
      {showCode ? (
        <Textarea
          data-testid="scene-script-editor"
          aria-label={`scenes/${scene}.ts`}
          rows={12}
          spellCheck={false}
          disabled={!current.loaded || current.saving || busy}
          className="min-h-0 flex-1 resize-none overflow-auto font-mono text-xs leading-5"
          value={current.draft}
          onKeyDown={onKeyDown}
          onChange={(event) => change(event.target.value, 'source')}
        />
      ) : (
        <ol className="min-h-0 flex-1 space-y-2 overflow-auto">
          {visibleSteps.map(({ step, index }, displayIndex) => {
            const Icon = icons[step.kind]
            const setting = actionSetting(step)
            const label = step.step === 1 ? t('review.first') : t('review.until', { n: step.step ?? displayIndex + 1 })
            const choices = { up: t('common.moveUp'), down: t('common.moveDown'), duplicate: t('review.duplicate'), wait: t('review.wait'), delete: t('common.delete') }
            const choiceDisabled = (choice: keyof typeof choices) =>
              choice === 'up' ? !canMoveStep(steps, index, index - 1)
                : choice === 'down' ? !canMoveStep(steps, index, index + 1)
                  : choice === 'delete' ? visibleSteps.length < 2
                    : false
            return (
              <li key={step.line} data-action-index={index}
                className="flex min-h-12 items-center gap-1.5 rounded-lg border bg-card px-2 text-sm data-[drop=true]:border-teal-300 data-[drop=true]:bg-teal-300/10"
                data-drop={drag?.to === index}>
                <button type="button" aria-label={t('scene.reorder') + ' ' + (displayIndex + 1)} title={t('scene.reorder')}
                  className="group flex h-8 shrink-0 touch-none select-none items-center gap-0.5 font-mono text-xs text-muted-foreground enabled:cursor-grab enabled:hover:text-teal-300 active:cursor-grabbing"
                  disabled={busy || current.saving || !(canMoveStep(steps, index, index - 1) || canMoveStep(steps, index, index + 1))}
                  onKeyDown={event => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                    event.preventDefault()
                    const to = index + (event.key === 'ArrowUp' ? -1 : 1)
                    if (!canMoveStep(steps, index, to)) return
                    change(moveStep(current.draft, index, to))
                    event.currentTarget.closest('ol')?.querySelector<HTMLButtonElement>('[data-action-index="' + to + '"] button')?.focus()
                  }}
                  onPointerDown={event => {
                    if (!event.isPrimary || event.button !== 0) return
                    event.currentTarget.focus()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    setDrag({ from: index, to: -1, code: current.draft })
                  }}
                  onPointerMove={event => {
                    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return
                    const list = event.currentTarget.closest('ol')!
                    const bounds = list.getBoundingClientRect()
                    if (event.clientY < bounds.top + 24) list.scrollTop -= 12
                    if (event.clientY > bounds.bottom - 24) list.scrollTop += 12
                    const to = dropIndex(event.clientX, event.clientY)
                    if (to !== drag.to) setDrag({ ...drag, to })
                  }}
                  onLostPointerCapture={() => setDrag(undefined)}
                  onPointerUp={event => {
                    if (drag && event.currentTarget.hasPointerCapture(event.pointerId) && !busy && !current.saving) {
                      change(moveStep(current.draft, drag.from, dropIndex(event.clientX, event.clientY)))
                    }
                    setDrag(undefined)
                  }}>
                  <GripVertical className="size-3 group-disabled:invisible" />{String(displayIndex + 1).padStart(2, '0')}
                </button>
                <Icon className="size-4 shrink-0 text-teal-300" />
                <span className="shrink-0 font-medium">{t(`action.${step.kind}`)}</span>
                {step.field?.type === 'text' ? <>
                  {step.kind === 'type' && (
                    <span className="max-w-36 truncate text-xs text-muted-foreground" title={step.args.split(',')[0]}>
                      {step.label ?? step.args.split(',')[0]}
                    </span>
                  )}
                  <input className="min-w-0 flex-1 rounded border bg-background px-2 py-1" disabled={current.saving || busy}
                    aria-label={t(`action.${step.kind}`) + ' ' + (displayIndex + 1)} value={step.field.value}
                    onChange={event => change(changeAction(current.draft, step, event.target.value), 'field-' + index)}/>
                </> : step.label ? (
                  <span className="min-w-0 truncate text-xs text-muted-foreground" title={step.args}>{step.label}</span>
                ) : (
                  <code className="truncate text-xs text-muted-foreground" title={step.args}>{setting ? step.kind === 'wait' ? '' : step.args.split(',')[0] : step.args}</code>
                )}
                {setting && <StepSetting setting={setting} disabled={busy || current.saving}
                  change={value => change(changeSetting(current.draft, step, value), 'setting-' + index)} />}
                  <div className="ml-auto flex shrink-0">
                    {step.step !== undefined && <Button size="icon-xs" variant="ghost" className="text-teal-300" aria-label={label} title={label}
                      disabled={!ready} onClick={() => onRecord(current.saved, step.step)}><Play /></Button>}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button size="icon-xs" variant="ghost" disabled={busy || current.saving}
                        title={t('review.options')} aria-label={t('review.options')}><Ellipsis /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {(Object.keys(choices) as (keyof typeof choices)[]).map(choice =>
                          <DropdownMenuItem key={choice} disabled={choiceDisabled(choice)}
                            onSelect={() => change(arrange(current.draft, index, choice))}>{choices[choice]}</DropdownMenuItem>)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </li>
            )
          })}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="xs" disabled={!dirty || current.saving || busy} onClick={() => void save()}>
          <Save />
          {fileExists ? t('topbar.save') : t('scene.scriptCreate')}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!dirty || current.saving || busy}
          onClick={() => change(fileExists ? current.saved : STARTER_SCRIPT)}
        >
          <RotateCcw />
          {t('scene.scriptRevert')}
        </Button>
        {!showCode && <Button size="xs" variant="ghost" disabled={busy || current.saving}
          onClick={() => { setTarget(sceneTargets(current.draft)[0] ?? ''); setAdding(true) }}>
          <Plus />{t('review.add')}
        </Button>}
        <Dialog open={adding} onOpenChange={setAdding}>
          <DialogContent aria-describedby={undefined} className="sm:max-w-md">
            <DialogTitle>{t('review.add')}</DialogTitle>
            {targets.length > 0 && <label className="flex items-center gap-3 text-sm">
              {t('review.target')}
              <select className="flex-1 rounded border bg-background p-2" value={target} onChange={e => setTarget(e.target.value)}>
                {targets.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>}
            <div className="grid grid-cols-3 gap-2">
              {additions.map(kind => {
                const Icon = icons[kind]
                const draft = addStep(current.draft, kind, target)
                return <Button key={kind} variant="outline" className="h-16 flex-col" disabled={draft === current.draft}
                  onClick={() => { change(draft); setAdding(false) }}>
                  <Icon className="text-teal-300" />{t(`action.${kind}`)}
                </Button>
              })}
            </div>
          </DialogContent>
        </Dialog>
        <Button className="ml-auto bg-teal-300 text-zinc-950 hover:bg-teal-200" size="sm" data-testid="run-scene" disabled={!ready} onClick={() => onRecord(current.saved)}>
          <Play />{t('review.run')}
        </Button>
      </div>
    </section>
  )
}
