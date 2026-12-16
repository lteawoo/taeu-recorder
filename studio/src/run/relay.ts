import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'

export async function relay(root: string, dir: string, show: (line: string) => void) {
  const id = crypto.randomUUID()
  let closed = false
  const stop = () => {
    if (closed) return
    closed = true
    void bridge.kill(id).catch(() => {})
  }
  const ready = await new Promise<boolean>(resolve => {
    const timer = setTimeout(() => resolve(false), 2500)
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      resolve(ok)
    }
    bridge.run({ id, program: 'node', args: [joinPath(root, 'src', 'live.ts'), id, dir], cwd: root }, (line, stream) => {
      if (stream !== 'stdout' || closed) return
      if (line === '@ready') finish(true)
      else show(line)
    }, () => finish(false)).then(() => {
      if (closed) void bridge.kill(id).catch(() => {})
    }, () => finish(false))
  })
  if (!ready) stop()
  return { id: ready ? id : undefined, stop }
}
