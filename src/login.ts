import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { launchBrowser } from './browser.ts'
import { msg } from './messages.ts'
import type { Project } from './project.ts'
import { authFile } from './session.ts'

const SAVE_EVERY_MS = 2000

/** 창을 띄워 사람이 직접 로그인하게 하고, 창을 닫을 때까지의 로그인 상태를 프로젝트에 남긴다 */
export async function login(project: Project, url: string): Promise<string> {
  const file = authFile(project)
  mkdirSync(path.dirname(file), { recursive: true })
  const browser = await launchBrowser({ headless: false })
  try {
    const context = await browser.newContext({ viewport: null, locale: project.locale, ignoreHTTPSErrors: true, storageState: existsSync(file) ? file : undefined })
    const page = await context.newPage()
    await page.goto(url)
    console.log(msg('loginPrompt'))

    // 창이 닫힌 뒤에는 상태를 읽을 수 없어서, 열려 있는 동안 주기적으로 저장해 둔다
    const save = () => context.storageState({ path: file }).then(() => undefined, () => undefined)
    const timer = setInterval(save, SAVE_EVERY_MS)
    try {
      await Promise.race([page.waitForEvent('close', { timeout: 0 }), new Promise((resolve) => browser.once('disconnected', resolve))])
      await save()
    } finally {
      clearInterval(timer)
    }
  } finally {
    await browser.close().catch(() => {})
  }
  if (!existsSync(file)) {
    throw new Error(msg('loginNotSaved'))
  }
  return file
}
