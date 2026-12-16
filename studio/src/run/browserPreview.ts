import { frameReader } from '../../../src/trialFrames.ts'

export type Surface = 'agent' | 'setup' | 'editor'
type Status = 'live' | 'done' | 'failed'
type View = {
  surface: Surface
  kind: 'probe' | 'record'
  status: Status
  src: string
  expanded: boolean
  folded: boolean
}

export function browserPreview() {
  let state: View | null = null
  let generation = 0
  const listeners = new Set<() => void>()
  function set(next: View | null) {
    state = next
    listeners.forEach(update => update())
  }
  function clear() {
    generation++
    set(null)
  }
  function begin(surface: Surface) {
    clear()
    const ticket = generation
    let kind: View['kind'] | undefined
    let closed = false
    let folded = false
    const accept = frameReader(src => {
      if (!kind || closed || generation !== ticket) return
      set({ surface, kind, src, status: 'live', folded: state?.status === 'live' ? state.folded : folded,
        expanded: state?.status === 'live' ? state.expanded : surface === 'editor' })
    })
    function finish(status: Status) {
      kind = undefined
      if (!state || state.status !== 'live') return
      folded = state.folded
      if (status === 'done' && surface !== 'agent') set(null)
      else set({ ...state, status, expanded: surface === 'editor', folded: status === 'done' })
    }
    return {
      read(line: string) {
        if (closed || generation !== ticket) return false
        if (line === '@live probe' || line === '@live record') {
          kind = line === '@live probe' ? 'probe' : 'record'
        } else if (line === '@live hidden') {
          kind = undefined
          set(null)
        } else if (line === '@live done') finish('done')
        else if (line === '@live failed') finish('failed')
        else return accept(line)
        return true
      },
      end(stopped: boolean) {
        if (closed || generation !== ticket) return
        if (stopped) set(null)
        else finish('failed')
        closed = true
      },
    }
  }
  return {
    begin, clear,
    dismiss() {
      if (state?.status !== 'live') set(null)
    },
    snapshot: () => state,
    subscribe(update: () => void) {
      listeners.add(update)
      return () => { listeners.delete(update) }
    },
    toggle() {
      if (state) set({ ...state, expanded: !state.expanded, folded: false })
    },
    fold() {
      if (state) set({ ...state, expanded: state.surface === 'editor' && state.folded, folded: !state.folded })
    },
  }
}

export type BrowserPreview = ReturnType<typeof browserPreview>
