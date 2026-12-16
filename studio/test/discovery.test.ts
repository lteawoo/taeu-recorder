import { it } from 'node:test'
import assert from 'node:assert/strict'
import { parseFinding, requestContext } from '../src/agents/discovery.ts'

it('keeps camera and screen observations separate from verified input', () => {
  const value = parseFinding('```json\n{"view":"visible","hints":["keyboard"]}\n```')
  assert.deepEqual(value, {view:'visible', hints:['keyboard']})
  assert.equal(parseFinding('done'), null)
  const text = requestContext({count: 1, matches:[{ name:'search', kind:'screen', actions:['click'], at:1, surface:'mixed' }]})
  assert.match(text, /screens\/search\.yml/)
  assert.doesNotMatch(text, /initial\/start/)
})
