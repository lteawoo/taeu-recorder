import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_THEME } from '../../src/theme.ts'
import { cutRange, editPlan, editTime, sourceTime } from '../src/lib/editPreview.ts'
import type { ProjectView, SceneItem } from '../src/project/document.ts'

const scene: SceneItem = { kind: 'scene', scene: 'search', section: null, trimStart: 1, trimEnd: 5, playbackRate: 2,
  captions: [{ at: 'start', text: 'A' }, { at: 'hit', text: 'B' }] }
const view: ProjectView = {
  name: 'test', site: '', fps: 30, speed: 1, size: { width: 960, height: 540 }, systems: {}, output: {}, themeOverrides: [],
  theme: { ...DEFAULT_THEME, transition: { ...DEFAULT_THEME.transition, scene: 0.4 } },
  timeline: [scene, { ...scene, scene: 'pending' }, scene],
}
const takes = { search: { duration: 6, recordedAt: '', marks: { hit: 3 } } }

describe('edit preview', () => {
  it('keeps source indices and applies marks, trims, speed and overlap before render', () => {
    const plan = editPlan(view, takes)
    assert.equal(plan.skipped, 1)
    assert.deepEqual(plan.segments.map((clip) => [clip.index, clip.start]), [[0, 0], [2, 1.6]])
    assert.equal(plan.duration, 3.6)
    assert.deepEqual(plan.captions.map((cue) => [cue.item, cue.from, cue.to]), [[0, 0, 1], [0, 1, 2], [2, 1.6, 2.6], [2, 2.6, 3.6]])
    assert.equal(editPlan(view, {}).duration, 0)
    assert.equal(editPlan(view, { ...takes, pending: takes.search }).segments.length, 3)
  })

  it('keeps both halves of a split without adding a transition', () => {
    const halves = [{ ...scene, trimEnd: 3 }, { ...scene, cutBefore: true, trimStart: 3 }]
    const plan = editPlan({ ...view, timeline: halves }, takes)
    assert.equal(plan.duration, 2)
    assert.deepEqual(plan.captions.map(({ text, from, to }) => [text, from, to]), [['A', 0, 1], ['B', 1, 2]])
  })

  it('converts cuts back to source time and rejects empty clips', () => {
    const clip = editPlan(view, takes).segments[1]
    assert.deepEqual(cutRange(clip, 2.6, 2.6, 30), { left: 3, right: 3 })
    assert.deepEqual(cutRange(clip, 2.1, 3.1, 30), { left: 2, right: 4 })
    assert.deepEqual(cutRange(clip, 1.6, 2.1, 30), { left: null, right: 2 })
    assert.deepEqual(cutRange(clip, 2.1, 3.6, 30), { left: 2, right: null })
    for (const [a, b] of [[1.6, 3.6], [1.6, 1.6], [1.61, 2], [3, 2], [0, 1]]) assert.equal(cutRange(clip, a, b, 30), null)
  })
})

it('keeps the active timeline row when switching between a repeated take and the edit', () => {
  const plan = editPlan(view, takes)
  assert.equal(sourceTime(plan.segments[1], 2.6), 3)
  assert.equal(editTime(plan, 2, 3, 30), 2.6)
  assert.equal(editTime(plan, 0, 3, 30), 1)
  assert.equal(editTime(plan, 2, 0, 30), 1.6)
  assert.equal(editTime(plan, 0, 6, 30), 1.6 - 1/30)
  assert.equal(editTime(plan, 1, 2, 30), null)
  const cover = editPlan({ ...view, timeline: [{ kind: 'cover', title: 'A', sub: '', seconds: 2 }] }, takes)
  assert.equal(sourceTime(cover.segments[0], 1), null)
})

it('keeps the first selectable frame when a media seek truncates one source microsecond', () => {
  const plan = editPlan(view, takes)
  assert.equal(editTime(plan, 2, 1.799999, 30), 2)
  assert.ok(editTime(plan, 2, 1.799998, 30)! < 2)
})
