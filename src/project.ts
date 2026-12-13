import { kinds } from './effects.ts'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'
import { z } from 'zod'
import { projectHash } from './renderedTimeline.ts'
import { CAPTION_POSITIONS, CHROME_TITLE_MAX, FRAME_STYLES, SCENE_TRANSITIONS, type Theme, resolveTheme } from './theme.ts'

const caption = z.strictObject({
  /** 시작 시점. 장면이 남긴 mark 이름, 'start', 또는 장면 시작부터의 초 */
  at: z.union([z.string(), z.number()]).default('start'),
  /** 끝 시점. 없으면 다음 자막이 시작할 때(마지막 자막은 장면 끝)까지 */
  until: z.union([z.string(), z.number()]).optional(),
  /** at에 더할 초(음수 가능) */
  offset: z.number().default(0),
  /** 이 자막만 놓을 위치. 적지 않으면 theme.caption 설정을 따른다 */
  position: z.enum(CAPTION_POSITIONS).optional(),
  text: z.string().min(1),
})

const cover = z.strictObject({
  cover: z.strictObject({
    title: z.string().min(1),
    sub: z.string().optional(),
    seconds: z.number().positive().default(2),
  }),
})

const percent = z.number().min(0).max(100)
const effect = z.strictObject({
  kind: z.enum(kinds),
  from: z.number().nonnegative(),
  to: z.number().positive(),
  x: percent, y: percent,
  width: percent.min(1).optional(), height: percent.min(1).optional(),
  endX: percent.optional(), endY: percent.optional(),
  zoom: z.number().min(1).max(6).optional(),
  text: z.string().max(100).optional(),
}).refine((e) => e.to > e.from, 'End must follow start')

const brand = z.strictObject({
  name: z.string().max(48),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
})

const scene = z.strictObject({
  /** scenes/<이름>.ts */
  scene: z.string().regex(/^[\w-]+$/),
  effects: z.array(effect).max(64).optional(),
  cutBefore: z.boolean().optional(),
  trimStart: z.number().nonnegative().optional(),
  trimEnd: z.number().positive().optional(),
  playbackRate: z.number().min(0.25).max(4).optional(),
  /** 좌측 위 표기: [시스템, 기능] */
  section: z.tuple([z.string(), z.string()]).optional(),
  captions: z.array(caption).default([]),
})

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'expected a color like #rrggbb')
const px = z.number().min(0).max(400)
const fontSize = z.number().min(8).max(300)
const opacity = z.number().min(0).max(1)
const seconds = z.number().min(0).max(3)

/** 얹는 그림의 모양. 적지 않은 값은 theme.ts의 기본값 */
const theme = z
  .strictObject({
    font: z.string().regex(/^[^;{}<>]+$/),
    text: color,
    surface: color,
    caption: z
      .strictObject({
        layout: z.enum(['overlay', 'bar']),
        position: z.enum(['bottom', 'top']),
        align: z.enum(['center', 'left', 'right']),
        text: color,
        background: color,
        margin: px,
        size: fontSize,
        opacity,
        radius: px,
        barHeight: z.number().min(60).max(400),
        barBackground: color,
      })
      .partial(),
    section: z
      .strictObject({ corner: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']), marginX: px, marginY: px, size: fontSize, opacity, radius: px })
      .partial(),
    cover: z
      .strictObject({ background: color, glowA: color, glowB: color, align: z.enum(['center', 'left']), titleSize: fontSize, subSize: fontSize, subColor: color })
      .partial(),
    transition: z.strictObject({ cover: seconds, caption: seconds, section: seconds, scene: seconds, sceneStyle: z.enum(SCENE_TRANSITIONS) }).partial(),
    frame: z.strictObject({
      style: z.enum(FRAME_STYLES),
      padding: px,
      radius: px,
      background: color,
      glowA: color,
      glowB: color,
      chromeTitle: z.string().max(CHROME_TITLE_MAX),
    }).partial(),
    effects: z
      .strictObject({
        pointerSize: z.number().min(16).max(64),
        pointerFill: color,
        pointerStroke: color,
        rippleColor: color,
        spotColor: color,
        dimOpacity: opacity,
      })
      .partial(),
  })
  .partial()

const schema = z.strictObject({
  name: z.string().regex(/^[\w-]+$/),
  size: z.strictObject({ width: z.number().int().positive(), height: z.number().int().positive() }).default({ width: 1920, height: 1080 }),
  fps: z.number().int().positive().default(30),
  /** 1보다 크면 이동·확대·대기·타이핑이 모두 그만큼 빨라진다 */
  speed: z.number().positive().default(1),
  translations: z.record(z.string().regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/), z.record(z.string(), z.string().min(1))).optional(),
  brand: brand.optional(),
  portrait: z.boolean().optional(),
  output: z.strictObject({
    width: z.number().int().min(120).max(7680).multipleOf(2).optional(),
    fps: z.number().int().min(1).max(120).optional(),
    gifWidth: z.number().int().min(120).max(3840).optional(),
    gifFps: z.number().int().min(1).max(60).optional(),
  }).optional(),
  locale: z.string().default('ko-KR'),
  /** 찍을 사이트의 시작 주소. login·probe가 주소를 받지 않았을 때 연다 */
  site: z.string().min(1).optional(),
  capture: z
    .strictObject({
      /** 촬영 대상 페이지에 넣을 보정 스타일(창 스크롤을 안쪽 영역으로 옮기는 규칙 등) */
      css: z.string().default(''),
      /** 로그인 상태를 담은 Playwright storageState 파일. 프로젝트 폴더 기준 상대 경로도 된다. 없으면 `tvr login`이 남긴 .auth/state.json */
      storageState: z.string().optional(),
    })
    .default({ css: '' }),
  /** 좌측 위 표기의 시스템별 칩 색 */
  systems: z.record(z.string(), z.string()).default({}),
  theme: theme.default({}),
  timeline: z.array(z.union([cover, scene])).min(1),
})

export type Project = Omit<z.infer<typeof schema>, 'theme' | 'timeline'> & {
  theme: Theme
  dir: string
  projectHash?: string
  timeline: TimelineItem[]
}
export type TimelineItem = (SceneItem | CoverItem) & { itemHash?: string }
export type SceneItem = z.infer<typeof scene>
export type CoverItem = z.infer<typeof cover>
export type Caption = z.infer<typeof caption>

export const isScene = (item: TimelineItem): item is SceneItem => 'scene' in item

/** project.yml을 읽어 검증. 형식이 틀리면 어느 칸이 틀렸는지 적어 예외 */
export function loadProject(dir: string): Project {
  const root = path.resolve(dir)
  const raw = parse(readFileSync(path.join(root, 'project.yml'), 'utf8'))
  const result = schema.safeParse(raw)
  if (!result.success) {
    throw new Error('project.yml\n' + z.prettifyError(result.error))
  }
  const timeline = result.data.timeline.map((item, index) => ({ ...item, itemHash: projectHash(raw.timeline[index]) }))
  return { ...result.data, timeline, theme: resolveTheme(result.data.theme), dir: root, projectHash: projectHash(raw) }
}

export const takeDir = (project: Project, sceneName: string) => path.join(project.dir, '.takes', sceneName)
export const storeFile = (project: Project) => path.join(project.dir, '.takes', 'store.json')

export interface Take {
  scriptHash?: string
  /** 장면 영상 길이(초) */
  duration: number
  /** 장면이 남긴 시점 이름 → 장면 시작부터의 초 */
  marks: Record<string, number>
  recordedAt: string
}
