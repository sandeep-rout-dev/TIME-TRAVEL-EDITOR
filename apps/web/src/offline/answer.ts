/** The rules of the service worker, as plain functions. */
import { fileOf } from './pages.ts'

export interface Ask { method: string; url: string; /** A page is being opened, not a file of one. */ page: boolean }

/** `network`: try the network first, and use the stored file if it doesn't answer. */
export type Answer = { from: 'store' | 'network'; file: string }

/** Null leaves the request to the browser. `files` are the addresses stored with this build. */
export function answer({ method, url, page }: Ask, origin: string, files: ReadonlySet<string>): Answer | null {
  const at = new URL(url)
  if (method !== 'GET' || at.origin !== origin) return null
  if (page) {
    const file = fileOf(at.pathname, (f) => files.has(f))
    // The frame that runs code has a hash in its address, so the stored one is always the right one.
    return { from: file.startsWith('/assets/') ? 'store' : 'network', file }
  }
  return files.has(at.pathname) ? { from: 'store', file: at.pathname } : null
}

/**
 * Whether a worker that is being installed replaces another one. Safari can report the very first
 * worker as merely installed when it is already in charge.
 */
export const replaces = (worker: unknown, active: unknown): boolean => active !== null && active !== worker

/** Stores to delete: all but this build's and the one before, which other tabs may still be using. */
export function outdated(names: readonly string[], own: string): string[] {
  return names.filter((n) => n.startsWith('rootline-') && n !== own).slice(0, -1)
}
