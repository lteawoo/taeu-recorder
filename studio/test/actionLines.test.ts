import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveStep, actionLines, changeAction, arrange, addStep } from '../src/lib/actionLines.ts'

const code = "export default {\r\n  async run(s) {\r\n    await s.wait(700)\r\n    await s.type(q, '마우스', 140)\r\n  },\r\n}"
test('edits only the literal and preserves escaped input, spacing and line endings', () => {
  const [wait, type] = actionLines(code)
  assert.equal(changeAction(code, wait, '500'), code.replace('700', '500'))
  assert.equal(changeAction(code, wait, '-1'), code)
  const value = 'A "quote" \\'
  const changed = changeAction(code, type, value)
  assert.equal(changed, code.replace("'마우스'", JSON.stringify(value)))
  assert.equal(actionLines(changed)[1].field?.value, value)
})
test('complex scene logic stays in source view', () => {
  assert.deepEqual(actionLines(code.replace('await s.wait(700)', 'if (ok) await s.wait(700)')), [])
})

test('step buttons reorder adjacent actions and preserve setup statements', () => {
  const more = arrange(code, 1, 'wait')
  assert.equal(actionLines(more).length, 3)
  assert.equal(arrange(more, 2, 'delete'), code)
  assert.equal(arrange(arrange(code, 0, 'down'), 1, 'up'), code)
  const dependency = code.replace('    await s.type', "    const q = s.page.locator('#q')\n    await s.type")
  assert.equal(arrange(dependency, 1, 'up'), dependency)
})

test('action insertions require a declared target and do not take arbitrary expressions', () => {
  const target = code.replace('    await s.type', "    const q = s.page.locator('#q')\n    await s.type")
  assert.equal(actionLines(addStep(target, 'click', 'q')).at(-1)?.kind, 'click')
  assert.equal(addStep(target, 'click', 'other'), target)
})

test('move a block across consecutive steps only and keep line endings', () => {
  const three = arrange(code, 1, 'wait')
  const moved = moveStep(three, 0, 2)
  assert.deepEqual(actionLines(moved).map(s => s.kind), ['type', 'wait', 'wait'])
  assert.equal(moveStep(moved, 2, 0), three)
  for (const boundary of ['', '// keep this here', "const q = s.page.locator('q')"]) {
    const separated = three.replace('    await s.type', boundary + '\r\n    await s.type')
    assert.equal(moveStep(separated, 0, 2), separated)
    assert.equal(moveStep(separated, 2, 0), separated)
  }
  assert.equal(moveStep(three, 1, -1), three)
})
