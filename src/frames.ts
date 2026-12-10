import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { ffmpeg } from './ffmpeg.ts'
import { msg } from './messages.ts'
import { type Project, type Take, takeDir } from './project.ts'

const COLUMNS = 4
const MAX_FRAMES = 12
const THUMB_WIDTH = 640

/** 한 장에 다 담기도록 고른 간격(초)과 그때의 장면 시각들 */
export function sheetTimes(duration: number): { every: number; times: number[] } {
  const every = Math.max(1, Math.ceil((duration / MAX_FRAMES) * 2) / 2)
  const times: number[] = []
  for (let t = 0; t < duration && times.length < MAX_FRAMES; t += every) {
    times.push(t)
  }
  return { every, times }
}

/** 찍어 둔 장면에서 그림을 뽑아 눈으로 확인할 수 있게 한다. at을 주면 그 시각의 원본 크기 한 장, 없으면 일정 간격으로 뽑아 한 장에 모은다 */
export async function frames(project: Project, scene: string, at?: number): Promise<string> {
  const dir = takeDir(project, scene)
  const video = path.join(dir, 'take.mp4')
  if (!existsSync(video) || !existsSync(path.join(dir, 'take.json'))) {
    throw new Error(`scene "${scene}" has no take — record it first`)
  }
  const take = JSON.parse(readFileSync(path.join(dir, 'take.json'), 'utf8')) as Take
  if (at !== undefined) {
    const file = path.join(dir, `frame-${at.toFixed(1)}.png`)
    await ffmpeg(['-ss', at.toFixed(3), '-i', video, '-frames:v', '1', '-y', file])
    console.log(`frame: ${file}  (${at.toFixed(1)}s / ${take.duration.toFixed(1)}s)`)
    return file
  }
  const { every, times } = sheetTimes(take.duration)
  const rows = Math.ceil(times.length / COLUMNS)
  const file = path.join(dir, 'frames.png')
  await ffmpeg(['-i', video, '-vf', `fps=1/${every},scale=${THUMB_WIDTH}:-1,tile=${COLUMNS}x${rows}`, '-frames:v', '1', '-y', file])
  console.log(`frames: ${file}`)
  console.log(msg('framesOrder', { columns: COLUMNS, times: times.map((t) => `${t}s`).join(', '), seconds: take.duration.toFixed(1) }))
  const marks = Object.entries(take.marks)
  if (marks.length) {
    console.log(`  marks: ${marks.map(([name, t]) => `${name} ${t.toFixed(1)}s`).join(', ')}`)
  }
  return file
}
