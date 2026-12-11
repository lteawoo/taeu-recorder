import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type ProviderReadiness, pickDefaultProvider } from '../src/agents/readiness.ts'

const ids = ['claude-code', 'codex', 'antigravity'] as const
const state = (status: ProviderReadiness['status']): ProviderReadiness => ({ status, version: '' })

describe('pickDefaultProvider', () => {
  it('returns null while any enabled provider is still checking', () => {
    assert.equal(
      pickDefaultProvider(ids, {
        'claude-code': state('signed-out'),
        codex: state('ready'),
        antigravity: state('checking'),
      }),
      null,
    )
    assert.equal(pickDefaultProvider(ids, {}), null)
  })

  it('prefers the first ready (logged-in) provider even when an earlier CLI is installed but signed out', () => {
    assert.equal(
      pickDefaultProvider(ids, {
        'claude-code': state('signed-out'),
        codex: state('ready'),
        antigravity: state('ready'),
      }),
      'codex',
    )
    assert.equal(
      pickDefaultProvider(ids, {
        'claude-code': state('missing'),
        codex: state('signed-out'),
        antigravity: state('ready'),
      }),
      'antigravity',
    )
  })

  it('falls back to the first installed signed-out provider when none are logged in', () => {
    assert.equal(
      pickDefaultProvider(ids, {
        'claude-code': state('missing'),
        codex: state('signed-out'),
        antigravity: state('signed-out'),
      }),
      'codex',
    )
  })

  it('returns null when no enabled providers are installed', () => {
    assert.equal(
      pickDefaultProvider(ids, {
        'claude-code': state('missing'),
        codex: state('missing'),
        antigravity: state('missing'),
      }),
      null,
    )
  })
})
