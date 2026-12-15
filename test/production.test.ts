import assert from 'node:assert/strict'
import { it } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { review, translated } from '../src/production.ts'
import { isScene, loadProject } from '../src/project.ts'
import { diagnose, retryScene, SceneFailure } from '../src/retry.ts'

it('keeps original text and timing for unlisted strings and separate language outputs', () => {
  const original = loadProject('examples/hello')
  original.translations = { ko: { 'Demo Store': '예제 상점', 'Search for what you need': '검색하세요' } }
  const localized = translated(original, 'ko')
  assert.equal(localized.name, 'hello.ko')
  assert.equal(translated(original), original)
  const first = localized.timeline[0]
  assert.ok(!isScene(first) && first.cover.title === '예제 상점')
  const before = original.timeline.filter(isScene)[0]
  const after = localized.timeline.filter(isScene)[0]
  assert.equal(before.captions[0].text, 'Search for what you need')
  assert.deepEqual(after.captions[0], { ...before.captions[0], text: '검색하세요' })
  assert.deepEqual(after.captions[1], before.captions[1])
  assert.throws(() => translated(original, '../ko'))
})

it('bounds retries and excludes unrelated errors and authentication failures', async () => {
  const reports: number[] = []
  const report = (_: Error, n: number) => reports.push(n)
  let attempts = 0
  const run = async () => {
    attempts++
    throw new SceneFailure('demo', 'run', new Error('Timeout 5ms'), 'failed.png')
  }
  await assert.rejects(retryScene(run, 0, report))
  assert.equal(attempts, 1)
  await assert.rejects(retryScene(run, 2, report))
  assert.equal(attempts, 4)
  assert.deepEqual(reports, [1, 2])
  await assert.rejects(retryScene(run, 3, report))
  await assert.rejects(retryScene(async () => { throw new Error('Timeout') }, 2, report))
  assert.equal(reports.length, 2)
  assert.equal(diagnose('Login timeout').retryable, false)
  assert.equal(diagnose('strict mode violation').retryable, false)
  assert.equal(diagnose('net::ERR_CONNECTION_RESET').retryable, true)
})

it('rejects review before extracting frames when a scene was recorded after rendering', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tvr-review-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const out = join(dir, 'out')
  const take = join(dir, '.takes', 'search')
  mkdirSync(out)
  mkdirSync(take, { recursive: true })
  writeFileSync(join(dir, 'project.yml'), 'name: demo\ntimeline: [{scene: search}]')
  const project = loadProject(dir)
  const video = join(out, 'demo.mp4')
  writeFileSync(video, '')
  const modifiedMs = Math.trunc(statSync(video).mtimeMs)
  writeFileSync(join(out, 'demo.timeline.json'), JSON.stringify({
    version: 1, projectHash: project.projectHash, video: { size: 0, modifiedMs }, duration: 2,
    segments: [{ kind: 'scene', scene: 'search', start: 0, duration: 2, overlap: 0 }],
  }))
  writeFileSync(join(take, 'take.json'), JSON.stringify({ recordedAt: new Date(modifiedMs + 1).toISOString() }))
  await assert.rejects(review(project), /Render the current project before review/)
})
