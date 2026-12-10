import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ffmpeg } from './ffmpeg.ts'
import { type Overlay, captionOverlay, coverOverlay, drawOverlays, sectionOverlay } from './overlays.ts'
import { type Project, type SceneItem, type Take, isScene, takeDir } from './project.ts'
import { type ProgressReporter, parseFfmpegProgressLine } from './progress.ts'
import { DEFAULT_THEME, type FrameSize, type Theme, stageRect } from './theme.ts'

/** 장면 위에 얹는 그림 한 장의 구간(장면 시작부터의 초) */
interface Layer {
  overlay: Overlay
  from: number
  to: number
  fadeIn: number
  fadeOut: number
  text?: string
}

type Segment = { kind: 'cover'; overlay: Overlay; duration: number } | { kind: 'scene'; file: string; duration: number; layers: Layer[] }

const sameSection = (a: SceneItem | undefined, b: SceneItem | undefined) => !!a?.section && !!b?.section && a.section[0] === b.section[0] && a.section[1] === b.section[1]

function readTake(project: Project, name: string): Take & { file: string } {
  const dir = takeDir(project, name)
  const file = path.join(dir, 'take.mp4')
  if (!existsSync(file) || !existsSync(path.join(dir, 'take.json'))) {
    throw new Error(`scene "${name}" has no take — run: tvr record ${path.relative(process.cwd(), project.dir) || '.'} ${name}`)
  }
  return { ...(JSON.parse(readFileSync(path.join(dir, 'take.json'), 'utf8')) as Take), file }
}

export function captionLayers(item: SceneItem, take: Take, fadeSeconds = DEFAULT_THEME.transition.caption): Layer[] {
  const resolve = (ref: string | number) => {
    if (typeof ref === 'number') {
      return ref
    }
    if (ref === 'start') {
      return 0
    }
    if (ref === 'end') {
      return take.duration
    }
    if (!(ref in take.marks)) {
      throw new Error(`scene "${item.scene}": caption refers to mark "${ref}" but the take has ${Object.keys(take.marks).join(', ') || 'no marks'}`)
    }
    return take.marks[ref]
  }
  const clamp = (seconds: number) => Math.min(take.duration, Math.max(0, seconds))
  const starts = item.captions.map((caption) => clamp(resolve(caption.at) + caption.offset))
  return item.captions.flatMap((caption, i) => {
    const from = starts[i]
    const to = clamp(caption.until !== undefined ? resolve(caption.until) : (starts[i + 1] ?? take.duration))
    if (to - from < 0.2) {
      return []
    }
    const fade = Math.min(fadeSeconds, (to - from) / 2)
    return [{ overlay: captionOverlay(caption.text, caption.position), from, to, fadeIn: fade, fadeOut: fade, text: caption.text }]
  })
}

export const srtTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000)
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`
}

export function sceneBaseFilter(size: FrameSize, theme: Theme, fps: number): string {
  const stage = stageRect(size, theme)
  if (stage.x === 0 && stage.y === 0 && stage.width === size.width && stage.height === size.height) {
    return `fps=${fps},setsar=1`
  }
  const padColor = theme.caption.barBackground.replace(/^#/, '0x')
  return `fps=${fps},scale=${stage.width}:${stage.height}:flags=lanczos,pad=${size.width}:${size.height}:${stage.x}:${stage.y}:color=${padColor},setsar=1`
}

export interface RenderOptions {
  gif?: boolean
  gifWidth?: number
  gifFps?: number
  onProgress?: ProgressReporter
}

export interface RenderResult {
  file: string
  seconds: number
  gif?: string
}

export const DEFAULT_GIF_WIDTH = 960
export const DEFAULT_GIF_FPS = 15

export function gifFilter(width = DEFAULT_GIF_WIDTH, fps = DEFAULT_GIF_FPS): string {
  return `fps=${fps},scale='min(${width},iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`
}

/** 찍어 둔 장면에 표지·좌측 위 표기·자막을 얹어 한 편으로 잇는다. 장면을 다시 찍지 않음 */
export async function render(project: Project, options: RenderOptions = {}): Promise<RenderResult> {
  const { transition } = project.theme
  const segments: Segment[] = project.timeline.map((item, i) => {
    if (!isScene(item)) {
      return { kind: 'cover', overlay: coverOverlay(item.cover.title, item.cover.sub), duration: item.cover.seconds }
    }
    const take = readTake(project, item.scene)
    const layers = captionLayers(item, take, transition.caption)
    if (item.section) {
      const prev = project.timeline[i - 1]
      const next = project.timeline[i + 1]
      // 앞뒤가 표지면 표지 전환이 대신 나타나고 사라지게 하고, 같은 표기가 이어지면 끊김 없이 둔다
      const fadeIn = prev && isScene(prev) && !sameSection(prev, item) ? transition.section : 0
      const fadeOut = next && isScene(next) && !sameSection(item, next) ? transition.section : 0
      layers.push({ overlay: sectionOverlay(project, item.section[0], item.section[1]), from: 0, to: take.duration, fadeIn, fadeOut })
    }
    return { kind: 'scene', file: take.file, duration: take.duration, layers }
  })

  const overlays = segments.flatMap((segment) => (segment.kind === 'cover' ? [segment.overlay] : segment.layers.map((layer) => layer.overlay)))
  const pngs = await drawOverlays(project, overlays, (current, total) => {
    options?.onProgress?.({ stage: 'overlay', current, total })
  })
  const pngOf = new Map(overlays.map((overlay, i) => [overlay, pngs[i]]))

  const fps = project.fps
  const inputs: string[] = []
  const graph: string[] = []
  let inputCount = 0
  const still = (overlay: Overlay, seconds: number) => {
    inputs.push('-loop', '1', '-framerate', String(fps), '-t', seconds.toFixed(3), '-i', pngOf.get(overlay) as string)
    return inputCount++
  }

  segments.forEach((segment, i) => {
    if (segment.kind === 'cover') {
      graph.push(`[${still(segment.overlay, segment.duration)}:v]fps=${fps},format=yuv420p,setsar=1[s${i}]`)
      return
    }
    inputs.push('-i', segment.file)
    graph.push(`[${inputCount++}:v]${sceneBaseFilter(project.size, project.theme, fps)}[c${i}_0]`)
    segment.layers.forEach((layer, k) => {
      const fades =
        (layer.fadeIn ? `,fade=t=in:st=${layer.from.toFixed(3)}:d=${layer.fadeIn.toFixed(3)}:alpha=1` : '') +
        (layer.fadeOut ? `,fade=t=out:st=${(layer.to - layer.fadeOut).toFixed(3)}:d=${layer.fadeOut.toFixed(3)}:alpha=1` : '')
      graph.push(`[${still(layer.overlay, segment.duration)}:v]format=rgba${fades}[o${i}_${k}]`)
      graph.push(`[c${i}_${k}][o${i}_${k}]overlay=0:0:enable='between(t,${layer.from.toFixed(3)},${layer.to.toFixed(3)})'[c${i}_${k + 1}]`)
    })
    graph.push(`[c${i}_${segment.layers.length}]format=yuv420p[s${i}]`)
  })

  // 표지가 낀 경계는 겹쳐 넘기고, 장면끼리는 바로 잇는다. 겹친 만큼 전체 길이가 줄어든다
  const starts: number[] = [0]
  let total = segments[0].duration
  let joined = 's0'
  for (let i = 1; i < segments.length; i++) {
    const beside = segments[i - 1].kind === 'cover' || segments[i].kind === 'cover'
    const overlap = beside ? Math.min(transition.cover, segments[i - 1].duration / 2, segments[i].duration / 2) : 0
    graph.push(
      overlap > 0
        ? `[${joined}][s${i}]xfade=transition=fade:duration=${overlap.toFixed(3)}:offset=${(total - overlap).toFixed(3)},fps=${fps}[j${i}]`
        : `[${joined}][s${i}]concat=n=2:v=1:a=0,fps=${fps}[j${i}]`,
    )
    starts.push(total - overlap)
    total += segments[i].duration - overlap
    joined = `j${i}`
  }

  const outDir = path.join(project.dir, 'out')
  mkdirSync(outDir, { recursive: true })
  mkdirSync(path.join(project.dir, '.cache'), { recursive: true })
  const graphFile = path.join(project.dir, '.cache', 'render-graph.txt')
  writeFileSync(graphFile, graph.join(';\n'))
  const file = path.join(outDir, project.name + '.mp4')
  const report = options?.onProgress
  let lastPercent = -1
  if (report) {
    report({ stage: 'encode', percent: 0 })
    lastPercent = 0
  }
  await ffmpeg(
    [...inputs, '-filter_complex_script', graphFile, '-map', `[${joined}]`, '-an'].concat(['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-y', file]),
    report
      ? {
          onStdoutLine: (line) => {
            const percent = parseFfmpegProgressLine(line, total)
            if (percent !== null && percent > lastPercent) {
              lastPercent = percent
              report({ stage: 'encode', percent })
            }
          },
        }
      : undefined,
  )

  const cues = segments.flatMap((segment, i) =>
    segment.kind === 'scene' ? segment.layers.filter((layer) => layer.text).map((layer) => ({ from: starts[i] + layer.from, to: starts[i] + layer.to, text: layer.text as string })) : [],
  )
  writeFileSync(path.join(outDir, project.name + '.srt'), cues.map((cue, i) => `${i + 1}\n${srtTime(cue.from)} --> ${srtTime(cue.to)}\n${cue.text}\n`).join('\n'))

  let gif: string | undefined
  if (options.gif) {
    gif = path.join(outDir, project.name + '.gif')
    let lastGifPercent = -1
    if (report) {
      report({ stage: 'gif', percent: 0 })
      lastGifPercent = 0
    }
    await ffmpeg(
      ['-i', file, '-vf', gifFilter(options.gifWidth, options.gifFps), '-loop', '0', '-y', gif],
      report
        ? {
            onStdoutLine: (line) => {
              const percent = parseFfmpegProgressLine(line, total)
              if (percent !== null && percent > lastGifPercent) {
                lastGifPercent = percent
                report({ stage: 'gif', percent })
              }
            },
          }
        : undefined,
    )
  }
  return { file, seconds: total, gif }
}
