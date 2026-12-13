import { frameInstruction, type FrameTarget } from '@/lib/frameTarget'
import { draftReviewState } from '@/lib/preview'
import { useEffect, useRef, useState } from 'react'
import type { AgentState } from './useAgent'
import type { EngineState, Review } from '@/run/useEngine'
import type { ScriptDrafts } from '@/components/inspector/SceneScriptEditor'
import { engineJson } from '@/project/history'
import { t } from '@/i18n'

export type SceneIntent = { index: number; previous: string; seconds?: number }
type Workspace = SceneIntent & { id: string; dir: string; snapshot: string }
type Candidate = Workspace & { name: string; title: string; captions: string[] }
type Pending = SceneIntent & { workspace?: Workspace; candidate?: Candidate; review?: Review }
type Phase = 'request' | 'writing' | 'recording' | 'stopped' | 'failed' | 'review' | 'edit' | 'applying'

interface Options {
  root: string | null
  dir: string | null
  agent: AgentState
  engine: EngineState
  prepare: () => Promise<boolean>
  unsafe: () => boolean
  applied: (index: number) => Promise<void>
  focus: () => void
  compare: (id: string) => void
}

export function scenePrompt(intent: SceneIntent, instruction: string, frame?: FrameTarget) {
  const row = intent.index + 1
  return [
    'Describe the draft only. Studio will handle approval. Do not say the scene has been added or applied.',
    'You are editing a temporary copy. Studio handles trial recording. Do not run commands or record anything.',
    intent.previous
      ? `Edit scene "${intent.previous}" in timeline row ${row}. Keep its scene key. Modify only this row and scenes/${intent.previous}.ts.`
      : `Insert exactly one new scene at timeline row ${row} (1-based). Pick an unused ASCII slug and create scenes/<slug>.ts. If this draft already contains the new row, refine it in place.`,
    'Use project.yml, site.md, existing scenes and local site files. Leave all other rows and settings unchanged. Include concise captions in the project language.',
    'Only perform the requested actions. Do not place orders, send messages or change data unless explicitly requested. If blocked, explain what is missing.',
    ...(frame ? [frameInstruction(frame)] : intent.seconds === undefined ? [] : [`Source playhead before trimming: ${intent.seconds.toFixed(3)} seconds.`]),
    instruction,
  ].join('\n')
}

export function useSceneDraft(options: Options) {
  const { root, dir, agent, engine } = options
  const [frame, setFrame] = useState<FrameTarget>()
  useEffect(() => { setFrame(undefined) }, [agent.conversationId])
  const [pending, setPending] = useState<Pending>()
  const [phase, setPhase] = useState<Phase>('request')
  const [error, setError] = useState('')
  const [focusKey, setFocusKey] = useState(0)
  const [originalId, setOriginalId] = useState<string>()
  const { original, canApply } = draftReviewState(
    phase === 'review' && pending?.candidate ? pending.review : undefined, originalId,
  )
  const [working, setWorking] = useState(false)
  const locked = useRef(false)
  const [edits] = useState<ScriptDrafts>(() => new Map())
  useEffect(() => { setPending(undefined); edits.clear() }, [dir, edits])
  const command = <T,>(action: string, ...args: string[]) => engineJson<T>(root!, 'sceneDraft.ts', action, dir!, ...args)
  const focus = () => { options.focus(); setFocusKey(n => n + 1) }
  const execute = async (action: () => Promise<void>) => {
    if (!dir || !root || locked.current) return
    locked.current = true
    setWorking(true)
    setError('')
    try { await action() } catch (e) {
      const detail = String(e)
      setError(t(detail.includes('STALE') ? 'draft.stale' : detail.includes('OUTSIDE_TARGET') ? 'draft.outside' : 'draft.invalid'))
      setPhase('failed')
    } finally { locked.current = false; setWorking(false) }
  }
  const check = () => {
    if (options.unsafe() || edits.size) throw Error('STALE')
  }
  const record = async (workspace: Workspace, until?: number, expected?: string) => {
    check()
    const candidate = await command<Candidate>('inspect', workspace.id)
    const { name: scene } = candidate
    const review: Review = { scene, until, expected, draftDir: workspace.dir, id: crypto.randomUUID() }
    const next = { ...workspace, workspace, candidate }
    setPending(next)
    setPhase('recording')
    const result = await engine.run({ kind: 'record', scenes: [scene], review: { ...review, action: 'preview' } })
    if (result?.ok) {
      setPending({ ...next, review })
      setPhase('review')
    } else {
      setPhase(result?.stopped ? 'stopped' : 'failed')
    }
  }
  const start = (intent: SceneIntent) => {
    if (locked.current || pending) return
    setPending(intent)
    setPhase('request')
    setError('')
    focus()
  }
  const submit = (intent: SceneIntent, request: string, auto: boolean) => execute(async () => {
    if (edits.size) { setError(t('draft.unsaved')); return }
    setFrame(undefined)
    setPhase('writing')
    setPending(pending ?? intent)
    engine.closeTrial()
    if (!await options.prepare()) throw Error('STALE')
    check()
    const workspace = pending?.workspace ?? await command<Workspace>('start', String(intent.index), intent.previous)
    setPending({ index: intent.index, previous: intent.previous, seconds: intent.seconds, workspace })
    const status = await agent.run({
      request, draft: workspace, access: 'files', target: null, targetLabel: intent.previous || t('draft.new'),
      prompt: scenePrompt(intent, request, frame),
    })
    if (status !== 'done') { setPhase(status === 'stopped' ? 'stopped' : 'failed'); return }
    if (auto) await record(workspace)
    else {
      const candidate = await command<Candidate>('inspect', workspace.id)
      setPending({ ...intent, workspace, candidate })
      setPhase('edit')
    }
  })
  const reopen = (id: string) => execute(async () => {
    const workspace = await command<Workspace>('open', id)
    setPending({ ...workspace, workspace })
    setPhase('request')
    focus()
  })
  const discard = () => execute(async () => {
    if (pending?.workspace) {
      await command('discard', pending.workspace.id).catch(() => setError(t('draft.invalid')))
      await agent.finishDraft(pending.workspace.id).catch(() => {})
    }
    engine.closeTrial()
    edits.clear()
    setPending(undefined)
    setPhase('request')
  })
  const apply = () => execute(async () => {
    if (!canApply || !pending?.review || !pending.workspace) return
    check()
    setPhase('applying')
    const { id, snapshot } = pending.workspace
    const index = await command<number>('apply', id, pending.review.id)
    await agent.finishDraft(id, snapshot).catch(() => {})
    edits.clear()
    setPending(undefined)
    setPhase('request')
    await options.applied(index)
  })
  return {
    frame, setFrame, attachFrame: (target: FrameTarget) => { setFrame(target); focus() },
    pending, phase, error, working, edits, focusKey, start, submit, reopen, discard, apply, compare: options.compare,
    original, canApply: canApply && !working,
    setOriginal: (show: boolean) => setOriginalId(show ? pending?.review?.id : undefined),
    edit: () => { setError(''); engine.closeTrial(); setPhase('edit') },
    record: (until?: number, expected?: string) => execute(async () => {
      if (pending?.workspace) await record(pending.workspace, until, expected)
    }),
  }
}
export type SceneDraft = ReturnType<typeof useSceneDraft>
