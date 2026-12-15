import { type ReactNode, createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { type AgentProvider, providers } from '@/agents/providers'
import { CHECKING_READINESS, type ProviderReadiness, type ProviderStatus } from '@/agents/readiness'
import { bridge } from '@/bridge'
import { getLanguage, t } from '@/i18n'
import { joinPath } from '@/lib/paths'

/**
 * 환경 점검 항목 하나의 상태. detail은 사용자에게 보일 한 줄이고, 언어를 바꾸면 따라가도록 그릴 때 부른다.
 * missing은 없다고 확인된 것이고, failed는 점검 자체가 끝나지 않아 있는지 없는지 모르는 것이다
 */
export interface CheckState {
  status: 'checking' | 'ok' | 'missing' | 'failed'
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
  status: Exclude<ProviderStatus, 'checking'>
  /** 실행 파일이 있고 버전까지 답했는지. 로그인 확인만 실패한 unknown도 여기에 든다 */
  installed: boolean
  version: string
  authDetail?: string
  /** 확인 실패일 때 어떤 명령이 어떻게 끝났는지 */
  problem?: () => string
}

class CheckTimeout extends Error {
  seconds: number
  constructor(seconds: number) {
    super(`timed out after ${seconds}s`)
    this.seconds = seconds
  }
}

const HEAD_LINES = 20
const TAIL_LINES = 200

// 처음 실행되는 CLI가 초기 설정이나 로그인 창을 기다리며 끝나지 않는 일이 있어 점검 명령에는 상한을 둔다
// --version은 로컬에서 바로 답하고, 로그인 확인은 네트워크나 자격 증명 저장소를 거칠 수 있어 더 길게 둔다
const VERSION_CHECK_TIMEOUT_MS = 10_000
const AUTH_CHECK_TIMEOUT_MS = 20_000
const ENGINE_CHECK_TIMEOUT_MS = 60_000

/** 명령 하나를 끝까지 돌리고 앞·뒤 일부 출력만 모은다. 실행 파일이 없거나 timeoutMs 안에 끝나지 않으면 예외 */
function execute(
  program: string,
  args: string[],
  cwd: string,
  options?: { onLine?: (line: string) => void; track?: Set<string>; timeoutMs?: number },
): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const head: string[] = []
    const tail: string[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    options?.track?.add(id)
    const cleanup = () => {
      options?.track?.delete(id)
      clearTimeout(timer)
    }
    const timeoutMs = options?.timeoutMs
    if (timeoutMs) {
      timer = setTimeout(() => {
        cleanup()
        void bridge.kill(id).catch(() => {})
        console.warn(`[env] timed out: ${program} ${args.join(' ')}`)
        reject(new CheckTimeout(Math.round(timeoutMs / 1000)))
      }, timeoutMs)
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
  const failed = (detail: () => string): EngineCheck => ({ node: '', checks: { browser: { status: 'failed', detail }, ffmpeg: { status: 'failed', detail } } })
  try {
    const { lines } = await execute('node', [joinPath(engineRoot, 'src', 'cli.ts'), 'doctor', '--json', '--lang', getLanguage()], engineRoot, { track, timeoutMs: ENGINE_CHECK_TIMEOUT_MS })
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
    if (error instanceof CheckTimeout) {
      return failed(timedOut('tvr doctor', error.seconds))
    }
    return failed(() => (error instanceof Error ? error.message : String(error)))
  }
}

const commandText = (program: string, args: string[]) => [program, ...args].join(' ')

// 확인 실패의 이유는 어떤 명령이 어떻게 끝났는지까지 화면에 남긴다. 설치본에서는 콘솔을 볼 수 없다
const timedOut = (command: string, seconds: number) => () => t('env.detail.timedOut', { command, seconds })
const exited = (command: string, outcome: Outcome) => () => {
  const last = outcome.lines.map((line) => line.trim()).findLast(Boolean)
  const summary = t('env.detail.exited', { command, code: outcome.code ?? t('common.none') })
  return last ? `${summary} · ${last}` : summary
}
const notRun = (command: string, error: unknown) => () => `${command}: ${error instanceof Error ? error.message : String(error)}`

/** isCurrent가 false면 재점검이나 화면 종료로 버려질 점검이므로 다음 명령을 띄우지 않는다 */
async function checkOneProvider(provider: AgentProvider, cwd: string, track: Set<string>, isCurrent: () => boolean): Promise<ProviderCheckResult> {
  const { program, versionArgs, authArgs } = provider.env
  const versionCommand = commandText(program, versionArgs)
  let versionOutcome: Outcome
  try {
    versionOutcome = await execute(program, versionArgs, cwd, { track, timeoutMs: VERSION_CHECK_TIMEOUT_MS })
  } catch (error) {
    // 실행 파일을 띄우지 못했으면 미설치, 떴는데 끝나지 않았으면 확인 실패
    if (error instanceof CheckTimeout) {
      return { provider, status: 'unknown', installed: false, version: '', problem: timedOut(versionCommand, error.seconds) }
    }
    return { provider, status: 'missing', installed: false, version: '' }
  }
  if (versionOutcome.code !== 0) {
    return { provider, status: 'unknown', installed: false, version: '', problem: exited(versionCommand, versionOutcome) }
  }
  const version = versionOutcome.lines.map((line) => line.trim()).find(Boolean) ?? ''
  if (!isCurrent()) {
    return { provider, status: 'unknown', installed: true, version }
  }
  const authCommand = commandText(program, authArgs)
  try {
    const auth = provider.env.parseAuth(await execute(program, authArgs, cwd, { track, timeoutMs: AUTH_CHECK_TIMEOUT_MS }))
    return { provider, status: auth.loggedIn ? 'ready' : 'signed-out', installed: true, version, authDetail: auth.detail }
  } catch (error) {
    const problem = error instanceof CheckTimeout ? timedOut(authCommand, error.seconds) : notRun(authCommand, error)
    return { provider, status: 'unknown', installed: true, version, problem }
  }
}

interface AgentSummary {
  checks: Pick<Record<CheckId, CheckState>, 'agent' | 'login'>
  /** 로그인 명령을 안내할 CLI. 로그인이 필요하다고 확인된 것과, 확인에 실패해 로그인이 원인일 수 있는 것 */
  signedOut: AgentProvider[]
  providerReadiness: Record<string, ProviderReadiness>
}

function summarizeAgents(results: ProviderCheckResult[]): AgentSummary {
  const providerReadiness: Record<string, ProviderReadiness> = Object.fromEntries(
    results.map((result) => [result.provider.id, { status: result.status, version: result.version, authDetail: result.authDetail }]),
  )
  const problemOf = (result: ProviderCheckResult) => result.problem?.() ?? t('env.detail.checkFailed', { name: result.provider.label })
  const problems = (list: ProviderCheckResult[]) => () => list.map(problemOf).join(' / ')
  const installed = results.filter((result) => result.installed)
  const unknown = results.filter((result) => result.status === 'unknown')
  const signInTargets = results.filter((result) => result.status === 'signed-out' || result.status === 'unknown').map((result) => result.provider)
  if (installed.length === 0) {
    if (unknown.length > 0) {
      return {
        checks: {
          agent: { status: 'failed', detail: problems(unknown) },
          login: { status: 'failed', detail: () => t('env.detail.checkFailed', { name: unknown.map((result) => result.provider.label).join(' · ') }) },
        },
        signedOut: signInTargets,
        providerReadiness,
      }
    }
    return {
      checks: {
        agent: { status: 'missing', detail: () => t('env.detail.agentMissing') },
        login: { status: 'missing', detail: () => t('env.detail.loginNeedsAgent') },
      },
      signedOut: [],
      providerReadiness,
    }
  }
  // 설치된 것이 있어도 다른 CLI의 확인 실패가 묻히지 않게 같은 줄에 덧붙인다
  const unconfirmed = unknown.filter((result) => !result.installed)
  const agent: CheckState = {
    status: 'ok',
    detail: () =>
      [
        ...installed.map((result) => (result.version ? `${result.provider.label} (${result.version})` : result.provider.label)),
        ...unconfirmed.map((result) => `${result.provider.label} (${t('agent.readiness.unknown')}: ${problemOf(result)})`),
      ].join(' · '),
  }
  const ready = installed.filter((result) => result.status === 'ready')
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
  if (installed.every((result) => result.status === 'unknown')) {
    // 설치는 됐는데 로그인 여부를 하나도 확인하지 못했다
    return { checks: { agent, login: { status: 'failed', detail: problems(installed) } }, signedOut: signInTargets, providerReadiness }
  }
  return {
    checks: { agent, login: { status: 'missing', detail: () => t('env.detail.loginNeeded') } },
    signedOut: signInTargets,
    providerReadiness,
  }
}

/**
 * CLI마다 따로 점검해 끝나는 대로 onResult로 알린다. 하나가 늦어도 나머지 결과는 바로 쓸 수 있다.
 * 바로 쓸 수 있는 CLI가 이미 하나 나왔으면 early에 그때까지의 요약을 실어, 남은 점검을 기다리지 않고 준비됨으로 올리게 한다
 */
async function checkAgents(
  cwd: string,
  track: Set<string>,
  isCurrent: () => boolean,
  onResult: (id: string, readiness: ProviderReadiness, early: AgentSummary | null) => void,
): Promise<AgentSummary> {
  const enabled = providers.filter((provider) => provider.enabled)
  const settled = new Map<string, ProviderCheckResult>()
  const inOrder = () => enabled.flatMap((provider) => settled.get(provider.id) ?? [])
  await Promise.all(
    enabled.map(async (provider) => {
      const result = await checkOneProvider(provider, cwd, track, isCurrent)
      settled.set(provider.id, result)
      const done = inOrder()
      const early = done.length < enabled.length && done.some((entry) => entry.status === 'ready') ? summarizeAgents(done) : null
      onResult(provider.id, { status: result.status, version: result.version, authDetail: result.authDetail }, early)
    }),
  )
  return summarizeAgents(inOrder())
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
  // 로그인 명령을 안내할 CLI. 로그인하지 않은 것과, 확인에 실패해 로그인이 원인일 수 있는 것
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
    const isCurrent = () => mounted.current && mine === agentRound.current
    const result = await checkAgents(engineRoot, track, isCurrent, (id, readiness, early) => {
      if (!isCurrent()) {
        return
      }
      setProviderReadiness((previous) => ({ ...previous, [id]: readiness }))
      if (early) {
        setChecks((previous) => ({ ...previous, ...early.checks }))
        setSignedOut(early.signedOut)
      }
    })
    if (isCurrent()) {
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
