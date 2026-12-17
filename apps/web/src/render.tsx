/** Draws a reading page to HTML. Runs in Node, once per page, when the site is built. */
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { pageAt, PAGES } from './pages/site.tsx'

export const paths = Object.keys(PAGES)

export function draw(path: string) {
  const { title, description, Page } = pageAt(path)
  return { title, description, html: renderToString(<StrictMode><Page /></StrictMode>) }
}
