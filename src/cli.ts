#!/usr/bin/env node
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { doctor } from './doctor.ts'
import { ranged } from './exportCache.ts'
import { frames } from './frames.ts'
import { login } from './login.ts'
import { msg, setLang } from './messages.ts'
import { parseAction, probe } from './probe.ts'
import { loadProject } from './project.ts'
import { type ProgressReporter, formatProgressLine } from './progress.ts'
import { review, translated } from './production.ts'
import { record } from './record.ts'
import { render } from './render.ts'

const COMMANDS = ['record', 'render', 'make', 'login', 'probe', 'frames', 'review']

export function parseSeconds(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`invalid --at value: "${raw}" (must be seconds, 0 or more)`)
  }
  return value
}

export function parseSpeed(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined
  }
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`invalid --speed value: "${raw}" (must be a positive number)`)
  }
  return value
}

export function parsePositiveInt(flag: string, raw: string | undefined, min: number, max: number): number | undefined {
  if (raw === undefined) {
    return undefined
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`invalid ${flag} value: "${raw}" (must be an integer between ${min} and ${max})`)
  }
  return value
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      range: { type: 'string' },
      cache: { type: 'boolean' },
      retries: { type: 'string' },
      translation: { type: 'string' },
      headed: { type: 'boolean', default: false },
      speed: { type: 'string' },
      do: { type: 'string', multiple: true, default: [] },
      zoom: { type: 'string' },
      save: { type: 'string' },
      at: { type: 'string' },
      gif: { type: 'boolean', default: false },
      'gif-width': { type: 'string' },
      'gif-fps': { type: 'string' },
      json: { type: 'boolean', default: false },
      progress: { type: 'boolean', default: false },
      lang: { type: 'string' },
    },
  })
  setLang(values.lang ?? process.env.TVR_LANG)
  const [command, dir, ...scenes] = positionals
  if (command === 'doctor') {
    const report = await doctor()
    if (values.json) {
      console.log(JSON.stringify(report))
    } else {
      console.log(`node: ${report.node}`)
      console.log(`browser: ${report.browser.ok ? report.browser.name : `${msg('missing')} — ${report.browser.error}`}`)
      console.log(`ffmpeg: ${report.ffmpeg.ok ? report.ffmpeg.path : `${msg('missing')} — ${report.ffmpeg.path}`}`)
    }
    if (!report.browser.ok || !report.ffmpeg.ok) {
      process.exitCode = 1
    }
    return
  }
  if (!command || !dir || !COMMANDS.includes(command)) {
    console.log(msg('usage'))
    process.exitCode = 1
    return
  }
  const speed = parseSpeed(values.speed)
  const at = parseSeconds(values.at)
  const gifWidth = parsePositiveInt('--gif-width', values['gif-width'], 120, 3840)
  const gifFps = parsePositiveInt('--gif-fps', values['gif-fps'], 1, 60)
  const actions = values.do.map(parseAction)
  if (values.save !== undefined && !/^[\w-]+$/.test(values.save)) {
    throw new Error(`invalid --save value: "${values.save}" (letters, digits, _ and - only)`)
  }
  const project = loadProject(dir)
  const retries = parsePositiveInt('--retries', values.retries, 1, 2)
  if ((values.range || values.cache) && command !== 'render') throw new Error('Use --range and --cache with render')
  if (retries && command !== 'record') throw new Error('Use --retries with record only')
  if (values.translation && command !== 'render' && command !== 'review') throw new Error('Use --translation with render or review')
  if (command === 'review') {
    console.log(JSON.stringify(await review(translated(project, values.translation))))
    return
  }
  if (command === 'login') {
    const url = scenes[0] ?? project.site
    if (!url) {
      throw new Error('no url — pass one, or set "site" in project.yml')
    }
    console.log(`✔ ${await login(project, url)}`)
    return
  }
  if (command === 'probe') {
    if (!(await probe(project, { url: scenes[0], actions, zoom: values.zoom, save: values.save, headed: values.headed }))) {
      process.exitCode = 1
    }
    return
  }
  if (command === 'frames') {
    if (!scenes[0]) {
      throw new Error('frames needs a scene name')
    }
    await frames(project, scenes[0], at)
    return
  }
  const onProgress: ProgressReporter | undefined = values.progress ? (event) => console.log(formatProgressLine(event)) : undefined
  if (command !== 'render') {
    await record(project, { only: scenes, retries, headed: values.headed, speed, onProgress })
  }
  if (command !== 'record') {
    const result = await render(ranged(translated(project, values.translation), values.range), { cache: values.cache, gif: values.gif, gifWidth, gifFps, onProgress })
    console.log(`✔ ${result.file}  ${result.seconds.toFixed(1)}s`)
    if (result.gif) {
      console.log(`✔ ${result.gif}`)
    }
  }
}

function canonicalPath(file: string): string {
  try {
    return realpathSync(file)
  } catch {
    return path.resolve(file)
  }
}

export function isCliEntry(argv1: string | undefined, metaUrl: string): boolean {
  return !!argv1 && canonicalPath(argv1) === canonicalPath(fileURLToPath(metaUrl))
}

if (isCliEntry(process.argv[1], import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
