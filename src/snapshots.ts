import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

type Files = Record<string, string>
type Reason = 'manual' | 'agent' | 'restore'
const source = /^(project\.yml|session\.ts|site\.md|scenes\/[\w-]+\.ts)$/
const key = /^\d{13}-(manual|agent|restore)-[a-f0-9-]{36}$/

function folder(dir: string, name: string, create = false) {
  const target = path.join(dir, name)
  const stat = lstatSync(target, { throwIfNoEntry: false })
  if (stat && !stat.isDirectory()) throw new Error('Expected a local directory: ' + name)
  if (!stat && create) mkdirSync(target)
  return target
}

function history(dir: string) {
  return folder(folder(dir, '.studio', true), 'snapshots', true)
}

function read(file: string) {
  if (!lstatSync(file).isFile()) throw new Error('Expected a regular file: ' + path.basename(file))
  return readFileSync(file, 'utf8')
}

function collect(dir: string): Files {
  const scenes = folder(dir, 'scenes')
  const names = ['project.yml', 'session.ts', 'site.md']
  if (lstatSync(scenes, { throwIfNoEntry: false })) {
    for (const name of readdirSync(scenes).sort()) if (source.test('scenes/' + name)) names.push('scenes/' + name)
  }
  const files: Files = {}
  for (const name of names) {
    const file = path.join(dir, name)
    if (lstatSync(file, { throwIfNoEntry: false })) files[name] = read(file)
  }
  return files
}

export function snapshot(dir: string, reason: Reason) {
  const files = collect(dir)
  if (!Object.hasOwn(files, 'project.yml')) throw new Error('Missing project.yml')
  const id = Date.now() + '-' + reason + '-' + randomUUID()
  writeFileSync(path.join(history(dir), id + '.json'), JSON.stringify(files), { flag: 'wx', mode: 0o600 })
  return id
}

export function compare(dir: string, id: string) {
  if (!key.test(id)) throw new Error('Invalid snapshot name')
  const before: Files = JSON.parse(read(path.join(history(dir), id + '.json')))
  if (!before || typeof before['project.yml'] !== 'string' ||
      Object.entries(before).some(([name, text]) => !source.test(name) || typeof text !== 'string')) throw new Error('Invalid snapshot')
  const current = collect(dir)
  const revision = createHash('sha256').update(JSON.stringify([before, current])).digest('hex')
  const changes = [...new Set([...Object.keys(before), ...Object.keys(current)])].sort()
    .filter((name) => before[name] !== current[name])
    .map((name) => ({ name, before: before[name] ?? null, current: current[name] ?? null }))
  return { revision, changes }
}

export function restore(dir: string, id: string, expected: string, selected: string[]) {
  const { revision, changes } = compare(dir, id)
  if (revision !== expected) throw new Error('Snapshot comparison is out of date')
  const chosen = changes.filter(({ name }) => selected.includes(name))
  if (!chosen.length || chosen.length !== selected.length) throw new Error('Invalid selection')
  const backup = snapshot(dir, 'restore')
  for (const { name, before, current } of chosen) {
    if (name.startsWith('scenes/')) folder(dir, 'scenes', true)
    const file = path.join(dir, name)
    const actual = lstatSync(file, { throwIfNoEntry: false }) ? read(file) : null
    if (actual !== current) throw new Error('File changed: ' + name)
    if (before === null) {
      rmSync(file)
    } else {
      const temp = file + '.' + randomUUID()
      writeFileSync(temp, before, { flag: 'wx', mode: 0o600 })
      try { renameSync(temp, file) } finally { if (lstatSync(temp, { throwIfNoEntry: false })) rmSync(temp) }
    }
  }
  return backup
}

if (import.meta.main) {
  const [, , dir, action, id, revision, ...names] = process.argv
  const execute = () => {
    switch (action) {
      case 'list': return readdirSync(history(dir)).filter((file) => file.endsWith('.json') && key.test(file.slice(0, -5))).map((file) => file.slice(0, -5)).sort().reverse()
      case 'manual': case 'agent': return snapshot(dir, action)
      case 'count': return compare(dir, id).changes.length
      case 'compare': return compare(dir, id)
      case 'restore': return restore(dir, id, revision, names)
      default: throw new Error('Unknown snapshot action')
    }
  }
  try {
    const output = JSON.stringify(execute())
    for (const part of output.match(/.{1,8000}/gsu) ?? []) console.log(part)
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
