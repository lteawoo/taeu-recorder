import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'

export interface Comparison {
  revision: string
  changes: { name: string; before: string | null; current: string | null }[]
}

export function historyCommand<T>(engineRoot: string, dir: string, action: string, ...args: string[]): Promise<T> {
  return engineJson<T>(engineRoot, 'snapshots.ts', dir, action, ...args)
}

export function engineJson<T>(engineRoot: string, script: string, ...args: string[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let output = ''
    let error = ''
    bridge.run({
      id: crypto.randomUUID(), program: 'node', cwd: engineRoot,
      args: [joinPath(engineRoot, 'src', script), ...args],
    }, (line, stream) => {
      if (stream === 'stdout') output += line
      else error += line
    }, (code) => {
      if (code !== 0) return reject(new Error(error || String(code)))
      try { resolve(JSON.parse(output)) } catch (cause) { reject(cause) }
    }).catch(reject)
  })
}
