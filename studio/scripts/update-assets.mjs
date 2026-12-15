import { execFileSync } from 'node:child_process'
import { createHash, verify } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const names = {
  'windows-x86_64': `taeu-recorder_${version}_x64-setup.exe`,
  'darwin-aarch64': `taeu-recorder_${version}_aarch64.app.tar.gz`,
  'darwin-x86_64': `taeu-recorder_${version}_x64.app.tar.gz`,
}

// macOS names both archives identically. Rename before merging the runner artifacts.
if (process.argv[2] === 'collect') {
  const dir = 'studio/src-tauri/target/release/bundle/macos'
  const files = readdirSync(dir).filter(name => name.endsWith('.app'))
  const platform = { 'macos-aarch64': 'darwin-aarch64', 'macos-x64': 'darwin-x86_64' }[process.env.TARGET_NAME]
  if (!platform || files.length !== 1) throw Error('Expected one macOS update bundle')
  execFileSync('tar', ['-czf', join('dist-artifact', names[platform]), '-C', dir, files[0]], {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  })
} else if (process.argv[2] === 'sign') {
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY) throw Error('Missing signing key')
  for (const name of Object.values(names)) {
    execFileSync(process.execPath, [
      resolve(import.meta.dirname, '../node_modules/@tauri-apps/cli/tauri.js'),
      'signer', 'sign', '--app-version', version, join('artifacts', name),
    ], { stdio: 'ignore' })
  }
} else if (process.argv[2] === 'manifest') {
  const platforms = {}
  for (const [platform, name] of Object.entries(names)) {
    const file = join('artifacts', name)
    const signature = readFileSync(file + '.sig', 'utf8').trim()
    verifySignature(readFileSync(file), signature, process.env.TAURI_UPDATER_PUBLIC_KEY, version)
    platforms[platform] = { url: `https://github.com/lteawoo/taeu-recorder/releases/download/v${version}/${name}`, signature }
  }
  writeFileSync('artifacts/latest.json', JSON.stringify({ version, platforms }, null, 2) + '\n')
} else {
  throw Error('Expected collect, sign or manifest')
}

// Tauri uses prehashed minisign signatures plus a signed trusted comment.
function verifySignature(bytes, signature, pubkey, version) {
  const decode = value => Buffer.from(value, 'base64')
  const key = decode(decode(pubkey).toString().split('\n')[1])
  const [, raw, comment, global] = decode(signature).toString().split('\n')
  const packet = decode(raw)
  const sig = packet.subarray(10)
  const publicKey = { key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key.subarray(10)]), type: 'spki', format: 'der' }
  const trusted = comment.replace(/^trusted comment: /, '')
  if (packet.toString('ascii', 0, 2) !== 'ED' || !packet.subarray(2, 10).equals(key.subarray(2, 10))
      || trusted.split('\t').find(field => field.startsWith('version:')) !== 'version:' + version
      || !verify(null, createHash('blake2b512').update(bytes).digest(), publicKey, sig)
      || !verify(null, Buffer.concat([sig, Buffer.from(trusted)]), publicKey, decode(global))) {
    throw Error('Invalid update signature or version')
  }
}
