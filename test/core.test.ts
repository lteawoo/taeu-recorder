import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'
import type { BrowserContext, Locator, Page } from 'playwright-core'
import { isCliEntry, parsePositiveInt, parseSpeed } from '../src/cli.ts'
import { sheetTimes } from '../src/frames.ts'
import { parseAction } from '../src/probe.ts'
import { isScene, loadProject, type SceneItem, type Take } from '../src/project.ts'
import { formatProgressLine, parseFfmpegProgressLine } from '../src/progress.ts'
import type { Recorder } from '../src/recorder.ts'
import { captionLayers, framedSceneFilters, gifFilter, sceneBaseFilter, srtTime } from '../src/render.ts'
import { createStage } from '../src/stage.ts'
import { captionHtml, coverBackground, frameBackdropHtml, frameGeometry, overlayCss, resolveTheme, stageRect } from '../src/theme.ts'
import { planTimeline } from '../src/timeline.ts'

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

  it('recognizes symlinked CLI entry paths', (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-cli-entry-'))
    try {
      const real = path.join(dir, 'cli.ts')
      const link = path.join(dir, 'cli-link.ts')
      writeFileSync(real, '')
      assert.equal(isCliEntry(undefined, pathToFileURL(real).href), false)
      try {
        symlinkSync(real, link)
      } catch (error) {
        // Windows needs Developer Mode or admin rights to create a symlink
        if (process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM') {
          t.skip('creating a symlink needs Developer Mode or admin rights on Windows')
          return
        }
        throw error
      }
      assert.equal(isCliEntry(link, pathToFileURL(real).href), true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('render helpers', () => {
  it('uses the same cover background for thumbnails and video overlays', () => {
    const theme = resolveTheme({ cover: { background: '#123456', glowA: '#aabbcc', glowB: '#ddeeff' } })
    const background = coverBackground(theme.cover)
    for (const color of ['#123456', '#aabbcc', '#ddeeff']) assert.ok(background.includes(color))
    assert.ok(overlayCss(theme).includes('background:' + background))
  })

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

  it('clips mark-relative captions before applying scene playback speed', () => {
    const item: SceneItem = {
      scene: 'demo', trimStart: 2, trimEnd: 7, playbackRate: 2,
      captions: [
        { at: 'start', offset: 0, text: 'opening' },
        { at: 'mid', offset: 0.5, text: 'middle' },
        { at: 'late', offset: 0, text: 'outside' },
      ],
    }
    const layers = captionLayers(item, take)
    assert.deepEqual(layers.map(({ from, to }) => [from, to]), [[0, 1.5], [1.5, 2.5]])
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

  it('builds 2-pass palette GIF filter and validates positive integer flags', () => {
    assert.equal(
      gifFilter(),
      "fps=15,scale='min(960,iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
    )
    assert.equal(
      gifFilter(720, 12),
      "fps=12,scale='min(720,iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
    )
    assert.equal(parsePositiveInt('--gif-width', undefined, 120, 3840), undefined)
    assert.equal(parsePositiveInt('--gif-width', '1280', 120, 3840), 1280)
    assert.throws(() => parsePositiveInt('--gif-width', '50', 120, 3840), /--gif-width/)
    assert.throws(() => parsePositiveInt('--gif-fps', '12.5', 1, 60), /--gif-fps/)
    assert.throws(() => parsePositiveInt('--gif-fps', 'abc', 1, 60), /--gif-fps/)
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

describe('caption style, position, and dedicated bar layout', () => {
  it('inherits caption colors from common/cover and lets caption override them', () => {
    const inherited = resolveTheme({ text: '#eeeeee', surface: '#121212', cover: { background: '#181818' } })
    assert.equal(inherited.caption.text, '#eeeeee')
    assert.equal(inherited.caption.background, '#121212')
    assert.equal(inherited.caption.barBackground, '#181818')

    const custom = resolveTheme({
      text: '#eeeeee',
      surface: '#121212',
      caption: { text: '#111111', background: '#fef08a', barBackground: '#0f172a', layout: 'bar', align: 'left', barHeight: 140 },
    })
    assert.equal(custom.caption.text, '#111111')
    assert.equal(custom.caption.background, '#fef08a')
    assert.equal(custom.caption.barBackground, '#0f172a')
    assert.equal(custom.caption.layout, 'bar')
    assert.equal(custom.caption.align, 'left')
    assert.equal(custom.caption.barHeight, 140)
  })

  it('computes even-dimension stageRect for overlay and bar layouts across resolutions', () => {
    const overlayTheme = resolveTheme({})
    assert.deepEqual(stageRect({ width: 1920, height: 1080 }, overlayTheme), { x: 0, y: 0, width: 1920, height: 1080 })

    const bottomBar = resolveTheme({ caption: { layout: 'bar', position: 'bottom', barHeight: 120 } })
    const bottomRect = stageRect({ width: 1920, height: 1080 }, bottomBar)
    assert.deepEqual(bottomRect, { x: 128, y: 24, width: 1664, height: 936 })

    const topBar = resolveTheme({ caption: { layout: 'bar', position: 'top', barHeight: 120 } })
    const topRect = stageRect({ width: 1920, height: 1080 }, topBar)
    assert.deepEqual(topRect, { x: 128, y: 120, width: 1664, height: 936 })

    for (const size of [
      { width: 1280, height: 720 },
      { width: 1080, height: 1920 },
      { width: 1080, height: 1080 },
    ]) {
      for (const barHeight of [80, 125, 200, Number.NaN]) {
        const rect = stageRect(size, resolveTheme({ caption: { layout: 'bar', barHeight } }))
        assert.equal(rect.x % 2, 0)
        assert.equal(rect.y % 2, 0)
        assert.equal(rect.width % 2, 0)
        assert.equal(rect.height % 2, 0)
        assert.ok(rect.x >= 0 && rect.y >= 0)
        assert.ok(rect.x + rect.width <= size.width)
        assert.ok(rect.y + rect.height <= size.height)
      }
    }
  })

  it('builds caption HTML, overlay CSS, and FFmpeg base filters for overlay and bar modes', () => {
    assert.equal(captionHtml('hello'), '<div class="caption">hello</div>')
    assert.equal(captionHtml('hello', 'bottom-left'), '<div class="caption caption-bottom caption-left">hello</div>')
    assert.equal(captionHtml('hello', 'top'), '<div class="caption caption-top caption-center">hello</div>')

    const transparentCss = overlayCss(resolveTheme({ caption: { opacity: 0, text: '#ffffff', align: 'right' } }))
    assert.match(transparentCss, /width:max-content/)
    assert.match(transparentCss, /background:transparent/)
    assert.match(transparentCss, /text-shadow:/)
    assert.match(transparentCss, /color:#ffffff/)
    assert.match(transparentCss, /text-align:right/)

    const barTheme = resolveTheme({ caption: { layout: 'bar', barHeight: 120, barBackground: '#101828' } })
    assert.equal(sceneBaseFilter({ width: 1920, height: 1080 }, resolveTheme({}), 30), 'fps=30,setsar=1')
    assert.equal(
      sceneBaseFilter({ width: 1920, height: 1080 }, barTheme, 30),
      'fps=30,scale=1664:936:flags=lanczos,pad=1920:1080:128:24:color=0x101828,setsar=1',
    )
  })

  it('validates new theme.caption and per-caption position fields in project.yml', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-caption-opt-'))
    try {
      writeFileSync(
        path.join(dir, 'project.yml'),
        [
          'name: demo',
          'theme:',
          '  caption:',
          '    layout: bar',
          '    position: bottom',
          '    align: left',
          "    text: '#f8fafc'",
          "    background: '#1e293b'",
          '    opacity: 0',
          '    barHeight: 120',
          "    barBackground: '#0f172a'",
          'timeline:',
          '  - scene: main',
          '    captions:',
          '      - { at: start, position: bottom-left, text: Left aligned }',
          '      - { at: 2, position: top-right, text: Top right }',
        ].join('\n'),
      )
      const project = loadProject(dir)
      assert.equal(project.theme.caption.layout, 'bar')
      assert.equal(project.theme.caption.align, 'left')
      assert.equal(project.theme.caption.opacity, 0)
      assert.equal(project.theme.caption.barHeight, 120)
      const firstScene = project.timeline[0]
      assert.ok(isScene(firstScene))
      assert.equal(firstScene.captions[0].position, 'bottom-left')

      const take: Take = { duration: 5, marks: {}, recordedAt: '2026-01-01T00:00:00.000Z' }
      const layers = captionLayers(firstScene, take)
      assert.equal(layers[0].overlay.html, '<div class="caption caption-bottom caption-left">Left aligned</div>')
      assert.equal(layers[1].overlay.html, '<div class="caption caption-top caption-right">Top right</div>')

      writeFileSync(
        path.join(dir, 'project.yml'),
        'name: bad\ntimeline:\n  - scene: main\n    captions:\n      - { at: start, position: middle, text: Bad }\n',
      )
      assert.throws(() => loadProject(dir), /project\.yml/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves and validates theme.effects options with defaults', () => {
    const defaults = resolveTheme({})
    assert.deepEqual(defaults.effects, {
      pointerSize: 34,
      pointerFill: '#111111',
      pointerStroke: '#ffffff',
      rippleColor: '#2563eb',
      spotColor: '#60a5fa',
      dimOpacity: 0.5,
    })

    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-effects-opt-'))
    try {
      writeFileSync(
        path.join(dir, 'project.yml'),
        [
          'name: fx',
          'theme:',
          '  effects:',
          '    pointerSize: 42',
          "    pointerFill: '#0f172a'",
          "    pointerStroke: '#f8fafc'",
          "    rippleColor: '#10b981'",
          "    spotColor: '#f59e0b'",
          '    dimOpacity: 0.35',
          'timeline:',
          '  - scene: main',
        ].join('\n'),
      )
      const project = loadProject(dir)
      assert.equal(project.theme.effects.pointerSize, 42)
      assert.equal(project.theme.effects.rippleColor, '#10b981')
      assert.equal(project.theme.effects.spotColor, '#f59e0b')
      assert.equal(project.theme.effects.dimOpacity, 0.35)

      writeFileSync(
        path.join(dir, 'project.yml'),
        'name: fx\ntheme:\n  effects:\n    pointerSize: 10\ntimeline:\n  - scene: main\n',
      )
      assert.throws(() => loadProject(dir), /project\.yml/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('scene transitions and framing', () => {
  it('keeps legacy cuts and cover fades when scene transitions are disabled', () => {
    const result = planTimeline([
      { kind: 'scene', duration: 1.25 },
      { kind: 'scene', duration: 2 },
      { kind: 'cover', duration: 1 },
    ], resolveTheme({}).transition, 30)
    assert.deepEqual(result.segments, [
      { start: 0, duration: 1.25, overlap: 0, transition: null },
      { start: 1.25, duration: 2, overlap: 0, transition: null },
      { start: 2.8, duration: 1, overlap: 0.45, transition: 'fade' },
    ])
    assert.equal(result.frameAligned, false)
    assert.equal(result.duration, 3.8)
  })

  it('preserves split lengths while keeping transitions on neighboring scenes', () => {
    const timing = planTimeline([
      { kind: 'scene', duration: 2 },
      { kind: 'scene', duration: 2, cutBefore: true },
      { kind: 'scene', duration: 2 },
    ], { ...resolveTheme({}).transition, scene: 0.4 }, 30)
    assert.deepEqual(timing.segments.map((segment) => segment.start), [0, 2, 3.6])
    assert.equal(timing.duration, 5.6)
  })

  it('uses one frame-aligned timeline and clamps overlaps at short segments', () => {
    const theme = resolveTheme({ transition: { cover: 0.5, scene: 1, sceneStyle: 'wipeleft' } })
    const result = planTimeline([
      { kind: 'cover', duration: 1 },
      { kind: 'scene', duration: 2 },
      { kind: 'scene', duration: 0.25 },
      { kind: 'scene', duration: 1.5 },
      { kind: 'scene', duration: 1 / 24 },
    ], theme.transition, 24)
    assert.deepEqual(result.segments.map(({ start, overlap, transition }) => ({ start, overlap, transition })), [
      { start: 0, overlap: 0, transition: null },
      { start: 0.5, overlap: 0.5, transition: 'fade' },
      { start: 2.375, overlap: 0.125, transition: 'wipeleft' },
      { start: 2.5, overlap: 0.125, transition: 'wipeleft' },
      { start: 4, overlap: 0, transition: null },
    ])
    assert.equal(result.duration, 97 / 24)
  })

  it('shares the even video rectangle between its rounded mask, compositing, and preview', () => {
    const size = { width: 640, height: 360 }
    const theme = resolveTheme({
      caption: { layout: 'bar', position: 'top' },
      frame: { style: 'browser', padding: 24, radius: 16, chromeTitle: '<Example> & docs' },
    })
    const layout = frameGeometry(size, theme)
    assert.ok(layout)
    assert.equal(layout.captionBar?.y, 0)
    assert.ok(layout.window.y >= (layout.captionBar?.height ?? 0) + 22)
    assert.ok(layout.chromeHeight > 0)
    assert.equal(layout.video.y, layout.window.y + layout.chromeHeight)
    assert.equal(layout.video.width / 2 % 1, 0)
    assert.equal(layout.video.height / 2 % 1, 0)
    assert.ok(Math.abs(layout.video.width / layout.video.height - size.width / size.height) < 0.02)
    assert.deepEqual(stageRect(size, theme), layout.video)
    assert.match(frameBackdropHtml(theme), /&lt;Example&gt; &amp; docs/)
    assert.match(overlayCss(theme, size), new RegExp(`\.frame-video\{position:fixed;left:${layout.video.x}px;top:${layout.video.y}px`))
    const graph = framedSceneFilters(0, 1, 2, layout, 24, 'out').join(';')
    assert.ok(graph.includes(`crop=${layout.video.width}:${layout.video.height}:${layout.video.x}:${layout.video.y},format=gray`))
    assert.ok(graph.includes(`overlay=${layout.video.x}:${layout.video.y}:shortest=1`))
  })

  it('loads frame and transition settings and rejects unsupported presets', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-presentation-test-'))
    try {
      const save = (theme: unknown) => writeFileSync(path.join(dir, 'project.yml'), JSON.stringify({ name: 'presentation', timeline: [{ scene: 'intro' }], theme }))
      save({ transition: { scene: 0.4, sceneStyle: 'slideleft' }, frame: { style: 'window', padding: 40, chromeTitle: '' } })
      const project = loadProject(dir)
      assert.equal(project.theme.transition.sceneStyle, 'slideleft')
      assert.equal(project.theme.frame.style, 'window')
      assert.equal(project.theme.frame.padding, 40)
      save({ transition: { sceneStyle: 'unknown' }, frame: { style: 'custom' } })
      assert.throws(() => loadProject(dir), /sceneStyle/)
      assert.throws(() => loadProject(dir), /frame/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('startRecorder cleanup on screencast failure', () => {
  const runSnippet = (script: string, outFile: string) =>
    spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: process.cwd(),
      env: { ...process.env, TEST_OUT: outFile },
      encoding: 'utf8',
      timeout: 3000,
    })

  it('closes ffmpeg and exits without hanging when screencast.start throws', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-rec-start-fail-'))
    try {
      const result = runSnippet(
        `
        import { startRecorder } from './src/recorder.ts'
        const fakePage = {
          screencast: {
            async start() { throw new Error('start boom') },
            async stop() {},
          },
        }
        try {
          await startRecorder(fakePage, process.env.TEST_OUT, { width: 320, height: 240 }, 30)
          process.exit(2)
        } catch (error) {
          if (!(error instanceof Error) || !error.message.includes('start boom')) {
            process.exit(3)
          }
        }
        `,
        path.join(dir, 'take.mp4'),
      )
      assert.equal(result.error, undefined, `expected clean exit without hang, got: ${result.error?.message}`)
      assert.equal(result.status, 0, `stderr: ${result.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('closes ffmpeg and exits without hanging when screencast.stop throws', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-rec-stop-fail-'))
    try {
      const result = runSnippet(
        `
        import { startRecorder } from './src/recorder.ts'
        const fakePage = {
          screencast: {
            async start() {},
            async stop() { throw new Error('stop boom') },
          },
        }
        const recorder = await startRecorder(fakePage, process.env.TEST_OUT, { width: 320, height: 240 }, 30)
        try {
          await recorder.stop()
          process.exit(2)
        } catch (error) {
          if (!(error instanceof Error) || !error.message.includes('stop boom')) {
            process.exit(3)
          }
        }
        `,
        path.join(dir, 'take.mp4'),
      )
      assert.equal(result.error, undefined, `expected clean exit without hang, got: ${result.error?.message}`)
      assert.equal(result.status, 0, `stderr: ${result.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('applies backpressure from onFrame when ffmpeg stdin buffer exceeds threshold', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'tvr-rec-backpressure-'))
    try {
      let capturedOnFrame: ((frame: { data: Buffer }) => unknown) | undefined
      const fakePage = {
        screencast: {
          async start(options: { onFrame: (frame: { data: Buffer }) => unknown }) {
            capturedOnFrame = options.onFrame
          },
          async stop() {},
        },
        async screenshot() {
          return Buffer.alloc(1024 * 1024)
        },
      }
      const { startRecorder } = await import('../src/recorder.ts')
      const recorder = await startRecorder(fakePage as unknown as Page, path.join(dir, 'take.mp4'), { width: 1920, height: 1080 }, 60)
      try {
        await recorder.resume()
        // Wait briefly so flush() writes >8MB of frames into the pipe at 60fps
        await new Promise((resolve) => setTimeout(resolve, 250))
        const result = capturedOnFrame?.({ data: Buffer.alloc(1024 * 1024) })
        assert.ok(result instanceof Promise, 'expected onFrame to return a Promise for backpressure')
        await recorder.stop().catch(() => {})
        // Pending backpressure promise must settle once stop() runs
        await result
      } finally {
        await recorder.stop().catch(() => {})
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('progress protocol helpers', () => {
  it('formats structured @progress lines and parses ffmpeg out_time_us', () => {
    assert.equal(formatProgressLine({ stage: 'record', current: 1, total: 3, scene: 'search' }), '@progress {"stage":"record","current":1,"total":3,"scene":"search"}')
    assert.equal(formatProgressLine({ stage: 'overlay', current: 2, total: 5 }), '@progress {"stage":"overlay","current":2,"total":5}')
    assert.equal(formatProgressLine({ stage: 'encode', percent: 42 }), '@progress {"stage":"encode","percent":42}')

    assert.equal(parseFfmpegProgressLine('out_time_us=5000000', 20), 25)
    assert.equal(parseFfmpegProgressLine('out_time_ms=10000000', 20), 50)
    assert.equal(parseFfmpegProgressLine('out_time_us=25000000', 20), 100)
    assert.equal(parseFfmpegProgressLine('progress=end', 20), 100)
    assert.equal(parseFfmpegProgressLine('fps=30.0', 20), null)
    assert.equal(parseFfmpegProgressLine('out_time_us=5000000', 0), null)
  })
})
