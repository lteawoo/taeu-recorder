import type { FrameSize } from './theme.ts'

export const kinds = ['zoom', 'blur', 'mosaic', 'spot', 'arrow', 'callout', 'number'] as const
export interface Effect {
  kind: typeof kinds[number]
  from: number
  to: number
  x: number
  y: number
  endX?: number
  endY?: number
  width?: number
  height?: number
  zoom?: number
  text?: string
}

export interface Brand { name: string; color: string }

export function region(e: Effect, size: FrameSize) {
  const even = (n: number) => 2 * Math.floor(n / 2)
  const width = Math.max(2, even(size.width * (e.width ?? 25) / 100))
  const height = Math.max(2, even(size.height * (e.height ?? 15) / 100))
  const x = Math.min(size.width - width, even(e.x * size.width / 100))
  const y = Math.min(size.height - height, even(e.y * size.height / 100))
  return { x, y, width, height }
}

const escape = (s: string) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function brandHtml(b?: Brand) {
  return b?.name ? `<div style="position:fixed;right:2%;top:3%;background:${b.color};color:white;font:bold 2vw sans-serif;padding:.4em .8em;border-radius:.5em;max-width:60%;overflow-wrap:anywhere">${escape(b.name)}</div>` : ''
}

export function annotation(e: Effect, stage: FrameSize & { x: number; y: number }, color = '#7c3aed') {
  const box = region(e, stage)
  const position = `position:fixed;left:${stage.x + box.x}px;top:${stage.y + box.y}px;pointer-events:none;`
  if (e.kind === 'spot') return `<div style="${position}width:${box.width}px;height:${box.height}px;outline:4px solid ${color};box-shadow:0 0 0 200vmax #0008"></div>`
  if (e.kind === 'arrow') return `<div style="${position}width:${box.width}px;height:${box.height}px;background:${color};clip-path:polygon(0 37%,65% 37%,65% 0,100% 50%,65% 100%,65% 63%,0 63%)"></div>`
  if (e.kind !== 'number' && e.kind !== 'callout') return ''
  const numbered = e.kind === 'number'
  const style = numbered ? 'min-width:2em;border-radius:2em;text-align:center' : `max-width:${box.width}px;border-radius:.6em .6em .6em 0;overflow-wrap:anywhere`
  return `<div style="${position}font:bold 2vw sans-serif;color:white;padding:.4em;background:${color};${style}">${escape(e.text || (numbered ? '1' : '…'))}</div>`
}

export function effectWindow(from: number, to: number) {
  return `gte(t,${from})*lt(t,${to})`
}

// Mask the source before moving the camera, so the masked area follows the pan.
export function effectFilters(effects: Effect[], size: FrameSize, index: number) {
  const masks = effects.filter((e) => e.kind === 'blur' || e.kind === 'mosaic')
  const cameras = effects.filter((e) => e.kind === 'zoom')
  if (!masks.length && !cameras.length) return ''
  const scale = `scale=${size.width}:${size.height},setsar=1,`
  return scale + [...masks, ...cameras].map((e, k) => {
    const id = 'fx' + index + '_' + k
    const { width, height, x, y } = region(e, size)
    let filter = `crop=${width}:${height}:${x}:${y},` + (e.kind === 'blur' ? 'gblur=sigma=18' : 'pixelize=w=16:h=16')
    if (e.kind === 'zoom') {
      const z = e.zoom ?? 2
      const offset = (axis: string, a: number, b = a) =>
        `'(${axis})*(${a}+${b - a}*clip((t-${e.from})/${e.to - e.from},0,1))/100'`
      filter = `crop=iw/${z}:ih/${z}:${offset('iw-ow', e.x, e.endX)}:${offset('ih-oh', e.y, e.endY)},scale=${size.width}:${size.height}`
    }
    const at = e.kind === 'zoom' ? '0:0' : x + ':' + y
    return `split[${id}b][${id}e];[${id}e]${filter}[${id}p];[${id}b][${id}p]overlay=${at}:enable='${effectWindow(e.from, e.to)}',`
  }).join('')
}
