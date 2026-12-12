import { Download, ChevronDown, Folders, Clapperboard, Copy, FolderOpen, FolderPlus, Keyboard, LoaderCircle, Save, Settings, Square, Redo2, RotateCcw, Undo2, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { APP_VERSION, REPO_URL } from '@/about'
import { ActionMenu, copyText } from '@/components/ActionMenu'
import { GitHubMark } from '@/components/GitHubMark'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import type { EngineJob } from '@/run/useEngine'

interface Props {
  onExport: () => void
  onFiles: () => void
  onFinal: () => void
  onOutput: () => void
  languages: string[]
  history: ReactNode
  recent: string[]
  onRecent: (dir: string) => void
  onDuplicate: () => void
  onCheck: () => void
  projectDir: string | null
  ready: boolean
  dirty: boolean
  busy: boolean
  job: EngineJob | null
  selectedScene: string | null
  onOpen: () => void
  onExample: () => void
  onNew: () => void
  /** 버전을 누르면 정보, 톱니바퀴를 누르면 일반으로 설정 화면을 연다 */
  onSettings: (tab: 'about' | 'general') => void
  onOpenLink: (url: string) => void
  /** 탐색기에서 프로젝트 폴더를 연다 */
  onReveal: () => void
  canUndo: boolean
  canRedo: boolean
  onHistory: (direction: 'undo' | 'redo') => void
  onSave: () => void
  onDiscard: () => void
  onRun: (job: EngineJob) => void
  onStop: () => void
}

function RunIcon({ active, children }: { active: boolean; children: ReactNode }) {
  return active ? <LoaderCircle className="animate-spin" /> : children
}

const Divider = () => <div className="mx-1.5 h-5 w-px bg-border" />

export function TopBar({ onExport, onFiles, onFinal, onOutput, languages, history, recent, onRecent, onDuplicate, onCheck, projectDir, ready, dirty, busy, job, selectedScene, onOpen, onExample, onNew, onSettings, onOpenLink, onReveal, canUndo, canRedo, onHistory, onSave, onDiscard, onRun, onStop }: Props) {
  const recordingAll = job?.kind === 'record' && job.scenes.length === 0
  const blocked = !ready || busy

  return (
    <header className="shrink-0">
      <div className="flex h-9 items-center gap-2 bg-card px-3">
        <Clapperboard className="size-4 text-sky-300" />
        <span className="text-sm font-semibold">taeu-recorder</span>
        <button type="button" data-testid="app-version" className="rounded px-1 font-mono text-xs text-muted-foreground hover:bg-accent hover:text-foreground" title={t('topbar.versionInfo')} onClick={() => onSettings('about')}>
          v{APP_VERSION}
        </button>
        <Button variant="ghost" size="icon-xs" title={REPO_URL} aria-label={t('topbar.openRepo')} onClick={() => onOpenLink(REPO_URL)}>
          <GitHubMark className="size-3.5" />
        </Button>
        {projectDir ? (
          <ActionMenu
            entries={[
              { label: t('common.openFolder'), icon: <FolderOpen />, onSelect: onReveal },
              { label: t('common.copyPath'), icon: <Copy />, onSelect: () => void copyText(projectDir) },
            ]}
          >
            <span data-testid="project-path" className="min-w-0 flex-1 truncate text-center font-mono text-xs text-muted-foreground" title={projectDir}>
              {projectDir}
            </span>
          </ActionMenu>
        ) : (
          <span className="min-w-0 flex-1 truncate text-center font-mono text-xs text-muted-foreground">{t('topbar.noProject')}</span>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={t('project.menu')} title={t('project.menu')} disabled={busy}><Folders /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[70vw]">
            <DropdownMenuItem onSelect={onFiles}>{t('export.projects')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={onExample}>{t('welcome.example.title')}</DropdownMenuItem>
            <DropdownMenuItem disabled={!ready || dirty} onSelect={onDuplicate}>{t('project.duplicate')}</DropdownMenuItem>
            {languages.map((language) =>
              <DropdownMenuItem key={language} disabled={blocked} onSelect={() => onRun({ kind: 'render', translation: language })}>
                {t('production.render', { language })}
              </DropdownMenuItem>)}
            {selectedScene && <DropdownMenuItem disabled={blocked} onSelect={() => {
              if (window.confirm(t('production.retryConfirm', { scene: selectedScene }))) {
                onRun({ kind: 'record', scenes: [selectedScene], retries: 1 })
              }
            }}>{t('production.retry')}</DropdownMenuItem>}
            <DropdownMenuItem disabled={!ready} onSelect={onCheck}>{t('project.check')}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <p className="px-2 py-1 text-xs text-muted-foreground">{t('project.recent')}</p>
            {recent.map((folder) => <DropdownMenuItem key={folder} disabled={folder === projectDir} onSelect={() => onRecent(folder)}><span className="truncate" title={folder}>{folder}</span></DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t('edit.shortcuts')} title={t('edit.shortcuts')}><Keyboard /></Button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>{t('edit.shortcuts')}</DialogTitle>
            {[
              [t('edit.play'), 'Space'], [t('edit.seek'), '← → / Shift + ← →'],
              [t('edit.snap'), 'Alt / Option'], [t('topbar.undo'), 'Ctrl / ⌘ + Z'],
              [t('topbar.redo'), 'Ctrl / ⌘ + Shift + Z'],
            ].map(([label, keys]) => (
              <div key={label} className="flex justify-between gap-3 text-sm"><span>{label}</span><kbd>{keys}</kbd></div>
            ))}
          </DialogContent>
        </Dialog>
        <Button variant="ghost" size="icon-sm" title={t('topbar.settings')} aria-label={t('topbar.settings')} onClick={() => onSettings('general')}>
          <Settings />
        </Button>
      </div>

      <div role="toolbar" aria-label={t('topbar.toolbar')} className="flex min-h-10 flex-wrap items-center gap-1 border-y bg-muted/40 px-2">
        <Button variant="ghost" size="sm" onClick={onOpen} disabled={busy}>
          <FolderOpen />
          {t('topbar.openProject')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onNew} disabled={busy}>
          <FolderPlus />
          {t('topbar.newProject')}
        </Button>

        <Divider />

        <Button variant="ghost" size="sm" onClick={onSave} disabled={!dirty}>
          <Save />
          {t('topbar.save')}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onDiscard} disabled={!dirty} title={t('topbar.discard')} aria-label={t('topbar.discard')}>
          <RotateCcw />
        </Button>
        <Button variant="ghost" size="icon-sm" disabled={!canUndo} onClick={() => onHistory('undo')} title={t('topbar.undo')} aria-label={t('topbar.undo')}>
          <Undo2 />
        </Button>
        <Button variant="ghost" size="icon-sm" disabled={!canRedo} onClick={() => onHistory('redo')} title={t('topbar.redo')} aria-label={t('topbar.redo')}>
          <Redo2 />
        </Button>
        {history}
        {ready && <Badge variant={dirty ? 'destructive' : 'outline'}>{dirty ? t('topbar.unsaved') : t('topbar.saved')}</Badge>}

        <div className="flex-1" />

        <Button variant="ghost" size="sm" disabled={blocked} onClick={() => onRun({ kind: 'record', scenes: [] })}>
          <RunIcon active={recordingAll}>
            <Video />
          </RunIcon>
          {t('topbar.recordAll')}
        </Button>
        <div className="flex items-center gap-px">
          <Button size="sm" data-testid="library" disabled={blocked} className="rounded-r-none bg-teal-300 text-zinc-950 hover:bg-teal-200" onClick={onExport}>
            <RunIcon active={job?.kind === 'render'}><Download /></RunIcon>
            {t('workspace.export')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" disabled={!ready} title={t('export.more')} aria-label={t('export.more')}
                className="rounded-l-none bg-teal-300 text-zinc-950 hover:bg-teal-200"><ChevronDown /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onFinal}><Clapperboard />{t('workspace.last')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={onOutput}><FolderOpen />{t('workspace.folder')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {job && <Button variant="ghost" size="sm" className="text-red-300 hover:text-red-200" disabled={job === null} onClick={onStop}>
          <Square />
          {t('topbar.stop')}
        </Button>}
      </div>
    </header>
  )
}
