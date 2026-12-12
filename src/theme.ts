// 이 파일은 도구 화면(studio)도 그대로 불러 미리보기를 그린다. node 전용 모듈을 import하지 않는다

export type CaptionLayout = 'overlay' | 'bar'
export type CaptionVertical = 'bottom' | 'top'
export type CaptionAlign = 'center' | 'left' | 'right'

export const CAPTION_POSITIONS = ['bottom', 'bottom-left', 'bottom-right', 'top', 'top-left', 'top-right'] as const
export type CaptionPosition = (typeof CAPTION_POSITIONS)[number]

export const FRAME_STYLES = ['none', 'window', 'browser'] as const
export const SCENE_TRANSITIONS = ['fade', 'dissolve', 'fadeblack', 'slideleft', 'smoothleft', 'wipeleft'] as const
export const CHROME_TITLE_MAX = 160

export type FrameStyle = (typeof FRAME_STYLES)[number]
export type SceneTransition = (typeof SCENE_TRANSITIONS)[number]

export interface FrameSize {
  width: number
  height: number
}

export interface StageRect {
  x: number
  y: number
  width: number
  height: number
}

/** 합성 때 얹는 그림(자막·좌측 위 표기·표지)의 모양. 길이 단위는 영상 크기 기준 px, 시간은 초 */
export interface Theme {
  font: string
  /** 글자 색 */
  text: string
  /** 자막과 좌측 위 표기의 바탕 색 */
  surface: string
  caption: {
    /** overlay: 화면 위에 겹침, bar: 화면 밖 전용 영역 */
    layout: CaptionLayout
    position: CaptionVertical
    align: CaptionAlign
    /** 자막 글자 색. 비어 있으면 공통 text 색 */
    text: string
    /** 자막 바탕 색. 비어 있으면 공통 surface 색 */
    background: string
    /** 화면 가장자리에서 떨어진 거리 */
    margin: number
    size: number
    /** 바탕의 진하기 0~1 */
    opacity: number
    radius: number
    /** 전용 영역(bar) 높이 */
    barHeight: number
    /** 전용 영역(bar) 바탕 색. 비어 있으면 표지 배경 색 */
    barBackground: string
  }
  section: {
    corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
    marginX: number
    marginY: number
    size: number
    opacity: number
    radius: number
  }
  cover: {
    background: string
    /** 왼쪽 위와 오른쪽 아래에서 번지는 빛 */
    glowA: string
    glowB: string
    align: 'center' | 'left'
    titleSize: number
    subSize: number
    subColor: string
  }
  /** 나타나고 사라지는 데 걸리는 시간. 0이면 바로 바뀐다 */
  transition: {
    cover: number
    caption: number
    section: number
    scene: number
    sceneStyle: SceneTransition
  }
  frame: {
    style: FrameStyle
    padding: number
    radius: number
    background: string
    glowA: string
    glowB: string
    chromeTitle: string
  }
  /** 촬영 때 화면에 그리는 포인터·클릭 물결·강조 테두리 모양. 다음 촬영(record)부터 반영된다 */
  effects: {
    pointerSize: number
    pointerFill: string
    pointerStroke: string
    rippleColor: string
    spotColor: string
    dimOpacity: number
  }
}

export const DEFAULT_THEME: Theme = {
  font: "'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif",
  text: '#f8fafc',
  surface: '#0a0e16',
  caption: {
    layout: 'overlay',
    position: 'bottom',
    align: 'center',
    text: '#f8fafc',
    background: '#0a0e16',
    margin: 56,
    size: 28,
    opacity: 0.92,
    radius: 18,
    barHeight: 120,
    barBackground: '#0a0e16',
  },
  section: { corner: 'top-left', marginX: 32, marginY: 28, size: 24, opacity: 0.94, radius: 16 },
  cover: { background: '#0a0e16', glowA: '#38bdf8', glowB: '#34d399', align: 'center', titleSize: 76, subSize: 32, subColor: '#a3aec2' },
  transition: { cover: 0.45, caption: 0.3, section: 0.25, scene: 0, sceneStyle: 'fade' },
  frame: { style: 'none', padding: 64, radius: 20, background: '#0a0e16', glowA: '#38bdf8', glowB: '#a78bfa', chromeTitle: '' },
  effects: {
    pointerSize: 34,
    pointerFill: '#111111',
    pointerStroke: '#ffffff',
    rippleColor: '#2563eb',
    spotColor: '#60a5fa',
    dimOpacity: 0.5,
  },
}

export const SYSTEM_PALETTE = ['#7dd3fc', '#6ee7b7', '#fcd34d', '#f9a8d4', '#c4b5fd']

/** base와 같은 종류의 값만 받아들인다. 손으로 고친 project.yml에 엉뚱한 값이 있어도 미리보기가 깨지지 않게 한다 */
function pick<T extends object>(base: T, input: unknown): T {
  const raw = input !== null && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const out = { ...base }
  for (const key of Object.keys(base) as (keyof T & string)[]) {
    const value = raw[key]
    if (typeof base[key] !== 'object' && typeof value === typeof base[key]) {
      out[key] = value as T[keyof T & string]
    }
  }
  return out
}

/** project.yml의 theme(적은 값만 있음)에 기본값을 채운다 */
export function resolveTheme(input: unknown): Theme {
  const raw = input !== null && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const common = pick(DEFAULT_THEME, raw)
  const cover = pick(DEFAULT_THEME.cover, raw.cover)
  const captionBase: Theme['caption'] = {
    ...DEFAULT_THEME.caption,
    text: common.text,
    background: common.surface,
    barBackground: cover.background,
  }
  return {
    ...common,
    caption: pick(captionBase, raw.caption),
    section: pick(DEFAULT_THEME.section, raw.section),
    cover,
    transition: pick(DEFAULT_THEME.transition, raw.transition),
    frame: pick(DEFAULT_THEME.frame, raw.frame),
    effects: pick(DEFAULT_THEME.effects, raw.effects),
  }
}

const even = (n: number) => Math.max(0, Math.floor(n / 2) * 2)

/** 전체 캔버스 안에서 촬영 영상이 놓일 위치와 크기. bar 모드에서는 비율을 유지해 프레임 안에 배치한다 */
function unframedStageRect(size: FrameSize, theme: Theme): StageRect {
  if (theme.caption.layout !== 'bar') {
    return { x: 0, y: 0, width: size.width, height: size.height }
  }
  const rawBar = Number.isFinite(theme.caption.barHeight) ? theme.caption.barHeight : DEFAULT_THEME.caption.barHeight
  const barHeight = Math.max(60, Math.min(rawBar, Math.floor(size.height * 0.45)))
  const outerPad = Math.min(24, Math.floor(size.height * 0.025))
  const availH = Math.max(2, size.height - barHeight - outerPad)
  const height = Math.min(even(size.height), even(availH))
  const width = Math.min(even(size.width), even((size.width * height) / Math.max(1, size.height)))
  const x = even((size.width - width) / 2)
  const rawY = theme.caption.position === 'top' ? barHeight : outerPad
  const y = even(Math.min(rawY, Math.max(0, size.height - height)))
  return { x, y, width, height }
}

export interface FrameGeometry {
  window: StageRect
  video: StageRect
  radius: number
  chromeHeight: number
  captionBar: StageRect | null
}

export function frameGeometry(size: FrameSize, theme: Theme): FrameGeometry | null {
  if (theme.frame.style !== 'window' && theme.frame.style !== 'browser') {
    return null
  }
  const { width, height } = size
  const legacyStage = unframedStageRect(size, theme)
  const barAtTop = theme.caption.position === 'top'
  const barHeight = theme.caption.layout === 'bar'
    ? (barAtTop ? legacyStage.y : height - legacyStage.y - legacyStage.height)
    : 0
  const availableHeight = height - barHeight
  const availableY = barAtTop ? barHeight : 0
  const requestedPadding = Number.isFinite(theme.frame.padding) ? theme.frame.padding : DEFAULT_THEME.frame.padding
  const padding = Math.min(Math.max(0, requestedPadding), Math.max(0, (Math.min(width, availableHeight) - 4) / 4))
  const requestChrome = theme.frame.style === 'browser' ? Math.min(48, height * 0.055) : 0
  const chromeHeight = even(Math.min(requestChrome, Math.max(0, (availableHeight - padding * 2) / 3)))
  const fittedWidth = Math.min(width - padding * 2, (availableHeight - padding * 2 - chromeHeight) * width / height)
  const videoWidth = Math.max(2, even(fittedWidth))
  const videoHeight = Math.max(2, even(videoWidth * height / width))
  const windowHeight = videoHeight + chromeHeight
  const x = even((width - videoWidth) / 2)
  const y = even(availableY + (availableHeight - windowHeight) / 2)
  const requestedRadius = Number.isFinite(theme.frame.radius) ? theme.frame.radius : DEFAULT_THEME.frame.radius
  const radius = Math.max(0, Math.min(requestedRadius, videoWidth / 2, videoHeight / 2, chromeHeight || Infinity))
  return {
    window: { x, y, width: videoWidth, height: windowHeight },
    video: { x, y: y + chromeHeight, width: videoWidth, height: videoHeight },
    radius,
    chromeHeight,
    captionBar: barHeight ? { x: 0, y: barAtTop ? 0 : height - barHeight, width, height: barHeight } : null,
  }
}

export function stageRect(size: FrameSize, theme: Theme): StageRect {
  return frameGeometry(size, theme)?.video ?? unframedStageRect(size, theme)
}

const fade = (color: string, opacity: number) => `color-mix(in srgb,${color} ${Math.round(opacity * 100)}%,transparent)`

export const coverBackground = (cover: Theme['cover']) => `radial-gradient(1300px 700px at 15% 0%,${fade(cover.glowA, 0.2)},transparent 60%),
      radial-gradient(1100px 600px at 100% 100%,${fade(cover.glowB, 0.14)},transparent 60%),${cover.background}`

export function parseCaptionPosition(position: CaptionPosition): [CaptionVertical, CaptionAlign] {
  const [vertical, align] = position.split('-') as [CaptionVertical, CaptionAlign | undefined]
  return [vertical, align ?? 'center']
}

/** 얹는 그림 전부가 쓰는 스타일. 엔진은 이것으로 PNG를 그리고 studio는 같은 것을 미리보기에 쓴다 */
export function overlayCss(theme: Theme, size: FrameSize = { width: 1920, height: 1080 }): string {
  const { caption, section, cover } = theme
  const [sectionY, sectionX] = section.corner.split('-')
  const frame = frameGeometry(size, theme)
  const stage = frame?.video ?? unframedStageRect(size, theme)
  const isBar = caption.layout === 'bar'
  const insetX = isBar ? Math.max(stage.x, 32) : stage.x + caption.margin

  const stageBottomSpace = size.height - (stage.y + stage.height)
  const bottomCss = isBar && caption.position !== 'top'
    ? `top:auto;bottom:${(frame?.captionBar?.height ?? stageBottomSpace) / 2}px;--ty:50%`
    : `top:auto;bottom:${stageBottomSpace + caption.margin}px;--ty:0`
  const topCss = isBar && caption.position === 'top'
    ? `bottom:auto;top:${(frame?.captionBar?.height ?? stage.y) / 2}px;--ty:-50%`
    : `bottom:auto;top:${stage.y + caption.margin}px;--ty:0`

  const centerCss = 'left:50%;right:auto;--tx:-50%;text-align:center'
  const leftCss = `left:${insetX}px;right:auto;--tx:0;text-align:left`
  const rightCss = `left:auto;right:${insetX}px;--tx:0;text-align:right`

  const defaultVerticalCss = caption.position === 'top' ? topCss : bottomCss
  const defaultAlignCss = caption.align === 'left' ? leftCss : caption.align === 'right' ? rightCss : centerCss
  const captionSurfaceCss =
    caption.opacity > 0
      ? `background:${fade(caption.background, caption.opacity)};border:1px solid rgba(255,255,255,.09);padding:.54em 1.2em;border-radius:${caption.radius}px;box-shadow:0 10px 30px rgba(0,0,0,.35)`
      : 'background:transparent;border:none;padding:.2em .4em;border-radius:0;box-shadow:none;text-shadow:0 2px 12px rgba(0,0,0,.78),0 1px 3px rgba(0,0,0,.9)'

  const sectionLeft = stage.x + section.marginX
  const sectionRight = size.width - (stage.x + stage.width) + section.marginX
  const sectionTop = stage.y + section.marginY
  const sectionBottom = stageBottomSpace + section.marginY

  return `
  *{box-sizing:border-box}
  html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;
    font-family:${theme.font};color:${theme.text};letter-spacing:-.01em}
  .caption{position:fixed;${defaultVerticalCss};${defaultAlignCss};transform:translate(var(--tx,0),var(--ty,0));
    width:max-content;max-width:calc(100% - ${insetX * 2}px);color:${caption.text};font-weight:700;font-size:${caption.size}px;line-height:1.45;${captionSurfaceCss}}
  .caption.caption-bottom{${bottomCss}}
  .caption.caption-top{${topCss}}
  .caption.caption-center{${centerCss}}
  .caption.caption-left{${leftCss}}
  .caption.caption-right{${rightCss}}
  .section{position:fixed;${sectionX === 'right' ? `right:${sectionRight}px` : `left:${sectionLeft}px`};${sectionY === 'bottom' ? `bottom:${sectionBottom}px` : `top:${sectionTop}px`};
    display:flex;align-items:center;gap:.58em;white-space:nowrap;background:${fade(theme.surface, section.opacity)};
    border:1px solid rgba(255,255,255,.09);padding:.42em .92em .42em .42em;border-radius:${section.radius}px;font-weight:700;font-size:${section.size}px;line-height:1.4;
    box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .section i{font-style:normal;font-size:.79em;padding:.32em .74em;border-radius:${Math.max(0, section.radius - 6)}px;color:#0b1220}
  .cover{position:fixed;inset:0;display:flex;flex-direction:column;justify-content:center;gap:20px;
    ${cover.align === 'left' ? 'align-items:flex-start;padding:0 9%' : 'align-items:center;text-align:center'};
    background:${coverBackground(cover)}}
  .cover b{font-size:${cover.titleSize}px;font-weight:700;letter-spacing:-.02em}
  .cover span{font-size:${cover.subSize}px;color:${cover.subColor}}
` + (frame ? frameCss(theme, frame) : '')
}

const escape = (text: string) => text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string)

const boxCss = ({ x, y, width, height }: StageRect) => `left:${x}px;top:${y}px;width:${width}px;height:${height}px`

function frameCss(theme: Theme, frame: FrameGeometry): string {
  const { background, glowA, glowB } = theme.frame
  const header = frame.chromeHeight
  const radius = frame.radius
  const videoRadius = header ? `0 0 ${radius}px ${radius}px` : `${radius}px`
  return `
  .frame-backdrop{position:fixed;inset:0;background:
    radial-gradient(ellipse at 12% 10%,${fade(glowA, 0.36)},transparent 59%),
    radial-gradient(ellipse at 88% 92%,${fade(glowB, 0.28)},transparent 62%),${background}}
  .frame-window{position:fixed;${boxCss(frame.window)};overflow:hidden;border-radius:${radius}px;
    background:#151b27;box-shadow:0 ${Math.round(frame.video.height * 0.022)}px ${Math.round(frame.video.height * 0.078)}px rgba(0,0,0,.55)}
  .frame-chrome{position:absolute;inset:0 0 auto;display:flex;align-items:center;justify-content:center;
    height:${header}px;background:#202938;border-bottom:1px solid rgba(255,255,255,.09);font-size:${header * 0.31}px;color:#cbd5e1}
  .frame-dots{position:absolute;left:${header * 0.32}px;display:flex;gap:${header * 0.14}px}
  .frame-dots i{width:${header * 0.22}px;height:${header * 0.22}px;border-radius:50%;background:#ff5f57}
  .frame-dots i:nth-child(2){background:#febc2e}.frame-dots i:nth-child(3){background:#28c840}
  .frame-title{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    padding:.28em .9em;border-radius:999px;background:#151b27}
  .frame-video{position:fixed;${boxCss(frame.video)};overflow:hidden;border-radius:${videoRadius}}
  .frame-mask{position:fixed;inset:0;background:black}
  .frame-mask .frame-video{background:white}
  ${frame.captionBar ? `.frame-caption-bar{position:fixed;${boxCss(frame.captionBar)};background:${theme.caption.barBackground}}` : ''}
`
}

export function frameBackdropHtml(theme: Theme): string {
  const title = theme.frame.chromeTitle.trim()
  const chrome = theme.frame.style === 'browser'
    ? `<div class="frame-chrome"><span class="frame-dots"><i></i><i></i><i></i></span>${title ? `<span class="frame-title">${escape(title)}</span>` : ''}</div>`
    : ''
  const bar = theme.caption.layout === 'bar' ? '<div class="frame-caption-bar"></div>' : ''
  return `<div class="frame-backdrop"></div><div class="frame-window">${chrome}</div>${bar}`
}

export const frameMaskHtml = '<div class="frame-mask"><div class="frame-video"></div></div>'

export function captionHtml(text: string, position?: CaptionPosition): string {
  if (!position) {
    return `<div class="caption">${escape(text)}</div>`
  }
  const [vertical, align] = parseCaptionPosition(position)
  return `<div class="caption caption-${vertical} caption-${align}">${escape(text)}</div>`
}

export const coverHtml = (title: string, sub?: string) => `<div class="cover"><b>${escape(title)}</b>${sub ? `<span>${escape(sub)}</span>` : ''}</div>`

export const sectionHtml = (color: string, system: string, feature: string) =>
  `<div class="section"><i style="background:${escape(color)}">${escape(system)}</i><b>${escape(feature)}</b></div>`

/** 색을 정하지 않은 시스템은 타임라인에 처음 나온 순서(seen)대로 기본 색을 받는다 */
export function systemColor(systems: Record<string, string>, seen: string[], system: string): string {
  return systems[system] ?? SYSTEM_PALETTE[Math.max(0, seen.indexOf(system)) % SYSTEM_PALETTE.length]
}
