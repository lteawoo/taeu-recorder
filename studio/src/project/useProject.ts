import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { Document } from 'yaml'
import { bridge } from '@/bridge'
import { useLanguage } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { parseProject, stringifyProject, toView } from '@/project/document'
import { validate } from '@/project/validate'

interface Loaded {
  dir: string
  doc: Document
  savedText: string
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function readProject(dir: string): Promise<Loaded> {
  const doc = parseProject(await bridge.readText(joinPath(dir, 'project.yml')))
  return { dir, doc, savedText: stringifyProject(doc) }
}

export function useProject(dir: string | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveBlocked, setSaveBlocked] = useState(false)
  const [diskChanged, setDiskChanged] = useState(false)
  const [revision, touch] = useReducer((count: number) => count + 1, 0)
  const currentDir = useRef(dir)
  currentDir.current = dir
  const requestSeq = useRef(0)

  useEffect(() => {
    let stale = false
    const seq = ++requestSeq.current
    setLoaded(null)
    setLoadError(null)
    setDiskChanged(false)
    setSaveBlocked(false)
    if (dir) {
      readProject(dir).then(
        (next) => {
          if (!stale && seq === requestSeq.current) {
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
  const text = useMemo(() => (loaded ? stringifyProject(loaded.doc) : ''), [loaded, revision])
  const language = useLanguage()
  // 고칠 곳의 문구는 언어를 따르므로 언어가 바뀌면 다시 만든다
  const problems = useMemo(() => (view ? validate(view) : []), [view, language])
  const dirty = loaded !== null && text !== loaded.savedText

  const loadedRef = useRef(loaded)
  loadedRef.current = loaded
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const edit = useCallback(
    (change: (doc: Document) => void) => {
      if (loaded) {
        change(loaded.doc)
        dirtyRef.current = stringifyProject(loaded.doc) !== loaded.savedText
        touch()
      }
    },
    [loaded],
  )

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
    setDiskChanged(false)
    setLoaded({ ...loaded, savedText: text })
    return true
  }, [loaded, problems, text])

  /** 디스크의 project.yml을 다시 읽음. 저장하지 않은 편집이 있으면 force 없이는 덮지 않고 diskChanged만 올림. silent면 일시적 파싱 실패를 무시한다 */
  const reload = useCallback(async (options: boolean | { force?: boolean; silent?: boolean } = false) => {
    const startLoaded = loadedRef.current
    if (!startLoaded) {
      return
    }
    const force = typeof options === 'boolean' ? options : Boolean(options.force)
    const silent = typeof options === 'boolean' ? false : Boolean(options.silent)
    const targetDir = startLoaded.dir
    const seq = ++requestSeq.current
    try {
      const next = await readProject(targetDir)
      const latestLoaded = loadedRef.current
      if (seq !== requestSeq.current || currentDir.current !== targetDir || !latestLoaded || latestLoaded.dir !== targetDir) {
        return
      }
      if (next.savedText === latestLoaded.savedText && !force) {
        return
      }
      if (dirtyRef.current && !force) {
        setDiskChanged(true)
        return
      }
      setLoaded(next)
      setDiskChanged(false)
      setSaveBlocked(false)
      setLoadError(null)
    } catch (error) {
      if (!silent && seq === requestSeq.current && currentDir.current === targetDir) {
        setLoadError(errorText(error))
      }
    }
  }, [])

  return {
    ready: loaded !== null,
    view,
    problems,
    dirty,
    loadError,
    saveError,
    saveBlocked: saveBlocked && problems.length > 0,
    diskChanged,
    edit,
    save,
    reload,
    dismissDiskChanged: () => {
      setDiskChanged(false)
    },
  }
}

export type ProjectState = ReturnType<typeof useProject>
