import { useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { sameProjectFiles } from '@/lib/liveTimeline'
import { joinPath } from '@/lib/paths'

export interface Take {
  duration: number
  marks: Record<string, number>
  recordedAt: string
}

export interface SceneFailure {
  hasImage: boolean
  hasSnapshot: boolean
}

export interface ProjectFiles {
  /** scenes/ 아래 .ts 파일 이름(확장자 없이) */
  sceneFiles: string[]
  takes: Record<string, Take>
  failures: Record<string, SceneFailure>
}

const EMPTY: ProjectFiles = { sceneFiles: [], takes: {}, failures: {} }

async function listIfExists(dir: string) {
  return (await bridge.exists(dir)) ? bridge.listDir(dir) : []
}

async function readTake(file: string): Promise<Take | null> {
  if (!(await bridge.exists(file))) {
    return null
  }
  try {
    const raw = JSON.parse(await bridge.readText(file)) as Partial<Take>
    return { duration: Number(raw.duration ?? 0), marks: raw.marks ?? {}, recordedAt: raw.recordedAt ?? '' }
  } catch {
    return null
  }
}

async function readFiles(dir: string): Promise<ProjectFiles> {
  const sceneEntries = await listIfExists(joinPath(dir, 'scenes'))
  const takeEntries = await listIfExists(joinPath(dir, '.takes'))
  const takes: Record<string, Take> = {}
  const failures: Record<string, SceneFailure> = {}
  for (const entry of takeEntries.filter((candidate) => candidate.isDir)) {
    const takeDir = joinPath(dir, '.takes', entry.name)
    const [take, hasImage, hasSnapshot] = await Promise.all([
      readTake(joinPath(takeDir, 'take.json')),
      bridge.exists(joinPath(takeDir, 'failed.png')),
      bridge.exists(joinPath(takeDir, 'failed.yml')),
    ])
    if (take) {
      takes[entry.name] = take
    }
    if (hasImage || hasSnapshot) {
      failures[entry.name] = { hasImage, hasSnapshot }
    }
  }
  const sceneFiles = sceneEntries
    .filter((entry) => !entry.isDir && entry.name.endsWith('.ts'))
    .map((entry) => entry.name.slice(0, -3))
    .sort((a, b) => a.localeCompare(b))
  return { sceneFiles, takes, failures }
}

export function useProjectFiles(dir: string | null, refreshKey: number): ProjectFiles {
  const [state, setState] = useState<{ dir: string | null; files: ProjectFiles }>({ dir: null, files: EMPTY })

  useEffect(() => {
    let stale = false
    if (!dir) {
      setState({ dir: null, files: EMPTY })
      return
    }
    readFiles(dir).then(
      (next) => {
        if (!stale) {
          setState((previous) => (previous.dir === dir && sameProjectFiles(previous.files, next) ? previous : { dir, files: next }))
        }
      },
      () => {
        if (!stale) {
          setState((previous) => (previous.dir === dir ? previous : { dir, files: EMPTY }))
        }
      },
    )
    return () => {
      stale = true
    }
  }, [dir, refreshKey])

  return state.dir === dir ? state.files : EMPTY
}
