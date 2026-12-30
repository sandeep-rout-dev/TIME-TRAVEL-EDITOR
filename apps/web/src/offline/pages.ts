/** Addresses and the built files behind them. Shared by the site, the service worker and the servers in build/. */
const APP = /^\/(app|under-the-hood)(\/|$)/

export const isApp = (path: string) => APP.test(path)

/** One spelling for every way to write an address: "/docs//", "/docs/index.html" and "/%64ocs" are "/docs". */
export function plain(path: string): string {
  let p = path
  try {
    p = decodeURIComponent(path)
  } catch { /* not a valid address; nothing will match it */ }
  return p.replace(/\/index\.html$/, '/').replace(/\/+$/, '') || '/'
}

export function fileOf(path: string, exists: (file: string) => boolean): string {
  const p = plain(path)
  if (isApp(p)) return '/app.html'
  const file = `${p === '/' ? '' : p}/index.html`
  return exists(file) ? file : '/404.html'
}

/** The address that gives a file. Hosts with clean addresses don't serve pages under their file names. */
export const addressOf = (file: string) => {
  if (file === '/404.html') return '/404'
  return file.replace(/\/index\.html$/, '').replace(/\.html$/, '') || '/'
}
