// 설치본에 같이 넣을 것(엔진, node, 엔진 명령의 짧은 이름)을 src-tauri 아래에 모은다. `npm run dist`가 빌드 직전에 돌린다
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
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

for (const item of ['src', 'docs/guide.md', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'package.json', 'package-lock.json']) {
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

// Tauri는 같이 넣을 실행 파일 이름 끝에 빌드 대상 이름이 붙어 있기를 요구한다
const triple = execFileSync('rustc', ['--print', 'host-tuple']).toString().trim()
const exe = process.platform === 'win32' ? '.exe' : ''
copyFileSync(process.execPath, path.join(binaries, `node-${triple}${exe}`))

// node 실행 파일을 같이 배포하려면 그 라이선스 글도 함께 줘야 한다
const licenses = path.join(resources, 'licenses')
mkdirSync(licenses, { recursive: true })
const nodeLicense = path.join(path.dirname(process.execPath), 'LICENSE')
if (!existsSync(nodeLicense)) {
  throw new Error(`Node license not found next to ${process.execPath}. Build with a Node install that ships its LICENSE file`)
}
copyFileSync(nodeLicense, path.join(licenses, 'node-LICENSE.txt'))

// 에이전트가 전체 경로 대신 `tvr`만 치면 되게 한다. 설치 폴더에서 node는 bin의 한 칸 위에 있다
writeFileSync(
  path.join(bin, 'tvr'),
  ['#!/bin/sh', 'd="$(cd "$(dirname "$0")/.." && pwd)"', 'n="$d/node"', '[ -x "$n" ] || n="$d/node.exe"', 'exec "$n" "$d/engine/src/cli.ts" "$@"', ''].join('\n'),
  { mode: 0o755 },
)
writeFileSync(path.join(bin, 'tvr.cmd'), ['@echo off', '"%~dp0..\\node.exe" "%~dp0..\\engine\\src\\cli.ts" %*', ''].join('\r\n'))

console.log(`staged: engine, node ${process.version} (${triple}), bin`)
