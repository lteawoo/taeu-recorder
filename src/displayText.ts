import type { Page } from 'playwright-core'
import { z } from 'zod'

const unit = z.number().min(0).max(1)
export const region = z.object({ x: unit, y: unit, width: unit, height: unit })
  .refine(r => r.x + r.width <= 1.000001 && r.y + r.height <= 1.000001)
const label = z.string().trim().min(1).max(240).regex(/^[^\u0000-\u001f\u007f]+$/)
const replacement = z.object({ before: label, after: label, region }).strict().refine(r => r.before !== r.after)
export type DisplayText = z.infer<typeof replacement>

export function withDisplayText(code: string, input: unknown) {
  const change = replacement.parse(input)
  const opening = /^export default \{[ \t]*\r?\n/m
  if (!opening.test(code)) throw Error('UNSUPPORTED_SCENE')
  const property = /^  displayText: (\[.*\]),\r?\n/m
  const match = code.match(property)
  if (!match && /\bdisplayText\s*:/.test(code)) throw Error('UNSUPPORTED_SCENE')
  const changes = match ? z.array(replacement).parse(JSON.parse(match[1])) : []
  changes.push(change)
  const data = JSON.stringify(changes).replaceAll('`', '\\u0060')
  return code.replace(property, '').replace(opening, line => line + '  displayText: ' + data + ',\n')
}

export async function showDisplayText(page: Page, changes: DisplayText[]) {
  const restore = await page.evaluateHandle(items => {
    const originals: { node: Text; value: string; after: string }[] = []
    const undo = () => {
      for (const { node, value, after } of originals.reverse()) {
        if (node.isConnected && node.data === after) node.data = value
      }
    }
    for (const { before, after, region: r } of items) {
      const matches: Text[] = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        const el = node.parentElement
        if (!el || node.data.trim() !== before || el.isContentEditable ||
          el.closest('input,textarea,select,script,style,[hidden]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        const box = range.getBoundingClientRect()
        if (box.width && box.height && box.right >= r.x * innerWidth && box.left <= (r.x + r.width) * innerWidth &&
          box.bottom >= r.y * innerHeight && box.top <= (r.y + r.height) * innerHeight) matches.push(node)
      }
      if (matches.length !== 1) {
        undo()
        throw Error('DISPLAY_TARGET_MISMATCH')
      }
      const node = matches[0]
      originals.push({ node, value: node.data, after })
      node.data = after
    }
    return undo
  }, changes)
  return async () => {
    await restore.evaluate(undo => undo()).catch(() => {})
    await restore.dispose()
  }
}
