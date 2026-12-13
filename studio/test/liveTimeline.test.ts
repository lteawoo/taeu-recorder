import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AgentEntry } from '../src/agents/useAgent.ts'
import { activeRecordingScene, captureTimelineTarget, extractSceneFromTool, inferAgentActivity, sameProjectFiles, timelineRowActivity, unregisteredSceneFiles } from '../src/lib/liveTimeline.ts'
import type { TimelineItem } from '../src/project/document.ts'
import type { ProjectFiles } from '../src/project/useProjectFiles.ts'

const timeline: TimelineItem[] = [
  { kind: 'cover', title: 'Intro', sub: '', seconds: 2 },
  { kind: 'scene', scene: 'open', section: null, captions: [] },
  { kind: 'scene', scene: 'checkout', section: null, captions: [] },
]

describe('unregisteredSceneFiles', () => {
  it('returns sorted scenes on disk that are not yet in project.yml', () => {
    assert.deepEqual(unregisteredSceneFiles(timeline, ['search', 'open', 'billing', 'checkout', 'search']), ['billing', 'search'])
  })

  it('returns empty array when every scene file is already registered', () => {
    assert.deepEqual(unregisteredSceneFiles(timeline, ['checkout', 'open']), [])
  })
})

describe('activeRecordingScene', () => {
  it('returns scene name only during record stage', () => {
    assert.equal(activeRecordingScene({ stage: 'record', current: 1, total: 3, scene: 'open' }), 'open')
    assert.equal(activeRecordingScene({ stage: 'encode', percent: 45 }), null)
    assert.equal(activeRecordingScene(null), null)
  })
})

describe('extractSceneFromTool', () => {
  it('detects scene files from posix and windows paths', () => {
    assert.equal(extractSceneFromTool('Write /tmp/demo/scenes/01-intro.ts'), '01-intro')
    assert.equal(extractSceneFromTool('Edit scenes/checkout.ts'), 'checkout')
    assert.equal(extractSceneFromTool('C:\\demo\\scenes\\login.ts'), 'login')
  })

  it('does not read later commands or quoted text as a scene argument', () => {
    assert.equal(extractSceneFromTool('tvr record /tmp/demo; echo done'), null)
    assert.equal(extractSceneFromTool('tvr frames /tmp/demo; ls -la'), null)
    assert.equal(extractSceneFromTool("echo 'tvr record /tmp/demo nonexistent'"), null)
    assert.equal(extractSceneFromTool('Read scenes/checkout.ts.bak'), null)
    assert.equal(extractSceneFromTool('tvr record /tmp/demo; echo scenes/checkout.ts'), null)
    assert.equal(extractSceneFromTool("printf '%s' 'scenes/checkout.ts'"), null)
    assert.equal(extractSceneFromTool('git status && cat "scenes/checkout.ts"'), 'checkout')
    assert.equal(extractSceneFromTool('git status && tvr record /tmp/demo checkout'), 'checkout')
    assert.equal(extractSceneFromTool("/bin/zsh -lc 'tvr record /tmp/demo checkout'"), 'checkout')
  })

  it('detects .takes directories and targeted record/frames commands without false positives', () => {
    assert.equal(extractSceneFromTool('Read .takes/checkout/failed.yml'), 'checkout')
    assert.equal(extractSceneFromTool('Read .takes/..'), null)
    assert.equal(extractSceneFromTool('node src/cli.ts record "/tmp/my app" dashboard --lang ko'), 'dashboard')
    assert.equal(extractSceneFromTool('tvr frames "/tmp/my app" "checkout"'), 'checkout')
    assert.equal(extractSceneFromTool('tvr record . --progress'), null)
    assert.equal(extractSceneFromTool('tvr record /tmp/demo 2>&1'), null)
    assert.equal(extractSceneFromTool('tvr record --headed .'), null)
    assert.equal(extractSceneFromTool('tvr record --lang ko /tmp/demo'), null)
    assert.equal(extractSceneFromTool('tvr record --speed 2 /tmp/demo'), null)
    assert.equal(extractSceneFromTool('grep "record a demo" README.md'), null)
    assert.equal(extractSceneFromTool('git log --grep "record all scenes"'), null)
    assert.equal(extractSceneFromTool('Write project.yml'), null)
  })
})

describe('inferAgentActivity', () => {
  it('returns inactive when agent is not running', () => {
    const entries: AgentEntry[] = [
      { key: 1, kind: 'prompt', text: 'add checkout', target: null },
      { key: 2, kind: 'tool', name: 'Write', summary: 'scenes/checkout.ts' },
    ]
    assert.deepEqual(inferAgentActivity(false, captureTimelineTarget(timeline, { kind: 'item', item: 1 }), entries, timeline, []), { active: false, itemIndex: null, sceneName: null })
  })

  it('ignores tool entries from previous turns before the latest prompt', () => {
    const entries: AgentEntry[] = [
      { key: 1, kind: 'prompt', text: 'turn 1', target: null },
      { key: 2, kind: 'tool', name: 'Write', summary: 'scenes/open.ts' },
      { key: 3, kind: 'result', ok: true, text: 'done' },
      { key: 4, kind: 'prompt', text: 'turn 2', target: null },
    ]
    assert.deepEqual(inferAgentActivity(true, captureTimelineTarget(timeline, { kind: 'cover', item: 0, field: 'title' }), entries, timeline, []), {
      active: true,
      itemIndex: 0,
      sceneName: null,
    })
  })

  it('keeps a scoped scene targeted when its index changes', () => {
    const target = captureTimelineTarget(timeline, { kind: 'item', item: 1 })
    const addedCover: TimelineItem = { kind: 'cover', title: 'New cover', sub: '', seconds: 2 }
    const updatedTimeline = [addedCover, ...timeline]
    const entries: AgentEntry[] = [
      { key: 1, kind: 'prompt', text: 'edit scene', target: null },
      { key: 2, kind: 'tool', name: 'Read', summary: 'scenes/not-in-project.ts' },
    ]
    const activity = inferAgentActivity(true, target, entries, updatedTimeline, [])
    assert.equal(timelineRowActivity(updatedTimeline[1], 1, null, activity), null)
    assert.equal(timelineRowActivity(updatedTimeline[2], 2, null, activity), 'working')
  })

  it('prefers the most recent scene tool entry in the active turn', () => {
    const entries: AgentEntry[] = [
      { key: 1, kind: 'prompt', text: 'explore', target: null },
      { key: 2, kind: 'tool', name: 'Write', summary: 'scenes/open.ts' },
      { key: 3, kind: 'tool', name: 'Write', summary: 'scenes/checkout.ts' },
      { key: 4, kind: 'tool', name: 'Edit', summary: 'project.yml' },
    ]
    assert.deepEqual(inferAgentActivity(true, null, entries, timeline, []), {
      active: true,
      itemIndex: null,
      sceneName: 'checkout',
    })
  })
})

describe('timelineRowActivity', () => {
  it('prioritizes recording over agent activity', () => {
    const activity = { active: true, itemIndex: 1, sceneName: 'open' }
    assert.equal(timelineRowActivity(timeline[1], 1, 'open', activity), 'recording')
  })

  it('highlights the active scene touched by AI over the initial item index', () => {
    const activity = { active: true, itemIndex: 1, sceneName: 'checkout' }
    assert.equal(timelineRowActivity(timeline[1], 1, null, activity), null)
    assert.equal(timelineRowActivity(timeline[2], 2, null, activity), 'working')
  })

  it('falls back to targeted item index when no specific scene tool is inferred', () => {
    const activity = { active: true, itemIndex: 0, sceneName: null }
    assert.equal(timelineRowActivity(timeline[0], 0, null, activity), 'working')
    assert.equal(timelineRowActivity(timeline[1], 1, null, activity), null)
  })
})

describe('sameProjectFiles', () => {
  const base: ProjectFiles = {
    sceneFiles: ['checkout', 'open'],
    takes: { open: { duration: 4.2, marks: { start: 0, hero: 1.5 }, recordedAt: '2026-12-12T00:00:00Z' } },
    failures: { checkout: { hasImage: true, hasSnapshot: false } },
  }

  it('returns true for identical snapshots', () => {
    const clone: ProjectFiles = JSON.parse(JSON.stringify(base))
    assert.equal(sameProjectFiles(base, clone), true)
  })

  it('detects added scenes, updated takes, and failure changes', () => {
    assert.equal(sameProjectFiles(base, { ...base, sceneFiles: ['billing', 'checkout', 'open'] }), false)
    assert.equal(
      sameProjectFiles(base, { ...base, takes: { open: { ...base.takes.open, duration: 5.0 } } }),
      false,
    )
    assert.equal(
      sameProjectFiles(base, { ...base, failures: { checkout: { hasImage: true, hasSnapshot: true } } }),
      false,
    )
  })
})

it('updates the timeline when only the recorded script match changes', () => {
  const take = { recordedAt: '2026', duration: 1, marks: {} }
  const files = { sceneFiles: ['a'], failures: {}, takes: { a: take } }
  assert.equal(sameProjectFiles(files, { ...files, takes: { a: { ...take, needsRecording: true } } }), false)
})
