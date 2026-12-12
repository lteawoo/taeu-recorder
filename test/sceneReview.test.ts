import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Scene, Stage } from '../src/index.ts'
import { runSteps } from '../src/record.ts'

test('prefix recording stops after the requested action, including synchronous marks', async () => {
  const seen: string[] = []
  const stage = {
    async wait() { seen.push('wait') },
    mark() { seen.push('mark') },
    async zoomOut() { seen.push('zoom') },
  } as unknown as Stage
  const scene: Scene = { async run(s) { await s.wait(25); s.mark('test'); await s.zoomOut() } }
  await runSteps(scene, stage, 1)
  await runSteps(scene, stage, 2)
  await runSteps(scene, stage)
  assert.deepEqual(seen, ['wait', 'wait', 'mark', 'wait', 'mark', 'zoom'])
  await assert.rejects(runSteps(scene, stage, 5), /Step unavailable/)
})
