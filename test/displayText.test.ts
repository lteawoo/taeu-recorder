import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { withDisplayText } from '../src/displayText.ts'

const code = readFileSync('examples/hello-ko/scenes/search.ts', 'utf8')
const change = { before: '타건감 좋은 적축', after: '타건감 좋은 흑축', region: { x: 0.22, y: 0.17, width: 0.18, height: 0.13 } }

test('display edits preserve every existing action including search and add to cart', () => {
  const updated = withDisplayText(code, change)
  assert.equal(updated.replace(/^  displayText: .*\n/m, ''), code)
  assert.ok(updated.includes(change.after))
  const again = withDisplayText(updated, { ...change, before: change.after, after: '갈축' })
  assert.equal(again.match(/displayText:/g)?.length, 1)
  assert.ok(again.includes('갈축'))
})

test('rejects invalid display regions and keeps user text inside a string literal', () => {
  assert.throws(() => withDisplayText(code, { ...change, region: { ...change.region, x: 0.95 } }))
  assert.throws(() => withDisplayText(code, { ...change, after: change.before }))
  assert.throws(() => withDisplayText('export default scene', change))
  const after = '"}, run: () => { throw Error() }, $&'
  const line = withDisplayText(code, { ...change, after }).split('displayText: ')[1].split('\n')[0]
  assert.equal(JSON.parse(line.slice(0, -1))[0].after, after)
})
