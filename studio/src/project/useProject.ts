import { projectHash } from '@engine/renderedTimeline'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { type Document, isMap, isSeq } from 'yaml'
import { bridge } from '@/bridge'
import { useLanguage } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { copyItems, parseProject, stringifyProject, toView } from '@/project/document'
import { validate } from '@/project/validate'

interface Loaded {
  dir: string
  doc: Document
  text: string
  savedText: string
  savedHash: string
  past: string[]
  future: string[]
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function readProject(dir: string): Promise<Loaded> {
  const doc = parseProject(await bridge.readText(joinPath(dir, 'project.yml')))
  const text = stringifyProject(doc)
  return { dir, doc, text, savedText: text, savedHash: projectHash(doc.toJS()), past: [], future: [] }
}

function hasTimelineItems(doc: Document): boolean {
  const name = doc.get('name')
  const timeline = doc.get('timeline', true)
  if (typeof name !== 'string' || name.trim() === '' || !isSeq(timeline) || timeline.items.length === 0) {
    return false
  }
  return timeline.items.every((item) => {
    if (!isMap(item)) {
      return false
    }
    if (item.has('cover')) {
      const cover = item.get('cover', true)
      const title = isMap(cover) ? cover.get('title') : null
      return typeof title === 'string' && title.trim() !== ''
    }
    const scene = item.get('scene')
    return typeof scene === 'string' && /^[\w-]+$/.test(scene)
  })
}

export function useProject(dir: string | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const draftWritten = useRef<string | null>(null)
  const [recovery, setRecovery] = useState<{ text: string; hash: string } | null>(null)
  const [draftError, setDraftError] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveBlocked, setSaveBlocked] = useState(false)
  const [diskChange, setDiskChange] = useState<string | null>(null)
  const dismissedDiskChange = useRef<string | null>(null)
  const [revision, touch] = useReducer((count: number) => count + 1, 0)
  const currentDir = useRef(dir)
  currentDir.current = dir
  const requestSeq = useRef(0)
  const activeReload = useRef<{ dir: string; seq: number } | null>(null)

  useEffect(() => {
    let stale = false
    const seq = ++requestSeq.current
    setLoaded(null)
    draftWritten.current = null
    setRecovery(null)
    setDraftError(false)
    setLoadError(null)
    dismissedDiskChange.current = null
    setDiskChange(null)
    setSaveBlocked(false)
    if (dir) {
      readProject(dir).then(
        (next) => {
          if (!stale && seq === requestSeq.current) {
            try {
              const stored = localStorage.getItem('studio.draft.' + next.dir)
              const draft = JSON.parse(stored ?? 'null')
              draftWritten.current = stored
              if (typeof draft?.text === 'string' && draft.text !== next.savedText) {
                parseProject(draft.text)
                setRecovery(draft)
              }
            } catch {
              setDraftError(true)
            }
            setLoaded(next)
          }
        },
        (error: unknown) => {
          if (!stale && seq === requestSeq.current) {
            setLoadError(errorText(error))
          }
        },
      )
    }
    return () => {
      stale = true
    }
  }, [dir])

  // doc은 제자리에서 고치므로 revision이 바뀔 때 다시 읽는다
  const view = useMemo(() => (loaded ? toView(loaded.doc) : null), [loaded, revision])
  const text = loaded?.text ?? ''
  const hash = useMemo(() => loaded ? projectHash(loaded.doc.toJS()) : '', [loaded, revision])
  const language = useLanguage()
  // 고칠 곳의 문구는 언어를 따르므로 언어가 바뀌면 다시 만든다
  const problems = useMemo(() => (view ? validate(view) : []), [view, language])
  const dirty = loaded !== null && text !== loaded.savedText

  useEffect(() => {
    if (!loaded || loaded.dir !== dir || recovery) return
    const key = 'studio.draft.' + loaded.dir
    try {
      if (localStorage.getItem(key) !== draftWritten.current) {
        setDraftError(true)
        return
      }
      const next = dirty ? JSON.stringify({ text, hash: loaded.savedHash }) : null
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
      draftWritten.current = next
      setDraftError(false)
    } catch {
      setDraftError(true)
    }
  }, [dir, loaded, dirty, recovery, text])

  const resolveRecovery = (restore: boolean) => {
    if (!loaded || !recovery) return
    if (restore) {
      loaded.past.push(text)
      loaded.future.length = 0
      loaded.doc = parseProject(recovery.text)
      loaded.text = stringifyProject(loaded.doc)
      touch()
    }
    setRecovery(null)
  }

  const loadedRef = useRef(loaded)
  loadedRef.current = loaded
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const edit = useCallback(
    (change: (doc: Document) => void) => {
      if (loaded) {
        const before = loaded.text
        change(loaded.doc)
        const after = stringifyProject(loaded.doc)
        if (before === after) return
        loaded.text = after
        loaded.past.push(before)
        if (loaded.past.length > 100) loaded.past.shift()
        loaded.future.length = 0
        dirtyRef.current = after !== loaded.savedText
        touch()
      }
    },
    [loaded],
  )

  const restore = useCallback((direction: 'undo' | 'redo') => {
    const state = loadedRef.current
    if (!state || state.dir !== currentDir.current) return
    const source = direction === 'undo' ? state.past : state.future
    const destination = direction === 'undo' ? state.future : state.past
    const snapshot = source.at(-1)
    if (snapshot === undefined) return
    const restored = parseProject(snapshot)
    destination.push(state.text)
    state.text = snapshot
    source.pop()
    state.doc = restored
    dirtyRef.current = snapshot !== state.savedText
    setSaveBlocked(false)
    touch()
  }, [])

  const save = useCallback(async () => {
    if (!loaded) {
      return false
    }
    if (problems.length > 0) {
      setSaveBlocked(true)
      return false
    }
    const targetDir = loaded.dir
    try {
      await bridge.writeText(joinPath(targetDir, 'project.yml'), text)
    } catch (error) {
      setSaveError(errorText(error))
      return false
    }
    if (currentDir.current !== targetDir) {
      return false
    }
    // 저장 중 진행 중이던 이전 reload 응답이 방금 저장한 상태를 덮지 못하게 무효화한다
    requestSeq.current++
    setSaveError(null)
    setSaveBlocked(false)
    dismissedDiskChange.current = null
    setDiskChange(null)
    setLoaded((current) => current?.past === loaded.past ? { ...current, savedText: text, savedHash: hash } : current)
    return true
  }, [loaded, problems, text, hash])

  const reload = useCallback(async (options: boolean | { force?: boolean; silent?: boolean } = false) => {
    const targetDir = loadedRef.current?.dir
    if (!targetDir || currentDir.current !== targetDir) {
      return
    }
    const force = typeof options === 'boolean' ? options : Boolean(options.force)
    const silent = typeof options === 'boolean' ? false : Boolean(options.silent)
    if (silent && activeReload.current?.dir === targetDir) {
      return
    }
    const seq = ++requestSeq.current
    activeReload.current = { dir: targetDir, seq }
    try {
      const next = await readProject(targetDir)
      const latestLoaded = loadedRef.current
      if (seq !== requestSeq.current || currentDir.current !== targetDir || latestLoaded?.dir !== targetDir) {
        return
      }
      if (silent && !hasTimelineItems(next.doc)) {
        return
      }
      if (!force && next.savedText === latestLoaded.savedText) {
        dismissedDiskChange.current = null
        setDiskChange(null)
        if (!silent) {
          setLoadError(null)
        }
        return
      }
      if (!force && dirtyRef.current) {
        setDiskChange(next.savedText === dismissedDiskChange.current ? null : next.savedText)
        return
      }
      loadedRef.current = next
      dirtyRef.current = false
      setLoaded(next)
      dismissedDiskChange.current = null
      setDiskChange(null)
      setSaveBlocked(false)
      setLoadError(null)
    } catch (error) {
      if (!silent && seq === requestSeq.current && currentDir.current === targetDir) {
        setLoadError(errorText(error))
      }
    } finally {
      if (activeReload.current?.seq === seq) {
        activeReload.current = null
      }
    }
  }, [])

  return {
    recovery,
    resolveRecovery,
    draftError,
    dir: loaded?.dir,
    ready: loaded !== null,
    hash,
    savedHash: loaded?.savedHash,
    canUndo: Boolean(loaded?.past.length),
    canRedo: Boolean(loaded?.future.length),
    restore,
    view,
    problems,
    dirty,
    loadError,
    saveError,
    saveBlocked: saveBlocked && problems.length > 0,
    diskChanged: diskChange !== null,
    copyItems: (indices: number[]) => loaded ? copyItems(loaded.doc, indices) : [],
    edit,
    save,
    reload,
    dismissDiskChanged: () => {
      dismissedDiskChange.current = diskChange
      setDiskChange(null)
    },
  }
}

export type ProjectState = ReturnType<typeof useProject>
