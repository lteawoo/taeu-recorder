import { createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { launchBrowser } from './browser.ts'
import type { Project } from './project.ts'
import { type CaptionPosition, captionHtml, coverHtml, overlayCss, sectionHtml, systemColor } from './theme.ts'

/** 영상 위에 얹는 그림 한 장. 장면 위에 얹는 것은 투명 배경, 표지는 화면을 다 덮는다 */
export interface Overlay {
  html: string
  opaque: boolean
}

export const captionOverlay = (text: string, position?: CaptionPosition): Overlay => ({ html: captionHtml(text, position), opaque: false })

export const coverOverlay = (title: string, sub?: string): Overlay => ({ html: coverHtml(title, sub), opaque: true })

export function sectionOverlay(project: Project, system: string, feature: string): Overlay {
  const seen = [...new Set(project.timeline.flatMap((item) => ('section' in item && item.section ? [item.section[0]] : [])))]
  return { html: sectionHtml(systemColor(project.systems, seen, system), system, feature), opaque: false }
}

/** 그림들을 PNG로 그려 파일 경로를 돌려준다. 모양(theme)과 내용이 같은 그림은 다시 그리지 않는다 */
export async function drawOverlays(project: Project, overlays: Overlay[], onProgress?: (current: number, total: number) => void): Promise<string[]> {
  const css = overlayCss(project.theme, project.size)
  const dir = path.join(project.dir, '.cache', 'overlays')
  mkdirSync(dir, { recursive: true })
  const files = overlays.map((overlay) => {
    const key = createHash('sha1').update(JSON.stringify([css, project.size, overlay])).digest('hex').slice(0, 16)
    return path.join(dir, key + '.png')
  })
  const pending = new Set<string>()
  const missing = overlays.map((overlay, i) => ({ overlay, file: files[i] })).filter(({ file }) => {
    if (pending.has(file) || existsSync(file)) return false
    pending.add(file)
    return true
  })
  if (!missing.length) {
    return files
  }
  const browser = await launchBrowser({ headless: true })
  try {
    const page = await browser.newPage({ viewport: project.size })
    for (let i = 0; i < missing.length; i++) {
      const { overlay, file } = missing[i]
      onProgress?.(i + 1, missing.length)
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${overlay.html}`)
      await page.screenshot({ path: file, omitBackground: !overlay.opaque })
    }
  } finally {
    await browser.close()
  }
  return files
}
