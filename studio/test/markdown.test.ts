import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { safeExternalUrl } from '../src/lib/markdown.ts'

describe('safeExternalUrl', () => {
  it('allows http and https URLs', () => {
    assert.equal(safeExternalUrl('https://github.com/lteawoo/taeu-recorder'), 'https://github.com/lteawoo/taeu-recorder')
    assert.equal(safeExternalUrl('  http://localhost:1420/test  '), 'http://localhost:1420/test')
  })

  it('rejects javascript, file, data, and relative URLs', () => {
    for (const bad of [undefined, '', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi', '/relative/path']) {
      assert.equal(safeExternalUrl(bad), null)
    }
  })
})
