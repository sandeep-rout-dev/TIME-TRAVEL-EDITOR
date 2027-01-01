/**
 * Builds the locked frame that code is run in (src/tte/run): one page with everything in it. Its
 * address contains a hash, so it can be kept for good. A page without an origin never gets the
 * answers of a service worker in Chrome and Safari; the browser's own cache is what makes it work offline.
 */
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { build, type Plugin } from 'vite'
import { headersFor } from './host.ts'

const root = resolve(import.meta.dirname, '..')
const NAME = 'virtual:box'
const DEV = '/assets/box-dev'

async function compile(entry: string, define: Record<string, string> = {}): Promise<string> {
  const made = await build({
    configFile: false, root, publicDir: false, logLevel: 'error', define,
    build: { write: false, minify: true, modulePreload: false, rolldownOptions: { input: resolve(root, entry), output: { format: 'iife' } } },
  })
  const [chunk] = (Array.isArray(made) ? made[0]! : made as Exclude<typeof made, unknown[]> & { output: { type: string; code?: string }[] }).output
  if (chunk?.type !== 'chunk') throw new Error(`${entry} could not be built`)
  return chunk.code!
}

export async function boxPage(): Promise<string> {
  const inside = await compile('src/tte/run/inside.ts')
  const code = await compile('src/tte/run/box.ts', { __INSIDE__: JSON.stringify(inside) })
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Running code</title><script>${code.replaceAll('</script', '<\\/script')}</script></html>`
}

/** `import address from 'virtual:box'` gives the address of the frame. */
export function box(): Plugin {
  let serving = false
  return {
    name: 'tte-box',
    configResolved(c) { serving = c.command === 'serve' },
    resolveId: (id) => (id === NAME ? `\0${NAME}` : undefined),
    async load(id) {
      if (id !== `\0${NAME}`) return
      if (serving) return `export default ${JSON.stringify(DEV)}`
      const page = await boxPage()
      const address = `/assets/box-${createHash('sha256').update(page).digest('hex').slice(0, 10)}`
      this.emitFile({ type: 'asset', fileName: `${address.slice(1)}/index.html`, source: page })
      return `export default ${JSON.stringify(address)}`
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== DEV) return next()
        boxPage().then((page) => {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headersFor(DEV), 'cache-control': 'no-store' })
          res.end(page)
        }, next)
      })
    },
  }
}
