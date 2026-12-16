import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, unlinkSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { type Project, takeDir } from './project.ts'
import { storageStateOf } from './session.ts'

const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex')
const fileHash = (file: string) => digest(readFileSync(file))
const folder = (p: Project) => path.join(p.dir, '.probe', 'knowledge')
const key = z.string().regex(/^[a-f0-9]{64}$/)
const name = z.string().regex(/^[\p{L}\p{N}_-]{1,100}$/u)
const item = z.object({
  scope: key, at: z.number(), name, kind: z.enum(['screen', 'scene']), hash: key,
  actions: z.array(z.enum(['click', 'hover', 'press', 'fill', 'goto', 'wait'])).max(50),
  surface: z.enum(['visual', 'elements', 'mixed', 'unknown']),
})
type Observation = z.infer<typeof item>
export const finding = z.object({
  view: z.enum(['visible', 'blank', 'uncertain', 'login']),
  hints: z.array(z.enum(['keyboard', 'pointer', 'drag', 'scroll', 'touch', 'text'])).max(6),
})
const index = z.object({
  scope: key, at: z.number(), run: z.string().uuid(),
  status: z.enum(['checking', 'ready', 'partial', 'login', 'expired', 'denied', 'failed', 'quota', 'stopped']),
  access: z.enum(['unknown', 'open', 'session', 'authenticated']),
  surface: item.shape.surface, scroll: z.boolean(), changed: z.boolean(), blocked: z.boolean(),
  hints: finding.shape.hints, evidence: key.optional(),
})
export type Preparation = z.infer<typeof index>
export type SiteContext = { preparation?: Preparation; count: number; matches: Omit<Observation, 'scope' | 'hash'>[] }

export function scope(p: Project) {
  const auth = storageStateOf(p)
  const session = path.join(p.dir, 'session.ts')
  return digest(JSON.stringify([p.site, p.size, p.locale, p.capture, auth && fileHash(auth), existsSync(session) && fileHash(session)]))
}

function read(file: string) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

function write(p: Project, file: string, value: unknown) {
  mkdirSync(folder(p), { recursive: true })
  const tmp = path.join(folder(p), randomUUID() + '.tmp')
  writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 })
  renameSync(tmp, path.join(folder(p), file))
}

export function savePreparation(p: Project, data: Preparation) {
  write(p, 'index.json', index.parse(data))
}

export function initialHash(p: Project) {
  const dir = path.join(p.dir, '.probe', 'initial')
  return digest(fileHash(path.join(dir, 'start.png')) + fileHash(path.join(dir, 'start.yml')))
}

export function preparation(p: Project) {
  const data = index.safeParse(read(path.join(folder(p), 'index.json')))
  if (!data.success || data.data.scope !== scope(p)) return
  if (['partial', 'ready'].includes(data.data.status)) {
    try {
      if (data.data.evidence !== initialHash(p)) return
    } catch { return }
  }
  return data.data
}

export function forgetScreen(p: Project, screen: string) {
  const file = path.join(folder(p), digest('screen/' + screen) + '.json')
  if (existsSync(file)) unlinkSync(file)
}

export function observe(p: Project, entry: Omit<Observation, 'scope' | 'at' | 'hash'>) {
  if (!p.site || !name.safeParse(entry.name).success) return
  const hash = fingerprint(p, entry)
  const data = item.parse({ ...entry, hash, at: Date.now(), scope: scope(p) })
  write(p, digest(data.kind + '/' + data.name) + '.json', data)
}

function source(p: Project, entry: Pick<Observation, 'kind' | 'name'>) {
  return entry.kind === 'scene' ? path.join(p.dir, 'scenes', entry.name + '.ts')
    : path.join(p.dir, '.probe', 'screens', entry.name + '.yml')
}

function fingerprint(p: Project, entry: Pick<Observation, 'kind' | 'name'>) {
  const hash = fileHash(source(p, entry))
  if (entry.kind === 'scene') return hash
  return digest(hash + fileHash(path.join(p.dir, '.probe', 'screens', entry.name + '.png')))
}

export function rememberScene(p: Project, scene: string) {
  try { observe(p, { kind: 'scene', name: scene, actions: [], surface: 'unknown' }) }
  catch { console.warn('Could not cache scene observation') }
}

function valid(p: Project, entry: Observation) {
  if (entry.hash !== fingerprint(p, entry)) return false
  if (entry.kind === 'screen') return true
  const dir = takeDir(p, entry.name)
  const video = lstatSync(path.join(dir, 'take.mp4'))
  return video.isFile() && video.size > 0 && read(path.join(dir, 'take.json'))?.scriptHash === entry.hash &&
    !existsSync(path.join(dir, 'failed.yml')) && !existsSync(path.join(dir, 'failed.png'))
}

export function lookup(p: Project, request: string): SiteContext {
  if (!existsSync(folder(p))) return { count: 0, matches: [] }
  const current = scope(p)
  const prep = preparation(p)
  const terms = request.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  if (prep && ['login', 'denied', 'expired', 'failed', 'stopped'].includes(prep.status)) {
    return { preparation: prep, count: 0, matches: [] }
  }
  const hits: { score: number; data: SiteContext['matches'][number] }[] = []
  let count = 0
  for (const file of readdirSync(folder(p))) {
    if (!/^[a-f0-9]{64}\.json$/.test(file)) continue
    const parsed = item.safeParse(read(path.join(folder(p), file)))
    if (!parsed.success || parsed.data.scope !== current) continue
    const data = parsed.data
    try {
      if (!valid(p, data)) continue
      count++
      const words = data.name.toLowerCase().split(/[-_]/)
      if (data.kind === 'screen' && terms.length) {
        const snapshot = readFileSync(source(p, data), 'utf8')
        for (const label of snapshot.matchAll(/- (?:button|link|menuitem|tab|heading) "([^"\n]+)"/gu)) {
          words.push(...(label[1].toLowerCase().match(/[\p{L}]{2,}/gu) ?? []))
        }
      }
      const score = terms.filter(term => words.some(w => w === term || (w.length > 1 && term.startsWith(w)))).length
      if (score) {
        const { name, kind, at, actions, surface } = data
        hits.push({ score, data: { name, kind, at, actions, surface } })
      }
    } catch { continue }
  }
  const matches = hits.sort((a,b) => b.score - a.score || b.data.at - a.data.at).slice(0, 5).map(hit => hit.data)
  return { preparation: prep, count, matches }
}
