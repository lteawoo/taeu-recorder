import { it } from 'node:test'
import assert from 'node:assert/strict'
import { createPlan, parseCommand, restorePlan, type Plan } from '../src/agents/taskPlan.ts'
import { createClaudeParser, createCodexParser, createAgyParser } from '../src/agents/protocol.ts'

const a = { id: 'a', title: 'Inspect', kind: 'analyze', status: 'completed' }
const b = { id: 'b', title: 'Record', kind: 'record', scene: 'search', status: 'completed' }
const line = (...rows: unknown[]) => '@tvr-plan ' + JSON.stringify(rows)
function fixture() {
  let value: Plan = { tasks: [] }
  return { plan: createPlan(next => { value = next }), get value() { return value } }
}

it('keeps ordinary text and rejects malformed plans, unsafe file paths and duplicated ids', () => {
  const f = fixture()
  assert.equal(f.plan.text('hello'), 'hello')
  for (const s of ['@tvr-plan {', line(a), line(a, a), line(a, { ...b, scene: '../escape' }),
    line(a, { ...b, kind: 'edit', file: '../x' })]) f.plan.text(s)
  assert.equal(f.value.tasks.length, 0)
  assert.equal(f.plan.text(line(a, b) + '\nhello'), 'hello')
  assert.equal(f.value.tasks[1].status, 'unverified')
})

it('keeps the latest attempt through reorder, failure, delayed results and agent success', async () => {
  const f = fixture()
  f.plan.text(line(a, b))
  const command = { kind: 'record', scene: 'search' } as const
  const late = f.plan.begin(command, '')
  f.plan.begin(command, '')(false, true)
  late(true, true)
  f.plan.text(line(b, a))
  await f.plan.finish('done', async () => false)
  assert.equal(f.value.tasks[0].attempts, 2)
  assert.equal(f.value.tasks[0].status, 'failed')
  assert.equal(f.value.tasks[0].saved, true)
  assert.deepEqual(restorePlan(JSON.parse(JSON.stringify(f.value))), f.value)
})

it('handles missing plans, old artifacts and interrupted sessions', async () => {
  const f = fixture()
  f.plan.begin({ kind: 'render' }, 'Render')(true, false)
  assert.equal(f.value.tasks[0].status, 'unverified')
  f.plan.begin({ kind: 'render' }, 'Render')
  assert.equal(restorePlan(f.value)?.tasks[0].status, 'stopped')
  await f.plan.finish('stopped', async () => false)
  assert.equal(f.value.outcome, 'stopped')
  assert.equal(f.value.tasks[0].status, 'stopped')
})

it('requires evidence for changed files and preserves completed work on additions', async () => {
  const f = fixture()
  f.plan.text(line(a, b))
  f.plan.begin({ kind: 'record', scene: 'search' }, '')(true, true)
  f.plan.text(line(a, { ...b, id: 'c', kind: 'edit', file: 'project.yml' }))
  await f.plan.finish('done', async name => name === 'project.yml')
  assert.deepEqual(f.value.tasks.map(t => t.status), ['completed', 'completed', 'completed'])
})

it('tracks untruncated engine commands and rejects ambiguous shell and foreign project paths', () => {
  const dir = 'C:\\project with spaces'
  assert.deepEqual(parseCommand('/bin/zsh -lc \'tvr record "C:/project with spaces" search --speed 2\'', dir),
    { kind: 'record', scene: 'search' })
  for (const s of ['tvr render ../other', 'echo tvr render .', 'tvr record . x && false', 'tvr render . --translation ko']) {
    assert.equal(parseCommand(s, dir), null)
  }
})

it('exposes start and finish independent of the provider chat log', () => {
  const command = 'tvr record /' + 'x'.repeat(140) + ' search'
  const item = { type: 'command_execution', id: '1', command }
  const step = { step_index: 1, step_type: 'tool', tool_name: 'run_command' }
  for (const [parser, data] of [
    [createClaudeParser(), [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: true }] } }]],
    [createCodexParser(), [{ type: 'item.started', item }, { type: 'item.completed', item: { ...item, exit_code: 1 } }]],
    [createAgyParser(), [{ event: 'step_update', step_update: { ...step, state: 'ACTIVE', tool_info: { args: { CommandLine: command } } } },
      { event: 'step_update', step_update: { ...step, state: 'DONE', tool_info: { is_error: true } } }]],
  ] as const) {
    const starts = new Map<string, string>()
    const ends: boolean[] = []
    parser.onCommand = (id, raw) => starts.set(id, raw)
    parser.onCommandEnd = (_, ok) => ends.push(ok)
    for (const row of data) parser.push(JSON.stringify(row))
    assert.equal(starts.get('1'), command)
    assert.deepEqual(ends, [false])
  }
})

it('checks fresh video and metadata together for both render and scene recording', async () => {
  const { newOutput } = await import('../src/agents/taskEvidence.ts')
  const video = { size: 200, modifiedMs: 100 }
  const metadata = { video, version: 1, duration: 1, segments: [{ kind: 'scene', scene: 'search', start: 0, duration: 1, overlap: 0 }] }
  const files = {
    async fileStamp() { return video },
    async readText(file: string) {
      if (file === '/demo/project.yml') return 'name: hello'
      if (file === '/demo/out/hello.timeline.json') return JSON.stringify(metadata)
      if (file === '/demo/.takes/search/take.json') return JSON.stringify({ recordedAt: new Date(100).toISOString(), duration: 2 })
      throw Error('Missing')
    },
  }
  for (const command of [{ kind: 'record', scene: 'search' }, { kind: 'render' }] as const) {
    assert.equal(await newOutput(files, '/demo', command, 90), true)
    assert.equal(await newOutput(files, '/demo', command, 110), false)
    assert.equal(await newOutput(files, '/other', command, 90), false)
  }
  metadata.video = { ...video, size: 201 }
  assert.equal(await newOutput(files, '/demo', { kind: 'render' }, 90), false)
})

it('does not turn a failed command into success on turn completion or duplicate command events', async () => {
  const { observeCommands } = await import('../src/agents/taskEvidence.ts')
  const parser = createCodexParser()
  const f = fixture()
  const finish = observeCommands(parser, f.plan, '/demo', {
    async fileStamp() { return { modifiedMs: Date.now(), size: 400 } },
    async readText() { return JSON.stringify({ recordedAt: new Date().toISOString(), duration: 2 }) },
  }, () => 'Record')
  const item = { id: 'x', type: 'command_execution', command: 'tvr record . search' }
  parser.push(JSON.stringify({ type: 'item.started', item }))
  parser.push(JSON.stringify({ type: 'item.completed', item: { ...item, exit_code: 1 } }))
  parser.push(JSON.stringify({ type: 'turn.completed' }))
  await finish()
  assert.equal(await f.plan.finish('done', async () => false), false)
  assert.equal(f.value.tasks[0].status, 'failed')
  assert.equal(f.value.tasks[0].attempts, 1)
  assert.equal(f.value.tasks[0].saved, true)
})

it('retains completed work when a refreshed plan resets a step to pending', () => {
  const f = fixture()
  f.plan.text(line(a, b))
  f.plan.text(line(b, { ...a, status: 'pending' }))
  assert.equal(f.value.tasks[1].status, 'completed')
})

it('keeps a reported failed capture even when omitted by the next update', async () => {
  const f = fixture()
  f.plan.text(line(a, { ...b, status: 'failed' }))
  f.plan.text(line(a, { ...a, kind: 'review', id: 'c' }))
  assert.equal(await f.plan.finish('done', async () => false), false)
  assert.equal(f.value.tasks.find(t => t.id === 'b')?.status, 'failed')
})

it('downgrades inconsistent saved recording and render success to unverified', () => {
  for (const task of [b, { ...b, kind: 'render' }]) {
    for (const evidence of [{ attempts: 0, saved: true }, { attempts: 1, saved: false }, {}]) {
      const plan = restorePlan({ outcome: 'done', tasks: [{ ...task, ...evidence }] })
      assert.equal(plan?.tasks[0].status, 'unverified')
    }
  }
})

it('recognizes AGY 1.5.31 run_command parameters through ACTIVE and DONE', async () => {
  const { observeCommands } = await import('../src/agents/taskEvidence.ts')
  const parser = createAgyParser()
  const f = fixture()
  const finish = observeCommands(parser, f.plan, '/demo', {
    async fileStamp() { return { modifiedMs: Date.now(), size: 500 } },
    async readText() { return JSON.stringify({ recordedAt: new Date().toISOString(), duration: 2 }) },
  }, () => 'Record')
  for (const state of ['ACTIVE', 'DONE']) {
    parser.push(JSON.stringify({ event: 'step_update', step_update: {
      step_index: 1, step_type: 'tool', state, tool_name: 'run_command',
      tool_info: { name: 'run_command', parameters: { CommandLine: 'tvr record "/demo" search' }, output: state === 'DONE' ? 'ok' : undefined },
    } }))
  }
  await finish()
  assert.deepEqual(f.value.tasks.map(t => [t.scene, t.attempts, t.status]), [['search', 1, 'completed']])
})

it('checks a file edit while recording and rechecks if the file changed back', async () => {
  const f = fixture()
  f.plan.text(line({ ...a, kind: 'edit', file: 'project.yml' }, { ...b, status: 'pending' }))
  await f.plan.checkEdits(async () => true)
  assert.equal(f.value.tasks[0].status, 'completed')
  await f.plan.finish('done', async () => false)
  assert.equal(f.value.tasks[0].status, 'unverified')
})

it('hands off only pending Mac Codex media jobs and never repeats an attempted capture', () => {
  const plan = createPlan(() => {}, true)
  const shot = { ...b, status: 'pending' }
  plan.text(line(shot))
  assert.deepEqual(plan.jobs(), [{ kind: 'record', scene: 'search' }])
  plan.text(line(a, shot, { ...shot, id: 'c', kind: 'render' }))
  assert.deepEqual(plan.jobs(), [{ kind: 'record', scene: 'search' }, { kind: 'render' }])
  plan.begin({ kind: 'record', scene: 'search' }, 'search')(false, false)
  assert.deepEqual(plan.jobs(), [])
  const ordinary = fixture()
  ordinary.plan.text(line(a, shot))
  assert.deepEqual(ordinary.plan.jobs(), [])
})

it('does not reset a verified edit on the final repeated provider plan', async () => {
  const f = fixture()
  const rows = line({ ...a, kind: 'edit', file: 'project.yml' }, b)
  f.plan.text(rows)
  await f.plan.checkEdits(async () => true)
  f.plan.text(rows)
  assert.equal(f.value.tasks[0].status, 'completed')
})

it('does not replay earlier ACTIVE steps in the aggregate AGY result', async () => {
  const f = fixture()
  const edit = { ...a, kind: 'edit', file: 'project.yml' }
  const first = line({ ...edit, status: 'running' }, { ...b, status: 'pending' })
  const last = line(edit, b)
  f.plan.text(first)
  f.plan.text(last)
  await f.plan.checkEdits(async () => true)
  const aggregate = first + '\nstarting\n' + last + '\ndone'
  assert.equal(f.plan.text(aggregate, true).trim(), 'starting\n\ndone')
  assert.equal(f.value.tasks[0].status, 'completed')
  const fallback = fixture()
  fallback.plan.text(aggregate, true)
  assert.equal(fallback.value.tasks[0].status, 'unverified')
})
