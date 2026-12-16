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
      const image = await page.screenshot({
        type: 'jpeg', quality: 68, timeout: 800,
        mask: [page.locator('input:visible:not([type=button]):not([type=submit]),textarea:visible,[contenteditable=true]:visible,iframe:visible')],
        maskColor: '#808080',
      })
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
