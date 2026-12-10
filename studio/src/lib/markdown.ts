/** 외부 브라우저로 열어도 안전한 http/https 주소만 통과시킨다 */
export function safeExternalUrl(href: string | undefined): string | null {
  if (!href) {
    return null
  }
  try {
    const url = new URL(href.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
