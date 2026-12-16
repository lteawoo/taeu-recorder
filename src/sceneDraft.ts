import { lookup, rememberScene } from './siteKnowledge.ts'
import { ffmpeg } from './ffmpeg.ts'
import { region, withDisplayText } from './displayText.ts'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { openSync, readSync, closeSync, copyFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { parse } from 'yaml'
import { loadProject, isScene } from './project.ts'
import { useReview } from './sceneReview.ts'
import { snapshot, compare } from './snapshots.ts'

const exists = (file: string) => lstatSync(file, { throwIfNoEntry: false })
function folder(root: string, name: string, create = false) {
  const dir = path.join(root, name)
  if (!exists(dir) && create) mkdirSync(dir, { mode: 0o700 })
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid directory')
  return dir
}

function local(root: string, name: string) {
  const parts = name.split('/')
  let dir = root
  for (const part of parts.slice(0, -1)) {
    dir = path.join(dir, part)
    if (exists(dir) && !lstatSync(dir).isDirectory()) throw Error('Invalid directory')
  }
  const file = path.join(root, name)
  const stat = exists(file)
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Invalid file')
  return file
}

function digest(root: string, names: string[]) {
  const hash = createHash('sha256')
  for (const name of names) {
    const file = local(root, name)
    const stat = exists(file)
    hash.update(JSON.stringify([name, stat?.size ?? null]))
    if (stat) {
      const fd = openSync(file, 'r')
      try {
        const buf = Buffer.alloc(1024 * 256)
        let n = 0
        while ((n = readSync(fd, buf)) > 0) hash.update(buf.subarray(0, n))
      } finally { closeSync(fd) }
    }
  }
  return hash.digest('hex')
}

const store = '.takes/store.json'
const sceneFiles = (name: string) => ['scenes/' + name + '.ts', '.takes/' + name + '/take.mp4', '.takes/' + name + '/take.json']
const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
function location(root: string, id: string, create = false) {
  if (!valid.test(id)) throw Error('Invalid draft id')
  return folder(folder(folder(root, '.studio', create), 'drafts', create), id, create)
}
interface Base { index: number; previous: string; snapshot: string; version: string }
function version(root: string, previous: string) {
  return digest(root, [store, ...(previous ? sceneFiles(previous) : [])])
}

export function draftEvidence(root: string, id: string, request: string) {
  const dir = folder(location(root, id), 'project')
  const data = lookup(loadProject(root), request)
  const files: string[] = []
  if (data.preparation && ['ready', 'partial'].includes(data.preparation.status)) files.push('initial/start')
  for (const entry of data.matches) {
    if (entry.kind === 'screen') files.push('screens/' + entry.name)
  }
  for (const file of files) {
    const [subdir, name] = file.split('/')
    const dest = folder(folder(dir, '.probe', true), subdir, true)
    for (const ext of ['.png', '.yml']) {
      copyFileSync(local(root, '.probe/' + file + ext), local(dest, name + ext))
    }
  }
  return data
}

export function startDraft(root: string, index: number, previous = '') {
  const project = loadProject(root)
  const item = project.timeline[index]
  if (!Number.isSafeInteger(index) || index < 0 || index > project.timeline.length ||
      (previous && (!item || !isScene(item) || item.scene !== previous))) throw Error('Invalid target')
  const id = randomUUID()
  const base = location(root, id, true)
  try {
    const dir = folder(base, 'project', true)
    const copy = (name: string) => {
      const file = path.join(root, name)
      const stat = exists(file)
      if (!stat) return
      if (stat.isDirectory()) {
        mkdirSync(path.join(dir, name))
        for (const child of readdirSync(file)) {
          if (!child.startsWith('.') && child !== 'node_modules') copy(name + '/' + child)
        }
      } else if (stat.isFile()) copyFileSync(file, path.join(dir, name))
      else throw Error('Unsupported draft source: ' + name)
    }
    const meta: Base = { index, previous, version: version(root, previous), snapshot: snapshot(root, 'agent') }
    for (const name of ['project.yml', 'scenes', 'site.md', 'site', 'assets', 'session.ts']) copy(name)
    folder(dir, 'scenes', true)
    folder(dir, '.takes', true)
    if (exists(local(root, store))) copy(store)
    writeFileSync(path.join(base, 'base.json'), JSON.stringify(meta), { flag: 'wx' })
    return { id, dir, ...meta }
  } catch (error) {
    rmSync(base, { recursive: true, force: true })
    throw error
  }
}

// Only a single new row or a replacement at the original index may cross the boundary.
export function inspectDraft(root: string, id: string) {
  const base = location(root, id)
  const dir = folder(base, 'project')
  const meta: Base = JSON.parse(readFileSync(local(base, 'base.json'), 'utf8'))
  const { index, previous } = meta
  if (!Number.isSafeInteger(index) || index < 0 || typeof previous !== 'string' || (previous && !/^[\w-]+$/.test(previous))) throw Error('Invalid draft')
  if (compare(root, meta.snapshot).changes.length || version(root, previous) !== meta.version) throw Error('STALE')
  const yaml = (folder: string) => parse(readFileSync(local(folder, 'project.yml'), 'utf8'))
  const old = yaml(root)
  const next = yaml(dir)
  const item = loadProject(dir).timeline[index]
  if (!item || !isScene(item)) throw Error('Invalid scene')
  const name = item.scene
  if (previous) {
    if (isDeepStrictEqual(old.timeline[index], next.timeline[index]) &&
      digest(root, [sceneFiles(name)[0]]) === digest(dir, [sceneFiles(name)[0]])) throw Error('No scene changes')
    if (name !== previous || old.timeline[index]?.scene !== previous) throw Error('Wrong scene')
    old.timeline.splice(index, 1)
  } else if (old.timeline.some((row: { scene?: string }) => row.scene === name) ||
    sceneFiles(name).some(file => exists(local(root, file)))) throw Error('Scene already exists')
  next.timeline.splice(index, 1)
  if (!isDeepStrictEqual(old, next)) throw Error('OUTSIDE_TARGET')
  if (digest(dir, ['session.ts', store]) !== digest(root, ['session.ts', store])) throw Error('OUTSIDE_TARGET')
  const script = local(dir, 'scenes/' + name + '.ts')
  if (!exists(script)) throw Error('Missing scene script')
  return { ...meta, dir, id, name, title: item.section?.[1] || name, captions: item.captions.map(c => c.text) }
}

export async function applyDraft(root: string, id: string, take: string) {
  const draft = inspectDraft(root, id)
  const { dir, name, previous } = draft
  const base = location(root, id)
  const lock = path.join(base, 'apply')
  mkdirSync(lock)
  try {
    const names = [...sceneFiles(name), store, 'project.yml']
    const inputs = ['project.yml', 'scenes/' + name + '.ts', 'session.ts']
    const before = digest(dir, inputs)
    await useReview(loadProject(dir), name, take)
    if (digest(dir, inputs) !== before) throw Error('STALE')
    for (const [i, file] of names.entries()) copyFileSync(local(dir, file), path.join(lock, 'next-' + i))
    inspectDraft(root, id)
    folder(root, 'scenes', true)
    folder(folder(root, '.takes', true), name, true)
    const undo: (() => void)[] = []
    const move = (from: string, to: string) => {
      renameSync(from, to)
      undo.unshift(() => renameSync(to, from))
    }
    try {
      for (const [i, file] of names.entries()) {
        const dest = local(root, file)
        if (exists(dest)) move(dest, path.join(lock, 'old-' + i))
        move(path.join(lock, 'next-' + i), dest)
      }
    } catch (e) {
      for (const revert of undo) revert()
      throw e
    }
    if (previous) for (const file of ['failed.png', 'failed.yml']) {
      try { rmSync(path.join(root, '.takes', name, file), { force: true }) } catch { /* obsolete diagnostic */ }
    }
    try { rmSync(base, { recursive: true, force: true }) } catch { /* committed */ }
    rememberScene(loadProject(root), name)
    return draft.index
  } finally { rmSync(lock, { force: true, recursive: true }) }
}

export async function frameImages(root: string, id: string, input: string) {
  const base = location(root, id)
  const dir = folder(base, 'project')
  const meta: Base = JSON.parse(readFileSync(local(base, 'base.json'), 'utf8'))
  const { review, seconds, box } = JSON.parse(input)
  if (!Number.isFinite(seconds) || seconds < 0 || (review ? typeof review !== 'string' || !valid.test(review) : !/^[\w-]+$/.test(meta.previous))) throw Error('Invalid frame')
  const source = review ? local(dir, '.cache/reviews/' + review + '/take.mp4') : local(root, sceneFiles(meta.previous)[1])
  if (version(root, meta.previous) !== meta.version) throw Error('STALE')
  const { x, y, width, height } = region.parse(box)
  const imageId = randomUUID()
  const images = folder(base, imageId, true)
  const full = path.join(images, 'frame.png')
  const crop = path.join(images, 'selection.png')
  const w = width || 0.16, h = height || 0.16
  const left = width ? x : Math.max(0, Math.min(1 - w, x - w / 2))
  const top = height ? y : Math.max(0, Math.min(1 - h, y - h / 2))
  await ffmpeg(['-ss', seconds.toFixed(3), '-i', source, '-frames:v', '1', full])
  await ffmpeg(['-i', full, '-vf', 'crop=max(2\\,iw*' + w + '):max(2\\,ih*' + h + '):iw*' + left + ':ih*' + top, '-frames:v', '1', crop])
  if (!exists(crop)) throw Error('Missing frame')
  writeFileSync(local(base, 'selection.json'), JSON.stringify({ imageId, seconds, review, box }))
  return { dir: images, full, crop }
}

function readReference(base: string) {
  const file = local(base, 'selection.json')
  if (!exists(file)) return
  const { imageId, seconds, review, box } = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof imageId !== 'string' || !valid.test(imageId) || !Number.isFinite(seconds) || seconds < 0) throw Error('Invalid selection')
  const dir = folder(base, imageId)
  const images = { dir, full: local(dir, 'frame.png'), crop: local(dir, 'selection.png') }
  const rect = region.parse(box)
  const shape = rect.width && rect.height ? { kind: 'area', ...rect } : { kind: 'point', x: rect.x, y: rect.y }
  return { images, target: { seconds, source: review ? 'proposed' : 'recorded', shape } }
}

if (import.meta.main) {
  const [, , command, root, id, arg] = process.argv
  try {
    switch (command) {
      case 'open': {
        const base = location(root, id)
        const meta: Base = JSON.parse(readFileSync(local(base, 'base.json'), 'utf8'))
        if (!Number.isSafeInteger(meta.index) || meta.index < 0 || typeof meta.previous !== 'string' ||
          (meta.previous && !/^[\w-]+$/.test(meta.previous))) throw Error('Invalid draft')
        if (compare(root, meta.snapshot).changes.length || version(root, meta.previous) !== meta.version) throw Error('STALE')
        console.log(JSON.stringify({ ...meta, id, dir: folder(base, 'project'), reference: readReference(base) }))
        break
      }
      case 'frame': console.log(JSON.stringify(await frameImages(root, id, arg))); break
      case 'undo-display':
      case 'display': {
        const base = location(root, id)
        const dir = folder(base, 'project')
        const meta: Base = JSON.parse(readFileSync(local(base, 'base.json'), 'utf8'))
        const item = loadProject(dir).timeline[meta.index]
        if (!item || !isScene(item) || (meta.previous && item.scene !== meta.previous)) throw Error('Invalid scene')
        const file = local(dir, sceneFiles(item.scene)[0])
        const backup = local(base, 'before-display.ts')
        const code = readFileSync(file, 'utf8')
        if (command === 'display') {
          const updated = withDisplayText(code, JSON.parse(arg))
          writeFileSync(backup, code)
          writeFileSync(file, updated)
        } else {
          const previous = readFileSync(backup, 'utf8')
          if (withDisplayText(previous, JSON.parse(arg)) !== code) throw Error('STALE')
          writeFileSync(file, previous)
        }
        console.log('true')
        break
      }
      case 'evidence': console.log(JSON.stringify(draftEvidence(root, id, arg))); break
      case 'start': console.log(JSON.stringify(startDraft(root, Number(id), arg))); break
      case 'inspect': {
        const result = inspectDraft(root, id)
        const text = JSON.stringify(result)
        for (let i = 0; i < text.length; i += 8000) console.log(text.slice(i, i + 8000))
        break
      }
      case 'apply': console.log(JSON.stringify(await applyDraft(root, id, arg))); break
      case 'discard': rmSync(location(root, id), { recursive: true }); console.log('true'); break
      default: throw Error('Invalid draft command')
    }
  } catch (error) { console.error((error as Error).message); process.exitCode = 1 }
}
