import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadProject } from '../src/project.ts'
import { observe, lookup } from '../src/siteKnowledge.ts'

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
