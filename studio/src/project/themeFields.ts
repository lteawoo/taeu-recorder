import { CHROME_TITLE_MAX, FRAME_STYLES, SCENE_TRANSITIONS, type Theme } from '@engine/theme'
import { type MessageKey, t } from '@/i18n'

interface FieldBase {
  /** theme 안의 경로. 'caption.size' 꼴 */
  path: string
  /** 화면에 보일 이름의 문구 키. 미리 번역해 두지 않고 그릴 때 번역해야 언어를 바꾸면 따라간다 */
  label: MessageKey
  /** false면 폼에서 숨긴다. 검증은 항상 돈다 */
  when?: (theme: Theme) => boolean
}

/** 's'는 초. 화면에는 언어에 맞는 단위로 보인다 */
export type Unit = 'px' | '%' | 's'

export type ThemeField =
  | (FieldBase & { kind: 'color' })
  | (FieldBase & { kind: 'font' })
  | (FieldBase & { kind: 'text'; maxLength: number })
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

const px = (path: string, label: MessageKey, extra?: { min?: number; max?: number; when?: (theme: Theme) => boolean }): ThemeField => ({
  path,
  label,
  kind: 'number',
  unit: 'px',
  min: extra?.min ?? 0,
  max: extra?.max ?? 400,
  when: extra?.when,
})
const fontSize = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: 'px', min: 8, max: 300 })
const opacity = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: '%', min: 0, max: 1, scale: 100 })
const seconds = (path: string, label: MessageKey): ThemeField => ({ path, label, kind: 'number', unit: 's', min: 0, max: 3 })
const isFramed = (theme: Theme) => theme.frame.style !== 'none'
const color = (path: string, label: MessageKey, when?: (theme: Theme) => boolean): ThemeField => ({ path, label, kind: 'color', when })

export const themeGroups: ThemeGroup[] = [
  {
    id: 'common',
    title: 'theme.group.common',
    preview: null,
    fields: [{ path: 'font', label: 'theme.font', kind: 'font' }, color('text', 'theme.textColor'), color('surface', 'theme.surface')],
  },
  {
    id: 'caption',
    title: 'theme.group.caption',
    preview: 'scene',
    fields: [
      {
        path: 'caption.layout',
        label: 'theme.layout',
        kind: 'select',
        options: [
          { value: 'overlay', label: 'theme.layoutOverlay' },
          { value: 'bar', label: 'theme.layoutBar' },
        ],
      },
      {
        path: 'caption.position',
        label: 'theme.position',
        kind: 'select',
        options: [
          { value: 'bottom', label: 'theme.bottom' },
          { value: 'top', label: 'theme.top' },
        ],
      },
      {
        path: 'caption.align',
        label: 'theme.align',
        kind: 'select',
        options: [
          { value: 'center', label: 'theme.center' },
          { value: 'left', label: 'theme.left' },
          { value: 'right', label: 'theme.right' },
        ],
      },
      fontSize('caption.size', 'theme.fontSize'),
      color('caption.text', 'theme.textColor'),
      color('caption.background', 'theme.background'),
      opacity('caption.opacity', 'theme.opacity'),
      px('caption.radius', 'theme.radius'),
      px('caption.margin', 'theme.edgeMargin', { when: (theme) => theme.caption.layout !== 'bar' }),
      px('caption.barHeight', 'theme.barHeight', { min: 60, max: 400, when: (theme) => theme.caption.layout === 'bar' }),
      color('caption.barBackground', 'theme.barBackground', (theme) => theme.caption.layout === 'bar'),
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
    id: 'frame',
    title: 'theme.group.frame',
    preview: 'scene',
    fields: [
      {
        path: 'frame.style',
        label: 'theme.frameStyle',
        kind: 'select',
        options: FRAME_STYLES.map((value) => ({ value, label: `theme.frame.${value}` as const })),
      },
      px('frame.padding', 'theme.framePadding', { when: isFramed }),
      px('frame.radius', 'theme.radius', { when: isFramed }),
      color('frame.background', 'theme.background', isFramed),
      color('frame.glowA', 'theme.glowA', isFramed),
      color('frame.glowB', 'theme.glowB', isFramed),
      {
        path: 'frame.chromeTitle',
        label: 'theme.chromeTitle',
        kind: 'text',
        maxLength: CHROME_TITLE_MAX,
        when: (theme) => theme.frame.style === 'browser',
      },
    ],
  },
  {
    id: 'transition',
    title: 'theme.group.transition',
    note: 'theme.group.transition.note',
    preview: null,
    fields: [
      seconds('transition.cover', 'timeline.cover'),
      seconds('transition.scene', 'theme.sceneTransition'),
      {
        path: 'transition.sceneStyle',
        label: 'theme.sceneTransitionStyle',
        kind: 'select',
        options: SCENE_TRANSITIONS.map((value) => ({ value, label: `theme.transition.${value}` as const })),
        when: (theme) => theme.transition.scene > 0,
      },
      seconds('transition.caption', 'theme.group.caption'),
      seconds('transition.section', 'theme.group.section'),
    ],
  },
  {
    id: 'effects',
    title: 'theme.group.effects',
    note: 'theme.group.effects.note',
    preview: null,
    fields: [
      px('effects.pointerSize', 'theme.pointerSize', { min: 16, max: 64 }),
      opacity('effects.dimOpacity', 'theme.dimOpacity'),
      color('effects.pointerFill', 'theme.pointerFill'),
      color('effects.pointerStroke', 'theme.pointerStroke'),
      color('effects.rippleColor', 'theme.rippleColor'),
      color('effects.spotColor', 'theme.spotColor'),
    ],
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
  if (field.kind === 'text') {
    return typeof value === 'string' && value.length <= field.maxLength ? null : t('theme.problem.textLength', { max: field.maxLength })
  }
  return String(value).trim() !== '' && FONT.test(String(value)) ? null : t('theme.problem.font')
}
