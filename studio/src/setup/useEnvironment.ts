import { type ReactNode, createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { type AgentProvider, providers } from '@/agents/providers'
import { CHECKING_READINESS, type ProviderReadiness } from '@/agents/readiness'
import { bridge } from '@/bridge'
import { getLanguage, t } from '@/i18n'
import { joinPath } from '@/lib/paths'

/** 환경 점검 항목 하나의 상태. detail은 사용자에게 보일 한 줄이고, 언어를 바꾸면 따라가도록 그릴 때 부른다 */
export interface CheckState {
  status: 'checking' | 'ok' | 'missing'
  detail: () => string
}

export type CheckId = 'browser' | 'ffmpeg' | 'agent' | 'login'
export type ActionId = 'browser' | 'agent'

const CHECKING: CheckState = { status: 'checking', detail: () => '' }
const INITIAL: Record<CheckId, CheckState> = { browser: CHECKING, ffmpeg: CHECKING, agent: CHECKING, login: CHECKING }
const INITIAL_PROVIDERS: Record<string, ProviderReadiness> = Object.fromEntries(
  providers.filter((provider) => provider.enabled).map((provider) => [provider.id, CHECKING_READINESS]),
)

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
}

const HEAD_LINES = 20
const TAIL_LINES = 200

/** 명령 하나를 끝까지 돌리고 앞·뒤 일부 출력만 모은다. 실행 파일이 없으면 예외 */
function execute(
  program: string,
  args: string[],
  cwd: string,
  options?: { onLine?: (line: string) => void; track?: Set<string> },
): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const head: string[] = []
    const tail: string[] = []
    options?.track?.add(id)
    const cleanup = () => {
      options?.track?.delete(id)
    }
    bridge
      .run(
        { id, program, args, cwd },
        (line) => {
          if (head.length < HEAD_LINES) {
            head.push(line)
          } else {
            tail.push(line)
            if (tail.length > TAIL_LINES) {
              tail.shift()
            }
          }
          options?.onLine?.(line)
        },
        (code) => {
          cleanup()
          resolve({ code, lines: [...head, ...tail] })
        },
      )
      .catch((error) => {
        cleanup()
        reject(error)
      })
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

async function checkEngine(engineRoot: string, track: Set<string>): Promise<EngineCheck> {
  const failed = (detail: () => string): EngineCheck => ({ node: '', checks: { browser: { status: 'missing', detail }, ffmpeg: { status: 'missing', detail } } })
  try {
    const { lines } = await execute('node', [joinPath(engineRoot, 'src', 'cli.ts'), 'doctor', '--json', '--lang', getLanguage()], engineRoot, { track })
    const report = lastJson(lines) as { node?: string; browser?: { ok?: boolean; name?: string }; ffmpeg?: { ok?: boolean } } | null
    if (!report) {
      const last = lines.at(-1)
      return failed(() => last ?? t('env.detail.noResult'))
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

async function checkOneProvider(provider: AgentProvider, cwd: string, track: Set<string>): Promise<ProviderCheckResult> {
  let versionOutcome: Outcome
  try {
    versionOutcome = await execute(provider.env.program, provider.env.versionArgs, cwd, { track })
    if (versionOutcome.code !== 0) {
      return { provider, installed: false, version: '', loggedIn: false }
    }
  } catch {
    return { provider, installed: false, version: '', loggedIn: false }
  }
  const version = versionOutcome.lines.map((line) => line.trim()).find(Boolean) ?? ''
  try {
    const auth = provider.env.parseAuth(await execute(provider.env.program, provider.env.authArgs, cwd, { track }))
    return { provider, installed: true, version, loggedIn: auth.loggedIn, authDetail: auth.detail }
  } catch {
    return { provider, installed: true, version, loggedIn: false }
  }
}

async function checkAgents(
  cwd: string,
  track: Set<string>,
): Promise<{
  checks: Pick<Record<CheckId, CheckState>, 'agent' | 'login'>
  signedOut: AgentProvider[]
  providerReadiness: Record<string, ProviderReadiness>
}> {
  const results = await Promise.all(providers.filter((provider) => provider.enabled).map((provider) => checkOneProvider(provider, cwd, track)))
  const providerReadiness: Record<string, ProviderReadiness> = Object.fromEntries(
    results.map((result) => [
      result.provider.id,
      {
        status: !result.installed ? 'missing' : result.loggedIn ? 'ready' : 'signed-out',
        version: result.version,
        authDetail: result.authDetail,
      },
    ]),
  )
  const installed = results.filter((result) => result.installed)
  if (installed.length === 0) {
    return {
      checks: {
        agent: { status: 'missing', detail: () => t('env.detail.agentMissing') },
        login: { status: 'missing', detail: () => t('env.detail.loginNeedsAgent') },
      },
      signedOut: [],
      providerReadiness,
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
            const suffix = result.authDetail ? ` · ${result.authDetail}` : ''
            return `${result.provider.label} (${t('env.detail.loggedIn')}${suffix})`
          })
          .join(' · '),
    }
    return { checks: { agent, login }, signedOut: [], providerReadiness }
  }
  return {
    checks: { agent, login: { status: 'missing', detail: () => t('env.detail.loginNeeded') } },
    signedOut: installed.map((result) => result.provider),
    providerReadiness,
  }
}

function actionCommand(action: ActionId, engineRoot: string, installTarget: AgentProvider | null): { program: string; args: string[] } | null {
  if (action === 'browser') {
    return { program: 'node', args: [joinPath(engineRoot, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium'] }
  }
  return installTarget?.env.windowsInstall ?? null
}

interface EnvironmentContextValue {
  state: EnvironmentState
  ensureLoaded: () => void
  ensureAgentsLoaded: () => void
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null)

function useEnvironmentStore(engineRoot: string | null): EnvironmentContextValue {
  const [checks, setChecks] = useState(INITIAL)
  const [providerReadiness, setProviderReadiness] = useState<Record<string, ProviderReadiness>>(INITIAL_PROVIDERS)
  const [node, setNode] = useState('')
  // 설치는 됐지만 로그인하지 않은 CLI. 로그인 명령을 안내할 대상이다
  const [signedOut, setSignedOut] = useState<AgentProvider[]>([])
  // 설치 중일 때는 무엇을 설치하는지도 함께 둔다
  const [acting, setActing] = useState<{ action: ActionId; target: AgentProvider | null } | null>(null)
  const [progress, setProgress] = useState('')
  const engineRound = useRef(0)
  const agentRound = useRef(0)
  const loadedEngine = useRef(false)
  const loadedAgents = useRef(false)
  const mounted = useRef(true)
  const actingRef = useRef(false)
  const engineCheckIds = useRef(new Set<string>())
  const agentCheckIds = useRef(new Set<string>())

  const killSet = (ids: Set<string>) => {
    for (const id of ids) {
      void bridge.kill(id).catch(() => {})
    }
    ids.clear()
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      engineRound.current += 1
      agentRound.current += 1
      killSet(engineCheckIds.current)
      killSet(agentCheckIds.current)
    }
  }, [])

  const runEngineChecks = useCallback(async () => {
    if (!engineRoot) {
      return
    }
    loadedEngine.current = true
    killSet(engineCheckIds.current)
    const mine = ++engineRound.current
    const track = new Set<string>()
    engineCheckIds.current = track
    setChecks((previous) => ({ ...previous, browser: CHECKING, ffmpeg: CHECKING }))
    const result = await checkEngine(engineRoot, track)
    if (mounted.current && mine === engineRound.current) {
      setChecks((previous) => ({ ...previous, ...result.checks }))
      setNode(result.node)
    }
  }, [engineRoot])

  const runAgentChecks = useCallback(async () => {
    if (!engineRoot) {
      return
    }
    loadedAgents.current = true
    killSet(agentCheckIds.current)
    const mine = ++agentRound.current
    const track = new Set<string>()
    agentCheckIds.current = track
    setChecks((previous) => ({ ...previous, agent: CHECKING, login: CHECKING }))
    setProviderReadiness(INITIAL_PROVIDERS)
    const result = await checkAgents(engineRoot, track)
    if (mounted.current && mine === agentRound.current) {
      setChecks((previous) => ({ ...previous, ...result.checks }))
      setSignedOut(result.signedOut)
      setProviderReadiness(result.providerReadiness)
    }
  }, [engineRoot])

  const refresh = useCallback(async () => {
    if (!engineRoot) {
      return
    }
    await Promise.all([runEngineChecks(), runAgentChecks()])
  }, [engineRoot, runEngineChecks, runAgentChecks])

  const ensureAgentsLoaded = useCallback(() => {
    if (!loadedAgents.current && engineRoot) {
      void runAgentChecks()
    }
  }, [engineRoot, runAgentChecks])

  const ensureLoaded = useCallback(() => {
    if (!engineRoot) {
      return
    }
    if (!loadedEngine.current) {
      void runEngineChecks()
    }
    if (!loadedAgents.current) {
      void runAgentChecks()
    }
  }, [engineRoot, runEngineChecks, runAgentChecks])

  const act = useCallback(
    /** target은 action이 'agent'일 때 설치할 CLI */
    async (action: ActionId, target: AgentProvider | null = null) => {
      if (!engineRoot || actingRef.current) {
        return
      }
      const command = actionCommand(action, engineRoot, target)
      if (!command) {
        return
      }
      actingRef.current = true
      setActing({ action, target })
      setProgress(t('env.progress.starting'))
      try {
        const { code, lines } = await execute(command.program, command.args, engineRoot, {
          onLine: (line) => {
            if (mounted.current && line.trim() !== '') {
              setProgress(line.trim())
            }
          },
        })
        if (mounted.current) {
          setProgress(code === 0 ? '' : t('env.progress.failed', { code: code ?? t('common.none'), line: lines.at(-1) ?? '' }))
        }
      } catch (error) {
        if (mounted.current) {
          setProgress(t('env.progress.notRun', { error: error instanceof Error ? error.message : String(error) }))
        }
      } finally {
        actingRef.current = false
        if (mounted.current) {
          setActing(null)
        }
      }
      if (mounted.current) {
        await refresh()
      }
    },
    [engineRoot, refresh],
  )

  const state = useMemo<EnvironmentState>(() => {
    const ready = (ids: CheckId[]) => ids.every((id) => checks[id].status === 'ok')
    return {
      checks,
      providers: providerReadiness,
      node,
      signedOut,
      acting: acting?.action ?? null,
      installing: acting?.action === 'agent' ? acting.target : null,
      progress,
      refresh,
      act,
      recordReady: ready(['browser', 'ffmpeg']),
      agentReady: ready(['agent', 'login']),
    }
  }, [act, acting, checks, node, progress, providerReadiness, refresh, signedOut])

  return useMemo(() => ({ state, ensureLoaded, ensureAgentsLoaded }), [ensureAgentsLoaded, ensureLoaded, state])
}

/** App 수준에서 환경 점검·설치 상태를 한 번만 유지해 화면 전환 시 중복 점검과 중복 설치를 막는다 */
export function EnvironmentProvider({ engineRoot, children }: { engineRoot: string | null; children: ReactNode }) {
  const value = useEnvironmentStore(engineRoot)
  return createElement(EnvironmentContext.Provider, { value }, children)
}

/** 촬영·합성·AI에 필요한 것이 이 PC에 있는지 확인하고, 없는 것을 대신 설치한다. 로그인은 명령만 안내한다 */
export function useEnvironment(): EnvironmentState {
  const context = useContext(EnvironmentContext)
  if (!context) {
    throw new Error('useEnvironment must be used within EnvironmentProvider')
  }
  const { state, ensureLoaded } = context
  useEffect(() => {
    ensureLoaded()
  }, [ensureLoaded])
  return state
}

/** AI CLI 설치·로그인 상태만 확인한다(브라우저/ffmpeg 점검은 띄우지 않는다) */
export function useAgentReadiness(): Record<string, ProviderReadiness> {
  const context = useContext(EnvironmentContext)
  if (!context) {
    throw new Error('useAgentReadiness must be used within EnvironmentProvider')
  }
  const { state, ensureAgentsLoaded } = context
  useEffect(() => {
    ensureAgentsLoaded()
  }, [ensureAgentsLoaded])
  return state.providers
}

/** 자동 점검을 시작하지 않고 현재 환경 상태만 읽는다(StatusBar 등 상시 마운트 UI용) */
export function useEnvironmentSnapshot(): EnvironmentState {
  const context = useContext(EnvironmentContext)
  if (!context) {
    throw new Error('useEnvironmentSnapshot must be used within EnvironmentProvider')
  }
  return context.state
}

export interface EnvironmentState {
  checks: Record<CheckId, CheckState>
  providers: Record<string, ProviderReadiness>
  node: string
  signedOut: AgentProvider[]
  acting: ActionId | null
  installing: AgentProvider | null
  progress: string
  refresh: () => Promise<void>
  act: (action: ActionId, target?: AgentProvider | null) => Promise<void>
  recordReady: boolean
  agentReady: boolean
}
