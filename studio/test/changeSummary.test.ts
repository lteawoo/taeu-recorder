import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeSummary } from '../src/lib/changeSummary.ts'

test('summarizes literal changes without hiding a simultaneous target change', () => {
  const file = 'scenes/a.ts'
  const a = "  async run(s) {\nawait s.type(q, 'mouse', 140)\n}"
  const b = a.replace('mouse','keyboard')
  assert.deepEqual(changeSummary(file, a, b).values, ['mouse', 'keyboard'])
  assert.equal(changeSummary(file, a, b.replace('q,', 'other,')).kind, 'lines')
  assert.equal(changeSummary(file, null, b).kind, 'added')
  assert.equal(changeSummary(file, a, null).kind, 'removed')
  assert.deepEqual(changeSummary('project.yml', 'fps: 30', 'fps: 60').values, ['30', '60'])
})
