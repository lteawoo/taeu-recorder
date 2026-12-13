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
    a.needsRecording === b.needsRecording &&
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

const SCENE_FILE_RE = /(?:^|[\s"'\x60(,/\\])scenes[/\\]([A-Za-z0-9_-]+)\.ts(?=$|[\s"'\x60),;|&])/
const TAKE_DIR_RE = /(?:^|[\s"'\x60(,/\\])\.takes[/\\]([A-Za-z0-9_-]+)(?:[/\\]|$|\s|["'\x60),])/
const SHELL_WRAPPER_RE = /^(?:\S*[/\\])?(?:bash|zsh|sh)\s+-[A-Za-z]*c\s+(["'])([\s\S]*)\1$/
const SHELL_SEGMENT_RE = /(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^"'\\;&|\n])+/g
const PRINT_COMMAND_RE = /^\s*(?:\S*[/\\])?(?:echo|printf)(?=\s|$)/
const ENGINE_SCENE_CMD_RE = /^\s*(?:tvr(?:\.cmd)?|node\s+\S*cli\.[cm]?[jt]s)\s+(?:record|frames)\s+(?:"[^"]+"|'[^']+'|(?!-)[^\s"'<>]+)\s+(?:"([\w-]+)"|'([\w-]+)'|([\w-]+))(?=$|\s)/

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
  const command = SHELL_WRAPPER_RE.exec(summary.trim())?.[2] ?? summary
  for (const [segment] of command.matchAll(SHELL_SEGMENT_RE)) {
    if (PRINT_COMMAND_RE.test(segment)) {
      continue
    }
    const match = ENGINE_SCENE_CMD_RE.exec(segment)
    const scene = match?.[1] ?? match?.[2] ?? match?.[3]
    if (scene && !scene.startsWith('-')) {
      return scene
    }
    const file = SCENE_FILE_RE.exec(segment) ?? TAKE_DIR_RE.exec(segment)
    if (file) {
      return file[1]
    }
  }
  return null
}

export interface AgentTimelineTarget {
  item: TimelineItem
  occurrence: number
}

function sameTimelineTarget(candidate: TimelineItem, target: TimelineItem) {
  if (candidate.kind === 'scene' && target.kind === 'scene') {
    return candidate.scene === target.scene
  }
  return candidate.kind === 'cover' && target.kind === 'cover' &&
    candidate.title === target.title && candidate.sub === target.sub && candidate.seconds === target.seconds
}

export function captureTimelineTarget(timeline: readonly TimelineItem[], target: AgentTarget | null): AgentTimelineTarget | null {
  if (!target || target.kind === 'theme') {
    return null
  }
  const item = timeline[target.item]
  if (!item) {
    return null
  }
  const occurrence = timeline.slice(0, target.item).filter((candidate) => sameTimelineTarget(candidate, item)).length
  return { item, occurrence }
}

export function inferAgentActivity(
  running: boolean,
  runningTarget: AgentTimelineTarget | null,
  entries: readonly AgentEntry[],
  timeline: readonly TimelineItem[],
  sceneFiles: readonly string[],
): AgentTimelineActivity {
  if (!running) {
    return { active: false, itemIndex: null, sceneName: null }
  }
  const knownScenes = new Set(sceneFiles)
  for (const item of timeline) {
    if (item.kind === 'scene') {
      knownScenes.add(item.scene)
    }
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]
    if (entry.kind === 'prompt') {
      break
    }
    if (entry.kind === 'tool') {
      const scene = extractSceneFromTool(entry.summary)
      if (scene !== null && knownScenes.has(scene)) {
        return { active: true, itemIndex: null, sceneName: scene }
      }
    }
  }
  let itemIndex = -1
  if (runningTarget) {
    let remaining = runningTarget.occurrence
    itemIndex = timeline.findIndex((item) => sameTimelineTarget(item, runningTarget.item) && remaining-- === 0)
  }
  return { active: true, itemIndex: itemIndex < 0 ? null : itemIndex, sceneName: null }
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
