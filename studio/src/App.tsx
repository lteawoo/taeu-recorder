import { BrowserCard, BrowserContext } from '@/components/preview/BrowserCard'
import { browserPreview } from '@/run/browserPreview'
import { UpdateNotice } from '@/components/UpdateNotice'
import { useSceneDraft } from '@/agents/useSceneDraft'
import { SceneDraftPanel } from '@/components/preview/SceneDraftPanel'
import { Button } from '@/components/ui/button'
import { Library } from '@/components/Library'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useDiscovery } from '@/project/useDiscovery'
import type { AgentTarget, Suggestion } from '@/agents/target'
import { useAgent } from '@/agents/useAgent'
import { bridge, isTauri } from '@/bridge'
import { SelectedCaption, type CaptionSelection } from '@/components/inspector/CaptionSelection'
import { Completion, ProjectHistory } from '@/components/ProjectHistory'
import { engineJson, historyCommand } from '@/project/history'
import { InspectorPanel, type InspectorTab } from '@/components/inspector/InspectorPanel'
import { NewProjectDialog } from '@/components/NewProjectDialog'
import { SettingsPage, type SettingsTab } from '@/components/SettingsPage'
import { Notices } from '@/components/Notices'
import { DesignPreview } from '@/components/preview/DesignPreview'
import { LogPanel } from '@/components/preview/LogPanel'
import { PreviewPanel, type ScenePlayhead } from '@/components/preview/PreviewPanel'
import { TimelinePanel } from '@/components/timeline/TimelinePanel'
import { StatusBar } from '@/components/StatusBar'
import { SceneScriptEditor, type ScriptDrafts } from '@/components/inspector/SceneScriptEditor'
import { TopBar } from '@/components/TopBar'
import { Welcome } from '@/components/Welcome'
import { Skeleton } from '@/components/ui/skeleton'
import { t, useLanguage } from '@/i18n'
import { activeRecordingScene, inferAgentActivity } from '@/lib/liveTimeline'
import { joinPath } from '@/lib/paths'
import { exampleProjectDir, prepareExample } from '@/project/example'
import { type ProjectView, pasteItems, cutItem, duplicateItem, insertCover, insertScene, moveItem, removeItem, setCaptionAt, setCaptionOffset, setCaptionText, setCaptionUntil, setCoverSub, setCoverTitle, setThemeValue } from '@/project/document'
import { type PreviewMode, themeGroups } from '@/project/themeFields'
import { useProject } from '@/project/useProject'
import { useRunner } from '@/run/useRunner'
import { readFiles, useProjectFiles } from '@/project/useProjectFiles'
import { useSiteSetup } from '@/project/useSiteSetup'
import { type EngineJob, useEngine } from '@/run/useEngine'
import { EnvironmentProvider, useAgentReadiness } from '@/setup/useEnvironment'

const DIR_KEY = 'studio.projectDir'
const LOG_OPEN_KEY = 'studio.logOpen'
const increment = (count: number) => count + 1

function usedSystems(view: ProjectView) {
  return [...new Set(view.timeline.flatMap((item) => (item.kind === 'scene' && item.section?.[0] ? [item.section[0]] : [])))]
}

function useEngineRoot() {
  const [root, setRoot] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    bridge.engineRoot().then(setRoot, () => {
      setFailed(true)
    })
  }, [])

  return { root, failed }
}

function BridgeDown() {
  return (
    <div className="flex h-screen items-center justify-center p-8 text-center text-sm text-muted-foreground">
      <div className="grid gap-2">
        <span className="text-foreground">{t('app.bridgeDown.title')}</span>
        <span>
          {t('app.bridgeDown.before')}<code className="font-mono text-sky-300">node studio/dev-bridge.ts</code>{t('app.bridgeDown.after')}
        </span>
      </div>
    </div>
  )
}

function Loading() {
  return (
    <div className="flex min-h-0 flex-1 gap-3 p-3">
      <Skeleton className="w-72" />
      <Skeleton className="flex-1" />
      <Skeleton className="w-100" />
    </div>
  )
}

export default function App() {
  useLanguage()
  const engineRoot = useEngineRoot()

  if (engineRoot.failed && !isTauri) {
    return <BridgeDown />
  }

  return (
    <EnvironmentProvider engineRoot={engineRoot.root}>
      <StudioApp engineRoot={engineRoot.root} />
    </EnvironmentProvider>
  )
}

function ExampleGuide({ recorded, rendered, onClose }: { recorded: boolean; rendered: boolean; onClose: () => void }) {
  const step = rendered ? 'welcome.review' : recorded ? 'welcome.render' : 'welcome.record'
  return (
    <aside data-testid="example-guide" className="flex items-center gap-3 border-b bg-sky-400/5 px-4 py-2 text-xs">
      <strong className="text-sky-300">{t('welcome.guide')}</strong>
      <span className="flex-1">{t(step)}</span>
      <button type="button" className="rounded px-2 py-1 text-muted-foreground hover:bg-accent" onClick={onClose}>
        {t('welcome.dismiss')}
      </button>
    </aside>
  )
}

function StudioApp({ engineRoot }: { engineRoot: string | null }) {
  const providerReadiness = useAgentReadiness()
  const [dir, setDir] = useState<string | null>(() => localStorage.getItem(DIR_KEY))
  const [captionSelection, setCaptionSelection] = useState<CaptionSelection | null>(null)
  const [playingItem, setPlayingItem] = useState<number | null>(null)
  const [selection, setSelection] = useState<number | null>(null)
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('studio.recent') ?? '[]').filter((path: unknown) => typeof path === 'string')
    } catch {
      return []
    }
  })
  const [exampleDir, setExampleDir] = useState<string | null>(null)
  const [exampleRendered, setExampleRendered] = useState(false)
  const [library, setLibrary] = useState<'export' | 'files' | 'storage' | null>(null)
  const [historyTarget, setHistoryTarget] = useState<string>()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [completion, setCompletion] = useState('')
  const [notify, setNotify] = useState(() => localStorage.getItem('studio.notify') === 'true')
  const snapshotId = useRef('')
  const [savingSnapshot, setSavingSnapshot] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [tab, setTab] = useState<InspectorTab>('properties')
  const [designMode, setDesignMode] = useState<PreviewMode>('scene')
  const [creating, setCreating] = useState(false)
  const [settings, setSettings] = useState<SettingsTab | null>(null)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('about')
  const [projectsDir, setProjectsDir] = useState('')
  const [asked, setAsked] = useState<AgentTarget | null>(null)
  const [wholeProject, setWholeProject] = useState(false)
  const [logOpen, setLogOpen] = useState(() => localStorage.getItem(LOG_OPEN_KEY) === 'true')
  const [filesKey, bumpFiles] = useReducer(increment, 0)
  const drafts = useMemo<ScriptDrafts>(() => new Map(), [dir])
  const [review, setReview] = useState<import('@/run/useEngine').Review>()
  const [finalOpen, setFinalOpen] = useState(false)
  const [previewKey, refreshPreview] = useReducer(increment, 0)
  const [pendingSeek, setPendingSeek] = useState<number | null>(null)
  const clearPendingSeek = useCallback(() => setPendingSeek(null), [])
  const timing = useRef<() => void>(null)
  const [scenePlayhead, setScenePlayhead] = useState<ScenePlayhead | null>(null)

  const toggleLog = useCallback(() => {
    setLogOpen((previous) => {
      const next = !previous
      localStorage.setItem(LOG_OPEN_KEY, String(next))
      return next
    })
  }, [])

  const project = useProject(dir)
  const { files, scanFiles } = useProjectFiles(dir)
  const refreshFiles = useCallback(() => {
    scanFiles()
    bumpFiles()
  }, [scanFiles])
  const preview = useMemo(() => browserPreview(), [dir])
  const discovery = useDiscovery(dir, engineRoot, filesKey, project.dirty, preview)
  const setup = { ...useSiteSetup(dir, filesKey), discovery }
  const { view } = project
  useEffect(() => {
    if (!dir || !project.ready || project.dir !== dir) return
    setRecent((previous) => [dir, ...previous.filter((path) => path !== dir)].slice(0, 8))
  }, [dir, project.ready, project.dir])
  useEffect(() => {
    try {
      localStorage.setItem('studio.recent', JSON.stringify(recent))
    } catch {
      // Recent paths are optional when browser storage is full.
    }
  }, [recent])
  const count = view?.timeline.length ?? 0
  const selected = selection !== null && selection < count ? selection : null
  const selectedItem = selected === null ? undefined : view?.timeline[selected]
  const systems = useMemo(() => (view ? usedSystems(view) : []), [view])

  // AI 버튼으로 잡은 값이 먼저고, 없으면 타임라인에서 고른 항목이 대상이 된다
  const target: AgentTarget | null = asked ?? (selected !== null && !wholeProject ? { kind: 'item', item: selected } : null)

  const select = (item: number | null) => {
    clearPendingSeek()
    setCaptionSelection(null)
    setSelection(item)
    setAsked(null)
    setWholeProject(false)
    const kind = item === null ? undefined : view?.timeline[item]?.kind
    if (kind) {
      setDesignMode(kind)
    }
  }

  useEffect(() => {
    bridge.projectsDir().then(setProjectsDir, () => {})
  }, [])

  const prepare = useCallback(async () => !project.dirty || (await project.save()), [project.dirty, project.save])

  const announce = useCallback((message: string) => {
    setCompletion(message)
    if (notify && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('taeu-recorder', { body: message }) } catch { return }
    }
  }, [notify])

  const prepareAgent = useCallback(async (review = false) => {
    if (!dir || !engineRoot || savingSnapshot || project.diskChanged) return false
    setNotice(null)
    setCompletion('')
    setSavingSnapshot(true)
    try {
      if (!(await prepare())) return false
      if (review) await engineJson(engineRoot, 'cli.ts', 'review', dir)
      snapshotId.current = await historyCommand<string>(engineRoot, dir, 'agent')
      return snapshotId.current
    } catch (e) {
      setNotice(t(review ? 'production.reviewError' : 'history.error') + ' ' + String(e))
      return false
    } finally {
      setSavingSnapshot(false)
    }
  }, [dir, engineRoot, savingSnapshot, project.diskChanged, prepare])

  const onEngineDone = useCallback((job: EngineJob, ok: boolean, stopped: boolean) => {
    if (job.kind === 'record' && job.review) {
      if (job.review.draftDir) return
      if (ok) setReview(job.review.action === 'preview' ? job.review : undefined)
      if (job.review.action !== 'discard') refreshFiles()
      if (job.review.action === 'preview' && ok) announce(t('review.result'))
      else if (stopped) setCompletion(t('run.stopped'))
      else setCompletion('')
      if (!ok && job.review.action === 'adopt') setNotice(t('review.stale'))
      return
    }
    if (job.kind === 'record' || job.kind === 'render') announce(t(ok ? 'history.jobDone' : 'history.jobFailed'))
    refreshFiles()
    if (!ok) {
      setLogOpen(true)
      localStorage.setItem(LOG_OPEN_KEY, 'true')
    }
    if (job.kind === 'render' && (job.range || job.translation)) return
    if (ok && (job.kind === 'record' || job.kind === 'render')) setExampleRendered(job.kind === 'render')
    if (job.kind === 'render' && ok) {
      setCaptionSelection(null)
      refreshPreview()
    }
  }, [refreshFiles, announce])

  const onAgentFinished = useCallback((ok: boolean, stopped: boolean, confirmed: boolean) => {
    void project.reload()
    refreshFiles()
    refreshPreview()
    if (stopped) { setCompletion(t('run.stopped')); return }
    if (dir && engineRoot && snapshotId.current) {
      void historyCommand<number>(engineRoot, dir, 'count', snapshotId.current)
        .then((result) => announce(t(!ok ? 'history.aiFailed' : confirmed ? 'history.aiDone' : 'task.check', { count: result })))
        .catch(() => announce(t('history.error')))
    }
  }, [project.reload, refreshFiles, dir, engineRoot, announce])

  const engine = useEngine({ preview, engineRoot, projectDir: dir, prepare, onDone: onEngineDone })
  const agent = useAgent({ preview, engine, engineRoot, projectDir: dir, providerReadiness, prepare: prepareAgent, onFinished: onAgentFinished })
  const copier = useRunner()
  const sceneDraft = useSceneDraft({
    root: engineRoot, dir, agent, engine, prepare,
    unsafe: () => project.diskChanged || !!project.recovery || drafts.size > 0,
    focus: () => { setTab('agent'); setCompletion(''); setNotice(null); setFinalOpen(false) },
    applied: async index => {
      await project.reload()
      refreshFiles()
      refreshPreview()
      select(index)
      setCompletion(t('draft.done'))
    },
    compare: id => { setHistoryTarget(id); setHistoryOpen(true) },
  })
  const historyEnabled = Boolean(view && !settings && !creating && !sceneDraft.pending)
  const handleHistory = useCallback((direction: 'undo' | 'redo') => {
    if (!historyEnabled || !(direction === 'undo' ? project.canUndo : project.canRedo)) return
    setCaptionSelection(null)
    clearPendingSeek()
    project.restore(direction)
  }, [historyEnabled, project.canUndo, project.canRedo, project.restore, clearPendingSeek])

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, [role="dialog"]'))) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && !(event.ctrlKey && key === 'y')) return
      if (!historyEnabled) return
      event.preventDefault()
      handleHistory(event.shiftKey || key === 'y' ? 'redo' : 'undo')
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [handleHistory, historyEnabled])

  const busy = !!discovery.phase || savingSnapshot || engine.running || agent.running || copier.running || !!sceneDraft.pending || sceneDraft.working

  useEffect(() => {
    const result = engine.lastResult
    if (!result || result.ok || result.stopped || engine.running) return
    if (result.job.kind === 'record' && result.job.review?.action === 'preview') return
    const error = engine.lines.find((line) => line.tone === 'err' && line.text.trim())
    if (error) setNotice(t('project.jobFailed', { reason: error.text.slice(0, 240) }))
  }, [engine.lastResult, engine.running, engine.lines])

  const recordingScene = activeRecordingScene(engine.progress)
  const agentActivity = useMemo(
    () => inferAgentActivity(agent.running, agent.runningTarget, agent.entries, view?.timeline ?? [], files.sceneFiles),
    [agent.running, agent.runningTarget, agent.entries, view, files.sceneFiles],
  )
  const latestTool = agent.entries.findLast((entry) => entry.kind === 'tool' || entry.kind === 'prompt')
  const toolKey = latestTool?.kind === 'tool' ? latestTool.key : null
  const syncLiveTimeline = useCallback(() => {
    void project.reload({ silent: true })
    scanFiles()
  }, [project.reload, scanFiles])

  useEffect(() => {
    if (!agent.running || !dir || sceneDraft.pending) {
      return
    }
    const timer = window.setInterval(syncLiveTimeline, 1500)
    return () => window.clearInterval(timer)
  }, [agent.running, dir, syncLiveTimeline])

  useEffect(() => {
    if (!agent.running || !dir || sceneDraft.pending || toolKey === null) {
      return
    }
    const timer = window.setTimeout(syncLiveTimeline, 250)
    return () => window.clearTimeout(timer)
  }, [agent.running, dir, toolKey, syncLiveTimeline])

  const prevRecordingSceneRef = useRef<string | null>(null)
  useEffect(() => {
    const previous = prevRecordingSceneRef.current
    prevRecordingSceneRef.current = recordingScene
    if (previous !== null && recordingScene !== null && previous !== recordingScene) {
      scanFiles()
    }
  }, [recordingScene, scanFiles])

  const keepEdits = () => project.dirty && !window.confirm(t('app.confirmDiscard'))

  const show = (next: string) => {
    setHistoryOpen(false)
    setCompletion('')
    snapshotId.current = ''
    setExampleDir(null)
    setNotice(null)
    setSettings(null)
    localStorage.setItem(DIR_KEY, next)
    select(null)
    setReview(undefined)
    setFinalOpen(false)
    setDir(next)
  }

  const duplicateProject = async () => {
    if (!dir || !engineRoot || busy || project.dirty) return
    let output = ''
    let error = ''
    try {
      const result = await copier.start({
        program: 'node', cwd: engineRoot, args: [joinPath(engineRoot, 'src', 'duplicateProject.ts'), dir],
      }, (line, stream) => {
        if (stream === 'stdout') output += line
        else error += line
      })
      if (result.code !== 0) throw new Error(error.slice(0, 240))
      if (!keepEdits()) show(JSON.parse(output))
    } catch (cause) {
      setNotice(String(cause))
    }
  }

  const checkFiles = async () => {
    if (!dir || !view) return
    try {
      const snapshot = await readFiles(dir)
      scanFiles()
      const scenes = [...new Set(view.timeline.flatMap((item) => item.kind === 'scene' ? [item.scene] : []))]
      const missing = scenes.filter((name) => !snapshot.sceneFiles.includes(name))
      const unrecorded = scenes.filter((name) => !snapshot.takes[name])
      const problems = []
      if (missing.length) problems.push(t('project.missingScript', { names: missing.join(', ') }))
      if (unrecorded.length) problems.push(t('project.missingTake', { names: unrecorded.join(', ') }))
      setNotice(problems.join(' / ') || t('project.checked'))
    } catch (cause) {
      setNotice(String(cause))
    }
  }

  const openProject = async (folder?: string) => {
    if (keepEdits()) {
      return
    }
    const picked = folder ?? await bridge.pickFolder()
    if (!picked) {
      return
    }
    if (!(await bridge.exists(joinPath(picked, 'project.yml')))) {
      setNotice(t('app.noProjectFile', { path: picked }))
      return
    }
    show(picked)
  }

  const explore = () => {
    if (view && !busy) void discovery.inspect(agent.provider, agent.model, prepare)
  }

  const startNew = () => {
    if (!keepEdits()) {
      setCreating(true)
    }
  }

  const openExample = async () => {
    if (!engineRoot || busy) return
    const alreadyOpen = projectsDir && dir === exampleProjectDir(projectsDir) && view
    if (!alreadyOpen && keepEdits()) return
    try {
      const example = alreadyOpen ? dir : await prepareExample(engineRoot)
      if (!alreadyOpen) {
        show(example)
        setExampleRendered(false)
      }
      setExampleDir(example)
      setTab('properties')
    } catch (error) {
      setNotice(t('app.exampleFailed', { error: error instanceof Error ? error.message : String(error) }))
    }
  }

  const openLink = (url: string) => {
    bridge.openExternal(url).catch((error: unknown) => {
      setNotice(t('app.linkFailed', { url, error: error instanceof Error ? error.message : String(error) }))
    })
  }

  const ask = (next: AgentTarget) => {
    sceneDraft.setFrame(undefined)
    setAsked(next)
    setTab('agent')
    const preview = next.kind === 'theme' ? themeGroups.find((group) => group.id === next.group)?.preview : null
    if (preview) {
      setDesignMode(preview)
    }
  }

  const apply = (to: AgentTarget, suggestion: Suggestion) => {
    project.edit((doc) => {
      if (suggestion.kind === 'theme') {
        for (const [path, value] of Object.entries(suggestion.values)) {
          setThemeValue(doc, path, value)
        }
      } else if (to.kind === 'caption') {
        setCaptionText(doc, to.item, to.caption, suggestion.value)
      } else if (to.kind === 'cover') {
        const set = to.field === 'title' ? setCoverTitle : setCoverSub
        set(doc, to.item, suggestion.value)
      }
    })
  }

  // 디자인 후보는 고르는 대로 모양을 봐야 해서, AI 탭에 있어도 디자인 미리보기를 보인다
  const designing = tab === 'design' || (tab === 'agent' && target?.kind === 'theme')

  const insertAt = selected === null ? count : selected + 1

  const selectedSceneName = selectedItem?.kind === 'scene' ? selectedItem.scene : null

  return (
      <div className="flex h-screen flex-col overflow-hidden">
      <UpdateNotice blocked={() => busy || !!review || !!library || creating || historyOpen || project.dirty
        || project.diskChanged || !!project.recovery || drafts.size > 0 || !!document.querySelector('[role="dialog"]')} />
      <TopBar
        onExport={() => setLibrary('export')}
        onFiles={() => setLibrary('files')}
        onFinal={() => { setTab('properties'); setFinalOpen(true) }}
        onOutput={() => {
          if (dir && view) bridge.reveal(joinPath(dir, 'out', view.name + '.mp4')).catch(error => setNotice(t('app.revealFailed', { error: String(error) })))
        }}
        languages={view?.languages ?? []}
        history={<>
          {engineRoot && <Library key={'library-' + dir} root={engineRoot} dir={dir} view={view} engine={engine}
            panel={library} close={() => setLibrary(null)}
            busy={busy} dirty={project.dirty || !!project.recovery} imported={show} />}
          {dir && engineRoot && <ProjectHistory key={'history-' + dir} dir={dir} engineRoot={engineRoot}
          labels={new Map(view?.timeline.flatMap(item => item.kind === 'scene' ? [[item.scene, item.section?.[1] || item.scene] as const] : []))}
          dirty={project.dirty || !!project.recovery || drafts.size > 0} busy={busy || !!review} open={historyOpen} preferred={historyTarget} onOpen={open => { setHistoryTarget(undefined); setHistoryOpen(open) }}
          restored={() => {
            select(null)
            void project.reload()
            refreshFiles()
            refreshPreview()
            setCompletion('')
          }} />}
        </>}
        recent={recent}
        onRecent={(folder) => void openProject(folder)}
        onDuplicate={() => void duplicateProject()}
        onCheck={() => void checkFiles()}
        projectDir={dir}
        ready={project.ready && !review}
        dirty={project.dirty}
        busy={busy}
        job={engine.job}
        selectedScene={selectedItem?.kind === 'scene' ? selectedItem.scene : null}
        onOpen={() => void openProject()}
        onNew={startNew}
        onExample={() => void openExample()}
        onSettings={(tab) => {
          setSettingsTab(tab)
          setSettings(tab)
        }}
        onOpenLink={openLink}
        onReveal={() => {
          if (dir) {
            bridge.reveal(joinPath(dir, 'project.yml')).catch((error: unknown) => {
              setNotice(t('app.revealFailed', { error: error instanceof Error ? error.message : String(error) }))
            })
          }
        }}
        canUndo={historyEnabled && project.canUndo}
        canRedo={historyEnabled && project.canRedo}
        onHistory={handleHistory}
        onSave={() => void project.save()}
        onDiscard={() => void project.reload(true)}
        onRun={(job) => {
          setNotice(null)
          void engine.run(job)
        }}
        onStop={engine.stop}
      />
      {completion && !engine.running && !review && <Completion message={completion} onDismiss={() => setCompletion('')} />}
      <Notices onClose={() => setNotice(null)} project={project} extra={notice} onSelect={select} />
      {settings !== null && engineRoot && (
        <SettingsPage general={<div className="mt-5 grid justify-items-start gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notify} onChange={async e => {
              const enabled = e.target.checked
              if (enabled && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission().catch(() => {})
              setNotify(enabled)
              localStorage.setItem('studio.notify', String(enabled))
            }}/>
            {t('history.notify')}
          </label>
          {notify && (!('Notification' in window) || Notification.permission !== 'granted') && <p className="text-xs">{t('history.fallback')}</p>}
          {dir && <Button size="sm" variant="outline" disabled={busy} onClick={() => setLibrary('storage')}>{t('export.storage')}</Button>}
        </div>} tab={settingsTab} onTab={setSettingsTab} onBack={() => setSettings(null)} onOpenLink={openLink} />
      )}
      {settings === null && !dir && engineRoot && (
        <Welcome
          onOpenLink={openLink}
          onExample={() => void openExample()}
          onNew={startNew}
          onOpen={() => void openProject()}
        />
      )}
      {settings === null && dir && !view && !project.loadError && <Loading />}
      {settings === null && dir && dir === exampleDir && project.dir === dir && view && (
        <ExampleGuide
          rendered={exampleRendered}
          recorded={view.timeline.every((item) => item.kind !== 'scene' || files.takes[item.scene])}
          onClose={() => setExampleDir(null)}
        />
      )}
      {settings === null && dir && view && (
        <BrowserContext.Provider value={preview}>
        <SelectedCaption.Provider value={{ selection: captionSelection, clear: () => setCaptionSelection(null) }}>
        <div className="flex min-h-0 flex-1">
          <TimelinePanel
            pending={sceneDraft.pending}
            onNewScene={() => { setAsked(null); agent.startNew(); sceneDraft.start({ index: insertAt, previous: '' }) }}
            reviewOpen={!!review}
            key={dir}
            onCopy={project.copyItems}
            onPaste={(items) => {
              project.edit((doc) => pasteItems(doc, insertAt, items))
              select(insertAt + items.length - 1)
            }}
            projectDir={dir}
            view={view}
            files={files}
            problems={project.problems}
            playingItem={designing ? null : playingItem}
            selection={selected}
            onSelect={(item) => {
              select(item)
              if (!designing) {
                setPendingSeek(item)
              }
            }}
            onDuplicate={(index) => {
              project.edit((doc) => duplicateItem(doc, index))
              select(index + 1)
            }}
            onMove={(item, delta) => {
              const to = item + delta
              if (to >= 0 && to < count) {
                project.edit((doc) => moveItem(doc, item, to))
                select(to)
              }
            }}
            onRemove={(item) => {
              project.edit((doc) => removeItem(doc, item))
              select(null)
            }}
            busy={busy}
            recordingScene={recordingScene}
            agentActivity={agentActivity}
            onRecord={(scene) => void engine.run({ kind: 'record', scenes: [scene] })}
            onAsk={(item) => {
              if (view.timeline[item]?.kind === 'cover') {
                ask({ kind: 'cover', item, field: 'title' })
              } else {
                select(item)
                setTab('agent')
              }
            }}
            onAddCover={() => {
              project.edit((doc) => insertCover(doc, insertAt))
              select(insertAt)
            }}
            onAddScene={(scene) => {
              project.edit((doc) => insertScene(doc, insertAt, scene))
              select(insertAt)
            }}
          />
          <main className="relative flex min-w-0 flex-1 flex-col">
            <BrowserCard surface="editor" />
            {sceneDraft.pending ? <SceneDraftPanel draft={sceneDraft} engine={engine} projectDir={dir}
              hasTake={!!files.takes[sceneDraft.pending.previous]} /> : <>
            {designing && (
              <DesignPreview projectDir={dir} view={view} files={files} systems={systems} selection={selected} mode={designMode} onMode={setDesignMode} />
            )}
              <PreviewPanel
                timing={timing}
                sceneDraft={sceneDraft}
                key={dir}
                projectDir={dir}
                review={review}
                engine={engine}
                finalOpen={finalOpen}
                closeFinal={() => setFinalOpen(false)}
                editItem={playingItem}
                sceneEditor={selectedSceneName ?
                  <SceneScriptEditor needsRecording={files.takes[selectedSceneName]?.needsRecording} key={selectedSceneName} drafts={drafts} projectDir={dir} scene={selectedSceneName}
                    fileExists={files.sceneFiles.includes(selectedSceneName)} filesVersion={filesKey} onSaved={refreshFiles}
                    busy={busy || !!review} engine={engine} onRecord={async (code, until) => {
                      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
                      const expected = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
                      void engine.run({ kind: 'record', scenes: [selectedSceneName], review: {
                        action: 'preview', scene: selectedSceneName, id: crypto.randomUUID(), until, expected,
                      } })
                    }} />
                  : selectedItem?.kind === 'cover' ?
                    <DesignPreview projectDir={dir} view={view} files={files} systems={systems} selection={selected} mode="cover" />
                  : <div className="m-auto text-sm text-muted-foreground">{t('workspace.select')}</div>}
                editing={{
                  view, busy,
                  onAskAt: (index, time) => {
                    const item = view.timeline[index]
                    if (item.kind !== 'scene') return
                    select(index)
                    ask({ kind: 'item', item: index, playhead: { scene: item.scene, seconds: time, hash: item.itemHash } })
                  },
                  onCut: (item, cut) => {
                    project.edit((doc) => cutItem(doc, item, cut))
                    select(item + Number(cut.left !== null && cut.right !== null))
                  },
                  onText: (item, caption, text) => project.edit((doc) => setCaptionText(doc, item, caption, text)),
                }}
                name={view.name}
                hidden={designing}
                onPlayingItem={setPlayingItem}
                projectHash={project.hash}
                savedHash={project.savedHash}
                version={previewKey}
                filesVersion={filesKey}
                timeline={view.timeline}
                selection={selected}
                onSelect={select}
                pendingSeek={pendingSeek}
                onSeekHandled={clearPendingSeek}
                onCaptionEdit={(index, change) => {
                  if (selected === null || selectedItem?.kind !== 'scene') {
                    return
                  }
                  project.edit((doc) => {
                    if (change.until !== undefined) setCaptionUntil(doc, selected, index, change.until)
                    if ('at' in change) {
                      setCaptionAt(doc, selected, index, change.at)
                      setCaptionOffset(doc, selected, index, change.offset)
                    }
                  })
                }}
                takes={files.takes}
                onCaptionSelect={(target) => {
                  select(target.item)
                  if (target.item !== null) {
                    setTab('properties')
                  }
                  setCaptionSelection(target)
                }}
                selectedFailure={selectedSceneName ? files.failures[selectedSceneName] : undefined}
                onSceneTime={setScenePlayhead}
              />
            </>}
            {logOpen && !review && <LogPanel lines={engine.lines} running={engine.running} onClose={toggleLog} />}
          </main>
          <InspectorPanel
            sceneDraft={sceneDraft}
            view={view}
            files={files}
            project={project}
            selection={selected}
            systems={systems}
            tab={tab}
            onTab={(next) => { if (!sceneDraft.pending) { clearPendingSeek(); setTab(next) } }}
            onPreview={setDesignMode}
            scenePlayhead={scenePlayhead}
            onTiming={review || sceneDraft.pending ? undefined : () => {
              clearPendingSeek()
              timing.current?.()
            }}
            target={target}
            onAsk={ask}
            onClearTarget={() => {
              sceneDraft.setFrame(undefined)
              if (asked) {
                setAsked(null)
              } else {
                setWholeProject(true)
              }
            }}
            onApply={(to, suggestion) => { if (!sceneDraft.pending) apply(to, suggestion) }}
            agent={agent}
            agentBlocked={!!discovery.phase || engine.running || savingSnapshot || sceneDraft.working || !!review}
            projectDir={dir}
            setup={setup}
            providerReadiness={providerReadiness}
            busy={busy}
            filesVersion={filesKey}
            onOpenEnvironment={() => {
              setSettingsTab('environment')
              setSettings('environment')
            }}
            onLogin={() => void engine.run({ kind: 'login' })}
            onExplore={explore}
          />
        </div>
        </SelectedCaption.Provider>
        </BrowserContext.Provider>
      )}
      {engineRoot && (
        <NewProjectDialog
          open={creating}
          engineRoot={engineRoot}
          defaultParent={projectsDir}
          onOpenChange={setCreating}
          onCreated={(created) => {
            setCreating(false)
            show(created)
            setTab('setup')
          }}
        />
      )}
      <StatusBar
        view={settings === null && dir ? view : null}
        files={files}
        problems={project.problems}
        engine={engine}
        agent={agent}
        logOpen={logOpen}
        onToggleLog={toggleLog}
        onOpenAgent={() => {
          setSettings(null)
          setTab('agent')
        }}
        onSelectProblem={(item) => {
          setSettings(null)
          select(item)
        }}
      />
      </div>
  )
}
