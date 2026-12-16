// Studio builds without the engine's runtime dependencies. Keep this JSON contract type-only.
type Surface = 'visual' | 'elements' | 'mixed' | 'unknown'

export type Preparation = {
  scope: string
  at: number
  run: string
  status: 'checking' | 'ready' | 'partial' | 'login' | 'expired' | 'denied' | 'failed' | 'quota' | 'stopped'
  access: 'unknown' | 'open' | 'session' | 'authenticated'
  surface: Surface
  scroll: boolean
  changed: boolean
  blocked: boolean
  hints: ('keyboard' | 'pointer' | 'drag' | 'scroll' | 'touch' | 'text')[]
  evidence?: string
}

export type SiteContext = {
  preparation?: Preparation
  count: number
  matches: {
    at: number
    name: string
    kind: 'screen' | 'scene'
    actions: ('click' | 'hover' | 'press' | 'fill' | 'goto' | 'wait')[]
    surface: Surface
  }[]
}
