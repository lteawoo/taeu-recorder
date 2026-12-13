import assert from 'node:assert/strict'
import { test } from 'node:test'
import { editStep, travel, type ActionHistory } from '../src/lib/actionHistory.ts'

test('typing groups undo together, redoing restores the edit and a new action replaces redo', () => {
  const base: ActionHistory = { draft: 'a', past: [], future: [] }
  const text = editStep(editStep(base, 'ab', 'type'), 'abc', 'type')
  const moved = editStep(text, 'cab')
  const back = travel(moved, false)
  assert.equal(back.draft, 'abc')
  assert.equal(travel(back, false).draft, 'a')
  assert.equal(travel(back, true).draft, 'cab')
  assert.equal(travel(editStep(back, 'd'), true).draft, 'd')
  assert.equal(travel(base, false), base)
})
