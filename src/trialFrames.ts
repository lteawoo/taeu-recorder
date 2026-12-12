// The desktop runner caps stdout lines at 64 KiB. Drop whole frames under
// backpressure; never wait for the UI on the recording path.
const CHUNK = 48 * 1024
const MAX = 8 * 1024 * 1024

export function frameWriter(output: { writableNeedDrain: boolean; write: (text: string) => unknown }) {
  let next = 0
  return (jpeg: Buffer, now = performance.now()) => {
    if (now < next || output.writableNeedDrain || jpeg.length > MAX * 3 / 4) return
    next = now + 100
    const data = jpeg.toString('base64')
    for (let i = 0; i < data.length; i += CHUNK) {
      const end = i + CHUNK >= data.length
      output.write(`@frame ${i} ${end ? '.' : '+'}${data.slice(i, i + CHUNK)}\n`)
    }
  }
}

export function frameReader(show: (src: string) => void) {
  let pending = ''
  return (line: string) => {
    if (!line.startsWith('@frame ')) return false
    const part = /^@frame (\d+) ([+.])([A-Za-z0-9+/]+=*)$/.exec(line)
    if (part?.[1] === '0') pending = ''
    if (!part || Number(part[1]) !== pending.length || pending.length + part[3].length > MAX) {
      pending = ''
      return true
    }
    pending += part[3]
    if (part[2] === '.') {
      if (pending.startsWith('/9j/') && pending.length % 4 === 0) show('data:image/jpeg;base64,' + pending)
      pending = ''
    }
    return true
  }
}
