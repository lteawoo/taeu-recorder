import { restorePlan } from './taskPlan'
import type { AgentEntry } from '@/agents/useAgent'
import { bridge } from '@/bridge'
import { clip } from '@/lib/format'
import { joinPath } from '@/lib/paths'

export type AgentMode = 'edit' | 'suggest'

/** AI 탭의 대화 하나. 프로젝트 폴더의 .studio/sessions/<id>.json 에 둔다 */
export interface EditRun {
  request: string
  status: 'done' | 'stopped' | 'failed'
  draftId?: string
  snapshot?: string
}
export interface Conversation {
  lastEdit?: EditRun
  id: string
  /** 첫 요청 */
  title: string
  createdAt: string
  updatedAt: string
  /** sessions를 만든 CLI. 다른 CLI로는 이어 갈 수 없다 */
  providerId: string
  /** CLI 쪽 세션 id. 값 후보는 빨리 끝나야 해서 파일 수정 대화와 따로 이어 간다 */
  sessions: Record<AgentMode, string | null>
  /** CLI가 마지막으로 알려 준 세션별 누적 비용. 누적으로 알려 주는 CLI에서 이번 실행분만 가려내는 데 쓴다 */
  sessionCost: Record<AgentMode, number>
  costUsd: number
  entries: AgentEntry[]
}

export type ConversationSummary = Pick<Conversation, 'id' | 'title' | 'updatedAt' | 'costUsd'>

const TITLE_LENGTH = 40

const folder = (projectDir: string) => joinPath(projectDir, '.studio', 'sessions')

export const summarize = ({ id, title, updatedAt, costUsd }: Conversation): ConversationSummary => ({ id, title, updatedAt, costUsd })

export function newConversation(providerId: string, firstRequest: string): Conversation {
  const now = new Date()
  return {
    // 파일 이름만 봐도 만든 순서가 보이게 시각을 앞에 둔다
    id: `${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${crypto.randomUUID().slice(0, 8)}`,
    title: clip(firstRequest.replace(/\s+/g, ' '), TITLE_LENGTH),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    providerId,
    sessions: { edit: null, suggest: null },
    sessionCost: { edit: 0, suggest: 0 },
    costUsd: 0,
    entries: [],
  }
}

export async function saveConversation(projectDir: string, conversation: Conversation) {
  await bridge.writeText(joinPath(folder(projectDir), `${conversation.id}.json`), JSON.stringify(conversation, null, 2))
}

/** 손상됐거나 모양이 다른 파일이면 null */
export async function loadConversation(projectDir: string, id: string): Promise<Conversation | null> {
  try {
    const raw = JSON.parse(await bridge.readText(joinPath(folder(projectDir), `${id}.json`))) as Partial<Conversation>
    if (raw.id !== id || !Array.isArray(raw.entries)) {
      return null
    }
    const now = new Date().toISOString()
    return {
      id: raw.id,
      lastEdit: raw.lastEdit && typeof raw.lastEdit.request === 'string' &&
        ['done', 'stopped', 'failed'].includes(raw.lastEdit.status) &&
        (raw.lastEdit.draftId === undefined || typeof raw.lastEdit.draftId === 'string' && /^[0-9a-f-]{36}$/.test(raw.lastEdit.draftId)) &&
        (raw.lastEdit.snapshot === undefined || typeof raw.lastEdit.snapshot === 'string' && /^\d{13}-agent-[a-f0-9-]{36}$/.test(raw.lastEdit.snapshot))
        ? raw.lastEdit : undefined,
      title: typeof raw.title === 'string' ? raw.title : raw.id,
      createdAt: raw.createdAt ?? now,
      updatedAt: raw.updatedAt ?? now,
      providerId: raw.providerId ?? '',
      sessions: { edit: raw.sessions?.edit ?? null, suggest: raw.sessions?.suggest ?? null },
      sessionCost: { edit: raw.sessionCost?.edit ?? 0, suggest: raw.sessionCost?.suggest ?? 0 },
      costUsd: typeof raw.costUsd === 'number' ? raw.costUsd : 0,
      entries: raw.entries.flatMap((entry): AgentEntry[] => {
        if (!entry || entry.kind !== 'plan') return entry ? [entry] : []
        const plan = restorePlan(entry.plan)
        return plan ? [{ ...entry, plan }] : []
      }),
    }
  } catch {
    return null
  }
}

/** 최근에 고친 대화부터 */
export async function listConversations(projectDir: string): Promise<ConversationSummary[]> {
  const dir = folder(projectDir)
  if (!(await bridge.exists(dir))) {
    return []
  }
  const files = (await bridge.listDir(dir)).filter((entry) => !entry.isDir && entry.name.endsWith('.json'))
  const loaded = await Promise.all(files.map((entry) => loadConversation(projectDir, entry.name.slice(0, -5))))
  return loaded
    .flatMap((conversation) => (conversation ? [summarize(conversation)] : []))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
