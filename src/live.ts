import { realpathSync } from 'node:fs'
import { connect, createServer, type Socket } from 'node:net'
import { createInterface } from 'node:readline'
import type { Page } from 'playwright-core'
import { detectAuthRequired } from './session.ts'
import { frameWriter } from './trialFrames.ts'

function address(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Invalid preview id')
  return process.platform === 'win32' ? '\\\\.\\pipe\\tvr-' + id : '/tmp/tvr-' + id + '.sock'
}

// Agent subprocesses own their stdout. Only the relay writes preview lines to Studio.
if (import.meta.main) {
  const [id, dir] = process.argv.slice(2)
  const root = JSON.stringify(realpathSync(dir))
  let current: Socket | undefined
  const server = createServer(socket => {
    socket.on('error', () => {})
    const lines = createInterface({ input: socket })
    let live = false
    socket.on('close', () => {
      if (socket !== current) return
      current = undefined
      if (live) process.stdout.write('@live failed\n')
    })
    let first = true
    lines.on('line', line => {
      if (first) {
        first = false
        if (line !== root) return socket.destroy()
        current?.destroy()
        current = socket
        return
      }
      if (current !== socket) return
      if (line.length > 50000 || !/^@(frame |live (probe|record|done|failed|hidden)$)/.test(line)) return socket.destroy()
      if (line.startsWith('@live ')) live = line === '@live record' || line === '@live probe'
      if (!process.stdout.write(line + '\n')) {
        socket.pause()
        process.stdout.once('drain', () => socket.resume())
      }
    })
  })
  server.listen(address(id), () => console.log('@ready'))
  const stop = () => { current?.destroy(); server.close(() => process.exit(0)) }
  process.once('SIGTERM', stop)
  process.stdout.on('error', stop)
  const parent = process.ppid
  setInterval(() => { if (process.ppid !== parent) stop() }, 3000).unref()
}

// Playwright screenshot masks change the page and can leak into the recording.
// Composite the preview in a separate blank context instead.
export function previewFields(page: Page) {
  return page.locator('input:visible:not([type=button]):not([type=submit]),textarea:visible,[contenteditable]:not([contenteditable="false" i]):visible,iframe:visible')
}

async function bounds(page: Page) {
  return previewFields(page).evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }))
}

async function maskedCopy(blank: Page, frame: Buffer, boxes: Awaited<ReturnType<typeof bounds>>) {
  const jpeg = await blank.evaluate(async ({ src, boxes }) => {
    const image = new Image()
    image.src = 'data:image/jpeg;base64,' + src
    await image.decode()
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1280 / image.width)
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.scale(scale, scale)
    ctx.drawImage(image, 0, 0)
    ctx.fillStyle = '#808080'
    for (const box of boxes) ctx.fillRect(box.x - 2, box.y - 2, box.width + 4, box.height + 4)
    return canvas.toDataURL('image/jpeg', 0.75).split(',')[1]
  }, { src: frame.toString('base64'), boxes })
  return Buffer.from(jpeg, 'base64')
}

export function liveView(page: Page, dir: string, kind: 'probe' | 'record', site?: string) {
  const id = process.env.TVR_LIVE_ID
  if (!id) return
  let socket: Socket | undefined
  if (id !== 'direct') {
    try {
      socket = connect(address(id))
      socket.on('error', () => {})
      socket.write(JSON.stringify(realpathSync(dir)) + '\n')
    } catch { socket?.destroy(); return }
  }
  const out = socket ?? process.stdout
  const frame = frameWriter(out)
  let closed = false
  let busy = false
  let visible = false
  let blank: Page | undefined
  const hide = () => {
    if (!closed && visible) out.write('@live hidden\n')
    visible = false
  }
  const sample = async () => {
    if (busy || closed || out.destroyed || out.writableNeedDrain) return
    const url = page.url()
    if (url === 'about:blank') return hide()
    busy = true
    try {
      if ((site && new URL(url).origin !== new URL(site).origin) || await detectAuthRequired(page, site)) return hide()
      const boxes = await bounds(page)
      let image = await page.screenshot({ type: 'jpeg', quality: 72, timeout: 800, caret: 'initial', scale: 'css' })
      boxes.push(...await bounds(page))
      if (boxes.length) {
        blank ??= await page.context().browser()!.newPage()
        if (closed) return
        image = await maskedCopy(blank, image, boxes)
      }
      if (closed || out.destroyed || url !== page.url() || await detectAuthRequired(page, site)) return hide()
      if (closed || out.destroyed) return
      if (!visible) out.write('@live ' + kind + '\n')
      visible = true
      frame(image)
    } catch { hide() }
    finally { busy = false }
  }
  const timer = setInterval(sample, 200)
  timer.unref()
  void sample()
  return {
    sample,
    close(ok: boolean) {
      closed = true
      clearInterval(timer)
      if (!out.destroyed) out.write(ok ? '@live done\n' : '@live failed\n')
      socket?.end()
    },
  }
}
