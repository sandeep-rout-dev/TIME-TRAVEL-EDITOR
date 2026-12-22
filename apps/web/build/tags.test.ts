import { readFileSync, statSync } from 'node:fs'
import { expect, test } from 'vitest'
import { PAGES } from '../src/pages/site.tsx'
import { PICTURE, tags } from './tags.ts'

const page = { path: '/docs', title: 'Say "hi" & <go>', description: 'One line.' }

test('a page names itself, its address and its picture in full', () => {
  const html = tags({ ...page, host: 'rootline.example' })
  expect(html).toContain('<link rel="canonical" href="https://rootline.example/docs" />')
  expect(html).toContain('<meta property="og:url" content="https://rootline.example/docs" />')
  expect(html).toContain('<meta property="og:image" content="https://rootline.example/share.png" />')
  expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
  expect(html).toContain('content="Say &quot;hi&quot; &amp; &lt;go>"')
})

test('without a public address nothing points to half an address', () => {
  for (const host of [undefined, '']) {
    const html = tags({ ...page, host })
    expect(html).toContain('og:title')
    expect(html).not.toMatch(/canonical|og:url|og:image|https?:|undefined/)
  }
})

test('the page for unknown addresses stays out of search engines', () => {
  expect(tags({ ...page, path: null, host: 'rootline.example' })).toBe('<meta name="robots" content="noindex" />')
})

test('every page has a title and a description of its own', () => {
  const pages = Object.values(PAGES)
  expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length)
  expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length)
})

test('the picture has the size the tags promise, and is light', () => {
  const file = new URL('../public/share.png', import.meta.url)
  const png = readFileSync(file)
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([PICTURE.width, PICTURE.height])
  expect(statSync(file).size).toBeLessThan(300_000)
})
