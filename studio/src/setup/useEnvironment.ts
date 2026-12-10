import { useCallback, useEffect, useRef, useState } from 'react'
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

interface Outcome {
  code: number | null
  lines: string[]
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

async function checkAgent(cwd: string): Promise<Pick<Record<CheckId, CheckState>, 'agent' | 'login'>> {
  let version: Outcome
  try {
    version = await execute('claude', ['--version'], cwd)
  } catch {
    return { agent: { status: 'missing', detail: () => t('env.detail.agentMissing') }, login: { status: 'missing', detail: () => t('env.detail.loginNeedsAgent') } }
  }
  const agent: CheckState = { status: 'ok', detail: () => version.lines[0] ?? '' }
  try {
    const status = lastJson([(await execute('claude', ['auth', 'status'], cwd)).lines.join('')])
    if (status?.loggedIn === true) {
      const plan = typeof status.subscriptionType === 'string' ? ` · ${status.subscriptionType}` : ''
      return { agent, login: { status: 'ok', detail: () => `${t('env.detail.loggedIn')}${plan}` } }
    }
  } catch {
    // 상태를 읽지 못하면 로그인되지 않은 것으로 본다
  }
  return { agent, login: { status: 'missing', detail: () => t('env.detail.loginNeeded') } }
}

function actionCommand(action: ActionId, engineRoot: string): { program: string; args: string[] } {
  if (action === 'browser') {
    return { program: 'node', args: [joinPath(engineRoot, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium'] }
  }
  if (action === 'agent') {
    return { program: 'winget', args: ['install', '--id', 'Anthropic.ClaudeCode', '-e', '--accept-source-agreements', '--accept-package-agreements'] }
  }
  return { program: 'claude', args: ['auth', 'login'] }
}

/** 촬영·합성·AI에 필요한 것이 이 PC에 있는지 확인하고, 없는 것을 대신 설치하거나 로그인시킨다 */
export function useEnvironment(engineRoot: string) {
  const [checks, setChecks] = useState(INITIAL)
  const [node, setNode] = useState('')
  const [acting, setActing] = useState<ActionId | null>(null)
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
    await Promise.all([engine, checkAgent(engineRoot).then(apply)])
  }, [engineRoot])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const act = useCallback(
    async (action: ActionId) => {
      setActing(action)
      setProgress(t('env.progress.starting'))
      try {
        const { program, args } = actionCommand(action, engineRoot)
        const { code, lines } = await execute(program, args, engineRoot, (line) => {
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
    [engineRoot, refresh],
  )

  const ready = (ids: CheckId[]) => ids.every((id) => checks[id].status === 'ok')

  return { checks, node, acting, progress, refresh, act, recordReady: ready(['browser', 'ffmpeg']), agentReady: ready(['agent', 'login']) }
}

export type EnvironmentState = ReturnType<typeof useEnvironment>
