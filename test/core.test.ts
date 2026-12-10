import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { BrowserContext, Locator, Page } from 'playwright-core'
import { isCliEntry, parseSpeed } from '../src/cli.ts'
import { sheetTimes } from '../src/frames.ts'
import { parseAction } from '../src/probe.ts'
import { isScene, loadProject, type SceneItem, type Take } from '../src/project.ts'
import type { Recorder } from '../src/recorder.ts'
import { captionLayers, srtTime } from '../src/render.ts'
import { createStage } from '../src/stage.ts'

describe('loadProject', () => {
  it('loads examples/hello with defaults', () => {
    const project = loadProject('examples/hello')
    assert.equal(project.name, 'hello')
    assert.deepEqual(project.size, { width: 1920, height: 1080 })
    assert.equal(project.fps, 30)
    assert.equal(project.speed, 1)
    assert.equal(project.timeline.filter(isScene).length, 2)
  })

  it('rejects invalid project.yml with strict schema error', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-test-'))
    try {
      writeFileSync(path.join(dir, 'project.yml'), 'name: bad\nunknownKey: true\ntimeline: []\n')
      assert.throws(() => loadProject(dir), /project\.yml/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('parseSpeed', () => {
  it('accepts undefined and positive numbers', () => {
    assert.equal(parseSpeed(undefined), undefined)
    assert.equal(parseSpeed('1.5'), 1.5)
  })

  it('rejects non-positive or non-numeric values', () => {
    for (const bad of ['0', '-1', 'abc', 'Infinity', '']) {
      assert.throws(() => parseSpeed(bad), /invalid --speed/)
    }
  })

  it('recognizes symlinked CLI entry paths', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-cli-entry-'))
    try {
      const real = path.join(dir, 'cli.ts')
      const link = path.join(dir, 'cli-link.ts')
      writeFileSync(real, '')
      symlinkSync(real, link)
      assert.equal(isCliEntry(link, pathToFileURL(real).href), true)
      assert.equal(isCliEntry(undefined, pathToFileURL(real).href), false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('render helpers', () => {
  const take: Take = {
    duration: 10,
    marks: { mid: 4.5, late: 9.9 },
    recordedAt: '2026-01-01T00:00:00.000Z',
  }

  it('resolves marks, offsets, and clamps caption ranges', () => {
    const item: SceneItem = {
      scene: 'demo',
      captions: [
        { at: 'start', offset: -1, text: 'first' },
        { at: 'mid', offset: 0.5, text: 'second' },
        { at: 'late', offset: 0, text: 'too-short' },
      ],
    }
    const layers = captionLayers(item, take)
    assert.equal(layers.length, 2)
    assert.equal(layers[0].from, 0)
    assert.equal(layers[0].to, 5)
    assert.equal(layers[1].from, 5)
    assert.equal(layers[1].to, 9.9)
  })

  it('throws on unknown mark name', () => {
    const item: SceneItem = {
      scene: 'demo',
      captions: [{ at: 'missing', offset: 0, text: 'oops' }],
    }
    assert.throws(() => captionLayers(item, take), /missing/)
  })

  it('formats SRT timestamps', () => {
    assert.equal(srtTime(0), '00:00:00,000')
    assert.equal(srtTime(3661.234), '01:01:01,234')
  })
})

describe('createStage', () => {
  it('removes domcontentloaded listener on dispose and scales scrollTo wait', async () => {
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
    const timeouts: number[] = []
    const page = {
      on(event: string, fn: (...args: unknown[]) => void) {
        const set = listeners.get(event) ?? new Set()
        set.add(fn)
        listeners.set(event, set)
      },
      off(event: string, fn: (...args: unknown[]) => void) {
        listeners.get(event)?.delete(fn)
      },
      async waitForTimeout(ms: number) {
        timeouts.push(ms)
      },
    } as unknown as Page

    let paused = false
    const recorder: Recorder = {
      pause: () => {
        paused = true
      },
      resume: async () => {
        paused = false
      },
      time: () => 3.25,
      stop: async () => 3.25,
    }

    const marks: Record<string, number> = {}
    const { stage, dispose } = createStage({
      page,
      context: {} as BrowserContext,
      recorder,
      marks,
      store: {},
      projectDir: '/tmp',
      speed: 2,
    })

    assert.equal(listeners.get('domcontentloaded')?.size, 1)

    const fakeTarget = {
      evaluate: async () => {},
    } as unknown as Locator
    await stage.scrollTo(fakeTarget)
    assert.deepEqual(timeouts, [425])

    stage.mark('pointA')
    assert.equal(marks.pointA, 3.25)

    await assert.rejects(
      () =>
        stage.cut(async () => {
          assert.equal(paused, true)
          throw new Error('boom')
        }),
      /boom/,
    )
    assert.equal(paused, false)

    dispose()
    assert.equal(listeners.get('domcontentloaded')?.size, 0)
  })
})

describe('probe actions', () => {
  it('parses each action kind', () => {
    assert.deepEqual(parseAction('goto=https://example.com/a?b=1'), { kind: 'goto', url: 'https://example.com/a?b=1' })
    assert.deepEqual(parseAction('click=role=button[name="담기"]'), { kind: 'click', selector: 'role=button[name="담기"]' })
    assert.deepEqual(parseAction('fill=#q::a::b'), { kind: 'fill', selector: '#q::a', text: 'b' })
    assert.deepEqual(parseAction('press=Enter'), { kind: 'press', key: 'Enter' })
    assert.deepEqual(parseAction('wait=500'), { kind: 'wait', ms: 500 })
  })

  it('rejects malformed actions', () => {
    assert.throws(() => parseAction('click'), /kind=value/)
    assert.throws(() => parseAction('fill=#q'), /fill=/)
    assert.throws(() => parseAction('wait=soon'), /milliseconds/)
    assert.throws(() => parseAction('drag=#a'), /kind must be/)
  })
})

describe('sheetTimes', () => {
  it('keeps short takes at one frame per second', () => {
    assert.deepEqual(sheetTimes(3.2), { every: 1, times: [0, 1, 2, 3] })
  })

  it('widens the interval so a long take still fits one sheet', () => {
    const { every, times } = sheetTimes(40)
    assert.equal(every, 3.5)
    assert.equal(times.length, 12)
    assert.equal(times.at(-1), 38.5)
  })
})
