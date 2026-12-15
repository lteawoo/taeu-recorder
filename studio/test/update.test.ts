import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installUpdate, type Stage } from '../src/lib/update.ts'

function simulate(idle: boolean[], failure?: string) {
  const events: string[] = []
  const action = (name: string) => {
    events.push(name)
    if (failure === name) throw Error(name)
  }
  return installUpdate({
    async download(progress) {
      action('download')
      progress?.({ event: 'Started', data: { contentLength: 8 } })
      progress?.({ event: 'Progress', data: { chunkLength: 2 } })
      progress?.({ event: 'Progress', data: { chunkLength: 6 } })
    },
    async install(options) {
      assert.equal(options?.restartAfterInstall, true)
      action('install')
    },
  }, async () => idle.shift() === true, async () => action('relaunch'),
  (stage: Stage, percent) => events.push(percent === undefined ? stage : String(percent))).then(() => events)
}

test('signed updates report cumulative progress before install and restart', async () => {
  assert.deepEqual(await simulate([true, true]), ['downloading', 'download', '25', '100', 'installing', 'install', 'relaunch'])
})

test('active work or an edit made during download blocks install and restart', async () => {
  assert.deepEqual(await simulate([false]), ['blocked'])
  assert.deepEqual(await simulate([true, false]), ['downloading', 'download', '25', '100', 'blocked'])
})

test('download verification and install failures never restart', async () => {
  assert.deepEqual(await simulate([true, true], 'download'), ['downloading', 'download', 'failed'])
  assert.deepEqual((await simulate([true, true], 'install')).slice(-2), ['install', 'failed'])
  assert.deepEqual((await simulate([true, true], 'relaunch')).slice(-2), ['relaunch', 'restart'])
})
