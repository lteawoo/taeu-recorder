// This runs installers and replaces an application. Restrict it to disposable hosted runners.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

assert.equal(process.env.GITHUB_ACTIONS, 'true')
assert.equal(process.env.CHECK_RUNNER, 'github-hosted')
assert.ok(['darwin', 'win32'].includes(process.platform))
const win = process.platform === 'win32'
const suffix = win ? 'x64-setup.exe' : process.arch === 'arm64' ? 'aarch64.dmg' : 'x64.dmg'
const hashes = {
  'aarch64.dmg': '766e5b5e9154fdb2c4e44f792d99923220ad168f33d437672507393f4c8d4945',
  'x64.dmg': '0f93d11cf196329bd2bfad0b10e8c3d7d8c98c0c40040051d34e0ccbcda51634',
  'x64-setup.exe': '895cc40d28b031f2725b4f673710f4c7f3fbbb94855c504635e03cef71071294',
}
const root = mkdtempSync(join(process.env.RUNNER_TEMP, 'tvr-check-'))
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const bundle = resolve('studio/src-tauri/target/release/bundle', win ? 'nsis' : 'dmg')
const candidate = join(bundle, `taeu-recorder_${version}_${suffix}`)
const previous = join(root, 'taeu-recorder_0.6.1_' + suffix)
const run = (program, args, options = {}) => execFileSync(program, args, { encoding: 'utf8', timeout: 180000, ...options })
async function checksum(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

const target = join(root, win ? 'taeu-recorder' : 'taeu-recorder.app')
const engine = win ? join(target, 'engine') : join(target, 'Contents/Resources/engine')
const bin = win ? target : join(target, 'Contents/MacOS')
const node = join(bin, win ? 'node.exe' : 'node')
const project = join(root, 'my project')

function install(file, upgrade = false) {
  if (win) {
    run(file, ['/S', ...(upgrade ? ['/UPDATE'] : []), '/D=' + target])
  } else {
    const mount = join(root, 'volume')
    run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, file])
    try {
      const app = readdirSync(mount).find((name) => name.endsWith('.app'))
      assert.ok(app)
      if (upgrade) rmSync(target, { recursive: true })
      run('ditto', [join(mount, app), target])
    } finally {
      run('hdiutil', ['detach', mount])
    }
  }
}

function check(expected) {
  assert.equal(JSON.parse(readFileSync(join(engine, 'package.json'), 'utf8')).version, expected)
  const app = join(bin, win ? 'taeu-recorder.exe' : 'taeu-recorder')
  assert.ok(existsSync(app), 'Missing application binary')
  if (!win) assert.ok(run('lipo', ['-archs', app]).includes(process.arch === 'arm64' ? 'arm64' : 'x86_64'))
  assert.equal(run(node, ['-p', 'process.arch']).trim(), process.arch)
  const ffmpeg = join(engine, 'node_modules/ffmpeg-static', win ? 'ffmpeg.exe' : 'ffmpeg')
  assert.match(run(ffmpeg, ['-version']), /ffmpeg version/)
  const module = pathToFileURL(join(engine, 'src/project.ts')).href
  const js = `import { loadProject } from ${JSON.stringify(module)}; console.log(loadProject(process.argv[1]).name)`
  assert.equal(run(node, ['--input-type=module', '-e', js, project], { cwd: root }).trim(), 'hello')
  console.log('Verified installed app, bundled Node, FFmpeg and previous project', expected, process.arch)
}

assert.ok(existsSync(candidate), 'Missing installer ' + candidate)
run('gh', ['release', 'download', 'v0.6.1', '--repo', 'lteawoo/taeu-recorder', '--pattern', 'taeu-recorder_0.6.1_' + suffix, '--dir', root])
delete process.env.GH_TOKEN
assert.equal(await checksum(previous), hashes[suffix])
console.log('Candidate SHA-256', await checksum(candidate))
install(previous)
cpSync(join(engine, 'examples/hello'), project, { recursive: true })
const before = await checksum(join(project, 'project.yml'))
check('0.6.1')
install(candidate, true)
check(version)
assert.equal(await checksum(join(project, 'project.yml')), before)
console.log('Upgrade passed')
if (win) {
  const signature = run('powershell.exe', ['-NoProfile', '-Command', '(Get-AuthenticodeSignature -LiteralPath $env:INSTALLER).Status.ToString()'],
    { env: { ...process.env, INSTALLER: candidate } }).trim()
  console.log('Authenticode', signature)
  assert.ok(['NotSigned', 'Valid'].includes(signature))
  run(join(target, 'uninstall.exe'), ['/S', '_?=' + target])
} else {
  const signature = spawnSync('codesign', ['-dv', '--verbose=4', target], { encoding: 'utf8' }).stderr
  console.log('Code signature', signature.split('\n').filter((s) => /Authority=|Signature=|TeamIdentifier=|not signed/.test(s)))
  if (signature.includes('Authority=')) run('codesign', ['--verify', '--deep', '--strict', target])
  rmSync(target, { recursive: true })
}
assert.ok(!existsSync(node), 'Previous installation still present')
install(candidate)
check(version)
assert.equal(await checksum(join(project, 'project.yml')), before)
assert.ok(existsSync(join(engine, 'docs/guide.ko.md')))
const library = join(engine, 'src/library.ts')
const saved = JSON.parse(run(node, [library, 'template', project, root]))
const imported = JSON.parse(run(node, [library, 'import', saved, root]))
assert.ok(existsSync(join(imported, 'scenes/search.ts')))
console.log('Fresh install and template import passed')
