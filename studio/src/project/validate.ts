import { CAPTION_POSITIONS } from '@engine/theme'
import { t } from '@/i18n'
import type { ProjectView, TimelineItem } from '@/project/document'
import { fieldProblem, themeGroups, themeValue } from '@/project/themeFields'

export interface Problem {
  /** 타임라인 항목 번호. 프로젝트 전체의 문제면 null */
  item: number | null
  message: string
  /** 디자인 탭에서 고치는 값이면 그 theme 경로 */
  themePath?: string
}

const NAME = /^[\w-]+$/

function itemProblems(item: TimelineItem): string[] {
  if (item.kind === 'cover') {
    const messages = []
    if (item.title.trim() === '') {
      messages.push(t('validate.coverTitle'))
    }
    if (item.seconds !== undefined && !(item.seconds > 0)) {
      messages.push(t('validate.coverSeconds'))
    }
    return messages
  }
  const messages = []
  if (!NAME.test(item.scene)) {
    messages.push(t('validate.sceneName'))
  }
  if (item.effects?.some((e) => !(e.from >= 0 && e.to > e.from))) messages.push(t('fx.invalid'))
  const start = item.trimStart ?? 0
  const rate = item.playbackRate ?? 1
  if (start < 0 || (item.trimEnd !== undefined && item.trimEnd <= start) || rate < 0.25 || rate > 4) {
    messages.push(t('scene.invalidEdit'))
  }
  item.captions.forEach((caption, index) => {
    if (caption.text.trim() === '') {
      messages.push(t('validate.captionText', { number: index + 1 }))
    }
    if (caption.at === '' || caption.until === '') {
      messages.push(t('validate.captionTime', { number: index + 1 }))
    }
    if (caption.position !== undefined && !(CAPTION_POSITIONS as readonly string[]).includes(caption.position)) {
      messages.push(t('validate.captionPosition', { number: index + 1 }))
    }
  })
  return messages
}

export function validate(view: ProjectView): Problem[] {
  const problems: Problem[] = []
  if (view.name.trim() === '') {
    problems.push({ item: null, message: t('validate.projectName') })
  } else if (!NAME.test(view.name)) {
    problems.push({ item: null, message: t('validate.projectNameChars') })
  }
  if (!Number.isInteger(view.size.width) || view.size.width <= 0 || !Number.isInteger(view.size.height) || view.size.height <= 0) {
    problems.push({ item: null, message: t('validate.projectSize') })
  }
  if (!Number.isInteger(view.fps) || view.fps <= 0) {
    problems.push({ item: null, message: t('validate.projectFps') })
  }
  if (!Number.isFinite(view.speed) || view.speed <= 0) {
    problems.push({ item: null, message: t('validate.projectSpeed') })
  }
  const { width, fps, gifWidth, gifFps } = view.output
  const invalid = (value: number | undefined, min: number, max: number) =>
    value !== undefined && (!Number.isInteger(value) || value < min || value > max)
  if (invalid(width, 120, 7680) || (width !== undefined && width % 2 !== 0) ||
      invalid(fps, 1, 120) || invalid(gifWidth, 120, 3840) || invalid(gifFps, 1, 60)) {
    problems.push({ item: null, message: t('output.invalid') })
  }
  if (view.timeline.length === 0) {
    problems.push({ item: null, message: t('validate.timelineEmpty') })
  }
  for (const group of themeGroups) {
    for (const field of group.fields) {
      if (!view.themeOverrides.includes(field.path)) {
        continue
      }
      const reason = fieldProblem(field, themeValue(view.theme, field.path))
      if (reason) {
        problems.push({ item: null, themePath: field.path, message: t('validate.theme', { group: t(group.title), field: t(field.label), reason }) })
      }
    }
  }
  view.timeline.forEach((item, index) => {
    for (const message of itemProblems(item)) {
      problems.push({ item: index, message })
    }
  })
  return problems
}
