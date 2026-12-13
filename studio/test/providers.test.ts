import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  type ProtocolCommandInput,
  buildAgyCommand,
  buildClaudeCommand,
  buildCodexCommand,
  createAgyParser,
  createClaudeParser,
  createCodexParser,
  parseAgyAuth,
  parseAgyModels,
  parseClaudeAuth,
  parseCodexAuth,
  parseCodexModels,
} from '../src/agents/protocol.ts'

const baseInput: ProtocolCommandInput = {
  mode: 'edit',
  access: 'files',
  prompt: 'Update captions',
  systemPrompt: 'SYSTEM RULES',
  engineCommand: 'tvr',
  model: 'sonnet',
  effort: DEFAULT_EFFORT,
  projectDir: '/projects/demo',
  engineRoot: '/repo',
  sessionId: null,
}

describe('claude-code protocol', () => {
  it('builds suggest, files, run, resume, and effort commands', () => {
    const suggest = buildClaudeCommand({ ...baseInput, mode: 'suggest', prompt: '-shorten' })
    assert.equal(suggest.program, 'claude')
    assert.ok(suggest.args.includes('--tools'))
    assert.ok(suggest.args.includes('--strict-mcp-config'))
    assert.deepEqual(suggest.args.slice(-2), ['--', '-shorten'])

    const run = buildClaudeCommand({ ...baseInput, access: 'run', effort: 'high', sessionId: 'sess-1' })
    assert.ok(run.args.includes('--resume'))
    assert.ok(run.args.includes('sess-1'))
    assert.ok(run.args.includes('--allowedTools'))
    assert.ok(run.args.includes('Bash(tvr:*)'))
    assert.ok(run.args.includes('--effort'))
    assert.ok(run.args.includes('high'))
  })

  it('parses init, text, tool_use, tool_result error, and result events', () => {
    const parser = createClaudeParser((model) => `start:${model}`)
    assert.deepEqual(parser.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: 's-123', model: 'sonnet' })), [{ kind: 'info', text: 'start:sonnet' }])
    assert.equal(parser.sessionId(), 's-123')

    const assistant = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'Working on it' },
            { type: 'tool_use', name: 'Edit', input: { file_path: 'project.yml' } },
          ],
        },
      }),
    )
    assert.deepEqual(assistant, [
      { kind: 'text', text: 'Working on it' },
      { kind: 'tool', name: 'Edit', summary: 'project.yml' },
    ])

    const toolErr = parser.push(
      JSON.stringify({
        type: 'user',
        message: { content: [{ type: 'tool_result', is_error: true, content: 'permission denied' }] },
      }),
    )
    assert.deepEqual(toolErr, [{ kind: 'error', text: 'permission denied' }])

    const result = parser.push(JSON.stringify({ type: 'result', is_error: false, result: 'Done', duration_ms: 2500, total_cost_usd: 0.012, num_turns: 2 }))
    assert.deepEqual(result, [{ kind: 'result', ok: true, text: 'Done', seconds: 2.5, costUsd: 0.012, turns: 2 }])

    assert.deepEqual(parser.push('plain stderr line'), [{ kind: 'raw', text: 'plain stderr line' }])
  })

  it('parses agy login --status output', () => {
    assert.deepEqual(
      parseAgyAuth({ code: 0, lines: ['Signed in as someone@example.com (Google Cloud / Enterprise, project: demo, tier: standard).'] }),
      { loggedIn: true, detail: 'Google Cloud / Enterprise' },
    )
    assert.deepEqual(parseAgyAuth({ code: 0, lines: ['Signed in as someone@example.com.'] }), { loggedIn: true, detail: undefined })
    assert.deepEqual(
      parseAgyAuth({ code: 0, lines: ['A new version is available.', 'Signed in as someone@example.com (Google OAuth).'] }),
      { loggedIn: true, detail: 'Google OAuth' },
    )
    assert.deepEqual(parseAgyAuth({ code: 0, lines: ['Something else'] }), { loggedIn: false })
    assert.deepEqual(parseAgyAuth({ code: 1, lines: ["Error: not signed in; run 'agy.exe login' to sign in"] }), { loggedIn: false })
  })

  it('parses claude auth status output', () => {
    assert.deepEqual(parseClaudeAuth({ code: 0, lines: ['{"loggedIn":true,"subscriptionType":"max"}'] }), { loggedIn: true, detail: 'max' })
    assert.deepEqual(parseClaudeAuth({ code: 1, lines: ['not logged in'] }), { loggedIn: false })
  })
})

describe('antigravity (agy) protocol', () => {
  it('builds suggest, files, run, and resume commands with permission settings', () => {
    const suggest = buildAgyCommand({ ...baseInput, mode: 'suggest', model: 'gemini-4-neon-high' })
    assert.equal(suggest.program, 'agy')
    assert.ok(suggest.args.includes('--output-format'))
    assert.ok(suggest.args.includes('stream-json'))
    assert.ok(suggest.args.includes('--disable-slash-commands'))
    assert.ok(!suggest.args.includes('--mode'))
    const suggestSettings = JSON.parse(suggest.args[suggest.args.indexOf('--settings') + 1])
    assert.ok(suggestSettings.permissions.deny.includes('write_file(*)'))
    assert.ok(suggestSettings.permissions.deny.includes('command(*)'))
    assert.deepEqual(suggest.args.slice(-2), ['-p', 'Update captions'])

    const files = buildAgyCommand({ ...baseInput, mode: 'edit', access: 'files', model: 'gemini-4-neon-high' })
    assert.ok(files.args.includes('--mode'))
    assert.ok(files.args.includes('accept-edits'))
    assert.ok(files.args.includes('--add-dir'))
    assert.ok(files.args.includes('/repo'))
    const filesSettings = JSON.parse(files.args[files.args.indexOf('--settings') + 1])
    assert.ok(filesSettings.permissions.deny.includes('command(*)'))
    assert.ok(files.args.at(-1)?.includes('SYSTEM RULES'))

    const run = buildAgyCommand({ ...baseInput, mode: 'edit', access: 'run', model: 'gemini-4-neon-high', effort: 'high', sessionId: 'conv-1' })
    assert.ok(run.args.includes('--resume'))
    assert.ok(run.args.includes('conv-1'))
    assert.ok(run.args.includes('--effort'))
    assert.ok(run.args.includes('high'))
    const runSettings = JSON.parse(run.args[run.args.indexOf('--settings') + 1])
    assert.deepEqual(runSettings.permissions.allow, ['command(tvr)', 'unsandboxed(tvr)'])
    // Resumed turns do not re-prepend system instructions
    assert.equal(run.args.at(-1), 'Update captions')
  })

  it('merges streamed text_delta fragments, deduplicates tool steps, and parses result', () => {
    const parser = createAgyParser((model) => `start:${model}`)
    assert.deepEqual(
      parser.push(JSON.stringify({ event: 'init', conversation_id: '068d2e4b-d7e0-4f41-b13b-0dea6464d62b', init: { cwd: '/tmp', permission_mode: 'request-review' } })),
      [{ kind: 'info', text: 'start:agy' }],
    )
    assert.equal(parser.sessionId(), '068d2e4b-d7e0-4f41-b13b-0dea6464d62b')

    assert.deepEqual(parser.push(JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Hel' } })), [])
    assert.deepEqual(parser.push(JSON.stringify({ event: 'step_update', step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'lo\n' } })), [
      { kind: 'text', text: 'Hello' },
    ])

    assert.deepEqual(
      parser.push(
        JSON.stringify({
          event: 'step_update',
          step_update: { step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: { args: { CommandLine: 'tvr record .' } } },
        }),
      ),
      [{ kind: 'tool', name: 'run_command', summary: 'tvr record .' }],
    )
    assert.deepEqual(
      parser.push(
        JSON.stringify({
          event: 'step_update',
          step_update: { step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { is_error: true, error: 'exit 1' } },
        }),
      ),
      [{ kind: 'error', text: 'exit 1' }],
    )
    assert.deepEqual(
      parser.push(
        JSON.stringify({
          event: 'step_update',
          step_update: { step_index: 3, state: 'DONE', step_type: 'tool', tool_name: 'view_file', tool_info: { is_error: false, error: '' } },
        }),
      ),
      [{ kind: 'tool', name: 'view_file', summary: '{"is_error":false,"error":""}' }],
    )

    assert.deepEqual(
      parser.push(
        JSON.stringify({
          event: 'result',
          result: { conversation_id: '068d2e4b-d7e0-4f41-b13b-0dea6464d62b', status: 'SUCCESS', response: 'OK\n', duration_seconds: 3.5, num_turns: 1 },
        }),
      ),
      [{ kind: 'result', ok: true, text: 'OK', seconds: 3.5, turns: 1 }],
    )
  })

  it('flushes buffered text if stream ends before DONE', () => {
    const parser = createAgyParser()
    assert.deepEqual(parser.push(JSON.stringify({ event: 'step_update', step_update: { step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'partial' } })), [])
    assert.deepEqual(parser.flush?.(), [{ kind: 'text', text: 'partial' }])
    assert.deepEqual(parser.flush?.(), [])
  })
})

describe('codex protocol', () => {
  it('builds suggest, edit, and resume commands with non-interactive approval policy', () => {
    const suggest = buildCodexCommand({ ...baseInput, mode: 'suggest', model: 'gpt-5.4' })
    assert.equal(suggest.program, 'codex')
    assert.equal(suggest.args[0], 'exec')
    assert.ok(suggest.args.includes('--sandbox'))
    assert.equal(suggest.args[suggest.args.indexOf('--sandbox') + 1], 'read-only')
    assert.ok(suggest.args.includes('--skip-git-repo-check'))
    assert.ok(suggest.args.includes('approval_policy="never"'))
    assert.ok(!suggest.args.includes('--add-dir'))
    assert.deepEqual(suggest.args.slice(-2), ['--', 'Update captions'])

    const edit = buildCodexCommand({ ...baseInput, mode: 'edit', access: 'run', model: 'gpt-5.4', effort: 'high' })
    assert.equal(edit.args[edit.args.indexOf('--sandbox') + 1], 'workspace-write')
    assert.equal(edit.args[edit.args.indexOf('--add-dir') + 1], '/repo')
    assert.ok(edit.args.includes('model_reasoning_effort="high"'))
    assert.ok(edit.args.at(-1)?.includes('SYSTEM RULES'))

    const resumed = buildCodexCommand({ ...baseInput, mode: 'edit', model: 'gpt-5.4', sessionId: 'thread-1' })
    assert.deepEqual(resumed.args.slice(0, 2), ['exec', 'resume'])
    assert.ok(!resumed.args.includes('--sandbox'))
    assert.ok(!resumed.args.includes('--add-dir'))
    assert.deepEqual(resumed.args.slice(-3), ['--', 'thread-1', 'Update captions'])
  })

  it('parses thread.started, items, errors, and turn.completed events', () => {
    const parser = createCodexParser((model) => `start:${model}`)
    assert.deepEqual(parser.push(JSON.stringify({ type: 'thread.started', thread_id: '01a25eac-42cf-7f70-9ebb-9ee4efcf3134' })), [{ kind: 'info', text: 'start:codex' }])
    assert.equal(parser.sessionId(), '01a25eac-42cf-7f70-9ebb-9ee4efcf3134')
    assert.deepEqual(parser.push(JSON.stringify({ type: 'turn.started' })), [])

    assert.deepEqual(
      parser.push(JSON.stringify({ type: 'item.completed', item: { id: 'item_0', type: 'command_execution', command: 'tvr record . order', exit_code: 0 } })),
      [{ kind: 'tool', name: 'shell', summary: 'tvr record . order' }],
    )
    assert.deepEqual(
      parser.push(JSON.stringify({ type: 'item.completed', item: { id: 'item_1', type: 'file_change', changes: [{ path: 'project.yml' }, { path: 'scenes/order.ts' }] } })),
      [{ kind: 'tool', name: 'edit', summary: 'project.yml, scenes/order.ts' }],
    )
    assert.deepEqual(parser.push(JSON.stringify({ type: 'item.completed', item: { id: 'item_2', type: 'agent_message', text: '["a","b","c"]' } })), [
      { kind: 'text', text: '["a","b","c"]' },
    ])
    assert.deepEqual(parser.push(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 5 } })), [
      { kind: 'result', ok: true, text: '["a","b","c"]', turns: 1 },
    ])
  })

  it('parses codex auth status output', () => {
    assert.deepEqual(parseCodexAuth({ code: 0, lines: ['Logged in using ChatGPT'] }), { loggedIn: true, detail: 'ChatGPT' })
    assert.deepEqual(parseCodexAuth({ code: 1, lines: ['Not logged in'] }), { loggedIn: false })
  })
})

describe('model discovery and DEFAULT_MODEL', () => {
  it('omits --model / -m flags when model is DEFAULT_MODEL', () => {
    const claude = buildClaudeCommand({ ...baseInput, model: DEFAULT_MODEL })
    assert.ok(!claude.args.includes('--model'))

    const agy = buildAgyCommand({ ...baseInput, model: DEFAULT_MODEL })
    assert.ok(!agy.args.includes('--model'))

    const codexNew = buildCodexCommand({ ...baseInput, model: DEFAULT_MODEL })
    assert.ok(!codexNew.args.includes('-m'))

    const codexResume = buildCodexCommand({ ...baseInput, model: DEFAULT_MODEL, sessionId: 'thread-1' })
    assert.ok(!codexResume.args.includes('-m'))
  })

  it('parses codex debug models JSON sorted by priority and filtered to visibility=list', () => {
    const payload = JSON.stringify({
      models: [
        { slug: 'hidden-model', display_name: 'Hidden', visibility: 'hide', priority: 0 },
        { slug: 'gpt-6.1-terra', display_name: 'GPT-6.1 Terra', visibility: 'list', priority: 3 },
        { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list', priority: 1 },
      ],
    })
    assert.deepEqual(parseCodexModels([payload]), [
      { id: 'gpt-6.2-sol', label: 'GPT-6.2-Sol' },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
    ])
    assert.deepEqual(parseCodexModels(['not json']), [])
  })

  it('parses agy models output for both piped tab-separated and TTY space-padded rows', () => {
    const lines = [
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      'gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)',
      '\r⠋ Fetching available models...\r\x1b[32mclaude-sonnet-5-5-high\x1b[0m         Claude Sonnet 5.5 (High)',
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      'random notice line',
    ]
    assert.deepEqual(parseAgyModels(lines), [
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
    ])
  })
})

it('sends the selected keyboard crop and its frame for read-only identification', () => {
  const input: ProtocolCommandInput = { ...baseInput, mode: 'suggest', prompt: '흑축으로 바꿔줘', images: ['crop.png', 'frame.png'] }
  const { args } = buildCodexCommand(input)
  assert.ok(args.includes('read-only'))
  assert.deepEqual(args.slice(-6), ['--image', 'crop.png', '--image', 'frame.png', '--', input.prompt])
  const claude = buildClaudeCommand(input).args
  assert.equal(claude[claude.indexOf('--tools') + 1], 'Read')
})
