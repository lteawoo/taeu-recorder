import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatElapsed, parseProgressLine } from '../src/run/progress.ts'

describe('studio engine progress parser', () => {
  it('parses record, overlay, and encode @progress lines', () => {
    assert.deepEqual(parseProgressLine('@progress {"stage":"record","current":1,"total":3,"scene":"search"}'), {
      stage: 'record',
      current: 1,
      total: 3,
      scene: 'search',
    })
    assert.deepEqual(parseProgressLine('@progress {"stage":"overlay","current":2,"total":5}'), {
      stage: 'overlay',
      current: 2,
      total: 5,
    })
    assert.deepEqual(parseProgressLine('@progress {"stage":"encode","percent":64.4}'), {
      stage: 'encode',
      percent: 64,
    })
    assert.deepEqual(parseProgressLine('@progress {"stage":"gif","percent":82.7}'), {
      stage: 'gif',
      percent: 83,
    })
    assert.equal(parseProgressLine('● search'), null)
    assert.equal(parseProgressLine('@progress invalid-json'), null)
  })

  it('formats elapsed seconds as MM:SS', () => {
    assert.equal(formatElapsed(0), '00:00')
    assert.equal(formatElapsed(9), '00:09')
    assert.equal(formatElapsed(75), '01:15')
  })
})
