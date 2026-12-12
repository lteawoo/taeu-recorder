import { type Boundary, cacheSegments } from './exportCache.ts'
import { annotation, brandHtml, effectFilters, effectWindow } from './effects.ts'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { MIN_CAPTION_SECONDS, captionIntervals, outputInterval, sceneWindow } from './captionTiming.ts'
import { ffmpeg } from './ffmpeg.ts'
import { type Overlay, captionOverlay, coverOverlay, drawOverlays, sectionOverlay } from './overlays.ts'
import { type Project, type SceneItem, type Take, isScene, takeDir } from './project.ts'
import { type ProgressReporter, parseFfmpegProgressLine } from './progress.ts'
import { type RenderedTimeline, renderedTimelineName } from './renderedTimeline.ts'
import { DEFAULT_THEME, type FrameGeometry, type FrameSize, type Theme, frameBackdropHtml, frameGeometry, frameMaskHtml, stageRect } from './theme.ts'
import { planTimeline } from './timeline.ts'

/** 장면 위에 얹는 그림 한 장의 구간(장면 시작부터의 초) */
interface Layer {
  overlay: Overlay
  from: number
  to: number
  fadeIn: number
  fadeOut: number
  annotation?: boolean
  text?: string
}

type Segment = { kind: 'cover'; overlay: Overlay; duration: number } | { kind: 'scene'; cutBefore?: boolean; file: string; duration: number; layers: Layer[]; edited: boolean; filter: string }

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
  const window = sceneWindow(item, take.duration)
  return captionIntervals(item.captions, take).flatMap((interval, index) => {
    if (interval.kind === 'missing') {
      throw new Error(`scene "${item.scene}": caption refers to mark "${interval.reference}" but the take has ${Object.keys(take.marks).join(', ') || 'no marks'}`)
    }
    const { from, to } = outputInterval(interval, window)
    if (to - from < MIN_CAPTION_SECONDS - 1e-9) {
      return []
    }
    const caption = item.captions[index]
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

export function framedSceneFilters(video: number, backdrop: number, mask: number, frame: FrameGeometry, fps: number, output: string, filter = ''): string[] {
  const { x, y, width, height } = frame.video
  return [
    `[${video}:v]${filter}fps=${fps},scale=${width}:${height}:flags=lanczos,setsar=1,format=rgba[${output}_video]`,
    `[${mask}:v]crop=${width}:${height}:${x}:${y},format=gray[${output}_mask]`,
    `[${output}_video][${output}_mask]alphamerge[${output}_masked]`,
    `[${backdrop}:v][${output}_masked]overlay=${x}:${y}:shortest=1:format=yuv444,setsar=1[${output}]`,
  ]
}

export interface RenderOptions {
  cache?: boolean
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
  const badge = brandHtml(project.brand)
  const segments: Segment[] = project.timeline.map((item, i) => {
    if (!isScene(item)) {
      return { kind: 'cover', overlay: { html: coverOverlay(item.cover.title, item.cover.sub).html + badge, opaque: true }, duration: item.cover.seconds }
    }
    const take = readTake(project, item.scene)
    const { start, end, rate, duration } = sceneWindow(item, take.duration)
    const edited = start > 0 || end < take.duration || rate !== 1
    if (edited && duration < 1 / project.fps) {
      throw new Error(`scene "${item.scene}": trim must leave at least one output frame`)
    }
    const filters = effectFilters(item.effects ?? [], project.size, i)
    const filter = filters + (edited
      ? `trim=start=${start}:end=${end},settb=AVTB,setpts=(PTS-STARTPTS)/${rate},fps=${project.fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${Math.round(duration * project.fps)},`
      : '')
    const layers = captionLayers(item, take, transition.caption)
    for (const e of [...(item.effects ?? [])].reverse()) {
      const html = annotation(e, stageRect(project.size, project.theme), project.brand?.color)
      const from = (Math.max(e.from, start) - start) / rate
      const to = (Math.min(e.to, end) - start) / rate
      if (html && from < to) layers.unshift({ annotation: true, overlay: { html, opaque: false }, from, to, fadeIn: 0, fadeOut: 0 })
    }
    if (badge) layers.push({ overlay: { html: badge, opaque: false }, from: 0, to: duration, fadeIn: 0, fadeOut: 0 })
    if (item.section) {
      const prev = project.timeline[i - 1]
      const next = project.timeline[i + 1]
      // 앞뒤가 표지면 표지 전환이 대신 나타나고 사라지게 하고, 같은 표기가 이어지면 끊김 없이 둔다
      const fadeIn = prev && isScene(prev) && !sameSection(prev, item) ? transition.section : 0
      const fadeOut = next && isScene(next) && !sameSection(item, next) ? Math.min(transition.section, duration) : 0
      layers.push({ overlay: sectionOverlay(project, item.section[0], item.section[1]), from: 0, to: duration, fadeIn, fadeOut })
    }
    return { kind: 'scene', cutBefore: item.cutBefore, file: take.file, duration, layers, edited, filter }
  })

  const overlays = segments.flatMap((segment) => (segment.kind === 'cover' ? [segment.overlay] : segment.layers.map((layer) => layer.overlay)))
  const frame = frameGeometry(project.size, project.theme)
  const backdrop: Overlay | null = frame ? { html: frameBackdropHtml(project.theme), opaque: true } : null
  const mask: Overlay | null = frame ? { html: frameMaskHtml, opaque: true } : null
  if (backdrop && mask && segments.some((segment) => segment.kind === 'scene')) {
    overlays.push(backdrop, mask)
  }
  const pngs = await drawOverlays(project, overlays, (current, total) => {
    options?.onProgress?.({ stage: 'overlay', current, total })
  })
  const pngOf = new Map(overlays.map((overlay, i) => [overlay, pngs[i]]))

  const fps = project.fps
  const timing = planTimeline(segments, transition, fps, segments.some((segment) => segment.kind === 'scene' && segment.edited))
  const inputs: string[] = []
  const graph: string[] = []
  let inputCount = 0
  const still = (overlay: Overlay, seconds: number) => {
    inputs.push('-threads', '1', '-loop', '1', '-framerate', String(fps), '-t', seconds.toFixed(3), '-i', pngOf.get(overlay) as string)
    return inputCount++
  }

  const time = (seconds: number) => seconds.toFixed(timing.frameAligned ? 6 : 3)
  const exactFrames = (duration: number) => timing.frameAligned
    ? `,tpad=stop_mode=clone:stop=1,trim=end_frame=${Math.round(duration * fps)},setpts=PTS-STARTPTS`
    : ''

  const offsets: Boundary[] = []
  segments.forEach((segment, i) => {
    offsets.push({ graph: graph.length, input: inputs.length, count: inputCount })
    const { duration } = timing.segments[i]
    if (segment.kind === 'cover') {
      graph.push(`[${still(segment.overlay, duration)}:v]fps=${fps},format=yuv420p,setsar=1${exactFrames(duration)}[s${i}]`)
      return
    }
    inputs.push('-threads', '2', '-i', segment.file)
    const video = inputCount++
    if (frame && backdrop && mask) {
      graph.push(...framedSceneFilters(video, still(backdrop, duration), still(mask, duration), frame, fps, `c${i}_0`, segment.filter))
    } else {
      graph.push(`[${video}:v]${segment.filter}${sceneBaseFilter(project.size, project.theme, fps)}[c${i}_0]`)
    }
    segment.layers.forEach((layer, k) => {
      const fades =
        (layer.fadeIn ? `,fade=t=in:st=${layer.from.toFixed(3)}:d=${layer.fadeIn.toFixed(3)}:alpha=1` : '') +
        (layer.fadeOut ? `,fade=t=out:st=${(layer.to - layer.fadeOut).toFixed(3)}:d=${layer.fadeOut.toFixed(3)}:alpha=1` : '')
      graph.push(`[${still(layer.overlay, duration)}:v]format=rgba${fades}[o${i}_${k}]`)
      const enabled = layer.annotation
        ? effectWindow(layer.from, layer.to)
        : `between(t,${layer.from.toFixed(3)},${layer.to.toFixed(3)})`
      graph.push(`[c${i}_${k}][o${i}_${k}]overlay=0:0:enable='${enabled}'[c${i}_${k + 1}]`)
    })
    graph.push(`[c${i}_${segment.layers.length}]format=yuv420p${exactFrames(duration)}[s${i}]`)
  })

  if (options.cache) await cacheSegments(project, inputs, graph, offsets)
  let joined = 's0'
  for (let i = 1; i < timing.segments.length; i++) {
    const segment = timing.segments[i]
    const join = segment.transition
      ? `xfade=transition=${segment.transition}:duration=${time(segment.overlap)}:offset=${time(segment.start)}`
      : 'concat=n=2:v=1:a=0'
    const outputDuration = segment.start + segment.duration
    graph.push(`[${joined}][s${i}]${join},fps=${fps}${exactFrames(outputDuration)}[j${i}]`)
    joined = `j${i}`
  }
  const total = timing.duration
  const outputFilters: string[] = []
  if (project.portrait) {
    const width = project.output?.width ?? 1080
    const height = Math.round(width * 8 / 9) * 2
    outputFilters.push(`scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`,
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`, 'setsar=1')
  } else if (project.output?.width) outputFilters.push(`scale=${project.output.width}:-2:flags=lanczos`, 'setsar=1')
  if (project.output?.fps) outputFilters.push(`fps=${project.output.fps}`)
  if (outputFilters.length) {
    graph.push(`[${joined}]${outputFilters.join(',')}[exported]`)
    joined = 'exported'
  }

  const outDir = path.join(project.dir, 'out')
  mkdirSync(outDir, { recursive: true })
  mkdirSync(path.join(project.dir, '.cache'), { recursive: true })
  const graphText = graph.join(';\n')
  writeFileSync(path.join(project.dir, '.cache', 'render-graph.txt'), graphText)
  const file = path.join(outDir, project.name + '.mp4')
  const report = options?.onProgress
  const output = mkdtempSync(path.join(outDir, '.render-'))
  const gif = options.gif ? path.join(outDir, project.name + '.gif') : undefined
  let keepRecoveryFiles = false
  try {
    const graphFile = path.join(output, 'graph.txt')
    const stagedVideo = path.join(output, 'video.mp4')
    writeFileSync(graphFile, graphText)
    let lastPercent = -1
    if (report) {
      report({ stage: 'encode', percent: 0 })
      lastPercent = 0
    }
    await ffmpeg(
      ['-filter_complex_threads', '4', ...inputs, '-filter_complex_script', graphFile, '-map', `[${joined}]`, '-an'].concat(['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-y', stagedVideo]),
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

    const cues = segments.flatMap((segment, i) => {
      if (segment.kind !== 'scene') {
        return []
      }
      const { start, duration } = timing.segments[i]
      return segment.layers.flatMap((layer) => {
        const end = Math.min(layer.to, duration)
        return layer.text && layer.from < end ? [{ from: start + layer.from, to: start + end, text: layer.text }] : []
      })
    })
    if (timing.frameAligned) {
      cues.sort((a, b) => a.from - b.from)
    }
    const subtitles = path.join(output, 'video.srt')
    writeFileSync(subtitles, cues.map((cue, i) => `${i + 1}\n${srtTime(cue.from)} --> ${srtTime(cue.to)}\n${cue.text}\n`).join('\n'))

    const { size, mtimeMs } = statSync(stagedVideo)
    const timeline: RenderedTimeline = {
      version: 1,
      projectHash: project.projectHash,
      video: { size, modifiedMs: Math.trunc(mtimeMs) },
      duration: total,
      segments: project.timeline.map((item, index) => {
        const { start, duration, overlap } = timing.segments[index]
        const timingInfo = { start, duration, overlap, itemHash: item.itemHash }
        return isScene(item)
          ? { kind: 'scene', scene: item.scene, ...timingInfo }
          : { kind: 'cover', title: item.cover.title, sub: item.cover.sub ?? '', ...timingInfo }
      }),
    }
    const metadata = path.join(output, 'timeline.json')
    writeFileSync(metadata, JSON.stringify(timeline) + '\n')
    const files = [
      { staged: subtitles, destination: path.join(outDir, project.name + '.srt') },
      { staged: metadata, destination: path.join(outDir, renderedTimelineName(project.name)) },
    ]
    if (gif) {
      const stagedGif = path.join(output, 'video.gif')
      let lastGifPercent = -1
      if (report) {
        report({ stage: 'gif', percent: 0 })
        lastGifPercent = 0
      }
      await ffmpeg(
        ['-i', stagedVideo, '-vf', gifFilter(options.gifWidth ?? project.output?.gifWidth, options.gifFps ?? project.output?.gifFps), '-loop', '0', '-y', stagedGif],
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
      files.push({ staged: stagedGif, destination: gif })
    }
    const companions = files.map((entry, index) => {
      const previous = existsSync(entry.destination) ? path.join(output, `previous-${index}`) : null
      if (previous) {
        copyFileSync(entry.destination, previous)
      }
      return { ...entry, previous }
    })
    const published: typeof companions = []
    try {
      for (const entry of companions) {
        renameSync(entry.staged, entry.destination)
        published.push(entry)
      }
      renameSync(stagedVideo, file)
    } catch (error) {
      const restoreErrors: unknown[] = []
      for (const entry of published.reverse()) {
        try {
          if (entry.previous) {
            renameSync(entry.previous, entry.destination)
          } else {
            rmSync(entry.destination, { force: true })
          }
        } catch (restoreError) {
          restoreErrors.push(restoreError)
        }
      }
      if (restoreErrors.length > 0) {
        keepRecoveryFiles = true
        throw new AggregateError([error, ...restoreErrors], `Could not restore render output. Recovery files: ${output}`)
      }
      throw error
    }
  } finally {
    if (!keepRecoveryFiles) {
      rmSync(output, { recursive: true, force: true })
    }
  }

  return { file, seconds: total, gif }
}
