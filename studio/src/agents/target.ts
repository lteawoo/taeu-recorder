import { replyLanguageName } from '@/agents/prompts'
import { type MessageKey, t, translate } from '@/i18n'
import type { ProjectView, TimelineItem } from '@/project/document'
import { type ThemeField, fieldProblem, themeGroups, themeValue, unitText } from '@/project/themeFields'

/** AI에게 맡길 범위. item은 파일을 직접 고치게 하고, 나머지는 값 후보만 받아 사용자가 골라 넣는다 */
export type AgentTarget =
  | { kind: 'item'; item: number; playhead?: { scene: string; seconds: number; hash?: string } }
  | { kind: 'cover'; item: number; field: 'title' | 'sub' }
  | { kind: 'caption'; item: number; caption: number }
  /** group이 null이면 디자인 전체 */
  | { kind: 'theme'; group: string | null }

export type Suggestion = { kind: 'text'; value: string } | { kind: 'theme'; label: string; values: Record<string, string | number> }

export const isSuggest = (target: AgentTarget | null): target is Exclude<AgentTarget, { kind: 'item' }> => target !== null && target.kind !== 'item'

const itemName = (item: TimelineItem, index: number) => (item.kind === 'cover' ? t('target.cover', { number: index + 1, title: item.title }) : t('target.scene', { name: item.scene }))

// 프롬프트의 본문은 화면 언어와 상관없이 한국어로 쓴다
// 지시문은 영어 한 벌이라 설정 이름도 영어로 넣는다
const en = (key: MessageKey) => translate('en', key)

/** 대상이 지금 프로젝트에 그대로 있으면 화면에 보일 이름, 없어졌으면 null */
export function targetLabel(view: ProjectView, target: AgentTarget): string | null {
  if (target.kind === 'theme') {
    const group = themeGroups.find((candidate) => candidate.id === target.group)
    return target.group === null ? t('target.designAll') : group ? t('target.design', { group: t(group.title) }) : null
  }
  const item = view.timeline[target.item]
  if (!item) {
    return null
  }
  if (target.kind === 'item') {
    const at = target.playhead
    if (at && (item.kind !== 'scene' || item.scene !== at.scene || item.itemHash !== at.hash)) return null
    return itemName(item, target.item) + (at ? ' · ' + at.seconds.toFixed(2) + ' s' : '')
  }
  if (target.kind === 'cover') {
    return item.kind === 'cover' ? `${itemName(item, target.item)} · ${target.field === 'title' ? t('target.title') : t('target.sub')}` : null
  }
  return item.kind === 'scene' && item.captions[target.caption] ? `${itemName(item, target.item)} · ${t('target.caption', { number: target.caption + 1 })}` : null
}

/** 파일을 고치는 요청에 범위와 답할 언어를 붙인다 */
export function editPrompt(view: ProjectView, target: AgentTarget | null, request: string): string {
  // CLI에 답할 언어가 따로 설정돼 있어도 화면 언어로 답하게, 요청마다 끝에 한 번 더 적는다
  const reply = `(Reply in ${replyLanguageName()}.)`
  if (target?.kind !== 'item' || !view.timeline[target.item]) {
    return `${request}\n\n${reply}`
  }
  const item = view.timeline[target.item]
  const where = item.kind === 'scene' ? `scene "${item.scene}" (its actions are in scenes/${item.scene}.ts)` : 'a cover'
  return [
    `[Target] item ${target.item + 1} of timeline in project.yml: ${where}`,
    ...(target.playhead ? [`Source take time: ${target.playhead.seconds.toFixed(3)} seconds before trimming or speed changes.`] : []),
    `Current content: ${JSON.stringify(item)}`,
    'Change only this target. Leave other items alone unless the request asks for them.',
    '',
    `[Request] ${request}`,
    '',
    reply,
  ].join('\n')
}

const describeField = (field: ThemeField) => {
  if (field.kind === 'number') {
    return `number ${field.min} to ${field.max}${field.scale ? ' (a ratio between 0 and 1)' : ` ${field.unit === 's' ? 'seconds' : field.unit}`}`
  }
  if (field.kind === 'select') {
    return `one of: ${field.options.map((option) => `${option.value} (${en(option.label)})`).join(', ')}`
  }
  if (field.kind === 'text') {
    return `text up to ${field.maxLength} characters`
  }
  return field.kind === 'color' ? 'a #rrggbb color' : 'a font-family list'
}

function themeFields(group: string | null) {
  return themeGroups.filter((candidate) => group === null || candidate.id === group).flatMap((candidate) => candidate.fields.map((field) => ({ group: candidate, field })))
}

function themePrompt(view: ProjectView, group: string | null, request: string) {
  const lines = themeFields(group).map(({ group: owner, field }) => `- ${field.path} (${en(owner.title)}: ${en(field.label)}): now ${JSON.stringify(themeValue(view.theme, field.path))} / ${describeField(field)}`)
  return [
    'Refine the look of the captions, section label and covers composited on a product demo video. The video is 1920x1080 and the look assumes a dark backdrop.',
    'Settings you may change:',
    ...lines,
    '',
    `Request: ${request}`,
    '',
    'Answer with a JSON array of 3 candidates that go in different directions, and nothing else: no explanation and no code fence.',
    'Each candidate is {"label":"one-line description","values":{"setting path":value}}. Put only the settings you change in values.',
    `Write each "label" in ${replyLanguageName()}.`,
  ].join('\n')
}

function textPrompt(view: ProjectView, target: Extract<AgentTarget, { kind: 'cover' | 'caption' }>, request: string) {
  const item = view.timeline[target.item]
  const context: string[] = []
  let subject = ''
  let current = ''
  if (target.kind === 'cover' && item?.kind === 'cover') {
    subject = target.field === 'title' ? 'the title of a cover' : 'the subtitle of a cover'
    current = target.field === 'title' ? item.title : item.sub
    context.push(`The ${target.field === 'title' ? 'subtitle' : 'title'} of the same cover: ${JSON.stringify(target.field === 'title' ? item.sub : item.title)}`)
  } else if (target.kind === 'caption' && item?.kind === 'scene') {
    subject = `caption ${target.caption + 1} of scene "${item.scene}"`
    current = item.captions[target.caption]?.text ?? ''
    context.push(`All captions of this scene, in order: ${JSON.stringify(item.captions.map((caption) => caption.text))}`)
    if (item.section) {
      context.push(`Section label: ${item.section.join(' / ')}`)
    }
  }
  return [
    'Refine a piece of text in a product demo video. It is shown briefly as one line at the bottom of the screen, so it must be short and clear.',
    `Target: ${subject}`,
    `Current text: ${JSON.stringify(current)}`,
    ...context,
    '',
    `Request: ${request}`,
    '',
    'Answer with a JSON array of 3 candidate strings and nothing else: no explanation and no code fence.',
    'Write the candidates in the same language as the current text, unless the request asks for another language.',
  ].join('\n')
}

export function suggestPrompt(view: ProjectView, target: Exclude<AgentTarget, { kind: 'item' }>, request: string): string {
  return target.kind === 'theme' ? themePrompt(view, target.group, request) : textPrompt(view, target, request)
}

function themeSuggestion(raw: unknown, group: string | null): Suggestion | null {
  const candidate = raw !== null && typeof raw === 'object' ? (raw as { label?: unknown; values?: unknown }) : {}
  const given = candidate.values !== null && typeof candidate.values === 'object' ? (candidate.values as Record<string, unknown>) : {}
  const values: Record<string, string | number> = {}
  for (const { field } of themeFields(group)) {
    const value = given[field.path]
    if ((typeof value === 'string' || typeof value === 'number') && fieldProblem(field, value) === null) {
      values[field.path] = value
    }
  }
  return Object.keys(values).length > 0 ? { kind: 'theme', label: typeof candidate.label === 'string' ? candidate.label : t('agent.candidate'), values } : null
}

/** AI의 답에서 쓸 수 있는 후보만 골라낸다. 범위를 벗어난 값이나 모르는 항목은 버린다 */
export function parseSuggestions(target: Exclude<AgentTarget, { kind: 'item' }>, answer: string): Suggestion[] {
  const from = answer.indexOf('[')
  const to = answer.lastIndexOf(']')
  if (from < 0 || to <= from) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(answer.slice(from, to + 1))
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }
  if (target.kind === 'theme') {
    return parsed.flatMap((raw) => themeSuggestion(raw, target.group) ?? [])
  }
  return parsed.flatMap((raw): Suggestion[] => (typeof raw === 'string' && raw.trim() !== '' ? [{ kind: 'text', value: raw.trim() }] : []))
}

/** 후보의 값을 '자막 글자 크기 28px → 24px' 꼴로. 이미 같은 값이면(적용한 뒤) 값만 적는다 */
export function themeChanges(view: ProjectView, values: Record<string, string | number>): string[] {
  return themeGroups.flatMap((group) =>
    group.fields.flatMap((field) => {
      if (!(field.path in values)) {
        return []
      }
      const show = (value: string | number) => {
        if (field.kind === 'number') {
          return `${Number(((value as number) * (field.scale ?? 1)).toFixed(2))}${unitText(field.unit)}`
        }
        if (field.kind !== 'select') {
          return String(value)
        }
        const chosen = field.options.find((option) => option.value === value)
        return chosen ? t(chosen.label) : String(value)
      }
      const now = themeValue(view.theme, field.path)
      const next = values[field.path]
      return [`${t(group.title)} ${t(field.label)} ${now === next ? show(next) : `${show(now)} → ${show(next)}`}`]
    }),
  )
}
