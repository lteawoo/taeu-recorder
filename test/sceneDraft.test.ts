import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { startDraft, inspectDraft, applyDraft } from '../src/sceneDraft.ts'

const yaml = 'name: store\ntimeline:\n  - scene: search\n'
function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'ai-scene-'))
  mkdirSync(root + '/scenes')
  writeFileSync(root + '/scenes/search.ts', 'original')
  writeFileSync(root + '/project.yml', yaml)
  return root
}
test('new scene is isolated, cannot change unrelated rows or reuse existing files', async t => {
  const root = setup()
  t.after(() => rmSync(root, { recursive: true }))
  const { id, dir } = startDraft(root, 1)
  writeFileSync(dir + '/project.yml', yaml + '  - scene: search\n')
  assert.throws(() => inspectDraft(root, id))
  writeFileSync(dir + '/scenes/detail.ts', 'draft')
  writeFileSync(dir + '/project.yml', yaml + '  - scene: detail\n')
  assert.equal(inspectDraft(root, id).name, 'detail')
  await assert.rejects(applyDraft(root, id, 'not-a-take'))
  assert.equal(readFileSync(root + '/project.yml', 'utf8'), yaml)
  assert.equal(existsSync(root + '/scenes/detail.ts'), false)
  writeFileSync(dir + '/project.yml', yaml.replace('store', 'other') + '  - scene: detail\n')
  assert.throws(() => inspectDraft(root, id), /OUTSIDE_TARGET/)
})
test('a later edit or a changed source take blocks replacement', t => {
  const root = setup()
  t.after(() => rmSync(root, { recursive: true }))
  const { id, dir } = startDraft(root, 0, 'search')
  writeFileSync(dir + '/scenes/search.ts', 'new')
  assert.equal(inspectDraft(root, id).previous, 'search')
  assert.equal(readFileSync(root + '/scenes/search.ts', 'utf8'), 'original')
  mkdirSync(root + '/.takes/search', { recursive: true })
  writeFileSync(root + '/.takes/search/take.mp4', 'different')
  assert.throws(() => inspectDraft(root, id), /STALE/)
  rmSync(root + '/.takes/search/take.mp4')
  writeFileSync(root + '/project.yml', yaml + '# edit')
  assert.throws(() => inspectDraft(root, id), /STALE/)
})
