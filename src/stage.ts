import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { BrowserContext, Locator, Page } from 'playwright-core'
import type { Recorder } from './recorder.ts'

export interface PointOptions {
  /** 이동 시간(ms) */
  ms?: number
  /** 요소 안 상대 위치(0~1). 요소 밖을 가리키려면 범위를 넘겨도 된다 */
  at?: { x: number; y: number }
}

export interface SpotOptions {
  pad?: number
  /** 강조를 켠 뒤 머무는 시간(ms) */
  hold?: number
  /** 꼬리표 문구. 주면 보라색 테두리와 꼬리표가 붙는다 */
  tag?: string
  /** 꼬리표를 강조 영역 아래에 붙인다 */
  below?: boolean
}

export interface ZoomOptions extends Omit<SpotOptions, 'hold'> {
  ms?: number
  /** 함께 화면에 담을 요소 */
  also?: Locator
  /** 확대와 동시에 강조할 요소 */
  spot?: Locator
}

/** 장면 하나를 찍는 동안 쓰는 조작 도구. 모든 시간 값은 프로젝트 속도 배율로 나뉜다 */
export interface Stage {
  page: Page
  context: BrowserContext
  /** 장면 사이에 넘겨 줄 값. 촬영 폴더에 저장되어 장면 하나만 다시 찍을 때도 남아 있다 */
  store: Record<string, unknown>
  projectDir: string

  wait(ms: number): Promise<void>
  /** 포인터를 요소로 옮긴다 */
  point(target: Locator, options?: PointOptions): Promise<void>
  /** 포인터가 이미 올라가 있는 요소를 물결과 함께 누른다 */
  press(target: Locator): Promise<void>
  click(target: Locator, options?: PointOptions): Promise<void>
  /** 요소를 가운데로 확대. 팝오버·자동완성 목록이 열려 있을 때는 쓰지 않는다 — 위치 계산이 확대 배율만큼 어긋난다 */
  zoom(target: Locator, scale?: number, options?: ZoomOptions): Promise<void>
  /** 확대를 풀면서 강조도 같이 끈다 */
  zoomOut(ms?: number): Promise<void>
  /** 요소를 테두리와 바깥 음영으로 강조. 본문이 스크롤되면 따라가지 않으므로 멈춘 화면에서만 쓴다 */
  spot(target: Locator, options?: SpotOptions): Promise<void>
  spotOff(): Promise<void>
  type(target: Locator, text: string, delay?: number): Promise<void>
  /** 포커스가 있는 곳에 입력(팝오버 안 검색창처럼 따로 가리키기 어려운 입력칸용) */
  keys(text: string, delay?: number): Promise<void>
  /** 요소가 화면 가운데 오도록 부드럽게 스크롤 */
  scrollTo(target: Locator, block?: ScrollLogicalPosition): Promise<void>
  go(url: string): Promise<void>
  /** 프로젝트 폴더 안 파일의 file:// 주소 */
  fileUrl(relative: string): string
  /** 지금 시점에 이름을 붙인다. 자막이 이 이름으로 시작·끝을 잡는다 */
  mark(name: string): void
  /** 녹화를 멈춘 채로 기다릴 일을 한다. 그 시간은 영상에서 빠진다 */
  cut<T>(work: () => Promise<T>): Promise<T>
}

/** 포인터가 화면에서 보이는 위치. 촬영 세션이 하나를 들고 장면마다 넘겨 주면 장면이 바뀌어도 이어진다 */
export interface PointerState {
  x: number
  y: number
  placed: boolean
}

interface StageInit {
  page: Page
  context: BrowserContext
  recorder: Recorder
  marks: Record<string, number>
  store: Record<string, unknown>
  projectDir: string
  speed: number
  /** 없으면 이 장면만의 위치로 시작한다 */
  pointer?: PointerState
}

export function createStage({ page, context, recorder, marks, store, projectDir, speed, pointer = { x: 0, y: 0, placed: false } }: StageInit): { stage: Stage; dispose(): void } {
  const scaled = (ms: number) => Math.round(ms / speed)
  const pause = (ms: number) => page.waitForTimeout(ms)
  const fx = <T = void>(name: string, ...args: unknown[]) =>
    page.evaluate(([name, args]) => (window as any).__tvr[name as string](...(args as unknown[])), [name, args] as const) as Promise<T>

  // 새 화면이 포인터 위치를 이어받지 못하면(다른 사이트로 넘어갈 때) 여기서 알던 위치에 다시 놓는다
  const onDomContentLoaded = () => {
    if (pointer.placed) {
      fx('restore', pointer.x, pointer.y).catch(() => {})
    }
  }
  page.on('domcontentloaded', onDomContentLoaded)
  const syncMouse = async () => {
    Object.assign(pointer, await fx<{ x: number; y: number }>('pointer'))
    await page.mouse.move(pointer.x, pointer.y)
  }
  const boxOf = async (target: Locator, also?: Locator) => {
    const box = await target.boundingBox()
    if (!box) {
      throw new Error('target is not visible')
    }
    const other = also ? await also.boundingBox() : null
    if (!other) {
      return box
    }
    const x = Math.min(box.x, other.x)
    const y = Math.min(box.y, other.y)
    return { x, y, width: Math.max(box.x + box.width, other.x + other.width) - x, height: Math.max(box.y + box.height, other.y + other.height) - y }
  }
  const spotAt = async (target: Locator, { pad = 6, tag, below = false }: SpotOptions) => {
    const box = await boxOf(target)
    const radius = await target.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0)
    await fx('spot', box, pad, Math.min(radius, 18), tag ?? null, below)
  }

  const stage: Stage = {
    page,
    context,
    store,
    projectDir,
    wait: (ms) => pause(scaled(ms)),
    async point(target, { ms = 600, at = { x: 0.5, y: 0.5 } } = {}) {
      await target.scrollIntoViewIfNeeded()
      const box = await boxOf(target)
      Object.assign(pointer, { x: box.x + box.width * at.x, y: box.y + box.height * at.y, placed: true })
      const duration = scaled(ms)
      await fx('moveTo', pointer.x, pointer.y, duration)
      await pause(duration + 40)
      await page.mouse.move(pointer.x, pointer.y)
    },
    async press(target) {
      await fx('ripple')
      await stage.wait(90)
      await target.click()
    },
    async click(target, options) {
      await stage.point(target, options)
      await stage.wait(100)
      await stage.press(target)
    },
    async zoom(target, scale = 1.6, { ms = 700, also, spot, ...spotOptions } = {}) {
      const box = await boxOf(target, also)
      if (spot) {
        await spotAt(spot, spotOptions)
      }
      const duration = scaled(ms)
      await fx('zoomTo', box, scale, duration)
      await pause(duration + 60)
      await syncMouse()
    },
    async zoomOut(ms = 650) {
      const duration = scaled(ms)
      await fx('spot', null)
      await fx('zoomOut', duration)
      await pause(duration + 60)
      await syncMouse()
    },
    async spot(target, options = {}) {
      await spotAt(target, options)
      await stage.wait(150 + (options.hold ?? 0))
    },
    spotOff: () => fx('spot', null),
    type: (target, text, delay = 70) => target.pressSequentially(text, { delay: scaled(delay) }),
    keys: (text, delay = 150) => page.keyboard.type(text, { delay: scaled(delay) }),
    async scrollTo(target, block = 'center') {
      await target.evaluate((el, block) => el.scrollIntoView({ behavior: 'smooth', block }), block)
      await pause(scaled(850))
    },
    async go(url) {
      await page.goto(url, { waitUntil: 'load' })
    },
    fileUrl: (relative) => pathToFileURL(path.resolve(projectDir, relative)).href,
    mark(name) {
      marks[name] = recorder.time()
    },
    async cut(work) {
      recorder.pause()
      try {
        return await work()
      } finally {
        await recorder.resume()
      }
    },
  }
  return {
    stage,
    dispose() {
      page.off('domcontentloaded', onDomContentLoaded)
    },
  }
}
