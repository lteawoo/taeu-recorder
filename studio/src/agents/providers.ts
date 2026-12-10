import { type AgentAccess, ENGINE_COMMAND, systemPrompt } from '@/agents/prompts'
import {
  type AgentEvent,
  type AgentParser,
  DEFAULT_EFFORT,
  type ProviderCapabilities,
  type ProviderEnvCheck,
  buildClaudeCommand,
  createClaudeParser,
  parseClaudeAuth,
} from '@/agents/protocol'
import { t } from '@/i18n'

export { DEFAULT_EFFORT, type AgentEvent, type AgentParser, type ProviderCapabilities, type ProviderEnvCheck }

export interface AgentOption {
  id: string
  label: string
}

export interface AgentCommandInput {
  /** edit는 프로젝트 파일을 직접 고치고, suggest는 도구 없이 답만 받는다 */
  mode: 'edit' | 'suggest'
  /** edit일 때 파일 수정 말고 엔진 명령까지 실행하게 할지 */
  access: AgentAccess
  prompt: string
  model: string
  /** DEFAULT_EFFORT나 null이면 CLI 기본값 */
  effort: string | null
  projectDir: string
  engineRoot: string
  /** 이어 갈 CLI 세션. null이면 새 세션으로 시작한다 */
  sessionId: string | null
}

export interface AgentProvider {
  id: string
  label: string
  enabled: boolean
  models: AgentOption[]
  allowCustomModel: boolean
  efforts: AgentOption[] | null
  capabilities: ProviderCapabilities
  env: ProviderEnvCheck
  /** 프롬프트는 argv 한 칸으로 넘긴다. 셸 명령 문자열을 만들지 않는다 */
  buildCommand(input: AgentCommandInput): { program: string; args: string[] }
  /** 실행 한 번의 표준 출력을 줄 단위로 해석하는 상태 파서를 만든다 */
  createParser(): AgentParser
  /** result의 비용이 그 실행만의 값이 아니라 세션을 이어 온 누적값인지 */
  cumulativeCost: boolean
}

const sessionStart = (model: string) => t('agent.sessionStart', { model })

const claudeCode: AgentProvider = {
  id: 'claude-code',
  label: 'Claude Code',
  enabled: true,
  models: [
    { id: 'fable', label: 'fable' },
    { id: 'opus', label: 'opus' },
    { id: 'sonnet', label: 'sonnet' },
    { id: 'haiku', label: 'haiku' },
  ],
  allowCustomModel: true,
  efforts: [
    { id: DEFAULT_EFFORT, label: DEFAULT_EFFORT },
    { id: 'low', label: 'low' },
    { id: 'medium', label: 'medium' },
    { id: 'high', label: 'high' },
    { id: 'xhigh', label: 'xhigh' },
    { id: 'max', label: 'max' },
  ],
  capabilities: { restrictRunToEngine: true, filesOnlyEdit: true },
  env: {
    program: 'claude',
    versionArgs: ['--version'],
    authArgs: ['auth', 'status'],
    parseAuth: parseClaudeAuth,
    windowsInstall: {
      program: 'winget',
      args: ['install', '--id', 'Anthropic.ClaudeCode', '-e', '--accept-source-agreements', '--accept-package-agreements'],
    },
    loginCommand: { program: 'claude', args: ['auth', 'login'] },
  },
  buildCommand(input) {
    return buildClaudeCommand({
      ...input,
      engineCommand: ENGINE_COMMAND,
      systemPrompt: systemPrompt(input.engineRoot, input.projectDir, input.access),
    })
  },
  createParser: () => createClaudeParser(sessionStart),
  cumulativeCost: true,
}

function pending(id: string, name: string, program: string): AgentProvider {
  return {
    id,
    label: name,
    enabled: false,
    models: [],
    allowCustomModel: true,
    efforts: null,
    capabilities: { restrictRunToEngine: false, filesOnlyEdit: false },
    env: { program, versionArgs: ['--version'], authArgs: null },
    buildCommand() {
      throw new Error(`${name}: not implemented`)
    },
    createParser: () => ({
      push: (line) => [{ kind: 'raw', text: line }],
      sessionId: () => null,
    }),
    cumulativeCost: false,
  }
}

export const providers: AgentProvider[] = [claudeCode, pending('codex', 'Codex', 'codex'), pending('antigravity', 'Antigravity', 'agy')]
