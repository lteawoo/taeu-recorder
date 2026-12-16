export type AgentAccess = 'files' | 'run'

export type AgentEvent =
  | { kind: 'info'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; summary: string }
  | { kind: 'error'; text: string }
  | { kind: 'result'; ok: boolean; text: string; seconds?: number; costUsd?: number; turns?: number }
  | { kind: 'raw'; text: string }

export interface AgentParser {
  onCommand?(id: string, command: string): void
  onCommandEnd?(id: string, ok: boolean): void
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
  authArgs: string[]
  parseAuth(outcome: { code: number | null; lines: string[] }): ProviderAuthResult
  windowsInstall?: { program: string; args: string[] }
  /** 사용자가 터미널에서 직접 칠 로그인 명령. 로그인 방식을 고르는 단계가 CLI마다 있어 앱이 대신 실행하지 않는다 */
  loginCommand: string
}

export interface ProviderModelDiscovery {
  program: string
  args: string[]
  parse(lines: string[]): { id: string; label: string }[]
}

export interface ProtocolCommandInput {
  images?: string[]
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
export const DEFAULT_MODEL = 'default'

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

export function buildClaudeCommand({ images, mode, access, prompt, systemPrompt, engineCommand, model, effort, engineRoot, sessionId }: ProtocolCommandInput): { program: string; args: string[] } {
  const args = ['-p', '--output-format', 'stream-json', '--verbose']
  if (sessionId) {
    args.push('--resume', sessionId)
  }
  if (mode === 'suggest') {
    // Disabling tools and MCP prevents file writes and keeps suggestion turns fast
    args.push('--tools', images?.length ? 'Read' : '', '--strict-mcp-config')
  } else {
    args.push('--permission-mode', 'acceptEdits', '--add-dir', engineRoot, '--append-system-prompt', systemPrompt)
    if (access === 'run') {
      args.push('--allowedTools', `Bash(${engineCommand}:*)`)
    }
  }
  if (model && model !== DEFAULT_MODEL) {
    args.push('--model', model)
  }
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
        for (const block of contentBlocks(data)) {
          if (block.type === 'tool_use' && block.name === 'Bash' && typeof block.id === 'string' &&
              isJson(block.input) && typeof block.input.command === 'string') this.onCommand?.(block.id, block.input.command)
        }
        return contentBlocks(data).flatMap(claudeAssistantEvents)
      }
      if (data.type === 'user') {
        for (const block of contentBlocks(data)) {
          if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') this.onCommandEnd?.(block.tool_use_id, block.is_error !== true)
        }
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

const withSystemPrompt = (systemPrompt: string, prompt: string) => `[System Instructions]\n${systemPrompt}\n\n[User Request]\n${prompt}`

export function buildAgyCommand({ mode, access, prompt, systemPrompt, engineCommand, model, effort, engineRoot, sessionId }: ProtocolCommandInput): { program: string; args: string[] } {
  const args = ['--output-format', 'stream-json', '--disable-slash-commands']
  if (sessionId) {
    args.push('--resume', sessionId)
  }
  if (mode === 'suggest') {
    // --mode plan is ignored when slash command expansion is disabled; deny mutating tools via --settings instead
    args.push('--settings', JSON.stringify({ permissions: { deny: ['write_file(*)', 'command(*)', 'mcp(*)', 'execute_url(*)', 'download_url(*)'] } }))
  } else {
    args.push('--mode', 'accept-edits', '--add-dir', engineRoot)
    if (access === 'files') {
      args.push('--settings', JSON.stringify({ permissions: { deny: ['command(*)', 'execute_url(*)', 'download_url(*)'] } }))
    } else {
      args.push('--settings', JSON.stringify({ permissions: { allow: [`command(${engineCommand})`, `unsandboxed(${engineCommand})`] } }))
    }
  }
  if (model && model !== DEFAULT_MODEL) {
    args.push('--model', model)
  }
  if (effort && effort !== DEFAULT_EFFORT) {
    args.push('--effort', effort)
  }
  const fullPrompt = mode === 'edit' && !sessionId ? withSystemPrompt(systemPrompt, prompt) : prompt
  args.push('-p', fullPrompt)
  return { program: 'agy', args }
}

export function createAgyParser(formatSessionStart: SessionStartFormatter = defaultSessionStart): AgentParser {
  let activeSessionId: string | null = null
  const textBuffers = new Map<number, string>()
  const emittedTools = new Set<number>()

  const drainBuffers = (): AgentEvent[] => {
    const events: AgentEvent[] = []
    for (const [index, text] of textBuffers) {
      textBuffers.delete(index)
      const trimmed = text.trimEnd()
      if (trimmed.trim() !== '') {
        events.push({ kind: 'text', text: trimmed })
      }
    }
    return events
  }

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
      if (data.event === 'init') {
        if (typeof data.conversation_id === 'string') {
          activeSessionId = data.conversation_id
        }
        const init = isJson(data.init) ? data.init : {}
        return [{ kind: 'info', text: formatSessionStart(typeof init.model === 'string' ? init.model : 'agy') }]
      }
      if (data.event === 'step_update' && isJson(data.step_update)) {
        const step = data.step_update
        if (!activeSessionId && typeof step.conversation_id === 'string') {
          activeSessionId = step.conversation_id
        }
        const index = typeof step.step_index === 'number' ? step.step_index : -1
        if (step.step_type === 'agent_response') {
          if (typeof step.text_delta === 'string') {
            textBuffers.set(index, (textBuffers.get(index) ?? '') + step.text_delta)
          }
          if (step.state === 'DONE') {
            const text = (textBuffers.get(index) ?? '').trimEnd()
            textBuffers.delete(index)
            return text.trim() !== '' ? [{ kind: 'text', text }] : []
          }
          return []
        }
        if (step.step_type === 'tool') {
          const events: AgentEvent[] = []
          const info = isJson(step.tool_info) ? step.tool_info : null
          if (!emittedTools.has(index)) {
            emittedTools.add(index)
            const name = typeof step.tool_name === 'string' ? step.tool_name : typeof info?.name === 'string' ? info.name : 'tool'
            const summary = summarizeInput(info?.args ?? info?.input ?? info)
            events.push({ kind: 'tool', name, summary })
          }
          const args = info?.args ?? info?.input ?? info
          const command = isJson(args) ? args.CommandLine ?? args.command : undefined
          if (index >= 0 && typeof command === 'string') this.onCommand?.(String(index), command)
          const hasErrorText = typeof info?.error === 'string' && info.error.trim() !== ''
          if (index >= 0 && step.state === 'DONE' && info) this.onCommandEnd?.(String(index), !hasErrorText && !info.is_error && !info.exit_code)
          if (step.state === 'DONE' && info && (info.is_error === true || hasErrorText)) {
            events.push({ kind: 'error', text: clipText(String(hasErrorText ? info.error : info.output ?? 'Tool failed'), 300) })
          }
          return events
        }
        return []
      }
      if (data.event === 'result' && isJson(data.result)) {
        const result = data.result
        if (!activeSessionId && typeof result.conversation_id === 'string') {
          activeSessionId = result.conversation_id
        }
        const events = drainBuffers()
        const ok = result.status === 'SUCCESS'
        const text = ok ? String(result.response ?? '').trimEnd() : String(result.error ?? result.response ?? result.status ?? 'Failed')
        events.push({
          kind: 'result',
          ok,
          text,
          seconds: typeof result.duration_seconds === 'number' ? result.duration_seconds : undefined,
          turns: typeof result.num_turns === 'number' ? result.num_turns : undefined,
        })
        return events
      }
      return []
    },
    flush: drainBuffers,
    sessionId: () => activeSessionId,
  }
}

export function buildCodexCommand({ images, mode, prompt, systemPrompt, model, effort, engineRoot, sessionId }: ProtocolCommandInput): { program: string; args: string[] } {
  // approval_policy="never" avoids immediate rejection in non-interactive codex exec when user config expects human approval
  const base = ['--json', '--skip-git-repo-check', '-c', 'approval_policy="never"']
  if (sessionId) {
    // codex exec resume does not accept --sandbox or --add-dir; it inherits session settings
    const args = ['exec', 'resume', ...base]
    if (model && model !== DEFAULT_MODEL) {
      args.push('-m', model)
    }
    if (effort && effort !== DEFAULT_EFFORT) {
      args.push('-c', `model_reasoning_effort="${effort}"`)
    }
    args.push('--', sessionId, prompt)
    return { program: 'codex', args }
  }
  const sandbox = mode === 'suggest' ? 'read-only' : 'workspace-write'
  const args = ['exec', ...base, '--sandbox', sandbox]
  if (mode === 'edit') {
    args.push('--add-dir', engineRoot)
  }
  if (model && model !== DEFAULT_MODEL) {
    args.push('-m', model)
  }
  if (effort && effort !== DEFAULT_EFFORT) {
    args.push('-c', `model_reasoning_effort="${effort}"`)
  }
  const fullPrompt = mode === 'edit' ? withSystemPrompt(systemPrompt, prompt) : prompt
  for (const file of images ?? []) args.push('--image', file)
  args.push('--', fullPrompt)
  return { program: 'codex', args }
}

function summarizeFileChanges(changes: unknown): string {
  if (!Array.isArray(changes)) {
    return ''
  }
  const paths = changes.map((entry) => (isJson(entry) && typeof entry.path === 'string' ? entry.path : '')).filter(Boolean)
  return clipText(paths.join(', '), 120)
}

export function createCodexParser(formatSessionStart: SessionStartFormatter = defaultSessionStart): AgentParser {
  let activeSessionId: string | null = null
  let lastAgentText = ''
  let turns = 0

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
      if (data.type === 'thread.started') {
        if (typeof data.thread_id === 'string') {
          activeSessionId = data.thread_id
        }
        return [{ kind: 'info', text: formatSessionStart(typeof data.model === 'string' ? data.model : 'codex') }]
      }
      if (data.type === 'turn.started') {
        turns += 1
        return []
      }
      if ((data.type === 'item.started' || data.type === 'item.completed') && isJson(data.item)) {
        const { id, type, command, exit_code } = data.item
        if (type === 'command_execution' && typeof id === 'string') {
          if (typeof command === 'string') this.onCommand?.(id, command)
          if (data.type === 'item.completed' && typeof exit_code === 'number') this.onCommandEnd?.(id, exit_code === 0)
        }
        if (data.type === 'item.started') return []
        const item = data.item
        if (item.type === 'agent_message' && typeof item.text === 'string') {
          lastAgentText = item.text
          return item.text.trim() !== '' ? [{ kind: 'text', text: item.text }] : []
        }
        if (item.type === 'command_execution') {
          const events: AgentEvent[] = [{ kind: 'tool', name: 'shell', summary: clipText(String(item.command ?? ''), 120) }]
          if (typeof item.exit_code === 'number' && item.exit_code !== 0) {
            events.push({ kind: 'error', text: clipText(String(item.aggregated_output ?? `exit code ${item.exit_code}`), 300) })
          }
          return events
        }
        if (item.type === 'file_change') {
          return [{ kind: 'tool', name: 'edit', summary: summarizeFileChanges(item.changes) }]
        }
        if (item.type === 'mcp_tool_call') {
          return [{ kind: 'tool', name: String(item.tool ?? item.server ?? 'mcp'), summary: summarizeInput(item.arguments) }]
        }
        if (item.type === 'error' && typeof item.message === 'string') {
          return [{ kind: 'error', text: clipText(item.message, 300) }]
        }
        return []
      }
      if (data.type === 'turn.completed') {
        return [{ kind: 'result', ok: true, text: lastAgentText, turns: turns || 1 }]
      }
      if (data.type === 'turn.failed') {
        const error = isJson(data.error) && typeof data.error.message === 'string' ? data.error.message : 'Turn failed'
        return [{ kind: 'result', ok: false, text: error, turns: turns || 1 }]
      }
      if (data.type === 'error' && typeof data.message === 'string') {
        return [{ kind: 'error', text: clipText(data.message, 300) }]
      }
      return []
    },
    sessionId: () => activeSessionId,
  }
}

export function parseCodexAuth(outcome: { code: number | null; lines: string[] }): ProviderAuthResult {
  const first = outcome.lines.map((line) => line.trim()).find(Boolean) ?? ''
  if (outcome.code === 0 && /logged in/i.test(first)) {
    return { loggedIn: true, detail: first.replace(/^logged in(?:\s+using)?\s*/i, '').trim() || undefined }
  }
  return { loggedIn: false }
}

/** `agy login --status`: exit 0 and "Signed in as <account> (<plan>, project: …)." when signed in, exit 1 otherwise */
export function parseAgyAuth(outcome: { code: number | null; lines: string[] }): ProviderAuthResult {
  // 업데이트 알림 같은 줄이 앞에 올 수 있어 상태 줄을 찾아 본다
  const status = outcome.lines.map((line) => line.trim()).find((line) => /^signed in as /i.test(line))
  if (outcome.code === 0 && status) {
    // 계정 주소는 화면에 내지 않고 요금제 이름만 보인다
    return { loggedIn: true, detail: /\(([^,)]+)/.exec(status)?.[1].trim() || undefined }
  }
  return { loggedIn: false }
}

export function parseCodexModels(lines: string[]): { id: string; label: string }[] {
  const raw = lines.join('\n').trim()
  const start = raw.indexOf('{')
  if (start < 0) {
    return []
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.slice(start))
  } catch {
    return []
  }
  if (!isJson(parsed) || !Array.isArray(parsed.models)) {
    return []
  }
  const items = parsed.models.filter((entry): entry is Json => isJson(entry) && typeof entry.slug === 'string')
  const visible = items.filter((entry) => entry.visibility === 'list')
  const chosen = visible.length > 0 ? visible : items
  return chosen
    .slice()
    .sort((a, b) => (typeof a.priority === 'number' ? a.priority : Number.MAX_SAFE_INTEGER) - (typeof b.priority === 'number' ? b.priority : Number.MAX_SAFE_INTEGER))
    .map((entry) => ({
      id: String(entry.slug),
      label: typeof entry.display_name === 'string' && entry.display_name.trim() !== '' ? entry.display_name.trim() : String(entry.slug),
    }))
}

const ANSI_ESCAPE = /\x1b\[[0-9;]*[a-zA-Z]/g

export function parseAgyModels(lines: string[]): { id: string; label: string }[] {
  const seen = new Set<string>()
  const result: { id: string; label: string }[] = []
  for (const rawLine of lines) {
    // agy prints spinner frames separated by \r on the same line before the first model row
    const segments = rawLine.replace(ANSI_ESCAPE, '').split('\r')
    for (const segment of segments) {
      // Piped (non-TTY) agy models separates id and label with a single tab; TTY pads with 2+ spaces
      const match = /^([a-z0-9][a-z0-9._-]*)(?:\t+|\s{2,})(.+?)\s*$/.exec(segment.trim())
      if (match && !seen.has(match[1])) {
        seen.add(match[1])
        result.push({ id: match[1], label: match[2] })
      }
    }
  }
  return result
}
