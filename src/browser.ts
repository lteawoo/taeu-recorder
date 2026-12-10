import { existsSync } from 'node:fs'
import { type Browser, type LaunchOptions, chromium } from 'playwright-core'
import { msg } from './messages.ts'

const CHANNELS = ['msedge', 'chrome'] as const

let resolved: Pick<LaunchOptions, 'channel' | 'executablePath'> | null = null

function candidates(): Pick<LaunchOptions, 'channel' | 'executablePath'>[] {
  const configured = process.env.TVR_BROWSER?.trim()
  if (configured) {
    if (configured === 'chromium') {
      return [{}]
    }
    if (existsSync(configured)) {
      return [{ executablePath: configured }]
    }
    return [{ channel: configured }]
  }
  if (resolved) {
    return [resolved]
  }
  return [...CHANNELS.map((channel) => ({ channel })), {}]
}

const isMissingBrowser = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return /not found|doesn't exist|Executable doesn't exist|Cannot find/i.test(message)
}

/** 마지막으로 띄우는 데 성공한 브라우저의 이름(채널명·실행 경로·chromium). 아직 없으면 빈 글 */
export function launchedWith(): string {
  if (!resolved) {
    return ''
  }
  return resolved.channel ?? resolved.executablePath ?? 'chromium'
}

/** 브라우저 실행. TVR_BROWSER 환경 변수(채널명·실행 경로·chromium) → 설치된 Edge → Chrome → Playwright Chromium 순 */
export async function launchBrowser(options: { headless?: boolean } = {}): Promise<Browser> {
  const list = candidates()
  let lastError: unknown
  for (const target of list) {
    try {
      const browser = await chromium.launch({ ...target, headless: options.headless })
      resolved = target
      return browser
    } catch (error) {
      lastError = error
      if (list.length === 1 || !isMissingBrowser(error)) {
        throw error
      }
    }
  }
  throw new Error(
    `${msg('browserMissing')}\n${lastError instanceof Error ? lastError.message : String(lastError)}`,
  )
}
