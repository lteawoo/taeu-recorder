import type { Scene } from '../../../src/index.ts'

export default {
  // 이 장면만 다시 찍어도 되도록 앞 장면이 끝난 화면을 직접 만든다
  async prepare({ page, fileUrl }) {
    await page.goto(fileUrl('site/index.html') + '#order=' + encodeURIComponent('Wireless mouse'))
    await page.reload()
  },
  async run(s) {
    const name = s.page.locator('#name')
    await s.wait(500)
    await s.click(name)
    await s.zoom(name, 1.6, { spot: name })
    await s.type(name, 'Alex Kim', 160)
    await s.wait(500)
    await s.zoomOut()
    const submit = s.page.getByRole('button', { name: 'Place order' })
    await s.point(submit)
    await s.spot(submit, { hold: 600 })
    await s.spotOff()
    await s.press(submit)
    s.mark('done')
    const done = s.page.locator('#done')
    await s.zoom(done, 1.5, { spot: done })
    await s.wait(1600)
    await s.zoomOut()
  },
} satisfies Scene
