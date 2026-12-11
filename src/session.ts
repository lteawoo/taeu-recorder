import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { launchBrowser } from './browser.ts'
import type { SceneContext, Session } from './index.ts'
import { inject } from './inject.ts'
import { type Project, storeFile } from './project.ts'

/** `tvr login`이 로그인 상태를 남기는 자리. capture.storageState를 적지 않으면 이것을 쓴다 */
export const authFile = (project: Project) => path.join(project.dir, '.auth', 'state.json')

export const load = async <T>(file: string): Promise<T> => (await import(pathToFileURL(file).href)).default as T

/** 로그인 상태 파일. 프로젝트가 정한 파일이 없으면 예외, 정하지 않았으면 `tvr login`이 남긴 것(없으면 undefined) */
export function storageStateOf(project: Project): string | undefined {
  if (project.capture.storageState) {
    const file = path.resolve(project.dir, project.capture.storageState)
    if (!existsSync(file)) {
      throw new Error(`capture.storageState not found: ${file}`)
    }
    return file
  }
  return existsSync(authFile(project)) ? authFile(project) : undefined
}

export interface OpenSession {
  browser: Browser
  context: BrowserContext
  page: Page
  sceneContext: SceneContext
  saveStore(): void
}

/** 촬영과 살펴보기가 같은 조건(로그인 상태, 보정 스타일, session.ts)으로 화면을 보게 한다 */
export async function openSession(project: Project, options: { headed: boolean }): Promise<OpenSession> {
  mkdirSync(path.dirname(storeFile(project)), { recursive: true })
  const store: Record<string, unknown> = existsSync(storeFile(project)) ? JSON.parse(readFileSync(storeFile(project), 'utf8')) : {}
  const saveStore = () => writeFileSync(storeFile(project), JSON.stringify(store, null, 2))

  const browser = await launchBrowser({ headless: !options.headed })
  try {
    const context = await browser.newContext({ viewport: project.size, locale: project.locale, ignoreHTTPSErrors: true, storageState: storageStateOf(project) })
    const page = await context.newPage()
    await page.addInitScript(inject, { css: project.capture.css, effects: project.theme.effects })
    const fileUrl = (relative: string) => pathToFileURL(path.resolve(project.dir, relative)).href
    const sceneContext: SceneContext = { page, context, store, projectDir: project.dir, fileUrl }

    const sessionFile = path.join(project.dir, 'session.ts')
    if (existsSync(sessionFile)) {
      await (await load<Session>(sessionFile))(sceneContext)
    }
    return { browser, context, page, sceneContext, saveStore }
  } catch (error) {
    await browser.close()
    throw error
  }
}
