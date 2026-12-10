import { type AgentAccess, ENGINE_COMMAND, systemPrompt } from '@/agents/prompts'
import { t } from '@/i18n'
import { clip } from '@/lib/format'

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

export type AgentEvent =
  | { kind: 'info'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; summary: string }
  | { kind: 'error'; text: string }
  | { kind: 'result'; ok: boolean; text: string; seconds?: number; costUsd?: number; turns?: number }
  | { kind: 'raw'; text: string }

export interface AgentProvider {
  id: string
  label: string
  enabled: boolean
  models: AgentOption[]
  allowCustomModel: boolean
  efforts: AgentOption[] | null
  /** 프롬프트는 argv 한 칸으로 넘긴다. 셸 명령 문자열을 만들지 않는다 */
  buildCommand(input: AgentCommandInput): { program: string; args: string[] }
  parseLine(line: string): AgentEvent[]
  /** 출력 한 줄이 이번 실행의 세션 id를 알려 주면 그 값. 다음 요청의 sessionId로 돌아온다 */
  sessionId(line: string): string | null
  /** result의 비용이 그 실행만의 값이 아니라 세션을 이어 온 누적값인지 */
  cumulativeCost: boolean
}

export const DEFAULT_EFFORT = 'default'

type Json = Record<string, unknown>

const isJson = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)

const SUMMARY_KEYS = ['file_path', 'path', 'command', 'pattern', 'url', 'query', 'description']

function summarizeInput(input: unknown) {
  if (!isJson(input)) {
    return ''
  }
  const key = SUMMARY_KEYS.find((candidate) => typeof input[candidate] === 'string')
  return clip(key ? String(input[key]) : JSON.stringify(input), 120)
}

function contentBlocks(data: Json): Json[] {
  const content = isJson(data.message) ? data.message.content : undefined
  return Array.isArray(content) ? content.filter(isJson) : []
}

function toolResultText(content: unknown) {
  if (typeof content === 'string') {
    return content
  }
  if (Array.isArray(content)) {
    return content.map((part) => (isJson(part) && typeof part.text === 'string' ? part.text : '')).join(' ')
  }
  return ''
}

function assistantEvents(block: Json): AgentEvent[] {
  if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
    return [{ kind: 'text', text: block.text }]
  }
  if (block.type === 'tool_use') {
    return [{ kind: 'tool', name: String(block.name ?? 'tool'), summary: summarizeInput(block.input) }]
  }
  return []
}

function toolResultEvents(block: Json): AgentEvent[] {
  if (block.type === 'tool_result' && block.is_error === true) {
    return [{ kind: 'error', text: clip(toolResultText(block.content), 300) }]
  }
  return []
}

function resultEvent(data: Json): AgentEvent {
  return {
    kind: 'result',
    ok: data.is_error !== true,
    text: typeof data.result === 'string' ? data.result : '',
    seconds: typeof data.duration_ms === 'number' ? data.duration_ms / 1000 : undefined,
    costUsd: typeof data.total_cost_usd === 'number' ? data.total_cost_usd : undefined,
    turns: typeof data.num_turns === 'number' ? data.num_turns : undefined,
  }
}

function parseClaudeLine(line: string): AgentEvent[] {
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
    return [{ kind: 'info', text: t('agent.sessionStart', { model: String(data.model ?? '') }) }]
  }
  if (data.type === 'assistant') {
    return contentBlocks(data).flatMap(assistantEvents)
  }
  if (data.type === 'user') {
    return contentBlocks(data).flatMap(toolResultEvents)
  }
  if (data.type === 'result') {
    return [resultEvent(data)]
  }
  // 훅·사용량 같은 CLI 내부 이벤트는 보여 줄 내용이 없다
  return []
}

function claudeSessionId(line: string): string | null {
  if (!line.includes('"session_id"')) {
    return null
  }
  try {
    const data: unknown = JSON.parse(line)
    // 세션을 열지 못한 실행도 result에는 id를 싣는다. 실제로 열렸을 때만 나오는 init만 믿는다
    const announces = isJson(data) && data.type === 'system' && data.subtype === 'init'
    return announces && typeof data.session_id === 'string' ? data.session_id : null
  } catch {
    return null
  }
}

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
  buildCommand({ mode, access, prompt, model, effort, projectDir, engineRoot, sessionId }) {
    const args = ['-p', '--output-format', 'stream-json', '--verbose']
    if (sessionId) {
      args.push('--resume', sessionId)
    }
    if (mode === 'suggest') {
      // 도구와 MCP를 빼면 파일을 건드릴 수 없고 몇 초 안에 답이 온다
      args.push('--tools', '', '--strict-mcp-config')
    } else {
      args.push('--permission-mode', 'acceptEdits', '--add-dir', engineRoot, '--append-system-prompt', systemPrompt(engineRoot, projectDir, access))
      if (access === 'run') {
        // 엔진 명령으로 시작하는 것만 허용한다. 그 밖의 명령은 CLI가 거부한다
        args.push('--allowedTools', `Bash(${ENGINE_COMMAND}:*)`)
      }
    }
    args.push('--model', model)
    if (effort && effort !== DEFAULT_EFFORT) {
      args.push('--effort', effort)
    }
    // --add-dir·--tools·--allowedTools가 뒤따르는 값을 모두 가져가고 '-'로 시작하는 프롬프트는 옵션으로 읽히므로 -- 뒤에 둔다
    args.push('--', prompt)
    return { program: 'claude', args }
  },
  parseLine: parseClaudeLine,
  sessionId: claudeSessionId,
  cumulativeCost: true,
}

function pending(id: string, name: string): AgentProvider {
  return {
    id,
    label: name,
    enabled: false,
    models: [],
    allowCustomModel: true,
    efforts: null,
    buildCommand() {
      throw new Error(`${name}: not implemented`)
    },
    parseLine: (line) => [{ kind: 'raw', text: line }],
    sessionId: () => null,
    cumulativeCost: false,
  }
}

export const providers: AgentProvider[] = [claudeCode, pending('codex', 'Codex'), pending('antigravity', 'Antigravity')]
