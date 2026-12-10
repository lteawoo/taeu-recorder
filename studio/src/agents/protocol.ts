export type AgentAccess = 'files' | 'run'

export type AgentEvent =
  | { kind: 'info'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; summary: string }
  | { kind: 'error'; text: string }
  | { kind: 'result'; ok: boolean; text: string; seconds?: number; costUsd?: number; turns?: number }
  | { kind: 'raw'; text: string }

export interface AgentParser {
  push(line: string): AgentEvent[]
  flush?(): AgentEvent[]
  sessionId(): string | null
}

export interface ProviderCapabilities {
  /** Whether access='run' restricts shell execution to ENGINE_COMMAND at the CLI layer */
  restrictRunToEngine: boolean
  /** Whether access='files' blocks shell execution at the CLI layer */
  filesOnlyEdit: boolean
}

export interface ProviderAuthResult {
  loggedIn: boolean
  detail?: string
}

export interface ProviderEnvCheck {
  program: string
  versionArgs: string[]
  authArgs: string[] | null
  parseAuth?(outcome: { code: number | null; lines: string[] }): ProviderAuthResult
  windowsInstall?: { program: string; args: string[] }
  loginCommand?: { program: string; args: string[] }
}

export interface ProtocolCommandInput {
  mode: 'edit' | 'suggest'
  access: AgentAccess
  prompt: string
  systemPrompt: string
  engineCommand: string
  model: string
  effort: string | null
  projectDir: string
  engineRoot: string
  sessionId: string | null
}

export const DEFAULT_EFFORT = 'default'

export type Json = Record<string, unknown>

export const isJson = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)

export const clipText = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

const SUMMARY_KEYS = ['file_path', 'path', 'command', 'pattern', 'url', 'query', 'description', 'CommandLine', 'Path', 'TargetFile']

export function summarizeInput(input: unknown): string {
  if (!isJson(input)) {
    return typeof input === 'string' ? clipText(input, 120) : ''
  }
  const key = SUMMARY_KEYS.find((candidate) => typeof input[candidate] === 'string')
  return clipText(key ? String(input[key]) : JSON.stringify(input), 120)
}

export function lastJsonObject(lines: string[]): Json | null {
  for (const line of [...lines].reverse()) {
    try {
      const parsed: unknown = JSON.parse(line)
      if (isJson(parsed)) {
        return parsed
      }
    } catch {
      // non-JSON diagnostic lines are skipped
    }
  }
  return null
}

export type SessionStartFormatter = (model: string) => string

const defaultSessionStart: SessionStartFormatter = (model) => (model ? `Session started · ${model}` : 'Session started')

function contentBlocks(data: Json): Json[] {
  const content = isJson(data.message) ? data.message.content : undefined
  return Array.isArray(content) ? content.filter(isJson) : []
}

function toolResultText(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content.map((part) => (isJson(part) && typeof part.text === 'string' ? part.text : '')).join(' ')
  }
  return ''
}

function claudeAssistantEvents(block: Json): AgentEvent[] {
  if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
    return [{ kind: 'text', text: block.text }]
  }
  if (block.type === 'tool_use') {
    return [{ kind: 'tool', name: String(block.name ?? 'tool'), summary: summarizeInput(block.input) }]
  }
  return []
}

function claudeToolResultEvents(block: Json): AgentEvent[] {
  if (block.type === 'tool_result' && block.is_error === true) {
    return [{ kind: 'error', text: clipText(toolResultText(block.content), 300) }]
  }
  return []
}

function claudeResultEvent(data: Json): AgentEvent {
  return {
    kind: 'result',
    ok: data.is_error !== true,
    text: typeof data.result === 'string' ? data.result : '',
    seconds: typeof data.duration_ms === 'number' ? data.duration_ms / 1000 : undefined,
    costUsd: typeof data.total_cost_usd === 'number' ? data.total_cost_usd : undefined,
    turns: typeof data.num_turns === 'number' ? data.num_turns : undefined,
  }
}

export function buildClaudeCommand({ mode, access, prompt, systemPrompt, engineCommand, model, effort, engineRoot, sessionId }: ProtocolCommandInput): { program: string; args: string[] } {
  const args = ['-p', '--output-format', 'stream-json', '--verbose']
  if (sessionId) {
    args.push('--resume', sessionId)
  }
  if (mode === 'suggest') {
    // Disabling tools and MCP prevents file writes and keeps suggestion turns fast
    args.push('--tools', '', '--strict-mcp-config')
  } else {
    args.push('--permission-mode', 'acceptEdits', '--add-dir', engineRoot, '--append-system-prompt', systemPrompt)
    if (access === 'run') {
      args.push('--allowedTools', `Bash(${engineCommand}:*)`)
    }
  }
  args.push('--model', model)
  if (effort && effort !== DEFAULT_EFFORT) {
    args.push('--effort', effort)
  }
  // Variadic flags (--add-dir, --tools, --allowedTools) consume trailing tokens, so terminate options with --
  args.push('--', prompt)
  return { program: 'claude', args }
}

export function createClaudeParser(formatSessionStart: SessionStartFormatter = defaultSessionStart): AgentParser {
  let activeSessionId: string | null = null
  return {
    push(line: string): AgentEvent[] {
      const trimmed = line.trim()
      if (trimmed === '') {
        return []
      }
      let data: unknown
      try {
        data = JSON.parse(trimmed)
      } catch {
        return [{ kind: 'raw', text: line }]
      }
      if (!isJson(data)) {
        return [{ kind: 'raw', text: line }]
      }
      if (data.type === 'system' && data.subtype === 'init') {
        // Claude emits session_id on failed results too; only init confirms the session opened
        if (typeof data.session_id === 'string') {
          activeSessionId = data.session_id
        }
        return [{ kind: 'info', text: formatSessionStart(String(data.model ?? '')) }]
      }
      if (data.type === 'assistant') {
        return contentBlocks(data).flatMap(claudeAssistantEvents)
      }
      if (data.type === 'user') {
        return contentBlocks(data).flatMap(claudeToolResultEvents)
      }
      if (data.type === 'result') {
        return [claudeResultEvent(data)]
      }
      return []
    },
    sessionId: () => activeSessionId,
  }
}

export function parseClaudeAuth(outcome: { code: number | null; lines: string[] }): ProviderAuthResult {
  const status = lastJsonObject([outcome.lines.join('')])
  if (status?.loggedIn === true) {
    return { loggedIn: true, detail: typeof status.subscriptionType === 'string' ? status.subscriptionType : undefined }
  }
  return { loggedIn: false }
}
