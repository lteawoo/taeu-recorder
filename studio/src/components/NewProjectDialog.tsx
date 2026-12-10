import { FolderOpen } from 'lucide-react'
import { useState } from 'react'
import { bridge } from '@/bridge'
import { Field } from '@/components/form/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { joinPath } from '@/lib/paths'
import { PROJECT_NAME, isWebUrl, scaffold } from '@/project/scaffold'
import { isWindows } from '@/setup/useEnvironment'

interface Props {
  open: boolean
  engineRoot: string
  /** 만들 위치를 아직 고른 적이 없을 때 채워 둘 폴더 */
  defaultParent: string
  onOpenChange: (open: boolean) => void
  onCreated: (dir: string) => void
}

const PARENT_KEY = 'studio.newProjectParent'

export function NewProjectDialog({ open, engineRoot, defaultParent, onOpenChange, onCreated }: Props) {
  const [chosen, setParent] = useState(() => localStorage.getItem(PARENT_KEY))
  const parent = chosen ?? defaultParent
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const nameOk = PROJECT_NAME.test(name)
  const urlOk = isWebUrl(url.trim())
  const dir = parent && nameOk ? joinPath(parent, name) : null

  const pick = async () => {
    const picked = await bridge.pickFolder()
    if (picked) {
      setParent(picked)
    }
  }

  const create = async () => {
    if (!dir || !urlOk) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (await bridge.exists(dir)) {
        setError(t('newProject.exists', { path: dir }))
        return
      }
      for (const file of scaffold(engineRoot, { name, url: url.trim() })) {
        await bridge.writeText(joinPath(dir, ...file.path), file.content)
      }
      localStorage.setItem(PARENT_KEY, parent)
      setName('')
      setUrl('')
      onCreated(dir)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('topbar.newProject')}</DialogTitle>
          <DialogDescription>{t('newProject.description')}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <Field label={t('newProject.location')}>
            <div className="flex gap-1.5">
              <Input className="font-mono" spellCheck={false} placeholder={isWindows ? 'D:\\videos' : '~/Documents/taeu-recorder'} value={parent} onChange={(event) => setParent(event.target.value)} />
              <Button type="button" variant="outline" onClick={() => void pick()}>
                <FolderOpen />
                {t('newProject.pickFolder')}
              </Button>
            </div>
          </Field>
          <Field label={t('newProject.name')}>
            <Input className="font-mono" spellCheck={false} placeholder="my-video" value={name} aria-invalid={name !== '' && !nameOk} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label={t('newProject.url')}>
            <Input className="font-mono" spellCheck={false} placeholder="https://" value={url} aria-invalid={url !== '' && !urlOk} onChange={(event) => setUrl(event.target.value)} />
          </Field>
          <p className="min-h-4 truncate font-mono text-xs text-muted-foreground" title={dir ?? undefined}>
            {dir ?? ''}
          </p>
          {error && <p className="text-xs whitespace-pre-wrap text-red-300">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!dir || !urlOk || busy}>
              {t('newProject.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
