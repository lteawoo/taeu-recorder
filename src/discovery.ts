import { liveView } from './live.ts'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { launchBrowser } from './browser.ts'
import { loadProject, type Project } from './project.ts'
import { detectAuthRequired, storageStateOf } from './session.ts'
import { finding, initialHash, lookup, preparation, savePreparation, scope, type Preparation } from './siteKnowledge.ts'

async function inspect(p: Project, state: Preparation) {
  if (!p.site || !/^(https?|file):\/\//i.test(p.site)) throw new Error('Missing site')
  const root = new URL(p.site)
  const auth = storageStateOf(p)
  let live: ReturnType<typeof liveView>
  const browser = await launchBrowser({ headless: true })
  try {
    const context = await browser.newContext({
      viewport: p.size, locale: p.locale, storageState: auth,
      serviceWorkers: 'block', acceptDownloads: false,
    })
    const page = await context.newPage()
    await context.routeWebSocket('**/*', socket => {
      state.blocked = true
      void socket.close()
    })
    await context.route('**/*', route => {
      const req = route.request()
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) || (req.isNavigationRequest() && req.frame().page() !== page)) {
        state.blocked = true
        return route.abort()
      }
      return route.continue()
    })
    page.setDefaultTimeout(15000)
    live = liveView(page, p.dir, 'probe', p.site)
    const response = await page.goto(root.href, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {})
    if (response?.status() === 401 || await detectAuthRequired(page, root.href)) {
      state.status = auth && response?.status() === 401 ? 'expired' : 'login'
      return
    }
    if (response?.status() === 403 || new URL(page.url()).origin !== root.origin) {
      state.status = 'denied'
      return
    }
    if (response && !response.ok()) throw new Error('Page unavailable')
    if (p.capture.css) await page.addStyleTag({ content: p.capture.css })
    const info = await page.evaluate(() => {
      const visible = (selector: string) => Array.from(document.querySelectorAll(selector)).some(e => e.getClientRects().length > 0)
      return {
        visual: visible('canvas,video,iframe,svg,img'),
        controls: visible('button,a[href],input,select,textarea,[role=button]'),
        logout: Array.from(document.querySelectorAll('button,a,[role=button]')).some(e =>
          e.getClientRects().length && /^(로그아웃|log ?out|sign out)$/i.test(e.textContent?.trim() ?? '')),
        scroll: document.documentElement.scrollHeight > innerHeight + 1,
      }
    })
    state.access = info.logout ? 'authenticated' : auth ? 'session' : 'open'
    state.scroll = info.scroll
    state.surface = info.visual ? info.controls ? 'mixed' : 'visual' : info.controls ? 'elements' : 'unknown'
    const dir = path.join(p.dir, '.probe', 'initial')
    mkdirSync(dir, { recursive: true })
    const capture = () => page.screenshot({
      mask: [page.locator('input:visible:not([type=button]):not([type=submit]),textarea:visible,[contenteditable=true]:visible')],
      maskColor: '#808080',
    })
    const before = await capture()
    await page.waitForTimeout(400)
    const image = await capture()
    if (new URL(page.url()).origin !== root.origin || await detectAuthRequired(page, root.href)) {
      state.access = 'unknown'
      state.status = 'login'
      return
    }
    state.changed = !before.equals(image)
    writeFileSync(path.join(dir, 'start.png'), image, { mode: 0o600 })
    const controls = await page.locator('body').ariaSnapshot()
    const labels = Array.from(controls.matchAll(/- (button|link|menuitem|tab|heading|textbox|searchbox|combobox) "([^"\n]+)"/gu),
      match => '- ' + match[1] + ' "' + match[2] + '"')
    writeFileSync(path.join(dir, 'start.yml'), labels.slice(0, 150).join('\n'), { mode: 0o600 })
    state.evidence = initialHash(p)
    state.status = 'partial'
  } finally {
    live?.close(state.status === 'partial')
    await browser.close()
  }
}

const [dir, command, run, result, raw] = process.argv.slice(2)
const project = loadProject(dir)
if (command === 'lookup') {
  console.log(JSON.stringify(lookup(project, run ?? '')))
} else if (command === 'begin' || command === 'start') {
  const state: Preparation = {
    run, scope: scope(project), at: Date.now(), status: 'checking', access: 'unknown',
    surface: 'unknown', hints: [], scroll: false, changed: false, blocked: false,
  }
  savePreparation(project, state)
  if (command === 'begin') {
    console.log('true')
  } else {
    try {
      await inspect(project, state)
    } catch {
      state.status = 'failed'
      process.exitCode = 1
    } finally {
      if (preparation(project)?.run === run) savePreparation(project, state)
    }
  }
} else if (command === 'finish') {
  const state = preparation(project)
  if (!state || state.run !== run) throw new Error('Preparation changed')
  if (result === 'stopped' || result === 'failed' || result === 'quota') state.status = result
  else if (state.status === 'partial') {
    let candidate: unknown
    try { candidate = JSON.parse(raw) } catch { candidate = null }
    const parsed = finding.safeParse(candidate)
    if (parsed.success && parsed.data.view === 'login') {
      state.status = 'login'
      state.access = 'unknown'
    } else if (parsed.success && parsed.data.view === 'visible') {
      state.hints = [...new Set(parsed.data.hints)]
      if (!state.blocked && !existsSync(path.join(dir, 'session.ts'))) state.status = 'ready'
    }
  }
  savePreparation(project, state)
  console.log(JSON.stringify(state))
} else throw new Error('Unknown discovery command')
