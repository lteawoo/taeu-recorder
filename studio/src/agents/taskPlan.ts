import { isJson } from './protocol.ts'

export const planInstruction = [
  'For requests with multiple concrete steps only, send a standalone line before work and update it as you go, followed by your normal reply. Never use this for a simple question or one edit.',
  'Format: @tvr-plan [{"id":"a","title":"Inspect page","kind":"analyze","status":"running"},{"id":"b","title":"Record search","kind":"record","scene":"search","status":"pending"}]',
  'Use the reply language for short titles. Repeat the whole list on changes with stable unique IDs. Status: pending, running, completed, failed, blocked, skipped. Kind: analyze, review, edit, record, render. Use record with the actual scene slug for each recording, render for final export, edit with file (project.yml or scenes/<slug>.ts) for file edits. Report only requested work. Do not wrap the lines in Markdown.',
].join('\n')

export const studioInstruction = [
  'On this Mac the browser cannot launch in Codex. Never call tvr record, render or make yourself. Do not attempt to change permissions.',
  'When the user requests actual recording or rendering, Studio can do that after your turn with user confirmation.',
  'Include those requested operations in @tvr-plan even for a single media job. Leave each record (one scene slug per step) and render (full project, once, last) pending for Studio. Never include operations for planning-only requests.',
  'Complete file edits first. Repeat the updated plan before finishing, and explain that Studio will request confirmation. Never claim pending jobs succeeded.',
].join('\n')

export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped' | 'stopped' | 'unverified'
type Kind = 'analyze' | 'edit' | 'record' | 'render' | 'review'
export interface Task {
  id: string
  title: string
  kind: Kind
  scene?: string
  file?: string
  status: TaskStatus
  attempts: number
  saved?: boolean
}

export type Command = { kind: 'record'; scene: string } | { kind: 'render' }
export type Outcome = 'done' | 'stopped' | 'failed'
export interface Plan { tasks: Task[]; outcome?: Outcome }

const slug = /^[\w-]{1,100}$/
const maxTasks = 64
function readTasks(input: unknown, history: boolean): Task[] | null {
  if (!Array.isArray(input) || !input.length || input.length > maxTasks) return null
  const tasks: Task[] = []
  for (const row of input) {
    if (!isJson(row)) return null
    const { id, title, kind, scene, file, status } = row
    if (typeof id !== 'string' || !slug.test(id) || tasks.some(task => task.id === id) ||
        typeof title !== 'string' || !title.trim() || title.length > 120 ||
        (kind !== 'edit' && kind !== 'record' && kind !== 'render' && kind !== 'analyze' && kind !== 'review') ||
        (status !== 'pending' && status !== 'running' && status !== 'completed' && status !== 'failed' &&
         status !== 'blocked' && status !== 'skipped' && !(history && (status === 'unverified' || status === 'stopped')))) return null
    const task: Task = { id, title, kind, status, attempts: 0 }
    if (kind === 'record') {
      if (typeof scene !== 'string' || !slug.test(scene)) return null
      task.scene = scene
    }
    if (kind === 'edit' && file !== undefined) {
      if (typeof file !== 'string' || !/^(project\.yml|scenes\/[\w-]+\.ts)$/.test(file)) return null
      task.file = file
    }
    if (history) {
      if (typeof row.attempts === 'number' && Number.isSafeInteger(row.attempts) && row.attempts > 0) task.attempts = row.attempts
      if (row.saved === true) task.saved = true
      if ((kind === 'record' || kind === 'render') && status === 'completed' && (!task.attempts || !task.saved)) {
        task.status = 'unverified'
      }
    }
    if ((kind === 'record' || kind === 'render') && tasks.some(old => old.kind === kind && old.scene === task.scene)) return null
    tasks.push(task)
  }
  return tasks
}

function settled(tasks: Task[], outcome: Outcome): Plan {
  return { outcome, tasks: tasks.map(task => {
    if (task.status !== 'running' && task.status !== 'pending') return task
    return { ...task, status: outcome === 'stopped' ? 'stopped' : outcome === 'failed' && task.status === 'running' ? 'failed' : 'unverified' }
  }) }
}

export function restorePlan(input: unknown) {
  if (!isJson(input)) return null
  const tasks = readTasks(input.tasks, true)
  if (!tasks) return null
  return settled(tasks, input.outcome === 'done' || input.outcome === 'failed' ? input.outcome : 'stopped')
}

export function parseCommand(command: string, dir: string): Command | null {
  const shell = command.match(/^(?:\/(?:usr\/)?bin\/)?(?:ba|z)?sh -lc (['"])(.*)\1$/)
  const match = (shell?.[2] ?? command).trim().match(/^tvr (record|render) (?:"([^"]+)"|'([^']+)'|(\S+))(?: ([\w-]+))?(?: --speed [\d.]+)?$/)
  if (!match) return null
  const path = match[2] ?? match[3] ?? match[4]
  if (path !== '.' && path.replaceAll('\\', '/') !== dir.replaceAll('\\', '/')) return null
  if (match[1] === 'render') return match[5] ? null : { kind: 'render' }
  return match[5] && slug.test(match[5]) ? { kind: 'record', scene: match[5] } : null
}

export function createPlan(publish: (plan: Plan) => void, studio = false) {
  let tasks: Task[] = []
  let sequence = 0
  function update(next: Task[]) {
    const merged: Task[] = []
    const used = new Set<Task>()
    for (const task of next) {
      const same = tasks.find(old => old.id === task.id)
      if (same && (same.kind !== task.kind || same.scene !== task.scene || same.file !== task.file)) return
      const media = task.kind === 'record' || task.kind === 'render'
      const previous = same ?? (media ? tasks.find(old => old.kind === task.kind && old.scene === task.scene) : undefined)
      if (previous) used.add(previous)
      if (previous && (previous.attempts || (previous.status === 'completed' && (task.status === 'pending' || task.status === 'completed')) ||
          (media && previous.status === 'failed'))) {
        merged.push({ ...previous, id: task.id, title: task.title })
      } else {
        if (task.status === 'completed' && ['edit', 'record', 'render'].includes(task.kind)) task.status = 'unverified'
        merged.push(task)
      }
    }
    for (const old of tasks) {
      if (!used.has(old) && (old.attempts || ['completed', 'failed', 'blocked', 'unverified'].includes(old.status))) {
        merged.push(old)
      }
    }
    if (merged.length > maxTasks) return
    tasks = merged
    publish({ tasks })
  }
  async function checkEdits(changed: (file: string) => Promise<boolean>, final = false) {
    const checks = tasks.filter(task => task.kind === 'edit' && task.file &&
      (task.status === 'unverified' || (final && (task.status === 'running' || task.status === 'completed'))))
    if (!checks.length) return
    const verified = new Map(await Promise.all(checks.map(async task => [task, await changed(task.file!)] as const)))
    tasks = tasks.map(task => verified.has(task) ? { ...task, status: verified.get(task) ? 'completed' : 'unverified' } : task)
    if (!final) publish({ tasks })
  }
  return {
    checkEdits,
    jobs(): Command[] {
      if (!studio || tasks.some(task => task.attempts || ['failed', 'blocked', 'running'].includes(task.status))) return []
      const commands: Command[] = []
      for (const task of tasks) {
        if (task.kind !== 'record' && task.kind !== 'render') {
          if (task.status !== 'completed' && task.status !== 'skipped') return []
          continue
        }
        if (task.status !== 'pending' || commands.at(-1)?.kind === 'render') return []
        if (task.kind === 'render') commands.push({ kind: 'render' })
        else if (task.scene && !task.scene.startsWith('-')) commands.push({ kind: 'record', scene: task.scene })
        else return []
      }
      return commands
    },
    text(text: string, aggregate = false) {
      let last: Task[] | undefined
      const visible = text.split('\n').filter(line => {
        if (!line.startsWith('@tvr-plan ')) return true
        try {
          const next = readTasks(JSON.parse(line.slice(10)), false)
          if (next && !next.some(t => t.id.startsWith('_engine_')) &&
              (next.length >= 2 || (studio && ['record', 'render'].includes(next[0].kind)))) {
            if (aggregate) last = next
            else update(next)
          }
        } catch { return true }
        return false
      }).join('\n')
      if (last) update(last)
      return visible
    },
    begin(command: Command, label: string) {
      const scene = command.kind === 'record' ? command.scene : undefined
      const previous = tasks.find(t => t.kind === command.kind && t.scene === scene)
      const task: Task = { ...command, id: previous?.id ?? '_engine_' + sequence++, title: previous?.title ?? label,
        attempts: (previous?.attempts ?? 0) + 1, status: 'running' }
      if (!previous && tasks.length >= maxTasks) return () => {}
      tasks = previous ? tasks.map(t => t === previous ? task : t) : [...tasks, task]
      publish({ tasks })
      return (ok: boolean, saved: boolean, stopped = false) => {
        tasks = tasks.map(t => t.kind === task.kind && t.scene === scene && t.attempts === task.attempts
          ? { ...t, status: stopped ? 'stopped' : !ok ? 'failed' : saved ? 'completed' : 'unverified', saved } : t)
        publish({ tasks })
      }
    },
    async finish(outcome: Outcome, changed: (file: string) => Promise<boolean>) {
      if (!tasks.length) return true
      await checkEdits(changed, true)
      const result = settled(tasks, outcome)
      publish(result)
      return result.tasks.every(t => t.status === 'completed')
    },
  }
}
