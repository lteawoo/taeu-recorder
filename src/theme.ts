// 이 파일은 도구 화면(studio)도 그대로 불러 미리보기를 그린다. node 전용 모듈을 import하지 않는다

/** 합성 때 얹는 그림(자막·좌측 위 표기·표지)의 모양. 길이 단위는 영상 크기 기준 px, 시간은 초 */
export interface Theme {
  font: string
  /** 글자 색 */
  text: string
  /** 자막과 좌측 위 표기의 바탕 색 */
  surface: string
  caption: {
    position: 'bottom' | 'top'
    /** 화면 가장자리에서 떨어진 거리 */
    margin: number
    size: number
    /** 바탕의 진하기 0~1 */
    opacity: number
    radius: number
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
  }
}

export const DEFAULT_THEME: Theme = {
  font: "'Pretendard Variable', Pretendard, 'Malgun Gothic', sans-serif",
  text: '#f8fafc',
  surface: '#0a0e16',
  caption: { position: 'bottom', margin: 56, size: 28, opacity: 0.92, radius: 18 },
  section: { corner: 'top-left', marginX: 32, marginY: 28, size: 24, opacity: 0.94, radius: 16 },
  cover: { background: '#0a0e16', glowA: '#38bdf8', glowB: '#34d399', align: 'center', titleSize: 76, subSize: 32, subColor: '#a3aec2' },
  transition: { cover: 0.45, caption: 0.3, section: 0.25 },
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
  return {
    ...pick(DEFAULT_THEME, raw),
    caption: pick(DEFAULT_THEME.caption, raw.caption),
    section: pick(DEFAULT_THEME.section, raw.section),
    cover: pick(DEFAULT_THEME.cover, raw.cover),
    transition: pick(DEFAULT_THEME.transition, raw.transition),
  }
}

const fade = (color: string, opacity: number) => `color-mix(in srgb,${color} ${Math.round(opacity * 100)}%,transparent)`

/** 얹는 그림 전부가 쓰는 스타일. 엔진은 이것으로 PNG를 그리고 studio는 같은 것을 미리보기에 쓴다 */
export function overlayCss(theme: Theme): string {
  const { caption, section, cover } = theme
  const [sectionY, sectionX] = section.corner.split('-')
  return `
  *{box-sizing:border-box}
  html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;
    font-family:${theme.font};color:${theme.text};letter-spacing:-.01em}
  .caption{position:fixed;left:50%;${caption.position === 'top' ? 'top' : 'bottom'}:${caption.margin}px;translate:-50% 0;white-space:nowrap;
    background:${fade(theme.surface, caption.opacity)};border:1px solid rgba(255,255,255,.09);font-weight:700;font-size:${caption.size}px;line-height:1.45;
    padding:.54em 1.2em;border-radius:${caption.radius}px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .section{position:fixed;${sectionX === 'right' ? 'right' : 'left'}:${section.marginX}px;${sectionY === 'bottom' ? 'bottom' : 'top'}:${section.marginY}px;
    display:flex;align-items:center;gap:.58em;white-space:nowrap;background:${fade(theme.surface, section.opacity)};
    border:1px solid rgba(255,255,255,.09);padding:.42em .92em .42em .42em;border-radius:${section.radius}px;font-weight:700;font-size:${section.size}px;line-height:1.4;
    box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .section i{font-style:normal;font-size:.79em;padding:.32em .74em;border-radius:${Math.max(0, section.radius - 6)}px;color:#0b1220}
  .cover{position:fixed;inset:0;display:flex;flex-direction:column;justify-content:center;gap:20px;
    ${cover.align === 'left' ? 'align-items:flex-start;padding:0 9%' : 'align-items:center;text-align:center'};
    background:radial-gradient(1300px 700px at 15% 0%,${fade(cover.glowA, 0.2)},transparent 60%),
      radial-gradient(1100px 600px at 100% 100%,${fade(cover.glowB, 0.14)},transparent 60%),${cover.background}}
  .cover b{font-size:${cover.titleSize}px;font-weight:700;letter-spacing:-.02em}
  .cover span{font-size:${cover.subSize}px;color:${cover.subColor}}
`
}

const escape = (text: string) => text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string)

export const captionHtml = (text: string) => `<div class="caption">${escape(text)}</div>`

export const coverHtml = (title: string, sub?: string) => `<div class="cover"><b>${escape(title)}</b>${sub ? `<span>${escape(sub)}</span>` : ''}</div>`

export const sectionHtml = (color: string, system: string, feature: string) =>
  `<div class="section"><i style="background:${escape(color)}">${escape(system)}</i><b>${escape(feature)}</b></div>`

/** 색을 정하지 않은 시스템은 타임라인에 처음 나온 순서(seen)대로 기본 색을 받는다 */
export function systemColor(systems: Record<string, string>, seen: string[], system: string): string {
  return systems[system] ?? SYSTEM_PALETTE[Math.max(0, seen.indexOf(system)) % SYSTEM_PALETTE.length]
}
