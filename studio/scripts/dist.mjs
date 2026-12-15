import { spawnSync } from 'node:child_process'
import path from 'node:path'

const studio = path.resolve(import.meta.dirname, '..')
const extraArgs = process.argv.slice(2)
const hasBundleFlag = extraArgs.some((arg) => arg === '--bundles' || arg === '-b')

// A DMG-only build removes the .app before the release job can archive it.
const macBundle = process.env.SIGNED_UPDATES === 'true' ? 'app,dmg' : 'dmg'
const defaultBundle = process.platform === 'win32' ? 'nsis' : process.platform === 'darwin' ? macBundle : null
const tauriCli = path.join(studio, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
const args = [tauriCli, 'build', '--config', 'src-tauri/tauri.dist.conf.json']
const pubkey = process.env.TAURI_UPDATER_PUBLIC_KEY?.trim()
if (process.env.SIGNED_UPDATES === 'true') {
  if (!pubkey) throw new Error('Missing updater public key')
  args.push('--config', JSON.stringify({
    plugins: {
      updater: {
        pubkey,
        requireSignedVersion: true,
        endpoints: ['https://github.com/lteawoo/taeu-recorder/releases/latest/download/latest.json'],
        windows: { installMode: 'passive' },
      },
    },
  }))
}
if (!hasBundleFlag && defaultBundle) {
  args.push('--bundles', defaultBundle)
}
args.push(...extraArgs)

const env = { ...process.env }
for (const key of Object.keys(env)) {
  if (key.startsWith('APPLE_') && env[key] === '') {
    delete env[key]
  }
}

const result = spawnSync(process.execPath, args, { cwd: studio, env, stdio: 'inherit' })
if (result.error) {
  throw result.error
}
process.exit(result.status ?? 1)
