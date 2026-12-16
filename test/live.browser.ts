import { spawn, execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
