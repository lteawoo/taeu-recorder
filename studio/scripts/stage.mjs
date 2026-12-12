// 설치본에 같이 넣을 것(엔진, node, 엔진 명령의 짧은 이름)을 src-tauri 아래에 모은다. `npm run dist`가 빌드 직전에 돌린다
import { execFileSync, execSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const studio = path.resolve(import.meta.dirname, '..')
const repo = path.resolve(studio, '..')
const tauri = path.join(studio, 'src-tauri')
const resources = path.join(tauri, 'resources')
const engine = path.join(resources, 'engine')
const bin = path.join(resources, 'bin')
const binaries = path.join(tauri, 'binaries')

rmSync(resources, { recursive: true, force: true })
rmSync(binaries, { recursive: true, force: true })
mkdirSync(bin, { recursive: true })
mkdirSync(binaries, { recursive: true })

for (const item of ['src', 'docs/guide.md', 'docs/guide.ko.md', 'README.md', 'README.ko.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'package.json', 'package-lock.json']) {
  cpSync(path.join(repo, item), path.join(engine, item), { recursive: true })
}
// 찍어 둔 영상과 결과물은 빼고 예제의 원본만 넣는다
for (const example of ['hello', 'hello-ko']) {
  for (const item of ['project.yml', 'scenes', 'site']) {
    cpSync(path.join(repo, 'examples', example, item), path.join(engine, 'examples', example, item), { recursive: true })
  }
}
// ffmpeg-static이 이때 이 OS용 ffmpeg를 받아 온다
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: engine, stdio: 'inherit' })
const stagedFfmpeg = path.join(engine, 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
const repoFfmpeg = path.join(repo, 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
if (!existsSync(stagedFfmpeg) && existsSync(repoFfmpeg)) {
  // npm allow-scripts 환경에서 postinstall이 건너뛰어졌으면 워크스페이스의 ffmpeg를 복사한다
  copyFileSync(repoFfmpeg, stagedFfmpeg)
  if (process.platform !== 'win32') {
    chmodSync(stagedFfmpeg, 0o755)
  }
}
if (!existsSync(stagedFfmpeg)) {
  throw new Error(`Bundled ffmpeg not found at ${stagedFfmpeg}`)
}

// Tauri는 같이 넣을 실행 파일 이름 끝에 빌드 대상 이름이 붙어 있기를 요구한다
const triple = execFileSync('rustc', ['--print', 'host-tuple']).toString().trim()
const exe = process.platform === 'win32' ? '.exe' : ''
const bundledNode = path.join(binaries, `node-${triple}${exe}`)
copyFileSync(process.execPath, bundledNode)
if (process.platform !== 'win32') {
  chmodSync(bundledNode, 0o755)
}

// node 실행 파일을 같이 배포하려면 그 라이선스 글도 함께 줘야 한다. macOS/Linux는 bin/ 한 칸 위에 있다
function findNodeLicense(execPath) {
  const real = existsSync(execPath) ? realpathSync(execPath) : execPath
  const dirs = new Set([path.dirname(execPath), path.dirname(path.dirname(execPath)), path.dirname(real), path.dirname(path.dirname(real))])
  for (const dir of dirs) {
    const candidate = path.join(dir, 'LICENSE')
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

const licenses = path.join(resources, 'licenses')
mkdirSync(licenses, { recursive: true })
const nodeLicense = findNodeLicense(process.execPath)
if (!nodeLicense) {
  throw new Error(`Node license not found near ${process.execPath}. Build with a Node install that ships its LICENSE file`)
}
copyFileSync(nodeLicense, path.join(licenses, 'node-LICENSE.txt'))

// 에이전트가 전체 경로 대신 `tvr`만 치면 되게 한다. Windows·Linux는 bin/.., macOS .app은 Contents/MacOS/node에 node가 있다
writeFileSync(
  path.join(bin, 'tvr'),
  [
    '#!/bin/sh',
    'd="$(cd "$(dirname "$0")/.." && pwd -P)"',
    'for n in "$d/node" "$d/../MacOS/node" "$d/node.exe"; do',
    '  [ -x "$n" ] && exec "$n" "$d/engine/src/cli.ts" "$@"',
    'done',
    'exec node "$d/engine/src/cli.ts" "$@"',
    '',
  ].join('\n'),
  { mode: 0o755 },
)
writeFileSync(path.join(bin, 'tvr.cmd'), ['@echo off', '"%~dp0..\\node.exe" "%~dp0..\\engine\\src\\cli.ts" %*', ''].join('\r\n'))

console.log(`staged: engine, node ${process.version} (${triple}), bin`)
