import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { draftReviewState, resolvePreviewMode, roundTenths, sortedTakeMarks } from '../src/lib/preview.ts'

describe('preview helpers', () => {
  it('rounds playback seconds cleanly to 0.1s and guards non-finite or negative values', () => {
    assert.equal(roundTenths(0), 0)
    assert.equal(roundTenths(-1.4), 0)
    assert.equal(roundTenths(Number.NaN), 0)
    assert.equal(roundTenths(3.44), 3.4)
    assert.equal(roundTenths(3.46), 3.5)
  })

  it('returns to scene editing when requested take or failure mode is unavailable', () => {
    assert.equal(resolvePreviewMode('take', true, false), 'take')
    assert.equal(resolvePreviewMode('take', false, true), 'scene')
    assert.equal(resolvePreviewMode('failure', false, true), 'failure')
    assert.equal(resolvePreviewMode('failure', true, false), 'scene')
    assert.equal(resolvePreviewMode('final', true, true), 'final')
  })

  it('orders take marks chronologically between start and end and clamps to duration', () => {
    const points = sortedTakeMarks(8.5, { late: 12, mid: 4.2, early: 1.5, bad: Number.NaN })
    assert.deepEqual(points, [
      { name: 'start', time: 0, kind: 'start' },
      { name: 'early', time: 1.5, kind: 'mark' },
      { name: 'mid', time: 4.2, kind: 'mark' },
      { name: 'late', time: 8.5, kind: 'mark' },
      { name: 'end', time: 8.5, kind: 'end' },
    ])
  })
})

describe('AI conversation approval', () => {
  it('only offers approval for a complete proposed take', () => {
    assert.equal(draftReviewState(undefined).canApply, false)
    assert.equal(draftReviewState({ id: 'a', until: 3 }).canApply, false)
    assert.deepEqual(draftReviewState({ id: 'a' }, 'a'), { original: true, canApply: false })
    assert.deepEqual(draftReviewState({ id: 'b' }, 'a'), { original: false, canApply: true })
  })
})
