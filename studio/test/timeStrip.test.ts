import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type RenderedTimeline, readRenderedTimeline } from '../../src/renderedTimeline.ts'
import { captionSource, captionBars, captionEdgeChange, captionEdgeTime, captionTracks, dragCaption, renderedCaptionRanges, renderedItemIndices, rulerTicks } from '../src/lib/timeStrip.ts'

const take = { duration: 6, marks: { hero: 2.35 }, recordedAt: '' }

describe('scene time strip', () => {
  it('draws intervals with mark offsets and implicit ends, and identifies unresolved marks', () => {
    assert.deepEqual(captionBars([
      { at: 1 },
      { at: 'hero', offset: 0.15, until: 4 },
      { at: 3, until: 'end' },
      { at: 'missing' },
    ], take), { bars: [
      { index: 0, from: 1, to: 2.5 },
      { index: 1, from: 2.5, to: 4 },
      { index: 2, from: 3, to: 6 },
    ], missing: [3] })
  })

  it('snaps both edges, leaves enough room for a caption, and preserves its mark anchor', () => {
    const bar = { index: 0, from: 2.5, to: 4 }
    const start = captionEdgeTime('start', bar, 2.68, 6)
    assert.equal(start, 2.7)
    assert.deepEqual(captionEdgeChange({ at: 'hero', offset: 0.15 }, 'start', start, take), { at: 'hero', offset: 0.35 })
    assert.deepEqual(captionEdgeChange({ at: 2.2, offset: 0.3 }, 'start', start, take), { at: 2.7 })
    assert.equal(captionEdgeTime('start', bar, 5, 6), 3.8)
    const end = captionEdgeTime('end', bar, 1.24, 6)
    assert.deepEqual(captionEdgeChange({ at: 'hero', until: 'end' }, 'end', end, take), { until: 2.7 })
  })

  it('moves without stretching, snaps either end and clamps at scene boundaries', () => {
    const bar = { index: 1, from: 1, to: 2.25 }
    const move = (time: number) => dragCaption(bar, 'move', time, 6, [0, 2.35, 6], 0.05)
    assert.equal(move(-1).from, 0)
    assert.equal(move(5.5).to, 6)
    assert.equal(move(2.32).from, 2.35)
    assert.equal(move(1.12).to, 2.35)
    assert.equal(move(1.12).to - move(1.12).from, 1.25)
    assert.equal(dragCaption(bar, 'end', 2.32, 6, [], 0.05).to, 2.3)
    assert.equal(dragCaption(bar, 'end', 2.32, 6, [2.35], 0.05).to, 2.35)
    assert.ok(rulerTicks(6, 8).length > rulerTicks(6).length)
  })

  it('keeps handles for zero-length captions at the same start on separate tracks', () => {
    const bars = [
      { index: 0, from: 0, to: 0 },
      { index: 1, from: 0, to: 0 },
      { index: 2, from: 0, to: 6 },
    ]
    assert.deepEqual(captionTracks(bars), bars.map((bar) => [bar]))
  })

  it('puts overlapping bars on separate tracks and includes the actual end of the ruler', () => {
    const first = { index: 0, from: 0, to: 2 }
    const overlapping = { index: 2, from: 1.1, to: 3 }
    const next = { index: 1, from: 2, to: 5 }
    assert.deepEqual(captionTracks([first, next, overlapping]), [[first, next], [overlapping]])
    assert.deepEqual(rulerTicks(10.22), [0, 5, 10.22])
    assert.equal(rulerTicks(0.08).at(-1), 0.08)
  })
})

describe('rendered time strip', () => {
  const overview: RenderedTimeline = {
    version: 1,
    video: { modifiedMs: 1234, size: 4567 },
    duration: 10,
    segments: [
      { kind: 'cover', title: 'Intro', sub: '', start: 0, duration: 2, overlap: 0 },
      { kind: 'scene', scene: 'search', start: 1.5, duration: 4.5, overlap: 0.5 },
      { kind: 'scene', scene: 'checkout', start: 5, duration: 5, overlap: 1 },
    ],
  }

  it('only reads well-formed segments tied to the actual MP4', () => {
    assert.deepEqual(readRenderedTimeline(JSON.stringify(overview), overview.video), overview)
    const stamped = { ...overview, projectHash: '8a701fa1' }
    assert.deepEqual(readRenderedTimeline(JSON.stringify(stamped), overview.video), stamped)
    assert.equal(readRenderedTimeline(JSON.stringify(overview), { ...overview.video, modifiedMs: 1 }), null)
    assert.equal(readRenderedTimeline(JSON.stringify({ ...overview, duration: 11 }), overview.video), null)
    assert.equal(readRenderedTimeline(JSON.stringify({ ...overview, segments: overview.segments.slice(1) }), overview.video), null)
    assert.equal(readRenderedTimeline('{', overview.video), null)
  })

  it('reads absolute subtitle ranges from rendered SRT and keeps multiline text', () => {
    const subtitles = [
      '1', '00:00:01,600 --> 00:00:04,800', 'First line', '', 'Second line', '',
      '2', '00:00:07,067 --> 00:00:09,100', 'Second caption', '',
    ].join('\r\n')
    assert.deepEqual(renderedCaptionRanges(subtitles), [
      { index: 0, from: 1.6, to: 4.8, text: 'First line\n\nSecond line' },
      { index: 1, from: 7.067, to: 9.1, text: 'Second caption' },
    ])
    assert.deepEqual(renderedCaptionRanges(''), [])
  })

  it('matches overlapping repeated captions by scene time and skips ambiguous edits', () => {
    const scenes = ['search', 'checkout'].map((scene) => ({
      kind: 'scene' as const, scene, section: null, captions: [{ at: 0, until: 0.5, text: 'Next' }],
    }))
    const cue = { index: 2, from: 5, to: 5.5, text: 'Next' }
    const match = () => captionSource(cue, overview.segments, [null, 0, 1], scenes, { search: take, checkout: take })
    assert.equal(match()?.item, 1)
    scenes[1].captions[0].text = 'Revised'
    assert.equal(match(), null) // Text and timing point at different scenes.
    scenes[0].captions[0].text = 'First'
    assert.equal(match()?.item, 1) // Unique timing survives a text edit.
    scenes[0].captions[0].text = 'Next'
    scenes[1].captions[0].text = 'Next'
    scenes[0].captions[0] = { at: 3.5, until: 4, text: 'Next' }
    assert.equal(match(), null)
  })

  it('follows each copy of a reordered scene from its rendered block and caption', () => {
    const search = overview.segments[1]
    const segments = [
      { ...search, itemHash: 'a', start: 0, duration: 4 },
      { ...search, itemHash: 'b', start: 4, duration: 4 },
    ]
    const scenes = ['Beta', 'Alpha'].map((text) => ({
      kind: 'scene' as const, scene: 'search', section: null, itemHash: text[0].toLowerCase(),
      captions: [{ at: 0, until: 1, text }],
    }))
    const indices = renderedItemIndices(segments, scenes, true)
    assert.deepEqual(indices, [1, 0])
    const cue = { index: 0, from: 0, to: 1, text: 'Alpha' }
    assert.equal(captionSource(cue, segments, indices, scenes, { search: take })?.item, 1)
  })

  it('leaves ambiguous copies unlinked when the project changed after rendering', () => {
    const [cover, search] = overview.segments
    const copy = { ...search, itemHash: 'a' }
    assert.deepEqual(renderedItemIndices([search, search, cover], [copy, copy, cover], true), [null, null, 2])
    assert.deepEqual(renderedItemIndices([copy, copy], [copy, copy], true), [null, null])
  })

  it('tracks moved items and avoids selecting an unrelated item after edits', () => {
    const [cover, search, checkout] = overview.segments
    assert.deepEqual(renderedItemIndices(overview.segments, [checkout, cover, search]), [1, 2, 0])
    assert.deepEqual(renderedItemIndices(overview.segments, [checkout, search, search]), [null, null, 0])
    assert.deepEqual(renderedItemIndices([search, search, checkout], [checkout, search, search]), [1, 2, 0])
  })
})
