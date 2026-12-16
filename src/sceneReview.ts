import { rememberScene } from './siteKnowledge.ts'
import { frameWriter } from './trialFrames.ts'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isScene, loadProject, storeFile, takeDir, type Project } from './project.ts'
import { record } from './record.ts'
import { formatProgressLine } from './progress.ts'

function folder(parent: string, child: string) {
  const dir = path.join(parent, child)
  if (!existsSync(dir)) mkdirSync(dir)
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid review directory')
  return dir
}

function paths(project: Project, scene: string, id: string, discard = false) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^[\w-]+$/.test(scene) || (!discard && !project.timeline.some(item => isScene(item) && item.scene === scene))) {
    throw Error('Invalid review target')
  }
  folder(project.dir, '.takes')
  const reviews = folder(folder(project.dir, '.cache'), 'reviews')
  return { dir: path.join(reviews, id), target: takeDir(project, scene), store: storeFile(project) }
}

async function digest(files: string[]) {
  const hash = createHash('sha256')
  for (const file of files) {
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat) { hash.update('absent;'); continue }
    if (!stat.isFile()) throw Error('Invalid review input')
    hash.update(String(stat.size) + ':')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
  }
  return hash.digest('hex')
}

function version(project: Project, scene: string) {
  return digest(['project.yml', 'session.ts', 'scenes/' + scene + '.ts', '.takes/store.json',
    '.takes/' + scene + '/take.json', '.takes/' + scene + '/take.mp4'].map(file => path.join(project.dir, file)))
}

const files = ['take.mp4', 'take.json', 'store.json']
const fingerprint = (dir: string) => digest(files.map(name => path.join(dir, name)))

export async function previewScene(project: Project, scene: string, id: string, until?: number, expected?: string, live = false) {
  const { dir } = paths(project, scene, id)
  if (until !== undefined && (!Number.isSafeInteger(until) || until < 1)) throw Error('Invalid step')
  const input = await version(project, scene)
  if (expected && createHash('sha256').update(readFileSync(path.join(project.dir, 'scenes', scene + '.ts'))).digest('hex') !== expected) {
    throw Error('Script changed')
  }
  mkdirSync(dir)
  try {
    await record(project, { only: [scene], headed: false, review: { dir, until, onFrame: live ? frameWriter(process.stdout) : undefined },
      onProgress: event => console.log(formatProgressLine(event)) })
    if (input !== await version(project, scene)) throw Error('Review is out of date')
    writeFileSync(path.join(dir, 'review.json'), JSON.stringify({ scene, input, until, output: await fingerprint(dir) }))
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

export async function useReview(project: Project, scene: string, id: string, discard = false) {
  const { dir, target, store } = paths(project, scene, id, discard)
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid review')
  const data = JSON.parse(readFileSync(path.join(dir, 'review.json'), 'utf8'))
  if (data.scene !== scene) throw Error('Wrong scene')
  if (discard) {
    mkdirSync(path.join(dir, 'applying'))
  } else {
    if (data.until !== undefined) throw Error('Partial review')
    const lock = path.join(dir, 'applying')
    mkdirSync(lock)
    try {
      if (data.output !== await fingerprint(dir) || data.input !== await version(project, scene)) throw Error('Review is out of date')
      folder(path.dirname(target), scene)
      const undo: (() => void)[] = []
      const move = (from: string, to: string) => {
        renameSync(from, to)
        undo.unshift(() => renameSync(to, from))
      }
      try {
        for (const name of files) {
          const dest = name === 'store.json' ? store : path.join(target, name)
          if (existsSync(dest)) move(dest, path.join(lock, name))
          move(path.join(dir, name), dest)
        }
      } catch (error) {
        for (const revert of undo) revert()
        throw error
      }
    } catch (error) {
      rmdirSync(lock)
      throw error
    }
    for (const name of ['failed.png', 'failed.yml']) rmSync(path.join(target, name), { force: true })
  }
  if (!discard) rememberScene(project, scene)
  rmSync(dir, { recursive: true, force: true })
}

if (import.meta.main) {
  const [, , action, root, scene, id, step, expected, flag] = process.argv
  const project = loadProject(root)
  if (action === 'preview') await previewScene(project, scene, id, step ? Number(step) : undefined, expected, flag === '--live')
  else if (action === 'adopt' || action === 'discard') await useReview(project, scene, id, action === 'discard')
  else throw Error('Invalid review command')
}
