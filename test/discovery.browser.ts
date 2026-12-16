import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadProject } from '../src/project.ts'
import { probe } from '../src/probe.ts'
import { lookup } from '../src/siteKnowledge.ts'

test('a failed refresh or login screen cannot supply evidence for the next request', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'refresh-'))
  const server = createServer((req, res) => {
    if (req.url === '/expired') res.statusCode = 401
    res.setHeader('Content-Type', 'text/html')
    res.end(req.url === '/' ? '<button>Orders</button>' : '<input type=password><button>Login</button>')
  })
  t.after(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert(address && typeof address === 'object')
  const site = 'http://127.0.0.1:' + address.port
  writeFileSync(path.join(dir, 'project.yml'), 'name: demo\nsite: ' + site + '\ntimeline: [{scene: orders}]')
  const p = loadProject(dir)
  const options = { save: 'orders', actions: [], headed: false }
  const matches = () => lookup(p, 'orders').matches
  await probe(p, options)
  assert.equal(matches().length, 1)
  const surface = matches()[0].surface
  assert.equal(await probe(p, { ...options, actions: [{ kind: 'click', selector: '!!!' }] }), false)
  assert.equal(matches().length, 0)
  for (const route of ['/expired', '/signin']) {
    await probe(p, { ...options, url: site + route })
    assert.equal(matches().length, 0)
  }
  assert.equal(surface, 'elements')
})
