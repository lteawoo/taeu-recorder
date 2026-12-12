import { bridge } from '@/bridge'

export const cacheBusted = (file: string, version: number | string) => {
  const url = bridge.fileUrl(file)
  return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}`
}
