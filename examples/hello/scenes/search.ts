import type { Scene } from '../../../src/index.ts'

export default {
  async prepare({ page, fileUrl }) {
    await page.goto(fileUrl('site/index.html'))
  },
  async run(s) {
    const q = s.page.locator('#q')
    await s.wait(600)
    await s.click(q)
    await s.zoom(q, 1.7, { spot: q })
    await s.type(q, 'mouse', 140)
    await s.wait(700)
    await s.zoomOut()
    s.mark('results')
    const card = s.page.locator('.card').first()
    await s.point(card, { at: { x: 0.5, y: 0.4 } })
    await s.spot(card, { tag: 'Best match', hold: 1400 })
    await s.spotOff()
    await s.click(card.getByRole('button', { name: 'Add to cart' }))
    await s.wait(900)
  },
} satisfies Scene
