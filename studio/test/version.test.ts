import assert from 'node:assert/strict'
import { it } from 'node:test'
import { compareVersions } from '../src/lib/version.ts'

it('offers the stable release to previous versions only', () => {
  for (const version of ['v0.6.1', '0.9.0', '0.10.0', '0.11.0']) assert.ok(compareVersions('1.0.0', version) > 0)
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0)
  assert.ok(compareVersions('1.0.0', '1.0.1') < 0)
})
