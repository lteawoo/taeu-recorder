// Exercise the release signer on disposable inputs only. No release credentials required.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'taeu-signature-'))
const cli = resolve('studio/node_modules/@tauri-apps/cli/tauri.js')
const script = resolve('studio/scripts/update-assets.mjs')
const version = '1.2.3'
const names = ['x64-setup.exe', 'aarch64.app.tar.gz', 'x64.app.tar.gz'].map(s => 'taeu-recorder_' + version + '_' + s)
const key = join(cwd, 'temporary')
const env = { ...process.env }
const run = (...args) => execFileSync(process.execPath, args, { cwd, env, stdio: 'pipe' })
try {
  mkdirSync(join(cwd, 'artifacts'))
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ version }))
  for (const name of names) writeFileSync(join(cwd, 'artifacts', name), name)
  run(cli, 'signer', 'generate', '--ci', '-w', key)
  env.TAURI_SIGNING_PRIVATE_KEY = readFileSync(key, 'utf8').trim()
  env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
  run(script, 'sign')
  delete env.TAURI_SIGNING_PRIVATE_KEY
  env.TAURI_UPDATER_PUBLIC_KEY = readFileSync(key + '.pub', 'utf8').trim()
  run(script, 'manifest')
  const manifest = JSON.parse(readFileSync(join(cwd, 'artifacts/latest.json'), 'utf8'))
  assert.equal(manifest.version, version)
  for (const [i, id] of ['windows-x86_64', 'darwin-aarch64', 'darwin-x86_64'].entries()) {
    assert.ok(manifest.platforms[id].url.endsWith('/v' + version + '/' + names[i]))
    assert.ok(manifest.platforms[id].signature)
  }
  writeFileSync(join(cwd, 'artifacts', names[0]), 'modified')
  assert.throws(() => run(script, 'manifest'), /Invalid update signature/)
  console.log('Verified all update targets and rejected modified bytes')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
