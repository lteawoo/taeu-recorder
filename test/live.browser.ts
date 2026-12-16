import { ffmpegPath } from '../src/ffmpeg.ts'
import { spawn, execFile, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameReader } from '../src/trialFrames.ts'

test('only the active project streams to the relay and no frame goes to the agent', { timeout: 30000 }, async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'live-'))
  const other = mkdtempSync(path.join(tmpdir(), 'other-'))
  for (const dir of [root, other]) {
    const file = path.join(dir, 'index.html')
    writeFileSync(file, '<button>Search</button>')
    writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: ' + pathToFileURL(file) + '\ntimeline: [{scene: search}]')
  }
  const id = randomUUID()
  const relay = spawn(process.execPath, ['src/live.ts', id, root])
  t.after(() => {
    relay.kill()
    for (const dir of [other, root]) rmSync(dir, { recursive: true, force: true })
  })
  const messages: string[] = []
  const images: string[] = []
  const read = frameReader(src => images.push(src))
  const lines = createInterface({ input: relay.stdout })
  lines.on('line', line => { if (!read(line)) messages.push(line) })
  await once(lines, 'line')
  const run = async (dir: string) => {
    const { stdout } = await promisify(execFile)(process.execPath, ['src/cli.ts', 'probe', dir], {
      env: { ...process.env, TVR_LIVE_ID: id },
    })
    assert.doesNotMatch(stdout, /@frame|@live/)
  }
  await run(other)
  assert.equal(images.length, 0)
  await run(root)
  assert.ok(images.length)
  assert.deepEqual(messages, ['@ready', '@live probe', '@live done'])
  writeFileSync(path.join(root, 'index.html'), '<input type=password><button>Login</button>')
  const count = images.length
  await run(root)
  assert.equal(images.length, count)
})

test('masking an input in the preview leaves every recorded frame intact', { timeout: 30000 }, async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'preview-mask-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(path.join(dir, 'scenes'))
  const file = path.join(dir, 'index.html')
  writeFileSync(file, `<style>body{margin:0}input,div{display:block;width:350px;height:80px;background:#00ff00}</style>
    <input value="example"><div contenteditable>example</div><div contenteditable="plaintext-only">example</div>`)
  writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: ' + pathToFileURL(file) + '\nsize: {width: 640, height: 360}\ntimeline: [{scene: form}]')
  writeFileSync(path.join(dir, 'scenes/form.ts'), `export default {
    async prepare({ page, fileUrl }) { await page.goto(fileUrl('index.html')) },
    async run(s) { await s.wait(1800) }
  }`)
  const { stdout } = await promisify(execFile)(process.execPath, ['src/cli.ts', 'record', dir], {
    env: { ...process.env, TVR_LIVE_ID: 'direct' }, maxBuffer: 4_000_000,
  })
  const images: string[] = []
  stdout.split('\n').forEach(frameReader(src => images.push(src)))
  assert.ok(images.length)
  const shot = path.join(dir, 'preview.jpg')
  writeFileSync(shot, Buffer.from(images.at(-1)!.split(',')[1], 'base64'))
  const pixels = (source: string, y: number) => execFileSync(ffmpegPath(), ['-v', 'error', '-i', source,
    '-vf', `crop=4:4:100:${y},scale=1:1`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  for (const y of [40, 120, 200]) {
    assert.ok(pixels(shot, y).every(channel => Math.abs(channel - 128) < 10), 'mask at ' + y)
  }
  const video = pixels(path.join(dir, '.takes/form/take.mp4'), 40)
  assert.ok(video.length > 0 && video.every((c, i) => i % 3 !== 1 || c > 230))
})
