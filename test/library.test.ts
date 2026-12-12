import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { ranged } from '../src/exportCache.ts'
import { storage } from '../src/library.ts'
import { pack, unpack } from '../src/packages.ts'
import { loadProject } from '../src/project.ts'

it('round-trips projects, omits private state and removes incomplete imports', () => {
  const root = mkdtempSync(join(tmpdir(), 'tvr-library-'))
  try {
    const dir = join(root, 'source')
    cpSync('examples/hello', dir, { recursive: true })
    const write = (name: string, data: string) => {
      mkdirSync(join(dir, name, '..'), { recursive: true })
      writeFileSync(join(dir, name), data)
    }
    write('project.yml', readFileSync(join(dir, 'project.yml'), 'utf8') + '\ncapture: { storageState: assets/login.js }\n')
    write('assets/login.js', 'credential')
    write('assets/logo.png', 'logo')
    write('.takes/search/take.mp4', 'movie')
    write('.takes/search/failed.png', 'credential')
    write('.auth/state.json', 'credential')
    write('.studio/log', 'credential')
    write('.cache/overlays/0123456789abcdef.png', 'cache')
    write('.cache/user', 'user')
    const folder = pack(dir, root)
    const file = join(folder, 'project.tvr')
    const data = readFileSync(file)
    assert.equal(data.includes('credential'), false)
    const copy = unpack(folder, root)
    assert.equal(loadProject(copy).capture.storageState, undefined)
    assert.equal(readFileSync(join(copy, '.takes/search/take.mp4'), 'utf8'), 'movie')
    assert.ok(existsSync(join(copy, 'site/index.html')))
    const template = unpack(pack(dir, root, true), root)
    assert.ok(existsSync(join(template, 'assets/logo.png')))
    assert.ok(!existsSync(join(template, '.takes')))
    const before = readdirSync(root)
    writeFileSync(file, data.subarray(0, -1))
    assert.throws(() => unpack(folder, root), /Incomplete/)
    const tampered = Buffer.from(data)
    tampered[tampered.length - 1] ^= 1
    writeFileSync(file, tampered)
    assert.throws(() => unpack(folder, root), /checksum/)
    data.write('../x/index.html', data.indexOf('site/index.html'))
    writeFileSync(file, data)
    assert.throws(() => unpack(folder, root), /Invalid package entry/)
    assert.deepEqual(readdirSync(root), before)
    assert.equal(storage(dir, true).cache, 4)
    assert.ok(existsSync(join(dir, '.takes/search/take.mp4')))
  } finally {
    rmSync(root, { recursive: true })
  }
})

it('validates one-based inclusive ranges without changing the original', () => {
  const project = loadProject('examples/hello')
  assert.deepEqual(ranged(project, '2-3').timeline, project.timeline.slice(1, 3))
  assert.equal(ranged(project, '1-1').name, 'hello.part-1-1')
  for (const range of ['0-1', '3-1', '1-6', 'x']) assert.throws(() => ranged(project, range))
})
