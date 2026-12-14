import { parseProject, toView } from '@/project/document'
import { actionLines } from '@/lib/actionLines'
import { KeyRound, LoaderCircle, Pencil, Sparkles, X } from 'lucide-react'
import { FramePicker } from './FramePicker'
import { useEffect, useRef, useState } from 'react'
import type { SceneDraft } from '@/agents/useSceneDraft'
import type { EngineState } from '@/run/useEngine'
import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'
import { t } from '@/i18n'
import { Button } from '@/components/ui/button'
import { SceneScriptEditor } from '../inspector/SceneScriptEditor'

// Read only complete rows. AI tools can save the script and YAML in either order.
function Writing({ dir, index, previous, projectDir }: { dir: string; index: number; previous: string; projectDir: string }) {
  const [lines, setLines] = useState<string[]>([])
  useEffect(() => {
    let stopped = false
    let timer: number
    const read = async () => {
      try {
        const row = async (folder: string) => toView(parseProject(await bridge.readText(joinPath(folder, 'project.yml')))).timeline
        const items = await row(dir)
        const item = items[index]
        if (item?.kind !== 'scene' || !/^[\w-]+$/.test(item.scene)) return
        if (previous ? item.scene !== previous : items.length <= (await row(projectDir)).length) return
        const code = await bridge.readText(joinPath(dir, 'scenes', item.scene + '.ts'))
        const steps = actionLines(code).filter(step => step.kind !== 'code')
        if (!stopped && steps.length) setLines([
          ...steps.map(step => t(`action.${step.kind}`) + (step.field ? '　' + step.field.value : '')),
          ...item.captions.map(cue => cue.text),
        ])
      } catch { /* Keep the last readable version during a write. */ }
      finally { if (!stopped) timer = window.setTimeout(read, 900) }
    }
    void read()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [dir, index, previous, projectDir])
  return <div className="grid min-h-0 content-start gap-2 overflow-y-auto p-4">
    <span className="flex items-center gap-2 text-sm text-teal-300" role="status"><LoaderCircle className="size-4 animate-spin"/>{t('draft.writing')}</span>
    {lines.map((line, i) => <div key={i} className="truncate rounded-md border p-2 text-sm">{line}</div>)}
  </div>
}

export function SceneDraftPanel({ draft, engine, projectDir, hasTake }: {
  draft: SceneDraft; engine: EngineState; projectDir: string; hasTake: boolean
}) {
  const { pending, phase, working, error } = draft
  const { original, setOriginal } = draft
  const videoRef = useRef<HTMLVideoElement>(null)
  const [version, setVersion] = useState(0)
  if (!pending) return null
  const { previous, candidate, review } = pending
  const trial = engine.trial?.review.draftDir && engine.trial.review.draftDir === candidate?.dir
  const reviewing = phase === 'review' && review && candidate
  const title = candidate?.title || previous || t('draft.new')
  return <section className="flex min-h-0 flex-1 flex-col" data-testid="scene-draft">
    <header className="flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-1 text-sm">
      <Sparkles className="size-4 text-teal-300"/><b className="min-w-0 flex-1 truncate">{title}</b>
      {reviewing && previous && hasTake && <div className="flex rounded-lg bg-muted p-0.5">
        {[true, false].map(isOld => <Button size="xs" variant={original === isOld ? 'secondary' : 'ghost'} key={String(isOld)}
          aria-pressed={original === isOld} onClick={() => setOriginal(isOld)}>{t(isOld ? 'draft.original' : 'draft.proposed')}</Button>)}
      </div>}
      {reviewing && !original && !review.until && <FramePicker key={review.id} draft={draft}
        videoRef={videoRef} source="proposed" disabled={working} />}
      <Button variant="ghost" size="icon-sm" data-testid="draft-cancel" disabled={working} title={t('common.cancel')} aria-label={t('common.cancel')}
        onClick={() => void draft.discard()}><X/></Button>
    </header>
    {pending.identification && (phase === 'identifying' || phase === 'confirm') ?
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-3">
        <img className="max-h-[55%] max-w-full rounded-lg" src={bridge.fileUrl(pending.identification.images.full)} alt={t('frame.full')} />
        <img className="max-h-[35%] max-w-full rounded-md ring-2 ring-teal-400" src={bridge.fileUrl(pending.identification.images.crop)} alt={t('frame.area')} />
      </div> : phase === 'writing' && pending.workspace ? <Writing projectDir={projectDir} dir={pending.workspace.dir} index={pending.index} previous={previous} /> : reviewing ? <>
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black/40 p-3">
        <video ref={videoRef} muted playsInline controls autoPlay key={String(original) + review.id} className="max-h-full max-w-full rounded-lg"
          src={bridge.fileUrl(original ? joinPath(projectDir, '.takes', previous, 'take.mp4') : joinPath(candidate.dir, '.cache', 'reviews', review.id, 'take.mp4'))}/>
      </div>
      {candidate.captions.length > 0 && !original && <div className="max-h-20 overflow-auto px-4 py-2 text-center text-sm">{candidate.captions.map((text,i) => <p key={i}>{text}</p>)}</div>}
    </> : candidate && (trial || phase === 'edit' || phase === 'recording') ?
      <div className="flex min-h-0 flex-1 flex-col">
        <SceneScriptEditor key={candidate.dir} projectDir={candidate.dir} scene={candidate.name} drafts={draft.edits} fileExists
          engine={{ ...engine, closeTrial: draft.edit }} filesVersion={version} busy={working}
          onSaved={() => setVersion(n => n + 1)}
          onRecord={async (code, until) => {
            const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
            void draft.record(until, Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join(''))
          }} />
      </div> :
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        {working ? <LoaderCircle className="size-6 animate-spin text-teal-300"/> : <Sparkles className="size-6 text-teal-300"/>}
        <p role="status" className="text-sm">{error || t(`draft.${phase}`)}</p>
      </div>}
    {phase === 'edit' && error && <p role="alert" className="p-2 text-sm text-amber-300">{error}</p>}
    {candidate && !working && !trial && phase !== 'edit' && <footer className="flex flex-wrap items-center gap-2 border-t p-3">
      <Button size="sm" variant="outline" onClick={draft.edit}><Pencil/>{t('review.back')}</Button>
      {error === t('review.authRequired') && <Button size="sm" variant="outline" disabled={engine.running} onClick={() => void engine.run({ kind: 'login' })}><KeyRound/>{t('review.relogin')}</Button>}
      {(phase === 'stopped' || phase === 'failed' || reviewing && review.until) && <Button size="sm" onClick={() => void draft.record()}>{t('review.run')}</Button>}
    </footer>}
  </section>
}
