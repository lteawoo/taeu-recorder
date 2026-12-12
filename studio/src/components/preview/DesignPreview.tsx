import { CAPTION_POSITIONS, type CaptionPosition, captionHtml, coverHtml, frameBackdropHtml, frameGeometry, overlayCss, sectionHtml, stageRect, systemColor } from '@engine/theme'
import { Palette } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { bridge } from '@/bridge'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import type { CoverItem, ProjectView, SceneItem } from '@/project/document'
import type { PreviewMode } from '@/project/themeFields'
import type { ProjectFiles } from '@/project/useProjectFiles'

interface Props {
  projectDir: string
  view: ProjectView
  files: ProjectFiles
  /** 타임라인에 처음 나온 순서의 시스템 이름 */
  systems: string[]
  selection: number | null
  mode: PreviewMode
  onMode?: (mode: PreviewMode) => void
}

const SKELETON = `<!doctype html><meta charset="utf-8"><style></style><body>
  <div data-backdrop></div>
  <div data-stage><video muted preload="auto" style="display:block;width:100%;height:100%;object-fit:fill"></video></div>
  <div data-overlays></div>
</body>`

/** 고른 항목이 그 종류면 그것을, 아니면 타임라인의 첫 항목을 보기로 쓴다 */
function sample<K extends 'scene' | 'cover'>(view: ProjectView, selection: number | null, kind: K) {
  type Item = K extends 'scene' ? SceneItem : CoverItem
  const selected = selection === null ? undefined : view.timeline[selection]
  return (selected?.kind === kind ? selected : view.timeline.find((item) => item.kind === kind)) as Item | undefined
}

function overlayHtml(view: ProjectView, systems: string[], selection: number | null, mode: PreviewMode) {
  if (mode === 'cover') {
    const cover = sample(view, selection, 'cover')
    return coverHtml(cover?.title || t('design.sample.coverTitle'), cover ? cover.sub : t('design.sample.sub'))
  }
  const scene = sample(view, selection, 'scene')
  const [system, feature] = scene?.section ?? [t('design.sample.system'), t('design.sample.feature')]
  const first = scene?.captions[0]
  const position = first?.position && (CAPTION_POSITIONS as readonly string[]).includes(first.position) ? (first.position as CaptionPosition) : undefined
  return sectionHtml(systemColor(view.systems, systems, system), system, feature) + captionHtml(first?.text || t('design.sample.caption'), position)
}

export function useFitScale(width: number, height: number) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useLayoutEffect(() => {
    const element = box.current
    if (!element) {
      return
    }
    const fit = () => {
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        setScale(0)
        return
      }
      setScale(Math.min(element.clientWidth / width, element.clientHeight / height))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [width, height])

  return { box, scale }
}

export function DesignPreview({ projectDir, view, files, systems, selection, mode, onMode }: Props) {
  const safeSize =
    Number.isFinite(view.size.width) && view.size.width > 0 && Number.isFinite(view.size.height) && view.size.height > 0
      ? view.size
      : { width: 1920, height: 1080 }
  const { width, height } = safeSize
  const { box, scale } = useFitScale(width, height)
  const frame = useRef<HTMLIFrameElement>(null)
  const css = overlayCss(view.theme, safeSize)
  const html = overlayHtml(view, systems, selection, mode)
  const stage = stageRect(safeSize, view.theme)
  const framed = mode === 'scene' && frameGeometry(safeSize, view.theme) !== null
  const background = mode === 'scene' && view.theme.caption.layout === 'bar' ? view.theme.caption.barBackground : '#d4d4d4'
  const frameHtml = framed ? frameBackdropHtml(view.theme) : ''

  const scene = sample(view, selection, 'scene')
  const take = scene ? files.takes[scene.scene] : undefined
  const backdrop = mode === 'scene' && scene && take ? `${bridge.fileUrl(joinPath(projectDir, '.takes', scene.scene, 'take.mp4'))}#t=${(take.duration / 2).toFixed(1)}` : null

  // 엔진이 PNG를 그릴 때와 같은 문서를 만든다. 주소를 주지 않고 빈 iframe에 직접 써서 앱의 CSP(frame-src)에 걸리지 않게 한다
  useEffect(() => {
    const doc = frame.current?.contentDocument
    if (!doc) {
      return
    }
    if (!doc.doctype) {
      doc.open()
      doc.write(SKELETON)
      doc.close()
    }
    const style = doc.querySelector('style')
    const backdropLayer = doc.querySelector<HTMLElement>('[data-backdrop]')
    const stageLayer = doc.querySelector<HTMLElement>('[data-stage]')
    const overlayLayer = doc.querySelector<HTMLElement>('[data-overlays]')
    const video = doc.querySelector('video')
    if (!style || !backdropLayer || !stageLayer || !overlayLayer || !video) {
      return
    }
    style.textContent = css
    doc.body.style.backgroundColor = background
    backdropLayer.innerHTML = frameHtml
    stageLayer.hidden = mode === 'cover'
    stageLayer.className = framed ? 'frame-video' : ''
    stageLayer.style.cssText = framed
      ? 'background:#d4d4d4'
      : `position:fixed;left:${stage.x}px;top:${stage.y}px;width:${stage.width}px;height:${stage.height}px;background:#d4d4d4`
    if (video.getAttribute('src') !== backdrop) {
      if (backdrop) {
        video.setAttribute('src', backdrop)
      } else {
        video.removeAttribute('src')
        video.load()
      }
    }
    overlayLayer.innerHTML = html
  })

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      {onMode && <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3 text-sm">
        <Palette className="size-4 text-muted-foreground" />
        {t('design.previewTitle')}
        <span className="flex-1 truncate text-xs text-muted-foreground">
          {mode === 'cover' ? t('timeline.cover') : scene ? `${t('design.scene', { name: scene.scene })}${take ? '' : t('design.noTake')}` : t('design.sceneOnly')}
        </span>
        <Tabs value={mode} onValueChange={(next) => onMode(next as PreviewMode)}>
          <TabsList className="h-7">
            <TabsTrigger value="scene">{t('design.tabOverlays')}</TabsTrigger>
            <TabsTrigger value="cover">{t('timeline.cover')}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>}
      <div className="min-h-0 flex-1 bg-black/40 p-4">
        <div ref={box} className="flex h-full w-full items-center justify-center overflow-hidden">
          <div
            data-testid="design-stage"
            className="relative shrink-0 overflow-hidden rounded-lg bg-neutral-300 shadow-lg"
            style={{ width: width * scale, height: height * scale }}
          >
            <iframe
              ref={frame}
              title={t('design.previewTitle')}
              className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
              style={{ width, height, transform: `scale(${scale})`, colorScheme: 'light' }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
