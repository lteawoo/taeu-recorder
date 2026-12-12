import assert from 'node:assert/strict'
import { test } from 'node:test'
import { frameReader, frameWriter } from '../src/trialFrames.ts'

test('preview frames survive the desktop line cap and skip busy or over-frequent updates', () => {
  const lines: string[] = []
  const output = { writableNeedDrain: false, write: (line: string) => lines.push(line.trimEnd()) }
  const send = frameWriter(output)
  const jpeg = Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(150000)])
  send(jpeg, 0)
  const count = lines.length
  assert.ok(count > 2 && lines.every(line => line.length < 65536))
  send(jpeg, 90)
  output.writableNeedDrain = true
  send(jpeg, 190)
  assert.equal(lines.length, count)
  const seen: string[] = []
  const read = frameReader(src => seen.push(src))
  assert.equal(read('@step 1'), false)
  assert.equal(read('@frame invalid'), true)
  lines.filter((_, i) => i !== 1).forEach(read)
  assert.equal(seen.length, 0)
  lines.forEach(read)
  assert.deepEqual(seen, ['data:image/jpeg;base64,' + jpeg.toString('base64')])
})
