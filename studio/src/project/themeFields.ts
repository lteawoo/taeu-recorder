import type { Theme } from '@engine/theme'
import { type MessageKey, t } from '@/i18n'

interface FieldBase {
  /** theme 안의 경로. 'caption.size' 꼴 */
  path: string
  /** 화면에 보일 이름의 문구 키. 미리 번역해 두지 않고 그릴 때 번역해야 언어를 바꾸면 따라간다 */
  label: MessageKey
}

/** 's'는 초. 화면에는 언어에 맞는 단위로 보인다 */
export type Unit = 'px' | '%' | 's'

export type ThemeField =
  | (FieldBase & { kind: 'color' })
  | (FieldBase & { kind: 'text' })
  | (FieldBase & { kind: 'select'; options: { value: string; label: MessageKey }[] })
  /** min·max는 저장되는 값 기준. scale이 있으면 화면에는 그만큼 곱해 보인다(0~1을 %로) */
  | (FieldBase & { kind: 'number'; unit: Unit; min: number; max: number; scale?: number })

export type PreviewMode = 'scene' | 'cover'

export interface ThemeGroup {
  id: string
  title: MessageKey
  note?: MessageKey
  /** 이 묶음을 고칠 때 미리보기가 보여 줄 화면 */
  preview: PreviewMode | null
  fields: ThemeField[]
}

const px = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: 'px', min: 0, max: 400 })
const fontSize = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: 'px', min: 8, max: 300 })
const opacity = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: '%', min: 0, max: 1, scale: 100 })
const seconds = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: 's', min: 0, max: 3 })
const color = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'color' })

export const themeGroups: ThemeGroup[] = [
  {
    id: 'common',
    title: 'theme.group.common',
    preview: null,
    fields: [{ path: 'font', label: 'theme.font', kind: 'text' }, color('text', 'theme.textColor'), color('surface', 'theme.surface')],
  },
  {
    id: 'caption',
    title: 'theme.group.caption',
    preview: 'scene',
    fields: [
      {
        path: 'caption.position',
        label: 'theme.position',
        kind: 'select',
        options: [
          { value: 'bottom', label: 'theme.bottom' },
          { value: 'top', label: 'theme.top' },
        ],
      },
      px('caption.margin', 'theme.edgeMargin'),
      fontSize('caption.size', 'theme.fontSize'),
      opacity('caption.opacity', 'theme.opacity'),
      px('caption.radius', 'theme.radius'),
    ],
  },
  {
    id: 'section',
    title: 'theme.group.section',
    note: 'theme.group.section.note',
    preview: 'scene',
    fields: [
      {
        path: 'section.corner',
        label: 'theme.position',
        kind: 'select',
        options: [
          { value: 'top-left', label: 'theme.topLeft' },
          { value: 'top-right', label: 'theme.topRight' },
          { value: 'bottom-left', label: 'theme.bottomLeft' },
          { value: 'bottom-right', label: 'theme.bottomRight' },
        ],
      },
      fontSize('section.size', 'theme.fontSize'),
      px('section.marginX', 'theme.marginX'),
      px('section.marginY', 'theme.marginY'),
      opacity('section.opacity', 'theme.opacity'),
      px('section.radius', 'theme.radius'),
    ],
  },
  {
    id: 'cover',
    title: 'theme.group.cover',
    preview: 'cover',
    fields: [
      {
        path: 'cover.align',
        label: 'theme.align',
        kind: 'select',
        options: [
          { value: 'center', label: 'theme.center' },
          { value: 'left', label: 'theme.left' },
        ],
      },
      color('cover.background', 'theme.background'),
      color('cover.glowA', 'theme.glowA'),
      color('cover.glowB', 'theme.glowB'),
      fontSize('cover.titleSize', 'theme.titleSize'),
      fontSize('cover.subSize', 'theme.subSize'),
      color('cover.subColor', 'theme.subColor'),
    ],
  },
  {
    id: 'transition',
    title: 'theme.group.transition',
    note: 'theme.group.transition.note',
    preview: null,
    fields: [seconds('transition.cover', 'timeline.cover'), seconds('transition.caption', 'theme.group.caption'), seconds('transition.section', 'theme.group.section')],
  },
]

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
export const FONT = /^[^;{}<>]+$/

export const unitText = (unit: Unit) => (unit === 's' ? t('unit.seconds') : unit)

export function themeValue(theme: Theme, path: string): string | number {
  const value = path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], theme)
  return value as string | number
}

/** 엔진이 받아 주지 않을 값이면 고칠 방법을 돌려준다 */
export function fieldProblem(field: ThemeField, value: string | number): string | null {
  if (field.kind === 'number') {
    const scale = field.scale ?? 1
    const inRange = typeof value === 'number' && value >= field.min && value <= field.max
    return inRange ? null : t('theme.problem.range', { min: field.min * scale, max: field.max * scale, unit: unitText(field.unit) })
  }
  if (field.kind === 'color') {
    return HEX_COLOR.test(String(value)) ? null : t('theme.problem.color')
  }
  if (field.kind === 'select') {
    return field.options.some((option) => option.value === value) ? null : t('theme.problem.select')
  }
  return String(value).trim() !== '' && FONT.test(String(value)) ? null : t('theme.problem.font')
}
