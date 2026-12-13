import assert from 'node:assert/strict'
import { it } from 'node:test'
import { frameInstruction, frameShape, videoBounds } from '../src/lib/frameTarget.ts'

it('fits the source frame inside portrait and landscape players without including margins', () => {
  assert.deepEqual(videoBounds({ width: 800, height: 600 }, 1920, 1080), { left: 0, top: 75, width: 800, height: 450 })
  assert.deepEqual(videoBounds({ width: 800, height: 640 }, 1080, 1920), { left: 220, top: 0, width: 360, height: 640 })
})

it('expresses a reversed drag relative to the source, with the proposed take time', () => {
  const shape = frameShape({ x: 0.7, y: 0.8 }, { x: 0.1, y: 0.25 })
  const instruction = frameInstruction({ source: 'proposed', seconds: 4.251, shape })
  assert.ok(instruction.includes('proposed take at source time 4.251 seconds'))
  assert.ok(instruction.includes('area from the top left of the video frame: x=10.00%, y=25.00%, width=60.00%, height=55.00%'))
})

it('keeps edge clicks as single points on the recorded take', () => {
  const point = { x: 0, y: 1 }
  const instruction = frameInstruction({ source: 'recorded', seconds: 0, shape: frameShape(point, point) })
  assert.ok(instruction.includes('recorded take at source time 0.000 seconds'))
  assert.ok(instruction.includes('point from the top left of the video frame: x=0.00%, y=100.00%.'))
  assert.ok(!instruction.includes('width='))
})
