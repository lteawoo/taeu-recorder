import { it } from 'node:test'
import assert from 'node:assert/strict'
import { parseFrameProposal } from '../src/lib/frameProposal.ts'

it('requires a single explicit proposal before editing a marked item', () => {
  assert.equal(parseFrameProposal('검색어를 흑축으로 변경했습니다.'), undefined)
  assert.equal(parseFrameProposal('{"kind":"display","before":"적축","after":"흑축","script":"search"}'), undefined)
  assert.equal(parseFrameProposal('{"kind":"display","before":"적축","after":"적축"}'), undefined)
  const display = { kind: 'display', before: '타건감 좋은 적축', after: '타건감 좋은 흑축' }
  assert.deepEqual(parseFrameProposal(JSON.stringify(display)), display)
  assert.equal(parseFrameProposal('{"kind":"question","question":"어느 문구인가요?"}')?.kind, 'question')
  assert.equal(parseFrameProposal('{"kind":"action","target":"검색창","action":"흑축 입력"}')?.kind, 'action')
})
