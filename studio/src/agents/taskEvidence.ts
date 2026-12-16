import { parse } from 'yaml'
import { readRenderedTimeline, type FileStamp } from '../../../src/renderedTimeline.ts'
import { joinPath } from '../lib/paths.ts'
import type { AgentParser } from './protocol.ts'
import { parseCommand, type Command, type createPlan } from './taskPlan.ts'

interface Files {
  fileStamp(path: string): Promise<FileStamp | null>
  readText(path: string): Promise<string>
}

export async function verifiedVideo(files: Files, dir: string, command: Command, since: number) {
  try {
    const recording = command.kind === 'record'
    const name = recording ? 'take' : parse(await files.readText(joinPath(dir, 'project.yml')))?.name
    if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) return null
    const relative = recording ? '.takes/' + command.scene + '/take' : 'out/' + name
    const base = joinPath(dir, ...relative.split('/'))
    const video = await files.fileStamp(base + '.mp4')
    if (!video || video.size <= 0 || video.modifiedMs < since) return null
    const metadata = await files.readText(base + (recording ? '.json' : '.timeline.json'))
    if (recording) {
      const take = JSON.parse(metadata)
      if (typeof take.recordedAt !== 'string' || !(Date.parse(take.recordedAt) >= since) || !(take.duration > 0)) return null
    } else if (!readRenderedTimeline(metadata, video)) return null
    return relative + '.mp4'
  } catch {
    return null
  }
}

export async function newOutput(files: Files, dir: string, command: Command, since: number) {
  return !!(await verifiedVideo(files, dir, command, since))
}

export function observeCommands(parser: AgentParser, plan: ReturnType<typeof createPlan>, dir: string,
  files: Files, label: (command: Command) => string) {
  const seen = new Set<string>()
  const pending = new Map<string, (ok: boolean) => Promise<void>>()
  const checks: Promise<void>[] = []
  parser.onCommand = (id, raw) => {
    if (seen.has(id)) return
    const command = parseCommand(raw, dir)
    if (!command) return
    seen.add(id)
    const end = plan.begin(command, label(command))
    const since = Date.now()
    pending.set(id, async ok => {
      end(ok, await newOutput(files, dir, command, since))
    })
  }
  parser.onCommandEnd = (id, ok) => {
    const end = pending.get(id)
    if (end) {
      pending.delete(id)
      checks.push(end(ok))
    }
  }
  return () => Promise.all(checks)
}
