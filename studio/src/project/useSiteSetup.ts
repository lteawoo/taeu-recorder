import { useCallback, useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { joinPath } from '@/lib/paths'

export interface SiteSetup {
  /** `tvr login`이 남긴 로그인 상태가 있는지 */
  loggedIn: boolean
  /** site.md 내용. 아직 없으면 null */
  notes: string | null
  /** 살펴보기가 남긴 화면 캡처 이름(.probe/screens/<이름>.png) */
  screens: string[]
}

const EMPTY: SiteSetup = { loggedIn: false, notes: null, screens: [] }

async function readSetup(dir: string): Promise<SiteSetup> {
  const notesFile = joinPath(dir, 'site.md')
  const screensDir = joinPath(dir, '.probe', 'screens')
  const [loggedIn, hasNotes, hasScreens] = await Promise.all([bridge.exists(joinPath(dir, '.auth', 'state.json')), bridge.exists(notesFile), bridge.exists(screensDir)])
  const entries = hasScreens ? await bridge.listDir(screensDir) : []
  return {
    loggedIn,
    notes: hasNotes ? await bridge.readText(notesFile) : null,
    screens: entries.filter((entry) => !entry.isDir && entry.name.endsWith('.png')).map((entry) => entry.name.slice(0, -4)),
  }
}

/** 준비 단계가 보여 줄 프로젝트 폴더의 상태. refreshKey가 바뀌면(실행이 끝나면) 다시 읽는다 */
export function useSiteSetup(dir: string | null, refreshKey: number) {
  const [setup, setSetup] = useState<SiteSetup>(EMPTY)

  useEffect(() => {
    let stale = false
    if (!dir) {
      setSetup(EMPTY)
      return
    }
    readSetup(dir).then(
      (next) => {
        if (!stale) {
          setSetup(next)
        }
      },
      () => {
        if (!stale) {
          setSetup(EMPTY)
        }
      },
    )
    return () => {
      stale = true
    }
  }, [dir, refreshKey])

  const saveNotes = useCallback(
    async (text: string) => {
      if (dir) {
        await bridge.writeText(joinPath(dir, 'site.md'), text)
        setSetup((previous) => ({ ...previous, notes: text }))
      }
    },
    [dir],
  )

  return { ...setup, saveNotes }
}

export type SiteSetupState = ReturnType<typeof useSiteSetup> & { discovery: ReturnType<typeof import('./useDiscovery').useDiscovery> }
