import { spawnSync } from 'node:child_process'
import path from 'node:path'

const studio = path.resolve(import.meta.dirname, '..')
const extraArgs = process.argv.slice(2)
const hasBundleFlag = extraArgs.some((arg) => arg === '--bundles' || arg === '-b')

const defaultBundle = process.platform === 'win32' ? 'nsis' : process.platform === 'darwin' ? 'dmg' : null
const args = ['tauri', 'build', '--config', 'src-tauri/tauri.dist.conf.json']
if (!hasBundleFlag && defaultBundle) {
  args.push('--bundles', defaultBundle)
}
args.push(...extraArgs)

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const result = spawnSync(npx, args, { cwd: studio, stdio: 'inherit' })
if (result.error) {
  throw result.error
}
process.exit(result.status ?? 1)
