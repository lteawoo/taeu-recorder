import { useCallback, useEffect, useRef, useState } from 'react'
import { type AgentProvider, providers } from '@/agents/providers'
import { bridge } from '@/bridge'
import { getLanguage, t } from '@/i18n'
import { joinPath } from '@/lib/paths'

/** 환경 점검 항목 하나의 상태. detail은 사용자에게 보일 한 줄이고, 언어를 바꾸면 따라가도록 그릴 때 부른다 */
export interface CheckState {
  status: 'checking' | 'ok' | 'missing'
  detail: () => string
}

export type CheckId = 'browser' | 'ffmpeg' | 'agent' | 'login'
export type ActionId = 'browser' | 'agent' | 'login'

const CHECKING: CheckState = { status: 'checking', detail: () => '' }
const INITIAL: Record<CheckId, CheckState> = { browser: CHECKING, ffmpeg: CHECKING, agent: CHECKING, login: CHECKING }

export const isWindows = navigator.userAgent.includes('Windows')

/** 설치 버튼으로 대신 설치할 수 있는 AI CLI. 사용자가 메뉴에서 하나를 고른다 */
export const installable = providers.filter((provider) => provider.enabled && provider.env.windowsInstall)

interface Outcome {
  code: number | null
  lines: string[]
}

interface ProviderCheckResult {
  provider: AgentProvider
  installed: boolean
  version: string
  loggedIn: boolean
  authDetail?: string
  authCheckedOnRun: boolean
}

/** 명령 하나를 끝까지 돌리고 출력을 모은다. 실행 파일이 없으면 예외 */
function execute(program: string, args: string[], cwd: string, onLine?: (line: string) => void): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const lines: string[] = []
    bridge
      .run(
        { id: crypto.randomUUID(), program, args, cwd },
        (line) => {
          lines.push(line)
          onLine?.(line)
        },
        (code) => resolve({ code, lines }),
      )
      .catch(reject)
  })
}

const lastJson = (lines: string[]): Record<string, unknown> | null => {
  for (const line of [...lines].reverse()) {
    try {
      const parsed: unknown = JSON.parse(line)
      if (parsed !== null && typeof parsed === 'object') {
        return parsed as Record<string, unknown>
      }
    } catch {
      // JSON이 아닌 줄은 건너뛴다
    }
  }
  return null
}

interface EngineCheck {
  node: string
  checks: Pick<Record<CheckId, CheckState>, 'browser' | 'ffmpeg'>
}

async function checkEngine(engineRoot: string): Promise<EngineCheck> {
  const failed = (detail: () => string): EngineCheck => ({ node: '', checks: { browser: { status: 'missing', detail }, ffmpeg: { status: 'missing', detail } } })
  try {
    const { lines } = await execute('node', [joinPath(engineRoot, 'src', 'cli.ts'), 'doctor', '--json', '--lang', getLanguage()], engineRoot)
    const report = lastJson(lines) as { node?: string; browser?: { ok?: boolean; name?: string }; ffmpeg?: { ok?: boolean } } | null
    if (!report) {
      return failed(() => lines.at(-1) ?? t('env.detail.noResult'))
    }
    return {
      node: report.node ?? '',
      checks: {
        browser: report.browser?.ok ? { status: 'ok', detail: () => report.browser?.name ?? '' } : { status: 'missing', detail: () => t('env.detail.browserMissing') },
        ffmpeg: report.ffmpeg?.ok ? { status: 'ok', detail: () => t('env.detail.ffmpegBundled') } : { status: 'missing', detail: () => t('env.detail.ffmpegMissing') },
      },
    }
  } catch (error) {
    return failed(() => (error instanceof Error ? error.message : String(error)))
  }
}

async function checkOneProvider(provider: AgentProvider, cwd: string): Promise<ProviderCheckResult> {
  let versionOutcome: Outcome
  try {
    versionOutcome = await execute(provider.env.program, provider.env.versionArgs, cwd)
    if (versionOutcome.code !== 0) {
      return { provider, installed: false, version: '', loggedIn: false, authCheckedOnRun: false }
    }
  } catch {
    return { provider, installed: false, version: '', loggedIn: false, authCheckedOnRun: false }
  }
  const version = versionOutcome.lines.map((line) => line.trim()).find(Boolean) ?? ''
  if (!provider.env.authArgs || !provider.env.parseAuth) {
    return { provider, installed: true, version, loggedIn: true, authCheckedOnRun: true }
  }
  try {
    const auth = provider.env.parseAuth(await execute(provider.env.program, provider.env.authArgs, cwd))
    return { provider, installed: true, version, loggedIn: auth.loggedIn, authDetail: auth.detail, authCheckedOnRun: false }
  } catch {
    return { provider, installed: true, version, loggedIn: false, authCheckedOnRun: false }
  }
}

async function checkAgents(cwd: string): Promise<{ checks: Pick<Record<CheckId, CheckState>, 'agent' | 'login'>; loginTarget: AgentProvider | null }> {
  const results = await Promise.all(providers.filter((provider) => provider.enabled).map((provider) => checkOneProvider(provider, cwd)))
  const installed = results.filter((result) => result.installed)
  if (installed.length === 0) {
    return {
      checks: {
        agent: { status: 'missing', detail: () => t('env.detail.agentMissing') },
        login: { status: 'missing', detail: () => t('env.detail.loginNeedsAgent') },
      },
      loginTarget: null,
    }
  }
  const agent: CheckState = {
    status: 'ok',
    detail: () => installed.map((result) => (result.version ? `${result.provider.label} (${result.version})` : result.provider.label)).join(' · '),
  }
  const ready = installed.filter((result) => result.loggedIn)
  if (ready.length > 0) {
    const login: CheckState = {
      status: 'ok',
      detail: () =>
        ready
          .map((result) => {
            if (result.authCheckedOnRun) {
              return `${result.provider.label} (${t('env.detail.authOnRun')})`
            }
            const suffix = result.authDetail ? ` · ${result.authDetail}` : ''
            return `${result.provider.label} (${t('env.detail.loggedIn')}${suffix})`
          })
          .join(' · '),
    }
    return { checks: { agent, login }, loginTarget: null }
  }
  const loginTarget = installed.find((result) => result.provider.env.loginCommand)?.provider ?? null
  return {
    checks: { agent, login: { status: 'missing', detail: () => t('env.detail.loginNeeded') } },
    loginTarget,
  }
}

function actionCommand(action: ActionId, engineRoot: string, loginTarget: AgentProvider | null, installTarget: AgentProvider | null): { program: string; args: string[] } | null {
  if (action === 'browser') {
    return { program: 'node', args: [joinPath(engineRoot, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium'] }
  }
  if (action === 'agent') {
    return installTarget?.env.windowsInstall ?? null
  }
  return loginTarget?.env.loginCommand ?? null
}

/** 촬영·합성·AI에 필요한 것이 이 PC에 있는지 확인하고, 없는 것을 대신 설치하거나 로그인시킨다 */
export function useEnvironment(engineRoot: string) {
  const [checks, setChecks] = useState(INITIAL)
  const [node, setNode] = useState('')
  const [loginTarget, setLoginTarget] = useState<AgentProvider | null>(null)
  // 설치 중일 때는 무엇을 설치하는지도 함께 둔다
  const [acting, setActing] = useState<{ action: ActionId; target: AgentProvider | null } | null>(null)
  const [progress, setProgress] = useState('')
  const round = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++round.current
    setChecks(INITIAL)
    const apply = (part: Partial<Record<CheckId, CheckState>>) => {
      if (mine === round.current) {
        setChecks((previous) => ({ ...previous, ...part }))
      }
    }
    const engine = checkEngine(engineRoot).then((result) => {
      apply(result.checks)
      if (mine === round.current) {
        setNode(result.node)
      }
    })
    const agents = checkAgents(engineRoot).then((result) => {
      apply(result.checks)
      if (mine === round.current) {
        setLoginTarget(result.loginTarget)
      }
    })
    await Promise.all([engine, agents])
  }, [engineRoot])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const act = useCallback(
    /** target은 action이 'agent'일 때 설치할 CLI */
    async (action: ActionId, target: AgentProvider | null = null) => {
      const command = actionCommand(action, engineRoot, loginTarget, target)
      if (!command) {
        return
      }
      setActing({ action, target })
      setProgress(t('env.progress.starting'))
      try {
        const { code, lines } = await execute(command.program, command.args, engineRoot, (line) => {
          if (line.trim() !== '') {
            setProgress(line.trim())
          }
        })
        setProgress(code === 0 ? '' : t('env.progress.failed', { code: code ?? t('common.none'), line: lines.at(-1) ?? '' }))
      } catch (error) {
        setProgress(t('env.progress.notRun', { error: error instanceof Error ? error.message : String(error) }))
      }
      setActing(null)
      await refresh()
    },
    [engineRoot, loginTarget, refresh],
  )

  const ready = (ids: CheckId[]) => ids.every((id) => checks[id].status === 'ok')

  return {
    checks,
    node,
    canLoginAction: loginTarget !== null,
    acting: acting?.action ?? null,
    installing: acting?.action === 'agent' ? acting.target : null,
    progress,
    refresh,
    act,
    recordReady: ready(['browser', 'ffmpeg']),
    agentReady: ready(['agent', 'login']),
  }
}

export type EnvironmentState = ReturnType<typeof useEnvironment>
