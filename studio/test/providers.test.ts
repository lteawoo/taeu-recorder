import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_EFFORT, type ProtocolCommandInput, buildClaudeCommand, createClaudeParser, parseClaudeAuth } from '../src/agents/protocol.ts'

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

  it('parses claude auth status output', () => {
    assert.deepEqual(parseClaudeAuth({ code: 0, lines: ['{"loggedIn":true,"subscriptionType":"max"}'] }), { loggedIn: true, detail: 'max' })
    assert.deepEqual(parseClaudeAuth({ code: 1, lines: ['not logged in'] }), { loggedIn: false })
  })
})
