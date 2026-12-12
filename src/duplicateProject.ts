import { cpSync, existsSync, lstatSync, mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'

const source = path.resolve(process.argv[2])
if (!lstatSync(path.join(source, 'project.yml')).isFile()) throw new Error('Missing project.yml')
const target = mkdtempSync(source + '-copy-')
try {
  for (const name of ['project.yml', 'scenes', 'site', 'assets', 'package.json', 'package-lock.json', '.gitignore', '.takes']) {
    const file = path.join(source, name)
    if (!existsSync(file)) continue
    cpSync(file, path.join(target, name), {
      recursive: true,
      filter: (entry) => {
        const stat = lstatSync(entry)
        if (stat.isSymbolicLink()) return false
        if (entry === file) return true
        if (name === '.takes') return stat.isDirectory() || ['take.json', 'take.mp4'].includes(path.basename(entry))
        return !path.basename(entry).startsWith('.') && path.basename(entry) !== 'node_modules'
      },
    })
  }
  console.log(JSON.stringify(target))
} catch (error) {
  rmSync(target, { recursive: true, force: true })
  throw error
}
