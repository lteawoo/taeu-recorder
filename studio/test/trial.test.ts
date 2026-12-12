import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trialStream } from '../src/run/trial.ts'

test('a trial keeps only its latest frame across tab switches and starts a fresh stream for the next run', () => {
  const trial = trialStream()
  const frames: string[] = []
  const leave = trial.subscribe(() => frames.push(trial.snapshot()))
  assert.equal(trial.read('@frame 0 ./9j/AAAA'), true)
  leave()
  assert.equal(trial.read('@step 4'), false)
  assert.equal(trial.read('@frame 0 ./9j/BBBB'), true)
  assert.deepEqual(frames, ['data:image/jpeg;base64,/9j/AAAA'])
  assert.equal(trial.snapshot(), 'data:image/jpeg;base64,/9j/BBBB')
  assert.equal(trialStream().snapshot(), '')
})
