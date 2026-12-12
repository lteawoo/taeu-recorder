import { createHash } from 'node:crypto'
import { closeSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeSync } from 'node:fs'
import path from 'node:path'
import { parseDocument } from 'yaml'
import { loadProject } from './project.ts'

const roots = ['project.yml', 'site.md', 'session.ts', 'scenes', 'site', 'assets', '.takes']
const signature = Buffer.from('TVR1\n')
const packageName = 'project.tvr'
const limit = 10000

function allowed(name: string, template: boolean) {
  const parts = name.split('/')
  if (parts.length > 32 || parts.some((part) => !part || /[\\:\x00-\x1f<>?"*|]|[. ]$/.test(part) ||
    (part.startsWith('.') && part !== '.takes') || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) return false
  if (parts.length === 1) return roots.slice(0, 3).includes(name)
  if (parts[0] === '.takes') return !template && /^\.takes\/[\w-]+\/take\.(mp4|json)$/.test(name)
  if (parts[0] === 'scenes') return /^scenes\/[\w-]+\.ts$/.test(name)
  return ['site', 'assets'].includes(parts[0]) && !parts.some((p) => p.startsWith('.') || p === 'node_modules') &&
    /\.(html?|css|js|mjs|svg|png|webp|jpe?g|gif|woff2?|ttf|ico|mp4|webm|avif)$/i.test(name)
}

function write(fd: number, bytes: Buffer) {
  for (let i = 0; i < bytes.length;) i += writeSync(fd, bytes, i, bytes.length - i)
}

function read(fd: number, bytes: Buffer) {
  for (let i = 0; i < bytes.length;) {
    const n = readSync(fd, bytes, i, bytes.length - i, null)
    if (!n) throw new Error('Incomplete package')
    i += n
  }
  return bytes
}

function copy(source: number, dest: number, size: number, hash: ReturnType<typeof createHash>) {
  const buf = Buffer.allocUnsafe(Math.min(512 * 1024, size))
  while (size > 0) {
    const part = read(source, buf.subarray(0, Math.min(buf.length, size)))
    hash.update(part)
    write(dest, part)
    size -= part.length
  }
}

function create(parent: string, prefix: string, populate: (dir: string) => void) {
  const dir = mkdtempSync(path.join(parent, prefix))
  try {
    populate(dir)
    return dir
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

export function pack(source: string, parent: string, template = false) {
  const project = loadProject(source)
  const auth = project.capture.storageState && path.resolve(source, project.capture.storageState)
  const names: string[] = []
  const visit = (name: string) => {
    const file = path.join(source, name)
    const info = lstatSync(file, { throwIfNoEntry: false })
    if (!info || info.isSymbolicLink() || file.toLowerCase() === auth?.toLowerCase()) return
    if (info.isDirectory()) {
      if (name.split('/').length >= 32) return
      for (const entry of readdirSync(file)) {
        if (!entry.startsWith('.') && entry !== 'node_modules') visit(name + '/' + entry)
      }
    } else if (info.isFile() && allowed(name, template)) names.push(name)
  }
  for (const root of roots) if (!template || root !== '.takes') visit(root)
  if (!names.includes('project.yml') || names.length > limit) throw new Error('Invalid package contents')
  const original = readFileSync(path.join(source, 'project.yml'), 'utf8')
  const doc = parseDocument(original)
  if (auth) doc.deleteIn(['capture', 'storageState'])
  const yaml = Buffer.from(auth ? doc.toString({ lineWidth: 0 }) : original)
  const files = names.map((name) => ({
    name, size: name === 'project.yml' ? yaml.length : lstatSync(path.join(source, name)).size,
  }))
  const manifest = Buffer.from(JSON.stringify({ template, files }))
  if (manifest.length > 4 * 1024 * 1024) throw new Error('Manifest too large')
  return create(parent, project.name + (template ? '-template-' : '-package-'), (dir) => {
    const fd = openSync(path.join(dir, packageName), 'wx', 0o600)
    try {
      const hash = createHash('sha256').update(manifest)
      const length = Buffer.alloc(4)
      length.writeUInt32BE(manifest.length)
      write(fd, signature)
      write(fd, length)
      write(fd, manifest)
      for (const { name, size } of files) {
        if (name === 'project.yml') {
          hash.update(yaml)
          write(fd, yaml)
          continue
        }
        const input = openSync(path.join(source, name), 'r')
        try { copy(input, fd, size, hash) } finally { closeSync(input) }
      }
      write(fd, hash.digest())
    } finally { closeSync(fd) }
  })
}

export function unpack(source: string, parent: string) {
  const file = path.join(source, packageName)
  if (!lstatSync(file).isFile()) throw new Error('Select the folder containing project.tvr')
  const fd = openSync(file, 'r')
  try {
    if (!read(fd, Buffer.alloc(signature.length)).equals(signature)) throw new Error('Unknown package version')
    const length = read(fd, Buffer.alloc(4)).readUInt32BE()
    if (length > 4 * 1024 * 1024) throw new Error('Invalid manifest length')
    const bytes = read(fd, Buffer.alloc(length))
    const { files, template } = JSON.parse(bytes.toString())
    if (!Array.isArray(files) || files.length > limit || typeof template !== 'boolean') throw new Error('Invalid manifest')
    let total = signature.length + 4 + length + 32
    for (const { name, size } of files) {
      if (typeof name !== 'string' || !allowed(name, template) || !Number.isSafeInteger(size) || size < 0) throw new Error('Invalid package entry')
      total += size
    }
    if (total !== fstatSync(fd).size) throw new Error('Incomplete package')
    return create(parent, 'import-', (dir) => {
      const hash = createHash('sha256').update(bytes)
      for (const { name, size } of files) {
        const output = path.join(dir, name)
        mkdirSync(path.dirname(output), { recursive: true })
        const dest = openSync(output, 'wx', 0o600)
        try { copy(fd, dest, size, hash) } finally { closeSync(dest) }
      }
      if (!read(fd, Buffer.alloc(32)).equals(hash.digest())) throw new Error('Package checksum mismatch')
      if (loadProject(dir).capture.storageState) throw new Error('Unexpected login storage')
    })
  } finally { closeSync(fd) }
}
