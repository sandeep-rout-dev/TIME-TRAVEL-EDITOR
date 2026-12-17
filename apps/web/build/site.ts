/**
 * The site has two entry points. Reading pages (the start page and the docs) are drawn to HTML
 * at build time, so they show at once and work without JavaScript. Everything else is the app.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { type Connect, createServer, type Plugin } from 'vite'

const APP = /^\/(app|under-the-hood)(\/|$)/
const root = resolve(import.meta.dirname, '..')

/** Addresses of pages, not of files or of the development server's own modules. */
const isPage = (req: Connect.IncomingMessage, path: string) =>
  (req.method === 'GET' || req.method === 'HEAD') && !/\.[a-z0-9]+$/i.test(path) && !/^\/(@|src|node_modules)/.test(path)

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
    configResolved(c) { out = resolve(c.root, c.build.outDir) },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const path = pathOf(req.url!)
        if (isPage(req, path)) req.url = APP.test(path) ? '/app.html' : '/index.html'
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = pathOf(req.url!)
        if (!isPage(req, path)) return next()
        const file = APP.test(path) ? 'app.html' : `${path.replace(/^\/|\/$/g, '')}/index.html`.replace(/^\//, '')
        const found = existsSync(resolve(out, file))
        res.writeHead(found ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' })
        res.end(readFileSync(resolve(out, found ? file : '404.html')))
      })
    },
    closeBundle: {
      sequential: true,
      async handler() {
        if (this.meta.watchMode || this.environment?.name === 'ssr') return
        const template = readFileSync(resolve(out, 'index.html'), 'utf8')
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
              .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`))
          }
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
