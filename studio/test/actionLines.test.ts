import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actionSetting, changeSetting, moveStep, actionLines, changeAction, arrange, addStep } from '../src/lib/actionLines.ts'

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

test('edit zoom, delay and wait literals without altering options or embedded numbers', () => {
  const zoom = code.replace('s.wait(700)', 's.zoom(q, 1.7, { spot: q, ms: 700 })')
  assert.equal(changeSetting(zoom, actionLines(zoom)[0], 2), zoom.replace('1.7', '2'))
  const simple = zoom.replace('q, 1.7, { spot: q, ms: 700 }', 'q')
  assert.equal(changeSetting(simple, actionLines(simple)[0], 2), simple.replace('zoom(q)', 'zoom(q, 2)'))
  const typed = code.replace('마우스', '140, 140')
  assert.equal(changeSetting(typed, actionLines(typed)[1], 0), typed.replace('140)', '0)'))
  const short = code.replace(', 140)', ')')
  assert.equal(changeSetting(short, actionLines(short)[1], 140), code)
  assert.equal(changeSetting(code, actionLines(code)[0], 0), code.replace('700', '0'))
  for (const arg of ['scale', '1 + 2', 'n()', '1.7 * k']) {
    assert.equal(actionSetting(actionLines(zoom.replace('1.7', arg))[0]), undefined)
  }
  for (const n of [-1, NaN, 1.2]) assert.equal(changeSetting(code, actionLines(code)[0], n), code)
})
