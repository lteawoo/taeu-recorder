import { PlayerControls } from './PlayerControls'
import type { SceneDraft } from '@/agents/useSceneDraft'
import { FramePicker } from './FramePicker'
import type { Review, EngineState } from '@/run/useEngine'
import { cacheBusted } from './media'
import { sceneWindow } from '@engine/captionTiming'
import { type FileStamp, type RenderedTimeline, readRenderedTimeline, renderedTimelineName } from '@engine/renderedTimeline'
import { X, Layers, PanelsTopLeft, AlertTriangle, Columns2, Copy, FileText, Film, FolderOpen, Maximize, Repeat } from 'lucide-react'
import { useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { bridge } from '@/bridge'
import { ActionMenu, copyText } from '@/components/ActionMenu'
import { SelectedCaption, type CaptionSelection } from '@/components/inspector/CaptionSelection'
import { EditPreview, type EditActions, type EditPlayback } from './EditPreview'
import { ProjectTimeStrip } from '@/components/preview/ProjectTimeStrip'
import { SceneTimeStrip } from '@/components/preview/SceneTimeStrip'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { type PreviewSource, resolvePreviewMode, roundTenths } from '@/lib/preview'
import { type CaptionEdgeChange, type CaptionRange, captionBars, captionSource, renderedCaptionRanges, renderedItemIndices } from '@/lib/timeStrip'
import type { TimelineItem } from '@/project/document'
import type { SceneFailure, Take } from '@/project/useProjectFiles'

export interface ScenePlayhead {
  scene: string
  time: number
}

interface Props {
  timing: React.Ref<() => void>
  sceneDraft: SceneDraft
  review?: Review
  engine: EngineState
  sceneEditor: React.ReactNode
  editItem: number | null
  finalOpen: boolean
  closeFinal: () => void
  editing: EditActions
  hidden: boolean
  onPlayingItem: (index: number | null) => void
  projectHash: string
  savedHash: string | undefined
  projectDir: string
  name: string
  /** 합성이 끝날 때마다 바뀌어 완성 영상을 다시 읽게 한다 */
  version: number
  /** 촬영·파일 갱신마다 바뀌어 장면 촬영본과 실패 캡처를 다시 읽게 한다 */
  filesVersion: number
  timeline: readonly TimelineItem[]
  selection: number | null
  onSelect: (index: number) => void
  pendingSeek: number | null
  onSeekHandled: () => void
  onCaptionEdit: (index: number, change: CaptionEdgeChange) => void
  takes: Record<string, Take>
  onCaptionSelect: (target: CaptionSelection) => void
  selectedFailure: SceneFailure | undefined
  onSceneTime: (playhead: ScenePlayhead | null) => void
}

export function PreviewPanel({
  timing, sceneDraft, review, engine, sceneEditor, editItem, finalOpen, closeFinal, editing, hidden, onPlayingItem, projectHash, savedHash, projectDir, name, version, filesVersion, timeline, selection, onSelect, pendingSeek, onSeekHandled, onCaptionEdit, takes, onCaptionSelect, selectedFailure, onSceneTime,
}: Props) {
  const finalFile = joinPath(projectDir, 'out', `${name}.mp4`)
  const timelineFile = joinPath(projectDir, 'out', renderedTimelineName(name))
  const subtitleFile = joinPath(projectDir, 'out', `${name}.srt`)
  const finalKey = `${finalFile}:${version}`
  const [result, setResult] = useState<{ key: string; stamp: FileStamp | null; overview: RenderedTimeline | null; captions: CaptionRange[] }>()
  const finalAsset = result?.key === finalKey ? result : undefined
  const finalVideoRef = useRef<HTMLVideoElement>(null)
  const renderedSegments = finalAsset?.overview?.segments
  const projectChanged = finalAsset?.overview?.projectHash !== projectHash
  const indices = useMemo(() => renderedSegments ? renderedItemIndices(renderedSegments, timeline, projectChanged) : [],
    [renderedSegments, timeline, projectChanged])
  const [finalPosition, setFinalPosition] = useState<{ key: string; seconds: number }>()
  const finalSeconds = finalPosition?.key === finalFile ? finalPosition.seconds : 0
  const selectedItem = selection === null ? undefined : timeline[selection]
  const selectedScene = selectedItem?.kind === 'scene' ? selectedItem.scene : null
  const [workspace, setWorkspace] = useState<'scene' | 'edit'>('scene')
  const [detail, setDetail] = useState<{ kind: 'take' | 'failure'; row: number | null } | null>(null)
  const playback = useRef<EditPlayback>(null)
  useEffect(() => {
    if (detail && detail.row !== selection) setDetail(null)
  }, [selection, detail])
  const [adopting, setAdopting] = useState<{ scene: string; at?: string }>()
  useEffect(() => {
    if (!adopting || review || !takes[adopting.scene] || takes[adopting.scene].recordedAt === adopting.at) return
    const index = selectedScene === adopting.scene ? selection : timeline.findIndex(i => i.kind === 'scene' && i.scene === adopting.scene)
    if (index !== null && index >= 0) onSelect(index)
    setDetail(null)
    setWorkspace('edit')
    setAdopting(undefined)
  }, [adopting, review, takes, selectedScene, selection, timeline, onSelect])
  const requestedMode: PreviewSource = finalOpen ? 'final' : detail?.row === selection ? detail.kind : workspace
  const [positions, setPositions] = useState<Record<string, number>>({})
  const [legacy, setLegacy] = useState<{ stamp: FileStamp; hash?: string }>()
  const [snapshotState, setSnapshotState] = useState<{ key: string; open: boolean; text: string | null }>({ key: '', open: false, text: null })
  const takeVideoRef = useRef<HTMLVideoElement>(null)

  const selectedTake = selectedScene ? takes[selectedScene] : undefined
  const { selection: captionSelection } = useContext(SelectedCaption)
  const hasTake = Boolean(selectedScene && selectedTake)
  const hasFailure = Boolean(selectedScene && selectedFailure && (selectedFailure.hasImage || selectedFailure.hasSnapshot))
  const mode = resolvePreviewMode(requestedMode, hasTake, hasFailure)
  const sceneKey = selectedScene ? `${selectedScene}:${filesVersion}` : ''
  const takeKey = selectedScene + ':' + selectedTake?.recordedAt
  const takeSeconds = positions[takeKey] ?? 0
  const videoStamp = finalAsset?.stamp
  const renderedHash = finalAsset?.overview?.projectHash
  const needsRender = videoStamp && (
    (renderedHash ? renderedHash !== projectHash : legacy?.stamp === videoStamp && legacy?.hash !== projectHash) ||
    renderedSegments?.some((segment) => segment.kind === 'scene' && Date.parse(takes[segment.scene]?.recordedAt) > videoStamp.modifiedMs)
  )
  const activeSegment = renderedSegments?.findLastIndex((segment) => segment.start <= finalSeconds) ?? -1
  const playingItem = mode === 'take' ? selection : mode === 'final' ? indices[activeSegment] ?? null : null
  useEffect(() => {
    if (mode === 'edit') return
    onPlayingItem(playingItem)
    return () => onPlayingItem(null)
  }, [mode, playingItem, onPlayingItem])

  useEffect(() => {
    if (hidden) {
      finalVideoRef.current?.pause()
      takeVideoRef.current?.pause()
    }
  }, [hidden])

  useEffect(() => {
    // Older sidecars have no project hash. Only trust the saved input if it predates the video.
    if (!videoStamp || renderedHash || legacy?.stamp === videoStamp) return
    let stale = false
    bridge.fileStamp(joinPath(projectDir, 'project.yml')).then((stamp) => {
      if (!stale) setLegacy({ stamp: videoStamp, hash: stamp && stamp.modifiedMs <= videoStamp.modifiedMs ? savedHash : undefined })
    }).catch(() => {})
    return () => { stale = true }
  }, [projectDir, videoStamp, renderedHash, savedHash, legacy])
  const showSnapshot = mode === 'failure' && snapshotState.key === sceneKey && snapshotState.open
  const snapshotText = snapshotState.key === sceneKey ? snapshotState.text : null

  useEffect(() => {
    let stale = false
    const read = async () => {
      const stamp = await bridge.fileStamp(finalFile).catch(() => null)
      const [metadata, subtitles] = stamp ? await Promise.all([
        bridge.readText(timelineFile).catch(() => null),
        bridge.readText(subtitleFile).catch(() => null),
      ]) : [null, null]
      if (!stale) {
        setResult({
          key: finalKey, stamp, overview: metadata && stamp ? readRenderedTimeline(metadata, stamp) : null,
          captions: subtitles ? renderedCaptionRanges(subtitles) : [],
        })
      }
    }
    void read()
    return () => { stale = true }
  }, [finalFile, finalKey, timelineFile, subtitleFile])

  useEffect(() => {
    if (mode !== 'take' || !selectedScene) {
      onSceneTime(null)
      return
    }
    onSceneTime({ scene: selectedScene, time: roundTenths(takeSeconds) })
  }, [mode, selectedScene, takeSeconds, onSceneTime])

  useEffect(() => {
    return () => {
      onSceneTime(null)
    }
  }, [onSceneTime])

  const takeFile = selectedScene ? joinPath(projectDir, '.takes', selectedScene, 'take.mp4') : null
  const failureImageFile = selectedScene ? joinPath(projectDir, '.takes', selectedScene, 'failed.png') : null
  const failureSnapshotFile = selectedScene ? joinPath(projectDir, '.takes', selectedScene, 'failed.yml') : null

  useEffect(() => {
    if (!showSnapshot || !failureSnapshotFile || !selectedFailure?.hasSnapshot) {
      return
    }
    let stale = false
    bridge.readText(failureSnapshotFile).then(
      (text) => {
        if (!stale) {
          setSnapshotState((prev) => (prev.key === sceneKey ? { ...prev, text } : prev))
        }
      },
      () => {
        if (!stale) {
          setSnapshotState((prev) => (prev.key === sceneKey ? { ...prev, text: '' } : prev))
        }
      },
    )
    return () => {
      stale = true
    }
  }, [showSnapshot, failureSnapshotFile, selectedFailure?.hasSnapshot, sceneKey])

  const updateTakeSeconds = (seconds: number) => {
    setPositions((previous) => ({ ...previous, [takeKey]: seconds }))
  }

  const seekTake = (seconds: number) => {
    const video = takeVideoRef.current
    if (!video) {
      return
    }
    video.currentTime = Number.isFinite(video.duration) ? Math.min(seconds, video.duration) : seconds
    updateTakeSeconds(video.currentTime)
  }

  const updateFinalSeconds = (seconds: number) => setFinalPosition({ key: finalFile, seconds })

  const seekFinalVideo = useCallback((seconds: number) => {
    const video = finalVideoRef.current
    if (video) {
      video.currentTime = Number.isFinite(video.duration) ? Math.min(seconds, video.duration) : seconds
      setFinalPosition({ key: finalFile, seconds: video.currentTime })
    }
  }, [finalFile])

  const seekFinal = (seconds: number, index: number | null) => {
    seekFinalVideo(seconds)
    if (index !== null) {
      onSelect(index)
    }
  }

  useEffect(() => {
    if (mode === 'edit' || pendingSeek === null || (mode === 'final' && !finalAsset)) {
      return
    }
    const segment = mode === 'final' ? renderedSegments?.[indices.indexOf(pendingSeek)] : undefined
    if (segment) {
      seekFinalVideo(segment.start)
    }
    onSeekHandled()
  }, [pendingSeek, mode, finalAsset, renderedSegments, indices, seekFinalVideo, onSeekHandled])

  useEffect(() => {
    if (hidden || mode === 'edit' || mode === 'failure') return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
      const inTimeline = event.target instanceof HTMLElement && event.target.closest('[data-testid="timeline-viewport"]')
      if (!inTimeline && event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest('input,textarea,select,video,[role="dialog"],[role="menu"],[role="slider"],[role="tab"],[role="separator"],[role="combobox"]'))) return
      const video = mode === 'take' ? takeVideoRef.current : finalVideoRef.current
      if (!video || !Number.isFinite(video.duration)) return
      if (event.code === 'Space') {
        if (!inTimeline && event.target instanceof HTMLElement && event.target.closest('button,[role="button"]')) return
        event.preventDefault()
        if (event.repeat) return
        if (video.paused) void video.play().catch(() => {})
        else video.pause()
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const delta = (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowLeft' ? -1 : 1)
        video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hidden, mode])

  const scene = selectedItem?.kind === 'scene' ? selectedItem : undefined
  const clip = sceneWindow(scene ?? {}, selectedTake?.duration ?? 0)
  const liveBars = useMemo(() => scene && selectedTake ? captionBars(scene.captions, selectedTake).bars : [], [scene, selectedTake])
  const [takePlaying, setTakePlaying] = useState(false)
  const [looping, setLooping] = useState(false)
  const selectedSegment = selection === null ? -1 : indices.indexOf(selection)
  const [loopSegment, setLoopSegment] = useState(-1)
  const fallback = looping ? loopSegment : activeSegment
  const segment = renderedSegments?.[selectedSegment >= 0 ? selectedSegment : fallback]
  const cue = mode === 'final'
    ? finalAsset?.captions.find((entry) => entry.index === captionSelection?.cue)
    : selectedTake && selectedItem?.kind === 'scene'
      ? liveBars.find((bar) => bar.index === captionSelection?.index)
      : undefined
  const from = cue?.from ?? (mode === 'final' ? segment?.start : 0) ?? 0
  const sceneEnd = segment ? segment.start + segment.duration : 0
  const to = cue?.to ?? (mode === 'final' ? sceneEnd : selectedTake?.duration ?? 0)
  const currentVideo = mode === 'final' ? finalVideoRef : takeVideoRef
  useEffect(() => {
    const video = currentVideo.current
    if (!looping || hidden || !video) return
    if (to <= from) {
      setLooping(false)
      return
    }
    let frame = 0
    const check = () => {
      if (!video.paused && !video.seeking && (video.currentTime >= to || video.currentTime < from - 0.001)) {
        video.currentTime = from
      }
      frame = requestAnimationFrame(check)
    }
    const restart = () => {
      video.currentTime = from
      void video.play().catch(() => setLooping(false))
    }
    video.addEventListener('ended', restart)
    check()
    return () => {
      cancelAnimationFrame(frame)
      video.removeEventListener('ended', restart)
    }
  }, [looping, hidden, currentVideo, from, to, finalAsset, sceneKey, mode])

  useEffect(() => {
    setLooping(false)
  }, [mode])

  useEffect(() => { setTakePlaying(false) }, [mode, takeKey])
  const toggleLoop = () => {
    const video = currentVideo.current
    if (!video) return
    if (!looping) {
      setLoopSegment(activeSegment)
      video.currentTime = from
      void video.play().catch(() => setLooping(false))
    }
    setLooping(!looping)
  }
  const timingOpen = mode === 'take'
  const [hold, setHold] = useState<number | string | null>(null)
  const activeItem = editItem === null ? null : timeline[editItem]
  const canCompare = mode === 'edit' && !hidden && !review && activeItem?.kind === 'scene' && !!takes[activeItem.scene]
  const comparing = canCompare && hold !== null
  const releasePointer = (event: React.PointerEvent) => {
    if (hold === event.pointerId) setHold(null)
  }
  useEffect(() => {
    if (hold === null) return
    const release = () => setHold(null)
    if (!canCompare) release()
    window.addEventListener('blur', release)
    document.addEventListener('visibilitychange', release)
    return () => {
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', release)
    }
  }, [hold, canCompare])
  const closeTiming = () => {
    if (selection !== null) playback.current?.seekSource(selection, takeVideoRef.current?.currentTime ?? takeSeconds)
    setDetail(null)
  }
  useImperativeHandle(timing, () => () => {
    if (timingOpen) return closeTiming()
    if (!selectedTake || selection === null) return
    if (finalOpen) closeFinal()
    const at = playback.current?.pauseAtSource()
    setPositions({ [takeKey]: at?.index === selection ? at.seconds : clip.start })
    setWorkspace('edit')
    setDetail({ kind: 'take', row: selection })
  })

  if (review && !hidden) {
    const job = { kind: 'record' as const, scenes: [review.scene] }
    const blocked = engine.running || editing.busy
    const dismiss = async () => {
      const result = await engine.run({ ...job, review: { ...review, action: 'discard' } })
      if (result?.ok) {
        const sceneIndex = timeline.findIndex(item => item.kind === 'scene' && item.scene === review.scene)
        if (sceneIndex >= 0 && selectedScene !== review.scene) onSelect(sceneIndex)
        setWorkspace('scene')
        setDetail(null)
      }
      return result
    }
    return <section data-testid="review" className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between border-b px-4 text-sm">
        <b>{review.until ? t('review.partial', { n: review.until }) : t('review.result')}</b>
        <span className="truncate text-muted-foreground">{review.scene}</span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black/40 p-3">
        <video key={review.id} className="max-h-full max-w-full rounded-lg" autoPlay muted controls playsInline
          src={bridge.fileUrl(joinPath(projectDir, '.cache', 'reviews', review.id, 'take.mp4'))}/>
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t p-3">
        <Button size="sm" variant="outline" disabled={blocked} onClick={() => void dismiss()}>{t('review.back')}</Button>
        <Button size="sm" variant="outline" disabled={blocked} onClick={async () => {
          const result = await dismiss()
          if (result?.ok) await engine.run({ ...job, review: { ...review, id: crypto.randomUUID(), action: 'preview' } })
        }}>{t('review.again')}</Button>
        {!review.until && <Button size="sm" className="ml-auto bg-teal-300 text-zinc-950 hover:bg-teal-200" disabled={blocked}
          data-testid="adopt" onClick={async () => {
            setAdopting({ scene: review.scene, at: takes[review.scene]?.recordedAt })
            const result = await engine.run({ ...job, review: { ...review, action: 'adopt' } })
            if (!result?.ok) setAdopting(undefined)
          }}>{t('review.apply')}</Button>}
      </footer>
    </section>
  }
  return (
    <section className={hidden ? 'hidden' : 'flex min-h-0 flex-1 flex-col fullscreen:bg-background'}>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 text-sm">
        {mode === 'scene' || mode === 'edit' ? <>
          <Tabs value={workspace} onValueChange={(next) => {
            if (next === 'scene') {
              const trialScene = engine.trial?.review.scene
              const index = trialScene && selectedScene !== trialScene
                ? timeline.findIndex(item => item.kind === 'scene' && item.scene === trialScene)
                : trialScene ? selection : editItem
              if (index !== null && index >= 0 && index !== selection) onSelect(index)
            }
            setDetail(null)
            setWorkspace(next === 'edit' ? 'edit' : 'scene')
          }}>
            <TabsList aria-label={t('workspace.tabs')}>
              <TabsTrigger value="scene" data-testid="tab-scene"><PanelsTopLeft />{t('workspace.scene')}</TabsTrigger>
              <TabsTrigger value="edit" data-testid="preview-tab-edit"><Layers />{t('workspace.video')}</TabsTrigger>
            </TabsList>
          </Tabs>
          <span className="flex-1" />
          {mode === 'scene' && engine.trial?.review.scene !== selectedScene && hasFailure &&
            <Button size="icon-sm" variant="ghost" data-testid="preview-tab-failure" aria-label={t('preview.tabFailure')}
              title={t('preview.tabFailure')} onClick={() => setDetail({ kind: 'failure', row: selection })}><AlertTriangle className="text-amber-300" /></Button>}
          {mode === 'edit' && <Button size="xs" variant="ghost" data-testid="compare-original"
            title={t('workspace.hold')} aria-pressed={comparing} disabled={!canCompare}
            className="touch-none select-none aria-pressed:bg-teal-300/15 aria-pressed:text-teal-300"
            onPointerDown={event => {
              if (event.button !== 0 || !event.isPrimary || hold !== null) return
              event.currentTarget.setPointerCapture(event.pointerId)
              setHold(event.pointerId)
            }}
            onPointerUp={releasePointer} onPointerCancel={releasePointer} onLostPointerCapture={releasePointer}
            onContextMenu={event => event.preventDefault()}
            onKeyDown={event => {
              if (event.key === 'Escape') setHold(null)
              if (event.code !== 'Space' && event.code !== 'Enter') return
              event.preventDefault()
              if (!event.repeat && hold === null) setHold(event.code)
            }}
            onKeyUp={event => { if (event.code === hold) setHold(null) }}
            onBlur={() => setHold(null)}>
            <Columns2 />{t('workspace.compare')}
          </Button>}
        </> : <>
          <Button size="icon-sm" variant="ghost" aria-label={t('common.close')} title={t('common.close')}
            onClick={() => finalOpen ? closeFinal() : timingOpen ? closeTiming() : setDetail(null)}><X /></Button>
          <span className="truncate">{t(mode === 'final' ? 'preview.tabFinal' : timingOpen ? 'scene.timing' : 'preview.tabFailure')}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{mode === 'final' ? name + '.mp4' : selectedScene}</span>
          {mode === 'final' && needsRender &&
            <span data-testid="render-needed" className="rounded bg-amber-400/10 px-2 text-xs text-amber-300">{t('preview.outdated')}</span>}
        </>}
        {(mode === 'final' && finalAsset?.stamp) && (
          <div className="flex shrink-0">
            <Button size="icon-xs" variant="ghost" aria-label={t('preview.loop')} aria-pressed={looping} disabled={to <= from}
              title={t('preview.loop') + ' · ' + from.toFixed(2) + ' – ' + to.toFixed(2) + ' s'}
              className="aria-pressed:bg-sky-500/20 aria-pressed:text-sky-300"
              onClick={toggleLoop}><Repeat /></Button>
            <Button size="icon-xs" variant="ghost" aria-label={t('preview.fullscreen')} title={t('preview.fullscreen')}
              onClick={() => void currentVideo.current?.requestFullscreen()}><Maximize /></Button>
          </div>
        )}
      </div>
      <div className={mode === 'scene' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>{sceneEditor}</div>
      {(mode === 'edit' || timingOpen) && <EditPreview ref={playback} timingOpen={timingOpen} comparing={comparing} sceneDraft={sceneDraft} {...editing} projectDir={projectDir} takes={takes} hidden={hidden}
        selection={selection} pendingSeek={pendingSeek} onSeekHandled={onSeekHandled} onSelect={onSelect}
        onPlayingItem={onPlayingItem} onCaption={(item, index) => onCaptionSelect({ item, index, cue: null })} />}

      {mode === 'final' && (
        <div className="flex min-h-0 flex-1 flex-col bg-black/40">
          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
            {!finalAsset && <Skeleton className="aspect-video h-full max-h-full max-w-full" />}
            {finalAsset && !finalAsset.stamp && (
              <div className="grid justify-items-center gap-1 text-sm text-muted-foreground">
                <Film className="size-8" />
                <span>{t('preview.empty')}</span>
                <span className="text-xs">{t('preview.emptyHint')}</span>
              </div>
            )}
            {finalAsset?.stamp && (
              <ActionMenu
                entries={[
                  { label: t('common.showInFolder'), icon: <FolderOpen />, onSelect: () => void bridge.reveal(finalFile).catch(() => {}) },
                  { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(finalFile) },
                ]}
              >
                <video
                  ref={finalVideoRef}
                  key={finalKey}
                  data-testid="preview-video"
                  controls
                  src={cacheBusted(finalFile, version)}
                  onLoadedMetadata={() => seekFinalVideo(finalSeconds)}
                  onSeeked={(event) => updateFinalSeconds(event.currentTarget.currentTime)}
                  onTimeUpdate={(event) => updateFinalSeconds(event.currentTarget.currentTime)}
                  className="max-h-full max-w-full rounded-lg bg-black shadow-lg"
                />
              </ActionMenu>
            )}
          </div>
          {captionSelection?.item === null && captionSelection.cue !== null && (
            <p role="status" className="px-4 py-1 text-xs text-amber-300">{t('preview.unmatched')}</p>
          )}
          {finalAsset?.overview
            ? <ProjectTimeStrip
                overview={finalAsset.overview}
                indices={indices}
                captions={finalAsset.captions}
                selection={selection}
                seconds={finalSeconds}
                onSeek={seekFinal}
                selectedCaption={captionSelection?.cue ?? null}
                onCaptionSelect={(cue) => {
                  const range = finalAsset.captions.find((caption) => caption.index === cue)
                  if (!range || !renderedSegments) return
                  const source = captionSource(range, renderedSegments, indices, timeline, takes)
                  onCaptionSelect({ item: source?.item ?? null, index: source?.index ?? null, cue })
                }}
              />
            : finalAsset?.stamp && <p className="border-t bg-background px-4 py-2 text-xs text-muted-foreground">{t('timeStrip.rerender')}</p>}
        </div>
      )}

      {mode === 'take' && takeFile && selectedTake && (
        <div className="flex min-h-0 flex-1 flex-col bg-black/40">
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
            <ActionMenu
              entries={[
                { label: t('common.showInFolder'), icon: <FolderOpen />, onSelect: () => void bridge.reveal(takeFile).catch(() => {}) },
                { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(takeFile) },
              ]}
            >
              <video
                ref={takeVideoRef}
                key={cacheBusted(takeFile, filesVersion)}
                data-testid="preview-take-video"
                onPlay={() => setTakePlaying(true)}
                onPause={() => setTakePlaying(false)}
                src={cacheBusted(takeFile, filesVersion)}
                onLoadedMetadata={() => seekTake(takeSeconds)}
                onTimeUpdate={(event) => updateTakeSeconds(event.currentTarget.currentTime)}
                onSeeked={(event) => updateTakeSeconds(event.currentTarget.currentTime)}
                className="max-h-full max-w-full bg-black shadow-lg"
              />
            </ActionMenu>
          </div>
          <PlayerControls mode="take" playing={takePlaying} time={takeSeconds} duration={selectedTake.duration}
            looping={looping} from={from} to={to} onLoop={toggleLoop}
            toggle={() => {
              const video = takeVideoRef.current
              if (!video) return
              if (video.paused) void video.play().catch(() => {})
              else video.pause()
            }}
            info={clip.start.toFixed(2) + ' – ' + clip.end.toFixed(2) + ' s · ' + clip.rate + '×'}
            ask={!editing.busy && selection !== null ? () => {
              takeVideoRef.current?.pause()
              editing.onAskAt(selection, takeVideoRef.current?.currentTime ?? takeSeconds)
            } : undefined}>
            {!hidden && selection !== null && <FramePicker key={JSON.stringify([projectDir, selection, sceneKey, takeKey, selectedItem?.itemHash])}
              draft={sceneDraft} videoRef={takeVideoRef} source="recorded" disabled={editing.busy}
              onSelect={() => onSelect(selection)} />}
          </PlayerControls>
          {selectedItem?.kind === 'scene' && Number.isFinite(selectedTake.duration) && selectedTake.duration > 0 && (
            <SceneTimeStrip
              key={`${selection}:${sceneKey}`}
              trimStart={clip.start}
              trimEnd={clip.end}
              scene={selectedItem.scene}
              take={selectedTake}
              captions={selectedItem.captions}
              selected={captionSelection?.item === selection ? captionSelection.index : null}
              onCaptionSelect={(index) => onCaptionSelect({ item: selection, index, cue: null })}
              playhead={takeSeconds}
              onSeek={seekTake}
              onEdit={onCaptionEdit}
            />
          )}
        </div>
      )}

      {mode === 'failure' && selectedScene && selectedFailure && (
        <div className="flex min-h-0 flex-1 flex-col bg-black/40">
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
            {selectedFailure.hasImage && failureImageFile ? (
              <ActionMenu
                entries={[
                  { label: t('common.showInFolder'), icon: <FolderOpen />, onSelect: () => void bridge.reveal(failureImageFile).catch(() => {}) },
                  { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(failureImageFile) },
                ]}
              >
                <img
                  key={cacheBusted(failureImageFile, filesVersion)}
                  data-testid="preview-failure-image"
                  src={cacheBusted(failureImageFile, filesVersion)}
                  alt={t('preview.failureAlt', { scene: selectedScene })}
                  className="max-h-full max-w-full rounded-lg border border-amber-500/30 bg-black shadow-lg"
                />
              </ActionMenu>
            ) : (
              <span className="text-sm text-muted-foreground">{t('preview.failureNoImage')}</span>
            )}
          </div>
          {selectedFailure.hasSnapshot && failureSnapshotFile && (
            <div className="flex shrink-0 flex-col border-t bg-background/90">
              <div className="flex items-center gap-2 px-3 py-1.5">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setSnapshotState((prev) =>
                      prev.key === sceneKey ? { ...prev, open: !prev.open } : { key: sceneKey, open: true, text: null },
                    )
                  }
                >
                  <FileText />
                  {showSnapshot ? t('preview.failureSnapshotHide') : t('preview.failureSnapshot')}
                </Button>
                {showSnapshot && snapshotText && (
                  <Button variant="ghost" size="xs" className="ml-auto" onClick={() => void copyText(snapshotText)}>
                    <Copy />
                    {t('common.copy')}
                  </Button>
                )}
              </div>
              {showSnapshot && (
                <pre className="max-h-48 overflow-auto border-t bg-muted/30 p-3 font-mono text-xs leading-5 whitespace-pre-wrap text-foreground/90">
                  {snapshotText ?? '...'}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
