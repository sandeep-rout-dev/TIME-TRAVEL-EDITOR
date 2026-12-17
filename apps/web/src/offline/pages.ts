/** Which built file answers an address. Shared by the service worker and the servers in build/. */
const APP = /^\/(app|under-the-hood)(\/|$)/

export const isApp = (path: string) => APP.test(path)

export function fileOf(path: string, exists: (file: string) => boolean): string {
  if (isApp(path)) return '/app.html'
  const file = `${path.replace(/\/+$/, '')}/index.html`
  return exists(file) ? file : '/404.html'
}
