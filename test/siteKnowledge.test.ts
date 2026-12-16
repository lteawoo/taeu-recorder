import { draftEvidence, startDraft } from '../src/sceneDraft.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadProject } from '../src/project.ts'
import { createHash } from 'node:crypto'
import { observe, lookup, rememberScene } from '../src/siteKnowledge.ts'

test('only matching, unchanged evidence from this site and session is reused', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'site-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  writeFileSync(path.join(dir,'project.yml'), 'name: test\nsite: https://example.test/?token=private\ntimeline: [{scene: search}]')
  const p = loadProject(dir)
  const screens = path.join(dir,'.probe/screens')
  const knowledge = path.join(dir,'.probe/knowledge')
  mkdirSync(screens,{recursive:true})
  for (const name of ['purchase-list','other','purchase-list']) {
    writeFileSync(path.join(screens,name+'.yml'), 'private')
    writeFileSync(path.join(screens,name+'.png'), 'capture')
    observe(p,{name, kind:'screen', surface:'elements',actions:['press']})
  }
  assert.equal(lookup(p,'purchase').count,2)
  assert.deepEqual(lookup(p,'purchase').matches.map(m=>m.name),['purchase-list'])
  for (const file of readdirSync(knowledge)) assert.doesNotMatch(readFileSync(path.join(knowledge,file),'utf8'), /private/)
  assert.equal(lookup({...p,site:'https://elsewhere.test'},'purchase').count,0)
  writeFileSync(path.join(screens,'purchase-list.yml'),'new')
  assert.deepEqual(lookup(p,'purchase').matches,[])
  mkdirSync(path.join(dir,'.auth'))
  writeFileSync(path.join(dir,'.auth/state.json'),'{}')
  assert.equal(lookup(p,'other').count,0)
})

test('Korean screen labels select relevant evidence and a replaced capture invalidates it', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'screen-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: https://example.test/\ntimeline: [{scene: main}]')
  const p = loadProject(dir)
  const screens = path.join(dir, '.probe/screens')
  mkdirSync(screens, { recursive: true })
  writeFileSync(path.join(screens, 'purchase.yml'), '- button "발주서 등록"\n- textbox "변경" : private')
  const image = path.join(screens, 'purchase.png')
  writeFileSync(image, 'first')
  observe(p, { name: 'purchase', kind: 'screen', surface: 'elements', actions: ['click'] })
  assert.equal(lookup(p, '발주서를 수정해줘').matches.length, 1)
  assert.equal(lookup(p, 'private').matches.length, 0)
  writeFileSync(image, 'second')
  assert.equal(lookup(p, 'purchase').matches.length, 0)
})


test('a draft receives only relevant verified screen artifacts', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'draft-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: https://example.test/\ntimeline: [{scene: main}]')
  const p = loadProject(dir)
  const screens = path.join(dir, '.probe/screens')
  mkdirSync(screens, { recursive: true })
  for (const name of ['checkout', 'help']) {
    writeFileSync(path.join(screens, name + '.yml'), '- button "Next"')
    writeFileSync(path.join(screens, name + '.png'), 'capture')
    observe(p, { name, kind: 'screen', surface: 'elements', actions: [] })
  }
  const draft = startDraft(dir, 1)
  const data = draftEvidence(dir, draft.id, 'show checkout')
  assert.equal(data.matches.length, 1)
  assert.deepEqual(readdirSync(path.join(draft.dir, '.probe/screens')).sort(), ['checkout.png', 'checkout.yml'])
  assert.equal(existsSync(path.join(draft.dir, '.auth')), false)
})

test('scene evidence requires an intact recording', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'video-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: https://example.test/\ntimeline: [{scene: search}]')
  const p = loadProject(dir)
  const take = path.join(dir, '.takes/search')
  mkdirSync(take, { recursive: true })
  mkdirSync(path.join(dir, 'scenes'))
  const script = 'export default {}'
  writeFileSync(path.join(dir, 'scenes/search.ts'), script)
  const video = path.join(take, 'take.mp4')
  writeFileSync(video, 'recorded')
  writeFileSync(path.join(take, 'take.json'), JSON.stringify({ scriptHash: createHash('sha256').update(script).digest('hex') }))
  rememberScene(p, 'search')
  assert.equal(lookup(p, 'search').count, 1)
  writeFileSync(video, '')
  assert.equal(lookup(p, 'search').count, 0)
})
