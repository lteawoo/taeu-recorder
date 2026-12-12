import { lstatSync, readdirSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { pack, unpack } from './packages.ts'

export function storage(dir: string, clear = false) {
  const bytes = (relative: string): number => {
    const file = path.join(dir, relative)
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat || stat.isSymbolicLink()) return 0
    if (stat.isDirectory()) return readdirSync(file).reduce((n, name) => n + bytes(relative + '/' + name), 0)
    if (!stat.isFile()) return 0
    if (clear && /^\.cache\/(overlays\/[a-f0-9]{16}\.png|segments\/[a-f0-9]{64}\.nut(\.sha256)?|render-graph\.txt)$/.test(relative)) {
      unlinkSync(file)
      return 0
    }
    return stat.size
  }
  return { takes: bytes('.takes'), output: bytes('out'), cache: bytes('.cache'), studio: bytes('.studio') }
}

if (import.meta.main) {
  const [, , action, dir, parent] = process.argv
  const execute = () => {
    switch (action) {
      case 'pack': case 'template': return pack(dir, parent, action === 'template')
      case 'import': return unpack(dir, parent)
      case 'storage': case 'clear': return storage(dir, action === 'clear')
      default: throw new Error('Unknown library action')
    }
  }
  try { console.log(JSON.stringify(execute())) } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
