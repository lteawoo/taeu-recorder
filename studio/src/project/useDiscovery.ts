import type { BrowserPreview } from '@/run/browserPreview'
import { useEffect, useRef, useState } from 'react'
import type { Preparation, SiteContext } from '@engine/siteKnowledge'
import { inspectPrompt, parseFinding } from '@/agents/discovery'
import type { AgentProvider } from '@/agents/providers'
import { joinPath } from '@/lib/paths'
import { useRunner } from '@/run/useRunner'
import { engineJson } from './history'

export function useDiscovery(dir: string | null, root: string | null, version: number, dirty: boolean, preview: BrowserPreview) {
  const runner = useRunner()
  const stopped = useRef(false)
  const [phase, setPhase] = useState<'checking' | 'reading'>()
  const [context, setContext] = useState<SiteContext>()
  const [error, setError] = useState<'stopped' | 'failed'>()
  const generation = useRef(0)
  useEffect(() => {
    const ticket = ++generation.current
    let stale = false
    setContext(undefined)
    if (dir && root && !dirty) {
      engineJson<SiteContext>(root, 'discovery.ts', dir, 'lookup').then(data => {
        if (!stale && ticket === generation.current) setContext(data)
      }).catch(() => {})
    }
    return () => { stale = true }
  }, [dir, root, version, dirty])

  useEffect(() => setError(undefined), [dir, dirty, version])

  async function inspect(provider: AgentProvider, model: string, prepare: () => Promise<boolean>) {
    if (!root || !dir || phase) return
    stopped.current = false
    setError(undefined)
    setPhase('checking')
    const id = crypto.randomUUID()
    try {
      if (!(await prepare())) throw new Error()
      await engineJson(root, 'discovery.ts', dir, 'begin', id)
      if (stopped.current) {
        await engineJson(root, 'discovery.ts', dir, 'finish', id, 'stopped')
        throw new Error()
      }
      const scan = await runner.start({
        program: 'node', cwd: root, args: [joinPath(root, 'src', 'discovery.ts'), dir, 'start', id],
      }, () => {}, { view: preview, surface: 'setup' })
      const current = await engineJson<SiteContext>(root, 'discovery.ts', dir, 'lookup')
      if (current.preparation?.run !== id) throw new Error()
      let status = scan.code === 0 ? 'done' : 'failed'
      let result: unknown = null
      if (!stopped.current && status === 'done' && current.preparation.status === 'partial') {
        setPhase('reading')
        const cwd = joinPath(dir, '.probe', 'initial')
        const parser = provider.createParser()
        const command = provider.buildCommand({
          mode: 'suggest', access: 'files', prompt: inspectPrompt, images: [joinPath(cwd, 'start.png')],
          engineRoot: root, projectDir: cwd, model, effort: null, sessionId: null,
        })
        let quota = false
        let success = false
        try {
          const outcome = await runner.start({ ...command, cwd }, line => {
            if (/RESOURCE_EXHAUSTED|quota reached|rate_limit_exceeded/i.test(line)) quota = true
            for (const event of parser.push(line)) {
              if (event.kind === 'result') {
                success = event.ok
                result = parseFinding(event.text)
              }
            }
          })
          if (outcome.code !== 0 || !success) status = quota ? 'quota' : 'failed'
        } catch { status = 'failed' }
      }
      if (stopped.current) status = 'stopped'
      let preparation = await engineJson<Preparation>(root, 'discovery.ts', dir, 'finish', id, status, JSON.stringify(result).slice(0, 2048))
      if (stopped.current && status !== 'stopped') {
        preparation = await engineJson<Preparation>(root, 'discovery.ts', dir, 'finish', id, 'stopped')
      }
      generation.current++
      setContext({ ...current, preparation })
    } catch {
      generation.current++
      setContext(undefined)
      setError(stopped.current ? 'stopped' : 'failed')
    } finally { setPhase(undefined) }
  }
  return { inspect, phase, error, context, stop: () => { stopped.current = true; runner.stop() } }
}
