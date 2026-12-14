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

const DRAFT_DIR = /[\\/]\.studio[\\/]drafts[\\/][0-9a-f-]{36}[\\/]project$/i

/** 초안 작업 폴더(.studio/drafts/<id>/project)일 때 원본 프로젝트 폴더를 돌려준다 */
export function draftParentRoot(dir: string): string | null {
  const normalized = path.resolve(dir)
  return DRAFT_DIR.test(normalized) ? path.resolve(normalized, '..', '..', '..', '..') : null
}

export const load = async <T>(file: string): Promise<T> => (await import(pathToFileURL(file).href)).default as T

/** 로그인 상태 파일. 프로젝트가 정한 파일이 없으면 예외, 정하지 않았으면 `tvr login`이 남긴 것(초안은 원본 프로젝트 것도 참조) */
export function storageStateOf(project: Project): string | undefined {
  const parent = draftParentRoot(project.dir)
  if (project.capture.storageState) {
    const file = path.resolve(project.dir, project.capture.storageState)
    if (existsSync(file)) return file
    if (parent) {
      const inherited = path.resolve(parent, project.capture.storageState)
      if (existsSync(inherited)) return inherited
    }
    throw new Error(`capture.storageState not found: ${file}`)
  }
  if (existsSync(authFile(project))) return authFile(project)
  if (parent) {
    const inherited = path.join(parent, '.auth', 'state.json')
    if (existsSync(inherited)) return inherited
  }
  return undefined
}

const LOGIN_PATH = /(?:^|\/)(?:login|signin|sign-in|sso|ssologin)(?:[/?#]|$)/i
const SSO_URL = /(?:login|signin|sign-in|sso|oauth|auth|redirect_uri=)/i

export function isLoginUrl(url: string, site?: string): boolean {
  if (!url || url === 'about:blank') return false
  try {
    const current = new URL(url)
    if (LOGIN_PATH.test(current.pathname)) return true
    if (site) {
      const origin = new URL(site)
      if (current.hostname !== origin.hostname && SSO_URL.test(url)) return true
    }
  } catch {
    return false
  }
  return false
}

/** 현재 페이지가 로그인/SSO 화면으로 막혀 있으면 그 주소를, 아니면 null을 돌려준다 */
export async function detectAuthRequired(page: Page, site?: string): Promise<string | null> {
  const url = page.url()
  if (isLoginUrl(url, site)) return url
  const hasPassword = await page.locator('input[type="password"]').first().isVisible({ timeout: 300 }).catch(() => false)
  return hasPassword ? url : null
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
