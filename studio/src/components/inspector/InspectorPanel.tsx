import { usePanelSize } from '@/components/PanelResize'
import { Compass, Palette, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { AgentTarget, Suggestion } from '@/agents/target'
import type { ProviderReadiness } from '@/agents/readiness'
import type { AgentState } from '@/agents/useAgent'
import { AgentPanel } from '@/components/agent/AgentPanel'
import { CoverForm } from '@/components/inspector/CoverForm'
import { ProjectForm } from '@/components/inspector/ProjectForm'
import { SceneForm } from '@/components/inspector/SceneForm'
import { SetupForm } from '@/components/inspector/SetupForm'
import { ThemeForm } from '@/components/inspector/ThemeForm'
import type { ScenePlayhead } from '@/components/preview/PreviewPanel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { t } from '@/i18n'
import { type ProjectView, setSite } from '@/project/document'
import type { PreviewMode } from '@/project/themeFields'
import type { ProjectState } from '@/project/useProject'
import type { ProjectFiles } from '@/project/useProjectFiles'
import type { SiteSetupState } from '@/project/useSiteSetup'

interface Props {
  view: ProjectView
  files: ProjectFiles
  project: ProjectState
  selection: number | null
  /** 타임라인에 처음 나온 순서의 시스템 이름 */
  systems: string[]
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  onPreview: (mode: PreviewMode) => void
  scenePlayhead: ScenePlayhead | null
  target: AgentTarget | null
  /** 속성이나 디자인 옆 AI 버튼. 그 값을 대상으로 잡고 AI 탭으로 넘어간다 */
  onAsk: (target: AgentTarget) => void
  onClearTarget: () => void
  onApply: (target: AgentTarget, suggestion: Suggestion) => void
  agent: AgentState
  agentBlocked: boolean
  projectDir: string
  setup: SiteSetupState
  providerReadiness: Record<string, ProviderReadiness>
  /** 촬영·합성·AI 중 하나라도 돌고 있는지 */
  busy: boolean
  /** 실행이 끝날 때마다 바뀌는 값 */
  filesVersion: number
  onSavedScript: () => void
  onOpenEnvironment: () => void
  onLogin: () => void
  onExplore: () => void
}

export type InspectorTab = 'setup' | 'properties' | 'design' | 'agent'

function Properties({
  projectDir,
  view,
  files,
  filesVersion,
  onSavedScript,
  project,
  selection,
  systems,
  scenePlayhead,
  onAsk,
}: Pick<Props, 'projectDir' | 'view' | 'files' | 'filesVersion' | 'onSavedScript' | 'project' | 'selection' | 'systems' | 'scenePlayhead' | 'onAsk'>) {
  const problems = project.problems.filter((problem) => problem.item === selection && !problem.themePath).map((problem) => problem.message)
  const item = selection === null ? undefined : view.timeline[selection]
  if (selection === null || !item) {
    return <ProjectForm view={view} problems={problems} edit={project.edit} />
  }
  if (item.kind === 'cover') {
    return <CoverForm item={item} index={selection} problems={problems} edit={project.edit} onAsk={(field) => onAsk({ kind: 'cover', item: selection, field })} />
  }
  return (
    <SceneForm
      projectDir={projectDir}
      item={item}
      index={selection}
      take={files.takes[item.scene]}
      takeTime={scenePlayhead?.scene === item.scene ? scenePlayhead.time : null}
      sceneFileExists={files.sceneFiles.includes(item.scene)}
      filesVersion={filesVersion}
      onSavedScript={onSavedScript}
      systems={[...new Set([...Object.keys(view.systems), ...systems])]}
      problems={problems}
      edit={project.edit}
      onAskCaption={(caption) => onAsk({ kind: 'caption', item: selection, caption })}
    />
  )
}

export function InspectorPanel(props: Props) {
  const { view, files, project, selection, systems, tab, onTab, onPreview, scenePlayhead, target, onAsk, onClearTarget, onApply, agent, agentBlocked } = props
  const { projectDir, setup, providerReadiness, busy, filesVersion, onSavedScript, onOpenEnvironment, onLogin, onExplore } = props
  const themeProblems = project.problems.filter((problem) => problem.themePath).map((problem) => problem.message)

  const panel = usePanelSize('right')
  return (
    <Tabs value={tab} onValueChange={(next) => onTab(next as InspectorTab)} style={{ width: `min(${panel.size}px, calc(55vw - 185px))` }} className="relative flex shrink-0 flex-col gap-0 border-l">
      {panel.separator}
      <div className="flex h-10 shrink-0 items-center border-b px-2">
        <TabsList className="h-7">
          <TabsTrigger value="setup">
            <Compass />
            {t('tab.setup')}
          </TabsTrigger>
          <TabsTrigger value="properties">
            <SlidersHorizontal />
            {t('tab.properties')}
          </TabsTrigger>
          <TabsTrigger value="design">
            <Palette />
            {t('tab.design')}
          </TabsTrigger>
          <TabsTrigger value="agent">
            <Sparkles />
            AI
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="setup" className="min-h-0 flex-1 overflow-y-auto p-3">
        <SetupForm
          projectDir={projectDir}
          site={view.site}
          setup={setup}
          providerId={agent.settings.providerId}
          providerReadiness={providerReadiness}
          busy={busy}
          version={filesVersion}
          onSite={(site) => project.edit((doc) => setSite(doc, site))}
          onProvider={(providerId) => agent.update({ providerId })}
          onOpenEnvironment={onOpenEnvironment}
          onLogin={onLogin}
          onExplore={onExplore}
        />
      </TabsContent>
      <TabsContent value="properties" className="min-h-0 flex-1 overflow-y-auto p-3">
        <Properties
          projectDir={projectDir}
          view={view}
          files={files}
          filesVersion={filesVersion}
          onSavedScript={onSavedScript}
          project={project}
          selection={selection}
          systems={systems}
          scenePlayhead={scenePlayhead}
          onAsk={onAsk}
        />
      </TabsContent>
      <TabsContent value="design" className="min-h-0 flex-1 overflow-y-auto p-3">
        <ThemeForm view={view} systems={systems} problems={themeProblems} edit={project.edit} onPreview={onPreview} onAsk={(group) => onAsk({ kind: 'theme', group })} />
      </TabsContent>
      <TabsContent value="agent" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
        <AgentPanel agent={agent} view={view} target={target} onClearTarget={onClearTarget} onApply={onApply} blocked={agentBlocked} />
      </TabsContent>
    </Tabs>
  )
}
