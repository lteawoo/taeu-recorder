import type { FileStamp } from '@engine/renderedTimeline'
import { Channel, convertFileSrc, invoke } from '@tauri-apps/api/core'
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener'
import { t } from '@/i18n'

export interface DirEntry {
  name: string
  isDir: boolean
}

export interface RunSpec {
  id: string
  program: string
  liveId?: string
  args: string[]
  cwd: string
}

export type RunStream = 'stdout' | 'stderr'
export type LineHandler = (line: string, stream: RunStream) => void
export type ExitHandler = (code: number | null) => void

type RunEvent = { type: 'line'; stream: RunStream; line: string } | { type: 'exit'; code: number | null }

export interface Bridge {
  pickFolder(): Promise<string | null>
  readText(path: string): Promise<string>
  /** 상위 폴더가 없으면 만든다 */
  writeText(path: string, content: string): Promise<void>
  exists(path: string): Promise<boolean>
  fileStamp(path: string): Promise<FileStamp | null>
  listDir(path: string): Promise<DirEntry[]>
  fileUrl(path: string): string
  /** 프로세스가 뜨면 끝난다. 출력과 종료는 onLine·onExit로 온다 */
  run(spec: RunSpec, onLine: LineHandler, onExit: ExitHandler): Promise<void>
  kill(id: string): Promise<void>
  engineRoot(): Promise<string>
  /** 예제와 새 프로젝트를 두는 기본 자리(문서 폴더 아래) */
  projectsDir(): Promise<string>
  /** PC의 기본 브라우저로 주소를 연다 */
  openExternal(url: string): Promise<void>
  /** 파일 탐색기에서 그 파일이 있는 폴더를 열고 파일을 골라 보인다 */
  reveal(path: string): Promise<void>
}

function dispatch(event: RunEvent, onLine: LineHandler, onExit: ExitHandler) {
  if (event.type === 'line') {
    onLine(event.line, event.stream)
  } else {
    onExit(event.code)
  }
}

const tauriBridge: Bridge = {
  pickFolder: () => invoke<string | null>('pick_folder'),
  readText: (path) => invoke<string>('read_text', { path }),
  writeText: (path, content) => invoke<void>('write_text', { path, content }),
  exists: (path) => invoke<boolean>('exists', { path }),
  fileStamp: (path) => invoke<FileStamp | null>('file_stamp', { path }),
  listDir: (path) => invoke<DirEntry[]>('list_dir', { path }),
  fileUrl: (path) => convertFileSrc(path),
  async run(spec, onLine, onExit) {
    const onEvent = new Channel<RunEvent>()
    onEvent.onmessage = (event) => {
      dispatch(event, onLine, onExit)
    }
    await invoke('run', { ...spec, onEvent })
  },
  kill: (id) => invoke<void>('kill', { id }),
  engineRoot: () => invoke<string>('engine_root'),
  projectsDir: () => invoke<string>('projects_dir'),
  openExternal: (url) => openUrl(url),
  reveal: (path) => revealItemInDir(path),
}

const BASE = '/bridge'

async function post<T>(name: string, body: unknown = {}): Promise<T> {
  const response = await fetch(`${BASE}/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(await response.text())
  }
  return (await response.json()) as T
}

async function readEvents(body: ReadableStream<Uint8Array>, onLine: LineHandler, onExit: ExitHandler) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  let exited = false
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) {
        break
      }
      pending += decoder.decode(value, { stream: true })
      const frames = pending.split('\n\n')
      pending = frames.pop() ?? ''
      for (const frame of frames) {
        if (!frame.startsWith('data: ')) {
          continue
        }
        const event = JSON.parse(frame.slice(6)) as RunEvent
        exited = exited || event.type === 'exit'
        dispatch(event, onLine, onExit)
      }
    }
    // 개발 서버가 도중에 내려가도 화면이 실행 중으로 남지 않게 한다
    if (!exited) {
      onExit(null)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

const httpBridge: Bridge = {
  async pickFolder() {
    const picked = await post<{ path: string | null; native: boolean }>('pick-folder')
    if (picked.native) {
      return picked.path
    }
    return window.prompt(t('bridge.pickFolderPrompt'))?.trim() || null
  },
  readText: async (path) => (await post<{ content: string }>('read-text', { path })).content,
  writeText: async (path, content) => {
    await post('write-text', { path, content })
  },
  exists: async (path) => (await post<{ exists: boolean }>('exists', { path })).exists,
  fileStamp: (path) => post<FileStamp | null>('file-stamp', { path }),
  listDir: async (path) => (await post<{ entries: DirEntry[] }>('list-dir', { path })).entries,
  fileUrl: (path) => `${BASE}/file?path=${encodeURIComponent(path)}`,
  async run(spec, onLine, onExit) {
    const response = await fetch(`${BASE}/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(spec),
    })
    if (!response.ok || !response.body) {
      throw new Error(await response.text())
    }
    void readEvents(response.body, onLine, onExit).catch(() => {
      onExit(null)
    })
  },
  kill: async (id) => {
    await post('kill', { id })
  },
  engineRoot: async () => (await post<{ path: string }>('engine-root')).path,
  projectsDir: async () => (await post<{ path: string }>('projects-dir')).path,
  openExternal: async (url) => {
    window.open(url, '_blank', 'noopener')
  },
  reveal: async (path) => {
    await post('reveal', { path })
  },
}

export const isTauri = '__TAURI_INTERNALS__' in window

export const bridge: Bridge = isTauri ? tauriBridge : httpBridge
