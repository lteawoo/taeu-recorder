import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import { annotation, brandHtml, effectFilters, type Effect, region } from '../src/effects.ts'
import { loadProject } from '../src/project.ts'

const size = { width: 640, height: 360 }
const patch: Effect = { kind: 'mosaic', x: 99, y: 100, from: 1, to: 2 }
it('bounds patches, applies them before camera motion, and escapes overlay content', () => {
  const box = region(patch, size)
  assert.equal(box.x + box.width, 640)
  assert.equal(box.y + box.height, 360)
  const graph = effectFilters([{ ...patch, kind: 'zoom', endX: 0 }, patch], size, 0)
  assert.ok(graph.indexOf('pixelize') < graph.indexOf('crop=iw'))
  assert.match(graph, /gte\(t,1\)\*lt\(t,2\)/)
  assert.equal(effectFilters([], size, 0), '')
  assert.match(brandHtml({ name: '<brand>', color: '#123456' }), /&lt;brand&gt;/)
  assert.match(annotation({ ...patch, kind: 'callout', text: '<img>' }, { ...size, x: 0, y: 0 }), /&lt;img&gt;/)
})

it('rejects invalid intervals and unsafe brand colors during load', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fx-'))
  try {
    const load = (e: Effect, color = '#123456') => {
      writeFileSync(join(dir, 'project.yml'), JSON.stringify({
        name: 'demo', brand: { name: 'brand', color }, portrait: true, timeline: [{ scene: 'one', effects: [e] }],
      }))
      return loadProject(dir)
    }
    assert.equal(load(patch).portrait, true)
    assert.throws(() => load({ ...patch, from: 3 }))
    assert.throws(() => load({ ...patch, x: -5 }))
    assert.throws(() => load(patch, 'red;font:bold'))
  } finally {
    rmSync(dir, { recursive: true })
  }
})
