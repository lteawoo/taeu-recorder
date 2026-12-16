import { liveView } from './live.ts'
import { forgetScreen, observe } from './siteKnowledge.ts'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from 'playwright-core'
import { msg } from './messages.ts'
import type { Project } from './project.ts'
import type { Recorder } from './recorder.ts'
import { detectAuthRequired, openSession } from './session.ts'
import { createStage } from './stage.ts'

/** 살펴보기 전에 차례로 할 조작 하나 */
export type ProbeAction =
  | { kind: 'goto'; url: string }
  | { kind: 'click' | 'hover'; selector: string }
  | { kind: 'fill'; selector: string; text: string }
  | { kind: 'press'; key: string }
  | { kind: 'wait'; ms: number }

export interface ProbeOptions {
  url?: string
  actions: ProbeAction[]
  /** 이 요소를 확대한 화면도 남긴다. 확대가 어긋나는 사이트인지 볼 때 쓴다 */
  zoom?: string
  /** 캡처와 요소 목록을 이 이름으로도 남긴다(.probe/screens/). 화면별로 모아 둘 때 쓴다 */
  save?: string
  headed: boolean
}

const FILL_SEPARATOR = '::'
const SNAPSHOT_LINES = 400
const SETTLE_MS = 5000
// 없는 요소를 찾느라 오래 붙잡히면 탐색이 느려진다
const ACTION_TIMEOUT_MS = 8000

/** `click=<selector>` `hover=<selector>` `fill=<selector>::<글>` `press=<키>` `wait=<ms>` `goto=<주소>` */
export function parseAction(raw: string): ProbeAction {
  const at = raw.indexOf('=')
  const kind = at < 0 ? raw : raw.slice(0, at)
  const value = at < 0 ? '' : raw.slice(at + 1)
  if (value === '') {
    throw new Error(`invalid --do "${raw}" (expected kind=value)`)
  }
  if (kind === 'click' || kind === 'hover') {
    return { kind, selector: value }
  }
  if (kind === 'fill') {
    const cut = value.lastIndexOf(FILL_SEPARATOR)
    if (cut <= 0) {
      throw new Error(`invalid --do "${raw}" (expected fill=<selector>${FILL_SEPARATOR}<text>)`)
    }
    return { kind, selector: value.slice(0, cut), text: value.slice(cut + FILL_SEPARATOR.length) }
  }
  if (kind === 'press') {
    return { kind, key: value }
  }
  if (kind === 'goto') {
    return { kind, url: value }
  }
  if (kind === 'wait') {
    const ms = Number(value)
    if (!Number.isFinite(ms) || ms < 0) {
      throw new Error(`invalid --do "${raw}" (wait needs milliseconds)`)
    }
    return { kind, ms }
  }
  throw new Error(`invalid --do "${raw}" (kind must be goto, click, hover, fill, press or wait)`)
}

const describe = (action: ProbeAction) => {
  if (action.kind === 'goto') {
    return `goto ${action.url}`
  }
  if (action.kind === 'fill') {
    return `fill ${action.selector} ← ${JSON.stringify(action.text)}`
  }
  if (action.kind === 'press') {
    return `press ${action.key}`
  }
  return action.kind === 'wait' ? `wait ${action.ms}ms` : `${action.kind} ${action.selector}`
}

async function perform(page: Page, action: ProbeAction) {
  if (action.kind === 'goto') {
    await page.goto(action.url)
  } else if (action.kind === 'click') {
    await page.locator(action.selector).first().click()
  } else if (action.kind === 'hover') {
    await page.locator(action.selector).first().hover()
  } else if (action.kind === 'fill') {
    await page.locator(action.selector).first().fill(action.text)
  } else if (action.kind === 'press') {
    await page.keyboard.press(action.key)
  } else if (action.kind === 'wait') {
    await page.waitForTimeout(action.ms)
  }
  // 끝없이 요청을 보내는 화면도 있어서 조용해지기를 오래 기다리지 않는다
  await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => {})
}

interface ScrollInfo {
  window: { scrolls: boolean; height: number; viewport: number }
  inner: { selector: string; height: number; viewport: number }[]
}

const readScroll = (page: Page) =>
  page.evaluate((): ScrollInfo => {
    const name = (el: Element) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].slice(0, 2).map((cls) => `.${cls}`).join('')
    const root = document.scrollingElement ?? document.documentElement
    const inner = [...document.querySelectorAll('body *')]
      .filter((el) => {
        const overflow = getComputedStyle(el).overflowY
        return (overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 20 && el.clientHeight > 200
      })
      .sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)
      .slice(0, 3)
      .map((el) => ({ selector: name(el), height: el.scrollHeight, viewport: el.clientHeight }))
    return { window: { scrolls: root.scrollHeight > window.innerHeight + 1, height: root.scrollHeight, viewport: window.innerHeight }, inner }
  })

const noRecorder: Recorder = { pause() {}, resume: async () => {}, time: () => 0, stop: async () => 0 }

/** 촬영과 같은 조건으로 화면을 열어 보고 주소·스크롤 구조·화면 요소 목록·캡처를 남긴다. 조작이 실패해도 그 시점의 화면을 남기고 false를 돌려준다 */
export async function probe(project: Project, options: ProbeOptions): Promise<boolean> {
  const start = options.url ?? project.site
  if (!start && options.actions[0]?.kind !== 'goto') {
    throw new Error('no url — pass one, or set "site" in project.yml')
  }
  const dir = path.join(project.dir, '.probe')
  mkdirSync(dir, { recursive: true })
  if (options.save) forgetScreen(project, options.save)
  const { browser, context, page } = await openSession(project, { headed: options.headed })
  page.setDefaultTimeout(ACTION_TIMEOUT_MS)
  let status = 0
  page.on('response', response => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) status = response.status()
  })
  const notes: string[] = []
  context.on('page', (opened) => {
    notes.push(msg('probeNewWindow', { url: opened.url() || msg('probeNoUrl') }))
  })
  page.on('dialog', (dialog) => {
    notes.push(msg('probeDialog', { type: dialog.type(), text: dialog.message() }))
    dialog.dismiss().catch(() => {})
  })

  const live = liveView(page, project.dir, 'probe', project.site)
  let completed = false
  let failure: string | null = null
  try {
    try {
      if (start) {
        await perform(page, { kind: 'goto', url: start })
      }
      for (const action of options.actions) {
        console.log(`> ${describe(action)}`)
        await perform(page, action)
      }
    } catch (error) {
      failure = (error as Error).message.split('\n')[0]
    }

    if (!failure && options.save && (status >= 400 || await detectAuthRequired(page, project.site))) {
      failure = status >= 400 ? 'HTTP ' + status : 'Sign-in required'
    }
    if (live) await live.sample()
    const shot = path.join(dir, 'shot.png')
    await page.screenshot({ path: shot })
    const snapshot = await page.locator('body').ariaSnapshot()
    const snapshotFile = path.join(dir, 'snapshot.yml')
    writeFileSync(snapshotFile, snapshot)
    if (options.save && !failure) {
      const screens = path.join(dir, 'screens')
      mkdirSync(screens, { recursive: true })
      copyFileSync(shot, path.join(screens, `${options.save}.png`))
      writeFileSync(path.join(screens, `${options.save}.yml`), `# ${page.url()}\n${snapshot}`)
    }
    const scroll = await readScroll(page)

    console.log(`url: ${page.url()}`)
    console.log(`title: ${await page.title()}`)
    console.log(scroll.window.scrolls ? msg('probeWindowScrolls', { height: scroll.window.height, viewport: scroll.window.viewport }) : msg('probeWindowFixed'))
    for (const box of scroll.inner) {
      console.log(msg('probeInnerScroll', { selector: box.selector, height: box.height, viewport: box.viewport }))
    }
    for (const note of notes) {
      console.log(`note: ${note}`)
    }
    console.log(`screenshot: ${shot}`)

    if (options.zoom && !failure) {
      const { stage, dispose } = createStage({ page, context, recorder: noRecorder, marks: {}, store: {}, projectDir: project.dir, speed: 4 })
      try {
        const target = page.locator(options.zoom).first()
        await stage.zoom(target, 1.8, { spot: target })
        await page.waitForTimeout(300)
        const zoomed = path.join(dir, 'zoom.png')
        await page.screenshot({ path: zoomed })
        console.log(msg('probeZoom', { file: zoomed }))
      } catch (error) {
        failure = `zoom ${options.zoom}: ${(error as Error).message.split('\n')[0]}`
      } finally {
        dispose()
      }
    }

    if (!failure && options.save) {
      try {
        if (project.site && new URL(project.site).origin !== new URL(page.url()).origin) throw new Error('Different site')
        const visual = await page.locator('canvas:visible,video:visible,iframe:visible,img:visible,svg:visible:not(.tvr-cursor svg)').count()
        observe(project, { kind: 'screen', name: options.save, actions: options.actions.map(a => a.kind).slice(0, 50),
          surface: visual ? snapshot.trim() ? 'mixed' : 'visual' : 'elements' })
      } catch { console.warn('Could not cache screen observation') }
    }
    const lines = snapshot.split('\n')
    console.log(
      lines.length > SNAPSHOT_LINES
        ? msg('probeSnapshotCut', { count: lines.length, shown: SNAPSHOT_LINES, file: snapshotFile })
        : msg('probeSnapshot', { count: lines.length, file: snapshotFile }),
    )
    console.log(lines.slice(0, SNAPSHOT_LINES).join('\n'))
    if (failure) {
      console.log(`failed: ${failure}`)
    }
    completed = !failure
  } finally {
    live?.close(completed)
    await browser.close()
  }
  return failure === null
}
