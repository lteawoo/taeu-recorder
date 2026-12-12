// Run from the project root with Chrome and FFmpeg installed. Only use local example sites.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { ffmpegPath } from '../src/ffmpeg.ts'
import { pack, unpack } from '../src/packages.ts'
import { compare, restore, snapshot } from '../src/snapshots.ts'

const root = mkdtempSync(join(tmpdir(), 'tvr-integration-'))
const cli = (...args) => execFileSync(process.execPath, ['src/cli.ts', ...args], { encoding: 'utf8' })
const text = (path) => readFileSync(path, 'utf8')
try {
  for (const [name, locale, caption] of [['hello', 'ko', '필요한 물건'], ['hello-ko', 'en', 'Search for what']]) {
    const dir = join(root, name)
    for (const entry of ['project.yml', 'scenes', 'site']) cpSync(join('examples', name, entry), join(dir, entry), { recursive: true })
    const file = join(dir, 'project.yml')
    const original = text(file)
    const project = parse(original)
    const id = snapshot(dir, 'manual')
    project.timeline[1].effects = [{ kind: 'spot', x: 25, y: 25, from: 0, to: 0.5 }]
    writeFileSync(file, stringify(project))
    console.log(cli('record', dir, '--speed', '2'))
    const copy = unpack(pack(dir, root), root)
    assert.equal(text(join(copy, 'project.yml')), text(file))
    console.log(cli('render', copy, '--translation', locale, '--cache'))
    const base = join(copy, 'out', name + '.' + locale)
    assert.ok(text(base + '.srt').includes(caption))
    const sheet = JSON.parse(cli('review', copy, '--translation', locale))
    assert.equal(sheet.segments.length, 5)
    assert.ok(existsSync(base + '.review.png'))
    const streams = spawnSync(ffmpegPath(), ['-hide_banner', '-i', base + '.mp4', '-map', '0:a?', '-map', '0:v', '-c', 'copy', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] })
    assert.equal(streams.status, 0)
    assert.match(streams.stderr.toString(), /Video: h264/)
    assert.doesNotMatch(streams.stderr.toString(), /Audio:/)
    const diff = compare(dir, id)
    restore(dir, id, diff.revision, ['project.yml'])
    assert.equal(text(file), original)
    console.log(name, 'record, edit, package, translate, render, review, restore passed')
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}
