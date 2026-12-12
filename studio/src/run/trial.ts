import { frameReader } from '../../../src/trialFrames.ts'

export function trialStream() {
  let frame = ''
  const listeners = new Set<() => void>()
  const read = frameReader(src => {
    frame = src
    listeners.forEach(update => update())
  })
  return {
    read,
    snapshot: () => frame,
    subscribe(update: () => void) {
      listeners.add(update)
      return () => { listeners.delete(update) }
    },
  }
}
