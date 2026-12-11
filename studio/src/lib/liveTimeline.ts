import type { AgentTarget } from '@/agents/target'
import type { AgentEntry } from '@/agents/useAgent'
import type { TimelineItem } from '@/project/document'
import type { ProjectFiles, Take } from '@/project/useProjectFiles'
import type { EngineProgress } from '@/run/progress'

export type RowActivity = 'recording' | 'working'

export interface AgentTimelineActivity {
  active: boolean
  itemIndex: number | null
  sceneName: string | null
}

function sameRecord<T>(a: Record<string, T>, b: Record<string, T>, sameValue: (x: T, y: T) => boolean): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) {
    return false
  }
  return keysA.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
}

function sameTake(a: Take, b: Take): boolean {
  return (
    a.duration === b.duration &&
    a.recordedAt === b.recordedAt &&
    sameRecord(a.marks, b.marks, (x, y) => x === y)
  )
}

/** 실시간 폴링 때 파일 목록·촬영본·실패 상태가 달라졌는지 비교한다 */
export function sameProjectFiles(a: ProjectFiles, b: ProjectFiles): boolean {
  if (a.sceneFiles.length !== b.sceneFiles.length) {
    return false
  }
  for (let i = 0; i < a.sceneFiles.length; i++) {
    if (a.sceneFiles[i] !== b.sceneFiles[i]) {
      return false
    }
  }
  return (
    sameRecord(a.takes, b.takes, sameTake) &&
    sameRecord(a.failures, b.failures, (x, y) => x.hasImage === y.hasImage && x.hasSnapshot === y.hasSnapshot)
  )
}

const SCENE_FILE_RE = /(?:^|[\s"'`(,/\\])scenes[/\\]([A-Za-z0-9_-]+)\.ts\b/
const TAKE_DIR_RE = /(?:^|[\s"'`(,/\\])\.takes[/\\]([A-Za-z0-9_-]+)(?:[/\\]|$|\s|["'`),])/
const ENGINE_SCENE_CMD_RE = /(?:^|[\s"'`(;|&])(?:tvr|node\s+\S*cli\.[cm]?[jt]s)\s+(?:record|frames)\s+(?:"[^"]+"|'[^']+'|(?!-)\S+)\s+["']?([A-Za-z0-9_-]+)["']?(?=$|\s|["'`),;|&])/

/** project.yml 타임라인에 아직 등록되지 않은 scenes/*.ts 파일 이름 목록 */
export function unregisteredSceneFiles(timeline: readonly TimelineItem[], sceneFiles: readonly string[]): string[] {
  const registered = new Set<string>()
  for (const item of timeline) {
    if (item.kind === 'scene') {
      registered.add(item.scene)
    }
  }
  return [...new Set(sceneFiles)].filter((name) => !registered.has(name)).sort((a, b) => a.localeCompare(b))
}

/** 현재 엔진이 촬영 중인 장면 이름 */
export function activeRecordingScene(progress: EngineProgress | null): string | null {
  return progress?.stage === 'record' ? progress.scene : null
}

/** AI 툴 요약 문자열에서 작업 대상 장면 이름을 추출한다 */
export function extractSceneFromTool(summary: string): string | null {
  const fileMatch = SCENE_FILE_RE.exec(summary)
  if (fileMatch) {
    return fileMatch[1]
  }
  const takeMatch = TAKE_DIR_RE.exec(summary)
  if (takeMatch) {
    return takeMatch[1]
  }
  const cmdMatch = ENGINE_SCENE_CMD_RE.exec(summary)
  if (cmdMatch && !cmdMatch[1].startsWith('-')) {
    return cmdMatch[1]
  }
  return null
}

function targetItemIndex(target: AgentTarget | null): number | null {
  if (!target || target.kind === 'theme') {
    return null
  }
  return target.item
}

/** 현재 진행 중인 AI 턴의 타겟과 최근 툴 호출에서 타임라인 작업 대상을 추론한다 */
export function inferAgentActivity(running: boolean, runningTarget: AgentTarget | null, entries: readonly AgentEntry[]): AgentTimelineActivity {
  if (!running) {
    return { active: false, itemIndex: null, sceneName: null }
  }
  let sceneName: string | null = null
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]
    if (entry.kind === 'prompt') {
      break
    }
    if (entry.kind === 'tool') {
      const found = extractSceneFromTool(entry.summary)
      if (found) {
        sceneName = found
        break
      }
    }
  }
  return {
    active: true,
    itemIndex: targetItemIndex(runningTarget),
    sceneName,
  }
}

/** 타임라인 특정 행에 표시할 실시간 작업 상태 */
export function timelineRowActivity(
  item: TimelineItem,
  index: number,
  recordingScene: string | null,
  agentActivity: AgentTimelineActivity,
): RowActivity | null {
  if (item.kind === 'scene' && recordingScene === item.scene) {
    return 'recording'
  }
  if (!agentActivity.active) {
    return null
  }
  if (agentActivity.sceneName !== null) {
    return item.kind === 'scene' && item.scene === agentActivity.sceneName ? 'working' : null
  }
  if (agentActivity.itemIndex === index) {
    return 'working'
  }
  return null
}
