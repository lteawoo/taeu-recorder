import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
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

  useEffect(() => {
    let stale = false
    setLoaded(null)
    setLoadError(null)
    setDiskChanged(false)
    setSaveBlocked(false)
    if (dir) {
      readProject(dir).then(
        (next) => {
          if (!stale) {
            setLoaded(next)
          }
        },
        (error: unknown) => {
          if (!stale) {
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

  const edit = useCallback(
    (change: (doc: Document) => void) => {
      if (loaded) {
        change(loaded.doc)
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
    try {
      await bridge.writeText(joinPath(loaded.dir, 'project.yml'), text)
    } catch (error) {
      setSaveError(errorText(error))
      return false
    }
    setSaveError(null)
    setSaveBlocked(false)
    setDiskChanged(false)
    setLoaded({ ...loaded, savedText: text })
    return true
  }, [loaded, problems, text])

  /** 디스크의 project.yml을 다시 읽음. 저장하지 않은 편집이 있으면 force 없이는 덮지 않고 diskChanged만 올림 */
  const reload = useCallback(
    async (force = false) => {
      if (!loaded) {
        return
      }
      try {
        const next = await readProject(loaded.dir)
        if (next.savedText === loaded.savedText && !force) {
          return
        }
        if (dirty && !force) {
          setDiskChanged(true)
          return
        }
        setLoaded(next)
        setDiskChanged(false)
        setSaveBlocked(false)
        setLoadError(null)
      } catch (error) {
        setLoadError(errorText(error))
      }
    },
    [loaded, dirty],
  )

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
