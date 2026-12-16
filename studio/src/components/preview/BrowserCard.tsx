import { ChevronDown, ChevronUp, Maximize2, Minimize2, X } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from '@/i18n'
import type { BrowserPreview, Surface } from '@/run/browserPreview'

export const BrowserContext = createContext<BrowserPreview | null>(null)

export function BrowserCard({ surface }: { surface: Surface }) {
  const view = useContext(BrowserContext)!
  const data = useSyncExternalStore(view.subscribe, view.snapshot)
  const element = useRef<HTMLDivElement>(null)
  const editor = surface === 'editor'
  const visible = !!data && (surface === data.surface || (editor && data.expanded))
  useEffect(() => {
    if (visible && !editor) element.current?.scrollIntoView({ block: 'nearest' })
  }, [visible, editor, data?.folded, data?.status])
  if (!data || !visible) return null

  const { status, kind, src, folded, expanded } = data
  const central = editor && expanded
  const foldLabel = t(folded ? 'live.unfold' : 'live.fold')
  const expandLabel = t(expanded ? 'live.restore' : 'live.expand')
  const title = t(kind === 'record' ? 'live.record' : 'live.probe')
  const toggle = editor && data.surface === 'editor' ? view.fold : view.toggle
  const action = editor && data.surface === 'editor' ? foldLabel : expandLabel
  const thumb = !central && folded
  return <div ref={element} data-testid={'browser-' + surface} data-status={status}
    className={central ? 'absolute inset-0 z-20 flex flex-col bg-background' : editor
      ? 'absolute right-3 bottom-3 z-20 max-w-[calc(100%-1.5rem)] rounded-lg border bg-card shadow-lg'
      : 'min-h-max min-w-0 overflow-hidden rounded-lg border bg-card'}>
    <div className="flex min-h-9 items-center gap-2 px-2 text-xs">
      {thumb && <img alt="" src={src} className="h-6 w-10 rounded object-cover" />}
      <span role="status" className={status === 'failed' ? 'font-semibold text-rose-300' : 'font-semibold text-teal-300'}>
        {status === 'live' ? '● LIVE' : t(status === 'done' ? 'live.done' : 'live.failed')}
      </span>
      <span className="mr-auto truncate">{title}</span>
      {!editor && <button className="rounded p-1.5 hover:bg-muted" onClick={view.fold} aria-label={foldLabel} title={foldLabel}
        aria-expanded={!folded}>{folded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}</button>}
      <button className="rounded p-1.5 hover:bg-muted" onClick={toggle} aria-label={action} title={action}>
        {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      </button>
      {status !== 'live' && <button className="rounded p-1.5 hover:bg-muted" aria-label={t('live.close')} onClick={view.dismiss}><X size={15} /></button>}
    </div>
    {!thumb && <div className={central ? 'flex min-h-0 flex-1 items-center bg-black/50 p-2' : 'bg-black/50'}>
      <img alt={title} draggable={false} className={central ? 'h-full w-full object-contain' : 'aspect-video max-h-[24vh] w-full object-contain'} src={src} />
    </div>}
  </div>
}
