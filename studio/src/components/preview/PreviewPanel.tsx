import { AlertTriangle, Clapperboard, Copy, FileText, Film, FolderOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { bridge } from '@/bridge'
import { ActionMenu, copyText } from '@/components/ActionMenu'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { t } from '@/i18n'
import { formatSeconds } from '@/lib/format'
import { joinPath } from '@/lib/paths'
import { type PreviewSource, resolvePreviewMode, roundTenths, sortedTakeMarks } from '@/lib/preview'
import type { SceneFailure, Take } from '@/project/useProjectFiles'

export interface ScenePlayhead {
  scene: string
  time: number
}

interface Props {
  projectDir: string
  name: string
  /** 합성이 끝날 때마다 바뀌어 완성 영상을 다시 읽게 한다 */
  version: number
  /** 촬영·파일 갱신마다 바뀌어 장면 촬영본과 실패 캡처를 다시 읽게 한다 */
  filesVersion: number
  selectedScene: string | null
  selectedTake: Take | undefined
  selectedFailure: SceneFailure | undefined
  onSceneTime: (playhead: ScenePlayhead | null) => void
}

const cacheBusted = (file: string, version: number) => {
  const url = bridge.fileUrl(file)
  return `${url}${url.includes('?') ? '&' : '?'}v=${version}`
}

export function PreviewPanel({ projectDir, name, version, filesVersion, selectedScene, selectedTake, selectedFailure, onSceneTime }: Props) {
  const finalFile = joinPath(projectDir, 'out', `${name}.mp4`)
  const [exists, setExists] = useState<boolean | null>(null)
  const [requestedMode, setRequestedMode] = useState<PreviewSource>('final')
  const [playheadState, setPlayheadState] = useState<{ key: string; seconds: number }>({ key: '', seconds: 0 })
  const [snapshotState, setSnapshotState] = useState<{ key: string; open: boolean; text: string | null }>({ key: '', open: false, text: null })
  const takeVideoRef = useRef<HTMLVideoElement>(null)

  const hasTake = Boolean(selectedScene && selectedTake)
  const hasFailure = Boolean(selectedScene && selectedFailure && (selectedFailure.hasImage || selectedFailure.hasSnapshot))
  const mode = resolvePreviewMode(requestedMode, hasTake, hasFailure)
  const sceneKey = selectedScene ? `${selectedScene}:${filesVersion}` : ''
  const takeSeconds = mode === 'take' && playheadState.key === sceneKey ? playheadState.seconds : 0
  const showSnapshot = mode === 'failure' && snapshotState.key === sceneKey && snapshotState.open
  const snapshotText = snapshotState.key === sceneKey ? snapshotState.text : null

  useEffect(() => {
    let stale = false
    setExists(null)
    bridge.exists(finalFile).then(
      (found) => {
        if (!stale) {
          setExists(found)
        }
      },
      () => {
        if (!stale) {
          setExists(false)
        }
      },
    )
    return () => {
      stale = true
    }
  }, [finalFile, version])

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
    setPlayheadState({ key: sceneKey, seconds: roundTenths(seconds) })
  }

  const switchMode = (next: PreviewSource) => {
    setRequestedMode(next)
    if (next === 'take') {
      setPlayheadState({ key: sceneKey, seconds: 0 })
    }
  }

  const seekTake = (seconds: number) => {
    const video = takeVideoRef.current
    if (!video) {
      return
    }
    video.currentTime = seconds
    updateTakeSeconds(seconds)
  }

  const headerFile =
    mode === 'take' && selectedScene
      ? `.takes/${selectedScene}/take.mp4`
      : mode === 'failure' && selectedScene
        ? `.takes/${selectedScene}/${selectedFailure?.hasImage ? 'failed.png' : 'failed.yml'}`
        : `out/${name}.mp4`

  const marks = mode === 'take' && selectedTake ? sortedTakeMarks(selectedTake.duration, selectedTake.marks) : []

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3 text-sm">
        <Film className="size-4 text-muted-foreground" />
        <span>{t('preview.title')}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{headerFile}</span>
        {(hasTake || hasFailure) && (
          <Tabs value={mode} onValueChange={(next) => switchMode(next as PreviewSource)}>
            <TabsList className="h-7">
              <TabsTrigger value="final">{t('preview.tabFinal')}</TabsTrigger>
              {hasTake && (
                <TabsTrigger value="take" data-testid="preview-tab-take">
                  <Clapperboard className="size-3.5" />
                  {t('preview.tabTake')}
                </TabsTrigger>
              )}
              {hasFailure && (
                <TabsTrigger
                  value="failure"
                  data-testid="preview-tab-failure"
                  className="text-amber-300 dark:text-amber-300 data-active:text-amber-200 dark:data-active:text-amber-200"
                >
                  <AlertTriangle className="size-3.5" />
                  {t('preview.tabFailure')}
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
        )}
      </div>

      {mode === 'final' && (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black/40 p-4">
          {exists === null && <Skeleton className="aspect-video h-full max-h-full max-w-full" />}
          {exists === false && (
            <div className="grid justify-items-center gap-1 text-sm text-muted-foreground">
              <Film className="size-8" />
              <span>{t('preview.empty')}</span>
              <span className="text-xs">{t('preview.emptyHint')}</span>
            </div>
          )}
          {exists === true && (
            <ActionMenu
              entries={[
                { label: t('common.showInFolder'), icon: <FolderOpen />, onSelect: () => void bridge.reveal(finalFile).catch(() => {}) },
                { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(finalFile) },
              ]}
            >
              <video key={cacheBusted(finalFile, version)} data-testid="preview-video" controls src={cacheBusted(finalFile, version)} className="max-h-full max-w-full rounded-lg bg-black shadow-lg" />
            </ActionMenu>
          )}
        </div>
      )}

      {mode === 'take' && takeFile && selectedTake && (
        <div className="flex min-h-0 flex-1 flex-col bg-black/40">
          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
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
                controls
                src={cacheBusted(takeFile, filesVersion)}
                onLoadedMetadata={(event) => updateTakeSeconds(event.currentTarget.currentTime)}
                onTimeUpdate={(event) => updateTakeSeconds(event.currentTarget.currentTime)}
                onSeeked={(event) => updateTakeSeconds(event.currentTarget.currentTime)}
                className="max-h-full max-w-full rounded-lg bg-black shadow-lg"
              />
            </ActionMenu>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t bg-background/80 px-3 py-2 text-xs">
            <span className="font-mono text-sky-300 tabular-nums" data-testid="take-playhead">
              {t('preview.playhead', { time: formatSeconds(takeSeconds) })}
            </span>
            <span className="text-muted-foreground">· {t('preview.marks')}:</span>
            {marks.map((point) => (
              <Button
                key={`${point.kind}-${point.name}`}
                variant="outline"
                size="xs"
                className="h-6 font-mono text-xs tabular-nums"
                onClick={() => seekTake(point.time)}
              >
                {point.kind === 'start' ? t('time.sceneStart') : point.kind === 'end' ? t('time.sceneEnd') : point.name} {formatSeconds(point.time)}
              </Button>
            ))}
          </div>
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
