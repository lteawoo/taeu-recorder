import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ffmpeg } from './ffmpeg.ts'
import type { Project } from './project.ts'

export function ranged(project: Project, range?: string): Project {
  if (!range) return project
  const match = /^(\d+)-(\d+)$/.exec(range)
  const first = Number(match?.[1])
  const last = Number(match?.[2])
  if (!(first >= 1 && last >= first && last <= project.timeline.length)) throw new Error('Expected timeline range 1-N')
  return { ...project, name: project.name + '.part-' + first + '-' + last, timeline: project.timeline.slice(first - 1, last) }
}

async function digest(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

export interface Boundary { input: number; graph: number; count: number }

// Materialize each independent filter chain before joining it with its neighbors.
export async function cacheSegments(project: Project, inputs: string[], graph: string[], offsets: Boundary[]) {
  const dir = path.join(project.dir, '.cache', 'segments')
  mkdirSync(dir, { recursive: true })
  const hashes = new Map<string, string>()
  const files: string[] = []
  let hits = 0
  for (const [i, start] of offsets.entries()) {
    const end = offsets[i + 1]
    const args = inputs.slice(start.input, end?.input)
    const normalized = [...args]
    for (const [index, arg] of args.entries()) {
      if (args[index - 1] !== '-i') continue
      if (!hashes.has(arg)) hashes.set(arg, await digest(arg))
      normalized[index] = hashes.get(arg)!
    }
    const filters = graph.slice(start.graph, end?.graph).join(';\n')
      .replace(/\[(\d+):v\]/g, (_, n) => '[' + (Number(n) - start.count) + ':v]')
    const key = createHash('sha256').update(JSON.stringify(['ffv1-v1', project.fps, normalized, filters])).digest('hex')
    const file = path.join(dir, key + '.nut')
    const checksum = file + '.sha256'
    if (existsSync(file) && existsSync(checksum) && lstatSync(file).isFile() && lstatSync(checksum).isFile() &&
        readFileSync(checksum, 'utf8') === await digest(file)) {
      hits++
    } else {
      const temp = path.join(dir, randomUUID())
      try {
        writeFileSync(temp + '.txt', filters)
        await ffmpeg([...args, '-filter_complex_script', temp + '.txt', '-map', '[s' + i + ']', '-an', '-fps_mode', 'passthrough', '-c:v', 'ffv1', '-pix_fmt', 'yuv420p', temp + '.nut'])
        writeFileSync(temp + '.sha256', await digest(temp + '.nut'))
        renameSync(temp + '.nut', file)
        renameSync(temp + '.sha256', checksum)
      } finally {
        for (const ext of ['.txt', '.nut', '.sha256']) rmSync(temp + ext, { force: true })
      }
    }
    files.push(file)
  }
  inputs.length = graph.length = 0
  for (const [i, file] of files.entries()) {
    inputs.push('-threads', '2', '-i', file)
    graph.push(`[${i}:v]fps=${project.fps},setsar=1[s${i}]`)
  }
  console.log(`Cache: ${hits}/${files.length}`)
}
