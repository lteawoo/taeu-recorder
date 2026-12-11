import { type AgentAccess, ENGINE_COMMAND, systemPrompt } from '@/agents/prompts'
import {
  type AgentEvent,
  type AgentParser,
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  type ProviderCapabilities,
  type ProviderEnvCheck,
  type ProviderModelDiscovery,
  buildAgyCommand,
  buildClaudeCommand,
  buildCodexCommand,
  createAgyParser,
  createClaudeParser,
  createCodexParser,
  parseAgyAuth,
  parseAgyModels,
  parseClaudeAuth,
  parseCodexAuth,
  parseCodexModels,
} from '@/agents/protocol'
import { t } from '@/i18n'

export { DEFAULT_EFFORT, DEFAULT_MODEL, type AgentEvent, type AgentParser, type ProviderCapabilities, type ProviderEnvCheck, type ProviderModelDiscovery }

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
  listModels?: ProviderModelDiscovery
  /** 프롬프트는 argv 한 칸으로 넘긴다. 셸 명령 문자열을 만들지 않는다 */
  buildCommand(input: AgentCommandInput): { program: string; args: string[] }
  /** 실행 한 번의 표준 출력을 줄 단위로 해석하는 상태 파서를 만든다 */
  createParser(): AgentParser
  /** result의 비용이 그 실행만의 값이 아니라 세션을 이어 온 누적값인지 */
  cumulativeCost: boolean
}

const sessionStart = (model: string) => t('agent.sessionStart', { model })

const withEngine = (input: AgentCommandInput) => ({
  ...input,
  engineCommand: ENGINE_COMMAND,
  systemPrompt: systemPrompt(input.engineRoot, input.projectDir, input.access),
})

const claudeCode: AgentProvider = {
  id: 'claude-code',
  label: 'Claude Code',
  enabled: true,
  models: [
    { id: DEFAULT_MODEL, label: DEFAULT_MODEL },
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
  buildCommand: (input) => buildClaudeCommand(withEngine(input)),
  createParser: () => createClaudeParser(sessionStart),
  cumulativeCost: true,
}

const codex: AgentProvider = {
  id: 'codex',
  label: 'Codex',
  enabled: true,
  models: [
    { id: DEFAULT_MODEL, label: DEFAULT_MODEL },
    { id: 'gpt-6.2-sol', label: 'GPT-6.2-Sol' },
    { id: 'gpt-6.2-astra', label: 'GPT-6.2-Astra' },
    { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
    { id: 'gpt-6.1-sol', label: 'GPT-6.1-Sol' },
    { id: 'gpt-6-astra', label: 'GPT-6-Astra' },
    { id: 'gpt-6-sol', label: 'GPT-6-Sol' },
    { id: 'gpt-6-luna', label: 'GPT-6-Luna' },
    { id: 'gpt-5.6-luna', label: 'GPT-5.6-Luna' },
  ],
  allowCustomModel: true,
  efforts: [
    { id: DEFAULT_EFFORT, label: DEFAULT_EFFORT },
    { id: 'low', label: 'low' },
    { id: 'medium', label: 'medium' },
    { id: 'high', label: 'high' },
    { id: 'xhigh', label: 'xhigh' },
    { id: 'max', label: 'max' },
    { id: 'ultra', label: 'ultra' },
  ],
  capabilities: { restrictRunToEngine: false, filesOnlyEdit: false },
  env: {
    program: 'codex',
    versionArgs: ['--version'],
    authArgs: ['login', 'status'],
    parseAuth: parseCodexAuth,
    windowsInstall: {
      program: 'winget',
      args: ['install', '--id', 'OpenAI.Codex', '-e', '--accept-source-agreements', '--accept-package-agreements'],
    },
    loginCommand: { program: 'codex', args: ['login'] },
  },
  listModels: {
    program: 'codex',
    args: ['debug', 'models'],
    parse: parseCodexModels,
  },
  buildCommand: (input) => buildCodexCommand(withEngine(input)),
  createParser: () => createCodexParser(sessionStart),
  cumulativeCost: false,
}

const antigravity: AgentProvider = {
  id: 'antigravity',
  label: 'Antigravity',
  enabled: true,
  models: [
    { id: DEFAULT_MODEL, label: DEFAULT_MODEL },
    { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
    { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
    { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
    { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
    { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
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
    program: 'agy',
    versionArgs: ['--version'],
    authArgs: ['login', '--status'],
    parseAuth: parseAgyAuth,
    windowsInstall: {
      program: 'winget',
      args: ['install', '--id', 'Google.AntigravityCLI', '-e', '--accept-source-agreements', '--accept-package-agreements'],
    },
  },
  listModels: {
    program: 'agy',
    args: ['models'],
    parse: parseAgyModels,
  },
  buildCommand: (input) => buildAgyCommand(withEngine(input)),
  createParser: () => createAgyParser(sessionStart),
  cumulativeCost: false,
}

export const providers: AgentProvider[] = [claudeCode, codex, antigravity]
