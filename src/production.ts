import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ffmpeg } from './ffmpeg.ts'
import { sheetTimes } from './frames.ts'
import { isScene, takeDir, type Project } from './project.ts'
import { readRenderedTimeline, renderedTimelineName } from './renderedTimeline.ts'

export function translated(project: Project, language?: string): Project {
  if (!language) return project
  const dictionary = project.translations?.[language]
  if (!dictionary || !Object.hasOwn(project.translations!, language)) throw new Error('No translations for ' + language)
  const text = (key: string) => Object.hasOwn(dictionary, key) ? dictionary[key] : key
  const systems = Object.fromEntries(Object.entries(project.systems).map(([key, color]) => [text(key), color]))
  const timeline: Project['timeline'] = project.timeline.map((item) => {
    if (!isScene(item)) return { ...item, cover: { ...item.cover, title: text(item.cover.title), sub: item.cover.sub && text(item.cover.sub) } }
    return {
      ...item,
      section: item.section && [text(item.section[0]), text(item.section[1])],
      captions: item.captions.map((c) => ({ ...c, text: text(c.text) })),
      effects: item.effects?.map((e) => e.text ? { ...e, text: text(e.text) } : e),
    }
  })
  return { ...project, systems, timeline, name: project.name + '.' + language }
}

export async function review(project: Project) {
  const root = path.join(project.dir, 'out')
  const video = path.join(root, project.name + '.mp4')
  const stat = statSync(video)
  const timeline = readRenderedTimeline(readFileSync(path.join(root, renderedTimelineName(project.name)), 'utf8'),
    { size: stat.size, modifiedMs: Math.trunc(stat.mtimeMs) })
  if (!timeline || timeline.projectHash !== project.projectHash) throw new Error('Render the current project before review')
  for (const item of project.timeline) {
    if (!isScene(item)) continue
    const metadata = path.join(takeDir(project, item.scene), 'take.json')
    if (!existsSync(metadata)) continue
    const { recordedAt } = JSON.parse(readFileSync(metadata, 'utf8'))
    if (Date.parse(recordedAt) > timeline.video.modifiedMs) throw new Error('Render the current project before review')
  }
  const { times, every } = sheetTimes(timeline.duration)
  const image = project.name + '.review.png'
  const filter = `fps=1/${every}:round=up,scale=480:480:force_original_aspect_ratio=decrease,pad=480:480:(ow-iw)/2:(oh-ih)/2,tile=4x${Math.ceil(times.length / 4)}`
  await ffmpeg(['-i', video, '-vf', filter, '-frames:v', '1', '-update', '1', '-y', path.join(root, image)])
  const report = { image, columns: 4, sampleSeconds: times, duration: timeline.duration, segments: timeline.segments }
  writeFileSync(path.join(root, project.name + '.review.json'), JSON.stringify(report, null, 2))
  return report
}
