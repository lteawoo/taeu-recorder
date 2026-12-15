import type { DownloadEvent, Update } from '@tauri-apps/plugin-updater'

export type Stage = 'available' | 'downloading' | 'installing' | 'blocked' | 'failed' | 'restart'
type Package = Pick<Update, 'download' | 'install'>

export async function installUpdate(
  update: Package, idle: () => Promise<boolean>, restart: () => Promise<void>,
  report: (stage: Stage, percent?: number) => void,
) {
  let installed = false
  try {
    if (!await idle()) return report('blocked')
    let total = 0
    let bytes = 0
    report('downloading')
    await update.download((event: DownloadEvent) => {
      if (event.event === 'Started') total = event.data.contentLength ?? 0
      if (event.event === 'Progress') {
        bytes += event.data.chunkLength
        if (total) report('downloading', Math.min(100, Math.floor(100 * bytes / total)))
      }
    }, { timeout: 300_000 })
    // A recording or edit may have started while the signed package was downloading.
    if (!await idle()) return report('blocked')
    report('installing')
    await update.install({ restartAfterInstall: true })
    installed = true
    // Windows exits when the NSIS installer starts. macOS returns here.
    await restart()
  } catch {
    report(installed ? 'restart' : 'failed')
  }
}
