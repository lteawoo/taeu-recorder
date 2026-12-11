import { Code2, Save, Undo2 } from 'lucide-react'
import { type KeyboardEvent, useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'

interface Props {
  projectDir: string
  scene: string
  fileExists: boolean
  filesVersion: number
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

export function SceneScriptEditor({ projectDir, scene, fileExists, filesVersion, onSaved }: Props) {
  const filePath = joinPath(projectDir, 'scenes', `${scene}.ts`)
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<EditorState>(EMPTY)

  const current = state.path === filePath ? state : EMPTY
  const dirty = current.loaded && (current.draft !== current.saved || !fileExists)

  useEffect(() => {
    if (!open) {
      return
    }
    let stale = false
    if (!fileExists) {
      setState((prev) =>
        prev.path === filePath && prev.loaded
          ? prev
          : { path: filePath, loaded: true, saved: '', draft: STARTER_SCRIPT, saving: false, error: null },
      )
      return
    }
    bridge.readText(filePath).then(
      (text) => {
        if (stale) {
          return
        }
        setState((prev) => {
          if (prev.path === filePath && prev.loaded && prev.draft !== prev.saved) {
            return prev
          }
          return { path: filePath, loaded: true, saved: text, draft: text, saving: false, error: null }
        })
      },
      (error) => {
        if (!stale) {
          setState({
            path: filePath,
            loaded: true,
            saved: '',
            draft: '',
            saving: false,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      },
    )
    return () => {
      stale = true
    }
  }, [open, filePath, fileExists, filesVersion])

  const save = async () => {
    if (!current.loaded || current.saving) {
      return
    }
    const targetPath = filePath
    const content = current.draft
    setState((prev) => (prev.path === targetPath ? { ...prev, saving: true, error: null } : prev))
    try {
      await bridge.writeText(targetPath, content)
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

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-sm">scenes/{scene}.ts</span>
        {dirty && <Badge variant="destructive">{t('topbar.unsaved')}</Badge>}
        <Button variant="outline" size="xs" data-testid="toggle-scene-script" onClick={() => setOpen((prev) => !prev)}>
          <Code2 />
          {open ? t('scene.scriptHide') : t('scene.scriptShow')}
        </Button>
      </div>

      {open && (
        <div className="grid gap-2 rounded-lg border bg-card/60 p-2.5">
          {current.error && <p className="text-xs text-destructive">{current.error}</p>}
          <Textarea
            data-testid="scene-script-editor"
            aria-label={`scenes/${scene}.ts`}
            rows={12}
            spellCheck={false}
            disabled={!current.loaded || current.saving}
            className="min-h-56 resize-y font-mono text-xs leading-5"
            value={current.draft}
            onKeyDown={onKeyDown}
            onChange={(event) => setState((prev) => (prev.path === filePath ? { ...prev, draft: event.target.value } : prev))}
          />
          <div className="flex items-center gap-1.5">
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
            <span className="ml-auto text-xs text-muted-foreground">{t('scene.scriptHint')}</span>
          </div>
        </div>
      )}
    </div>
  )
}
