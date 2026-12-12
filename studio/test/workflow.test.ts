import assert from 'node:assert/strict'
import { it } from 'node:test'
import { workflows, workflowPrompt } from '../src/agents/workflow.ts'

it('scopes production tasks to the current project with locale and review evidence', () => {
  const [plan, failure, translation, review] = workflows.map((id) => workflowPrompt(id, 'demo', 'check intro', 'ko-KR'))
  assert.match(plan, /shot list/)
  assert.match(failure, /failed.yml/)
  assert.match(translation, /ko-KR/)
  assert.match(review, /out\/demo.review.png/)
  assert.match(review, /out\/demo.srt/)
  for (const prompt of [plan, failure, translation, review]) {
    assert.match(prompt, /Do not run commands/)
    assert.match(prompt, /check intro/)
  }
})
