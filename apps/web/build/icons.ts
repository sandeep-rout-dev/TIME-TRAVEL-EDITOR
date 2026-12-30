/** Draws the icons in public/ from the logo: node build/icons.ts */
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const mark = (scale: number, round: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="${round}" fill="#0d1017"/>
<g transform="translate(256 256) scale(${scale}) translate(-16 -18)" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h24M19 9v7a8 8 0 0 1-8 8H8" stroke="#8b5cf6"/><path d="m12 19-5 5 5 5" stroke="#22d3ee"/></g></svg>`
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
// A maskable icon may lose its corners, so its mark is smaller and its ground has no round ones.
for (const [name, size, svg] of [['icon-180', 180, mark(11, 0)], ['icon-192', 192, mark(12, 96)], ['icon-512', 512, mark(12, 96)], ['icon-maskable', 512, mark(9, 0)]] as const) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.screenshot({ path: resolve(import.meta.dirname, `../public/${name}.png`), omitBackground: true })
}
await browser.close()
