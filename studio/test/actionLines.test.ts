import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sceneTargets, actionSetting, changeSetting, moveStep, actionLines, changeAction, arrange, addStep } from '../src/lib/actionLines.ts'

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
test('complex statements appear as code blocks alongside editable actions', () => {
  const mixed = code.replace('await s.wait(700)', 'if (ok) await s.wait(700)')
  const steps = actionLines(mixed)
  assert.deepEqual(steps.map(s => s.kind), ['code', 'type'])
  assert.equal(steps[0].step, undefined)
  assert.equal(steps[1].step, undefined)
  assert.equal(arrange(mixed, 0, 'delete'), mixed)
  assert.equal(moveStep(mixed, 1, 0), mixed)
})

test('supports scrollTo, page aliases, playwright waits and multiline control blocks', () => {
  const real = [
    'export default {',
    '  async run(s) {',
    '    const page = s.page',
    '    const name = page.getByRole("textbox", { name: "이름" })',
    '    await s.scrollTo(name)',
    '    await s.zoom(name, 1.5, { spot: name })',
    '    await page.getByRole("status").waitFor()',
    '    await s.type(name, "테스트", 90)',
    '    if (save) {',
    '      await s.click(name)',
    '    }',
    '    await s.wait(600)',
    '  },',
    '}',
  ].join('\n')
  const steps = actionLines(real)
  assert.deepEqual(steps.map(s => s.kind), ['scrollTo', 'zoom', 'code', 'type', 'code', 'wait'])
  assert.deepEqual(steps.map(s => s.step), [1, 2, undefined, 3, undefined, undefined])
  assert.equal(steps[4].endLine, 10)
  assert.equal(steps[3].field?.value, '테스트')
  assert.equal(actionLines(addStep(real, 'click', 'name')).at(-1)?.kind, 'click')
  assert.equal(moveStep(real, 1, 3), real)
})

test('returns empty when run has no stage actions', () => {
  const onlyCode = 'export default {\n  async run(s) {\n    await s.page.reload()\n  },\n}'
  assert.deepEqual(actionLines(onlyCode), [])
})

test('resolves human-readable target labels, code block summaries, and top-level string constants', () => {
  const withConst = [
    "const RULE_NAME = '관계사 알림'",
    "const TIMING = '날인 완료'",
    'export default {',
    '  async run(s) {',
    '    const page = s.page',
    "    const timing = page.getByRole('combobox', { name: /시점/ })",
    "    const name = page.getByPlaceholder('규칙 이름')",
    '    await timing.selectOption({ label: TIMING })',
    '    await s.type(name, RULE_NAME, 90)',
    "    await page.keyboard.press('Control+A')",
    '  },',
    '}',
  ].join('\n')
  const [select, typed, key] = actionLines(withConst)
  assert.equal(select.codeKind, 'selectOption')
  assert.equal(select.label, '시점 → 날인 완료')
  assert.equal(typed.label, '규칙 이름')
  assert.equal(typed.field?.value, '관계사 알림')
  assert.equal(actionSetting(typed)?.value, 90)
  assert.equal(changeAction(withConst, typed, '새 알림'), withConst.replace("'관계사 알림'", '"새 알림"'))
  assert.equal(key.codeKind, 'keyPress')
  assert.equal(key.label, 'Control+A')
})

test('ignores JSDoc and block comments outside and inside run()', () => {
  const commented = '/** helper */\n' + code.replace('    await s.wait(700)', '    /* note */\n    await s.wait(700)')
  assert.deepEqual(actionLines(commented).map(s => s.kind), ['wait', 'type'])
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

const scoped = [
  "const term = 'outer'",
  'export default {',
  '  async run(s) {',
  "    const q = s.page.locator('#q')",
  '    await s.type(q, term)',
  '    if (ready) {',
  "      const term = 'inner'",
  "      const card = s.page.locator('.card')",
  '      await s.click(card)',
  '    }',
  '  },',
  '}',
].join('\n')

test('editing a referenced string follows the visible declaration only', () => {
  const edit = (src: string) => changeAction(src, actionLines(src).find(s => s.kind === 'type')!, 'changed')
  assert.equal(edit(scoped), scoped.replace("'outer'", '"changed"'))
  const local = scoped.replace('    await s.type', "    const term = 'local'\n    await s.type")
  assert.equal(edit(local), local.replace("'local'", '"changed"'))
  for (const decl of ['const term = getValue()', 'let term = "dynamic"', 'const { term } = fields']) {
    const dynamic = local.replace("const term = 'local'", decl)
    assert.equal(edit(dynamic), dynamic)
  }
  const hidden = scoped.replace("const term = 'outer'", "/*\nconst term = 'comment'\n*/")
  assert.equal(edit(hidden), hidden)
})

test('new actions only use targets available at the insertion point in run', () => {
  const src = scoped.replace('  async run(s)', "  async prepare() {\n    const other = page.locator('#other')\n  },\n  async run(s)")
  assert.deepEqual(sceneTargets(src), ['q'])
  assert.equal(addStep(src, 'click', 'card'), src)
  assert.equal(addStep(src, 'click', 'other'), src)
  assert.match(addStep(src, 'click', 'q'), /await s\.click\(q\)/)
})

test('hidden waits carry structured state without translated text in labels', () => {
  const wait = actionLines(scoped.replace('    await s.type', "    await q.waitFor({ state: 'hidden' })\n    await s.type"))[0]
  assert.equal(wait.codeKind, 'waitFor')
  assert.equal(wait.hidden, true)
  assert.equal(wait.label, 'q')
})
