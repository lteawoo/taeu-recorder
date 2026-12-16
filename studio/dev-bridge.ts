import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'

const PORT = Number(process.env.STUDIO_BRIDGE_PORT ?? 1421)
const ENGINE_ROOT = path.resolve(import.meta.dirname, '..')
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/
const WINDOWS = process.platform === 'win32'

const PICK_FOLDER_SCRIPT = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Windows.Forms',
  '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
  '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
  'if ($dialog.ShowDialog($owner) -eq "OK") { Write-Output $dialog.SelectedPath }',
].join('; ')

const children = new Map<string, ChildProcess>()

interface RunBody {
  id: string
  program: string
  liveId?: string
  args: string[]
  cwd: string
}

function pickFolder(): Promise<{ path: string | null; native: boolean }> {
  if (!WINDOWS) {
    return Promise.resolve({ path: null, native: false })
  }
  return new Promise((resolve) => {
    execFile('powershell', ['-NoProfile', '-STA', '-Command', PICK_FOLDER_SCRIPT], { windowsHide: true }, (_error, stdout) => {
      resolve({ path: stdout.trim() || null, native: true })
    })
  })
}

function killTree(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return
  }
  if (WINDOWS) {
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
}

const handlers: Record<string, (body: any) => Promise<unknown>> = {
  'pick-folder': () => pickFolder(),
  'read-text': async ({ path: file }) => ({ content: await readFile(file, 'utf8') }),
  'write-text': async ({ path: file, content }) => {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content, 'utf8')
    return {}
  },
  exists: async ({ path: file }) => ({ exists: existsSync(file) }),
  'file-stamp': async ({ path: file }) => {
    const info = await stat(file).catch(() => null)
    return info?.isFile() ? { size: info.size, modifiedMs: Math.trunc(info.mtimeMs) } : null
  },
  'list-dir': async ({ path: dir }) => {
    const entries = await readdir(dir, { withFileTypes: true })
    return { entries: entries.map((entry) => ({ name: entry.name, isDir: entry.isDirectory() })).sort((a, b) => a.name.localeCompare(b.name)) }
  },
  'engine-root': async () => ({ path: ENGINE_ROOT }),
  'projects-dir': async () => ({ path: path.join(os.homedir(), 'Documents', 'taeu-recorder') }),
  reveal: async ({ path: file }) => {
    const [program, args] = WINDOWS ? ['explorer.exe', [`/select,${file}`]] : process.platform === 'darwin' ? ['open', ['-R', file]] : ['xdg-open', [path.dirname(file)]]
    spawn(program, args, { detached: true, stdio: 'ignore' }).unref()
    return {}
  },
  kill: async ({ id }) => {
    const child = children.get(id)
    if (child) {
      killTree(child)
    }
    return {}
  },
}

async function readBody(request: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(chunk as Buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

// 에이전트가 `tvr`로 엔진 명령을 부를 수 있게 PATH 앞에 둔다(설치본에서는 앱이 같은 일을 한다)
const TOOL_PATH = [path.join(import.meta.dirname, 'shims'), process.env.PATH ?? ''].join(path.delimiter)

const EXIT_GRACE_MS = 2000

function run(body: RunBody, response: ServerResponse) {
  const child = spawn(body.program, body.args, {
    cwd: body.cwd,
    env: { ...process.env, PATH: TOOL_PATH, TVR_LIVE_ID: body.liveId },
    shell: false,
    windowsHide: true,
    detached: !WINDOWS,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let ended = false
  let graceTimer: NodeJS.Timeout | undefined
  const send = (event: unknown) => {
    if (!ended && !response.writableEnded && !response.destroyed) {
      response.write(`data: ${JSON.stringify(event)}\n\n`)
    }
  }
  const forget = () => {
    if (children.get(body.id) === child) {
      children.delete(body.id)
    }
  }
  const finish = (code: number | null) => {
    if (ended) {
      return
    }
    clearTimeout(graceTimer)
    forget()
    send({ type: 'exit', code })
    ended = true
    if (!response.writableEnded && !response.destroyed) {
      response.end()
    }
  }
  child.once('error', (error) => {
    forget()
    if (!response.headersSent) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(`${body.program}: ${error.message}`)
    }
  })
  child.once('spawn', () => {
    if (response.destroyed) {
      killTree(child)
      return
    }
    children.set(body.id, child)
    response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' })
    response.flushHeaders()
    for (const stream of ['stdout', 'stderr'] as const) {
      createInterface({ input: child[stream]! }).on('line', (line) => {
        send({ type: 'line', stream, line })
      })
    }
    child.once('exit', (code) => {
      forget()
      graceTimer = setTimeout(() => {
        child.stdout?.destroy()
        child.stderr?.destroy()
        finish(code)
      }, EXIT_GRACE_MS)
    })
    child.once('close', (code) => {
      finish(code)
    })
    // 화면이 새로고침되거나 닫히면 받을 곳이 없으므로 프로세스도 끝낸다
    response.once('close', () => {
      killTree(child)
    })
  })
}

async function sendFile(request: IncomingMessage, response: ServerResponse, file: string) {
  const info = await stat(file)
  const type = path.extname(file).toLowerCase() === '.mp4' ? 'video/mp4' : 'application/octet-stream'
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
  if (!range) {
    response.writeHead(200, { ...headers, 'content-length': info.size })
    await pipeline(createReadStream(file), response).catch(() => {})
    return
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1
  if (start > end) {
    response.writeHead(416, { 'content-range': `bytes */${info.size}` }).end()
    return
  }
  response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${info.size}` })
  await pipeline(createReadStream(file, { start, end }), response).catch(() => {})
}

// 파일을 쓰고 프로그램을 띄우는 서버라, 다른 사이트의 페이지가 브라우저를 거쳐 부르지 못하게 막는다
function isLocalCaller(request: IncomingMessage) {
  const origin = request.headers.origin
  const originHost = origin ? new URL(origin).host : 'localhost'
  return LOCAL_HOST.test(request.headers.host ?? '') && LOCAL_HOST.test(originHost)
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const name = url.pathname.replace(/^\/bridge\//, '')
  if (!isLocalCaller(request)) {
    response.writeHead(403).end('forbidden')
    return
  }
  if (request.method === 'GET' && name === 'file') {
    await sendFile(request, response, url.searchParams.get('path') ?? '')
    return
  }
  if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
    response.writeHead(405).end('method not allowed')
    return
  }
  const body = await readBody(request)
  if (name === 'run') {
    run(body, response)
    return
  }
  const handler = handlers[name]
  if (!handler) {
    response.writeHead(404).end(`unknown: ${name}`)
    return
  }
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(await handler(body)))
}

const server = createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    if (!response.headersSent) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    }
    response.end(error instanceof Error ? error.message : String(error))
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`studio dev-bridge  http://127.0.0.1:${PORT}  engine: ${ENGINE_ROOT}`)
})

function shutdown() {
  for (const child of children.values()) {
    killTree(child)
  }
  server.close()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
