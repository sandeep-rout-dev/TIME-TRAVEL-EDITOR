/**
 * The site has two entry points. Reading pages (the start page and the docs) are drawn to HTML
 * at build time, so they show at once and work without JavaScript. Everything else is the app.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { build, type Connect, createServer, type Plugin } from 'vite'
import { isApp } from '../src/offline/pages.ts'
import { headersFor } from './host.ts'
import { listForOffline } from './offline.ts'
import { isPage as isAddress, sendPage } from './serve.ts'
import { tags } from './tags.ts'

const root = resolve(import.meta.dirname, '..')

/** Addresses of pages, not of files or of the development server's own modules. */
const isPage = (req: Connect.IncomingMessage, path: string) =>
  (req.method === 'GET' || req.method === 'HEAD') && isAddress(path) && !/^\/(@|src|node_modules)/.test(path)

const pathOf = (url: string) => new URL(url, 'http://site').pathname

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function site(): Plugin {
  let out = resolve(root, 'dist')
  return {
    name: 'rootline-site',
    config: () => ({
      appType: 'mpa',
      build: { rolldownOptions: { input: { index: resolve(root, 'index.html'), app: resolve(root, 'app.html') } } },
    }),
    transformIndexHtml: {
      order: 'post',
      // A stylesheet holds back the first drawing, in Safari's engine even from the end of the page. In the
      // app, the message for a slow start must not wait for it. So it is loaded as if it were for printing,
      // and main.tsx puts it to use. The preload keeps it as urgent as before.
      handler(html, { filename }) {
        if (!filename.endsWith('app.html')) return html
        return html.replace(/<link rel="stylesheet"([^>]*)>/g, (_, rest: string) => `<link rel="preload" as="style"${rest}>\n    <link rel="stylesheet" media="print"${rest}>`)
      },
    },
    configResolved(c) { out = resolve(c.root, c.build.outDir) },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = pathOf(req.url!)
        if (isPage(req, path)) req.url = isApp(path) ? '/app.html' : '/index.html'
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = pathOf(req.url!)
        if (isPage(req, path)) return sendPage(out, path, req, res)
        for (const [name, value] of Object.entries(headersFor(path))) res.setHeader(name, value)
        next()
      })
    },
    closeBundle: {
      sequential: true,
      async handler() {
        if (this.meta.watchMode || this.environment?.name === 'ssr') return
        const template = readFileSync(resolve(out, 'index.html'), 'utf8')
        // Asked for with the page, so the text rarely has to change its shape.
        const font = readdirSync(resolve(out, 'assets')).find((f) => f.startsWith('geist-latin-wght'))!
        const server = await createServer({ configFile: false, root, plugins: [react()], appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } })
        try {
          const { paths, draw } = await server.ssrLoadModule('/src/render.tsx') as typeof import('../src/render.tsx')
          for (const path of [...paths, '/404']) {
            const { title, description, html } = draw(path)
            const file = resolve(out, path === '/404' ? '404.html' : `.${path}/index.html`)
            mkdirSync(dirname(file), { recursive: true })
            writeFileSync(file, template
              .replace(/<title>.*<\/title>/, () => `<title>${escape(title)}</title>`)
              .replace(/(<meta name="description" content=")[^"]*/, (_, start: string) => start + escape(description))
              .replace('</title>', () => `</title>\n    <link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin />\n    ${tags({ path: path === '/404' ? null : path, title, description, host: process.env.VERCEL_PROJECT_PRODUCTION_URL })}`)
              .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`))
          }
          // On its own: a service worker is one file, and cannot share pieces with the pages.
          await build({
            configFile: false, root, publicDir: false, logLevel: 'error',
            build: { outDir: out, emptyOutDir: false, rolldownOptions: { input: resolve(root, 'src/offline/sw.ts'), output: { format: 'iife', entryFileNames: 'sw.js' } } },
          })
          listForOffline(out)
        } catch (e) {
          rmSync(resolve(out, 'index.html'), { force: true }) // a half-drawn site must not look like a good build
          throw e
        } finally {
          await server.close()
        }
      },
    },
  }
}
