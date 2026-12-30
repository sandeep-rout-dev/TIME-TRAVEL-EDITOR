/** What a page tells search engines, and the apps that show a preview of a shared link. */
export const PICTURE = { file: '/share.png', width: 1200, height: 630, alt: 'The start page of TTE: the headline “Your code. Every moment. Reversible.” above a code editor with a timeline.' }

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/**
 * `host` is the public address, such as "example.com". Without one, as on a laptop, everything that
 * needs a full address is left out. `path` is null for the page that says an address does not exist.
 */
export function tags({ path, title, description, host }: { path: string | null; title: string; description: string; host?: string | undefined }): string {
  if (path === null) return '<meta name="robots" content="noindex" />'
  const named = (kind: 'name' | 'property', key: string, value: string | number) => `<meta ${kind}="${key}" content="${escape(String(value))}" />`
  const out = [named('property', 'og:type', 'website'), named('property', 'og:site_name', 'TTE'), named('property', 'og:title', title), named('property', 'og:description', description)]
  if (host) {
    const url = `https://${host}${path}`
    out.push(
      `<link rel="canonical" href="${escape(url)}" />`,
      named('property', 'og:url', url),
      named('property', 'og:image', `https://${host}${PICTURE.file}`),
      named('property', 'og:image:width', PICTURE.width),
      named('property', 'og:image:height', PICTURE.height),
      named('property', 'og:image:alt', PICTURE.alt),
      named('name', 'twitter:card', 'summary_large_image'),
    )
  }
  return out.join('\n    ')
}
