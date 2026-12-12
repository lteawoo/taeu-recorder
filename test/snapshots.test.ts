import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { compare, restore, snapshot } from '../src/snapshots.ts'

it('restores only selected changes, backs up new files, and rejects stale and untrusted paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snapshot-'))
  const write = (name: string, text: string) => writeFileSync(join(dir, name), text)
  try {
    mkdirSync(join(dir, 'scenes'))
    mkdirSync(join(dir, '.auth'))
    write('.auth/state.json', 'private')
    write('project.yml', 'name: original')
    write('scenes/a.ts', 'original')
    const id = snapshot(dir, 'agent')
    assert.ok(!readFileSync(join(dir, '.studio', 'snapshots', id + '.json'), 'utf8').includes('private'))
    write('project.yml', 'name: edited')
    write('scenes/b.ts', 'new')
    rmSync(join(dir, 'scenes/a.ts'))
    const diff = compare(dir, id)
    assert.deepEqual(diff.changes.map(({ name }) => name), ['project.yml', 'scenes/a.ts', 'scenes/b.ts'])
    const backup = restore(dir, id, diff.revision, ['scenes/a.ts', 'scenes/b.ts'])
    assert.deepEqual(compare(dir, id).changes.map(({ name }) => name), ['project.yml'])
    assert.equal(compare(dir, backup).changes[1].before, 'new')
    assert.throws(() => restore(dir, id, diff.revision, ['project.yml']), /out of date/)
    assert.throws(() => compare(dir, '../outside'))
    write('.studio/snapshots/' + id + '.json', JSON.stringify({ 'project.yml': '', '../outside': 'invalid' }))
    assert.throws(() => compare(dir, id), /Invalid snapshot/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
