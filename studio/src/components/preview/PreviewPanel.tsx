import { Copy, Film, FolderOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { bridge } from '@/bridge'
import { ActionMenu, copyText } from '@/components/ActionMenu'
import { Skeleton } from '@/components/ui/skeleton'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'

interface Props {
  projectDir: string
  name: string
  /** 합성이 끝날 때마다 바뀌어 영상을 다시 읽게 한다 */
  version: number
}

export function PreviewPanel({ projectDir, name, version }: Props) {
  const file = joinPath(projectDir, 'out', `${name}.mp4`)
  const [exists, setExists] = useState<boolean | null>(null)

  useEffect(() => {
    let stale = false
    setExists(null)
    bridge.exists(file).then(
      (found) => {
        if (!stale) {
          setExists(found)
        }
      },
      () => {
        if (!stale) {
          setExists(false)
        }
      },
    )
    return () => {
      stale = true
    }
  }, [file, version])

  const url = bridge.fileUrl(file)
  const source = `${url}${url.includes('?') ? '&' : '?'}v=${version}`

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3 text-sm">
        <Film className="size-4 text-muted-foreground" />
        {t('preview.title')}
        <span className="truncate font-mono text-xs text-muted-foreground">out/{name}.mp4</span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black/40 p-4">
        {exists === null && <Skeleton className="aspect-video h-full max-h-full max-w-full" />}
        {exists === false && (
          <div className="grid justify-items-center gap-1 text-sm text-muted-foreground">
            <Film className="size-8" />
            <span>{t('preview.empty')}</span>
            <span className="text-xs">{t('preview.emptyHint')}</span>
          </div>
        )}
        {exists === true && (
          <ActionMenu
            entries={[
              { label: t('common.showInFolder'), icon: <FolderOpen />, onSelect: () => void bridge.reveal(file).catch(() => {}) },
              { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(file) },
            ]}
          >
            <video key={source} data-testid="preview-video" controls src={source} className="max-h-full max-w-full rounded-lg bg-black shadow-lg" />
          </ActionMenu>
        )}
      </div>
    </section>
  )
}
