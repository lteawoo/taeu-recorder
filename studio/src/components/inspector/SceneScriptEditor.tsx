import { actionLines, changeAction } from '@/lib/actionLines'
import { Code2, ListOrdered, Save, Undo2, Video, Hourglass, MousePointerClick, Type, ZoomIn, ZoomOut, Flag, Scan, ScanLine, MousePointer2, Hand, MoveVertical } from 'lucide-react'
import { type KeyboardEvent, useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'

const icons = { wait: Hourglass, click: MousePointerClick, type: Type, zoom: ZoomIn, zoomOut: ZoomOut,
  mark: Flag, spot: Scan, spotOff: ScanLine, point: MousePointer2, press: Hand, scroll: MoveVertical }

export type ScriptDrafts = Map<string, EditorState>

interface Props {
  drafts: ScriptDrafts
  projectDir: string
  scene: string
  fileExists: boolean
  filesVersion: number
  onRecord: () => void
  busy: boolean
  onSaved: () => void
}

const STARTER_SCRIPT = `export default {
  async run(s) {
    await s.wait(1000)
  },
}
`

interface EditorState {
  path: string
  loaded: boolean
  saved: string
  draft: string
  saving: boolean
  error: string | null
}

const EMPTY: EditorState = { path: '', loaded: false, saved: '', draft: '', saving: false, error: null }

export function SceneScriptEditor({ drafts, onRecord, busy, projectDir, scene, fileExists, filesVersion, onSaved }: Props) {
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
      setState(prev => prev.loaded && prev.draft !== prev.saved ? prev : {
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
      setState((prev) => (prev.path === filePath ? { ...prev, draft: next } : prev))
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2
      })
    }
  }

  const steps = actionLines(current.draft)
  const showCode = source || !steps.length
  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-semibold">{scene}</span>
        {dirty && <Badge variant="destructive">{t('topbar.unsaved')}</Badge>}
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
          disabled={!current.loaded || current.saving}
          className="min-h-0 flex-1 resize-none overflow-auto font-mono text-xs leading-5"
          value={current.draft}
          onKeyDown={onKeyDown}
          onChange={(event) => setState((prev) => (prev.path === filePath ? { ...prev, draft: event.target.value } : prev))}
        />
      ) : (
        <ol className="min-h-0 flex-1 space-y-2 overflow-auto">
          {steps.map((step, index) => {
            const Icon = icons[step.kind]
            return (
              <li key={step.line} className="flex min-h-12 items-center gap-3 rounded-lg border bg-card px-3 text-sm">
                <span className="font-mono text-xs text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                <Icon className="size-4 shrink-0 text-teal-300" />
                <span className="shrink-0 font-medium">{t(`action.${step.kind}`)}</span>
                {step.field ? <>
                  {step.kind === 'type' && <code className="truncate text-xs text-muted-foreground">{step.args.split(',')[0]}</code>}
                  <input className="min-w-0 flex-1 rounded border bg-background px-2 py-1" disabled={current.saving}
                    aria-label={t(`action.${step.kind}`) + ' ' + (index + 1)} value={step.field.value}
                    onChange={event => setState({ ...current, draft: changeAction(current.draft, step, event.target.value) })}/>
                  {step.field.type === 'ms' && <span className="text-xs text-muted-foreground">ms</span>}
                </> : <code className="truncate text-xs text-muted-foreground" title={step.args}>{step.args}</code>}
              </li>
            )
          })}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="xs" disabled={!dirty || current.saving} onClick={() => void save()}>
          <Save />
          {fileExists ? t('topbar.save') : t('scene.scriptCreate')}
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!dirty || current.saving}
          onClick={() =>
            setState((prev) =>
              prev.path === filePath ? { ...prev, draft: fileExists ? prev.saved : STARTER_SCRIPT, error: null } : prev,
            )
          }
        >
          <Undo2 />
          {t('scene.scriptRevert')}
        </Button>
        <Button className="ml-auto bg-teal-300 text-zinc-950 hover:bg-teal-200" size="sm" disabled={dirty || !current.loaded || current.saving || busy} onClick={onRecord}>
          <Video />{t('topbar.recordScene')}
        </Button>
      </div>
    </section>
  )
}
